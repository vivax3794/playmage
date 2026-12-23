package org.mage.proxy;

import com.google.gson.JsonObject;
import mage.interfaces.MageClient;
import mage.interfaces.callback.ClientCallback;
import mage.interfaces.callback.ClientCallbackMethod;
import mage.interfaces.callback.ClientCallbackType;
import mage.remote.Connection;
import mage.remote.SessionImpl;
import mage.utils.MageVersion;

import java.util.ArrayList;
import java.util.EnumSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;
import java.util.logging.Level;
import java.util.logging.Logger;

/**
 * One login on the XMage server, and the web connection it currently talks to.
 * <p>
 * A session outlives its connection: when the page reloads or the network drops, the session waits
 * {@link Config#getGraceSecs()} for a connection that logs in with its restore token and takes it back. A session
 * whose own link to the server drops closes its connection, so the client logs in again with the same token, which
 * the server accepts as the restore id of the lost session and gives the player's tables back.
 * <p>
 * Server callbacks go out in the order of their message ids ({@link CallbackSequencer}), one at a time, as
 * {@code {"method", "objectId", "messageId", "data"}}.
 */
final class StockSession implements MageClient {

    private static final Logger logger = Logger.getLogger(StockSession.class.getName());

    /** Must stay below the server's connection timeout (UserManagerImpl.USER_CONNECTION_TIMEOUTS_CHECK_SECS). */
    static final int PING_SECS = 20;
    /** How long after another login of the same player a lost link counts as taken over by that login. */
    static final long SUPERSEDED_WINDOW_MS = 120_000;
    /** How long a failed call waits for the server's message saying why. */
    static final long FAILURE_DETAIL_WAIT_MS = 1600;
    static final long LOGIN_FAILURE_DETAIL_WAIT_MS = 4500;

    static final Set<ClientCallbackMethod> PROMPTS = EnumSet.of(
            ClientCallbackMethod.GAME_TARGET, ClientCallbackMethod.GAME_CHOOSE_ABILITY, ClientCallbackMethod.GAME_CHOOSE_PILE,
            ClientCallbackMethod.GAME_CHOOSE_CHOICE, ClientCallbackMethod.GAME_ASK, ClientCallbackMethod.GAME_SELECT,
            ClientCallbackMethod.GAME_PLAY_MANA, ClientCallbackMethod.GAME_PLAY_XMANA, ClientCallbackMethod.GAME_GET_AMOUNT,
            ClientCallbackMethod.GAME_GET_MULTI_AMOUNT);

    private final Config config;
    private final StockSessions registry;
    private final SessionImpl session;
    private final MageVersion version = new MageVersion(StockSession.class);
    private final ServerMessageMailbox serverMessages = new ServerMessageMailbox();
    private final ExecutorService callbackExecutor = Executors.newSingleThreadExecutor(StockSessions.daemon("stock-callbacks"));
    private final CallbackSequencer<ClientCallback> sequencer;
    private final List<ClientCallback> handshakeBuffer = new ArrayList<>();
    /** The last unanswered question of each game, as sent, for {@code gameResync}. */
    private final Map<UUID, String> pendingPrompts = new ConcurrentHashMap<>();
    /**
     * Each running game's START_GAME and latest state (as a GAME_INIT), for a connection that takes the session over:
     * the server sends neither again to a player already in the game.
     */
    private final Map<UUID, String> gameStarts = new ConcurrentHashMap<>();
    private final Map<UUID, String> gameStates = new ConcurrentHashMap<>();
    /** Every server session id this login had: a client presents one of them as its restore token. */
    private final Set<String> tokens = ConcurrentHashMap.newKeySet();

    private volatile RpcLink link;
    private volatile boolean connected = false;
    private volatile boolean expectDisconnect = false;
    private volatile boolean ended = false;
    private volatile long supersededAt = 0;
    private volatile int highestMessageId = 0;
    private volatile String userName;
    private volatile Connection connection;
    private ScheduledFuture<?> keepAlive;
    private ScheduledFuture<?> grace;

    StockSession(Config config, StockSessions registry) {
        this.config = config;
        this.registry = registry;
        this.session = new SessionImpl(this);
        this.sequencer = new CallbackSequencer<>(
                ClientCallback::getMessageId,
                callback -> callbackExecutor.execute(() -> processCallback(callback)),
                registry.timers(),
                CallbackSequencer.GAP_TIMEOUT_MS);
    }

    SessionImpl server() {
        return session;
    }

    String getUserName() {
        return userName;
    }

    Connection getConnection() {
        return connection;
    }

    boolean isEnded() {
        return ended;
    }

    boolean isConnected() {
        return connected && !ended;
    }

    boolean hasToken(String token) {
        return token != null && !token.isEmpty() && tokens.contains(token);
    }

    /** The token a later connection logs in with to take this session back. */
    String restoreToken() {
        String id = session.getSessionId();
        return id == null ? "" : id;
    }

    /** Another login of the same player is starting: if the server ends this session for it, the player moved. */
    void markSuperseded() {
        supersededAt = System.currentTimeMillis();
    }

    void clearSuperseded() {
        supersededAt = 0;
    }

    boolean isSuperseded() {
        return supersededAt != 0 && System.currentTimeMillis() - supersededAt < SUPERSEDED_WINDOW_MS;
    }

    /**
     * Logs in on the server.
     *
     * @param restoreSessionId the id of a lost server session of this player, whose tables the server gives back
     */
    boolean login(Connection connection, String restoreSessionId) {
        session.setRestoreSessionId(restoreSessionId == null ? "" : restoreSessionId);
        boolean ok;
        expectDisconnect = true;
        try {
            ok = session.connectStart(connection);
        } finally {
            expectDisconnect = false;
        }
        if (!ok) {
            return false;
        }
        this.connection = connection;
        connected = true;
        userName = session.getUserName();
        tokens.add(session.getSessionId());
        synchronized (this) {
            keepAlive = registry.timers().scheduleWithFixedDelay(
                    () -> registry.blocking().execute(this::ping), PING_SECS, PING_SECS, TimeUnit.SECONDS);
        }
        return true;
    }

    /** Why the last call or login failed, as the server put it, or null when it said nothing. */
    String failureDetail(long since, long waitMs) {
        String detail = serverMessages.await(since, waitMs);
        if (detail == null) {
            detail = ServerMessageMailbox.stripServerErrorPrefix(session.getLastError());
        }
        if (detail == null || detail.isEmpty() || detail.equalsIgnoreCase("No message")) {
            return null;
        }
        return detail;
    }

    private void ping() {
        if (isConnected()) {
            try {
                session.ping();
            } catch (RuntimeException e) {
                logger.log(Level.FINE, "ping failed", e);
            }
        }
    }

    /**
     * The connection this session talks to from now on. A connection still attached is closed as signed in elsewhere:
     * the player took the session to another tab or device.
     */
    synchronized void attach(RpcLink next) {
        if (grace != null) {
            grace.cancel(false);
            grace = null;
        }
        RpcLink previous = link;
        link = next;
        if (previous != null && previous != next) {
            previous.detachSession(this);
            previous.close(RpcServer.CLOSE_SIGNED_IN_ELSEWHERE, "Signed in somewhere else");
        }
    }

    /** The connection closed or logged in as someone else: the session waits for a connection to take it back. */
    synchronized void detach(RpcLink closed) {
        if (link != closed || ended) {
            return;
        }
        link = null;
        grace = registry.timers().schedule(() -> registry.blocking().execute(this::expireGrace),
                config.getGraceSecs(), TimeUnit.SECONDS);
    }

    private void expireGrace() {
        synchronized (this) {
            if (link != null || ended) {
                return;
            }
        }
        logger.info("No connection came back for " + userName + " within " + config.getGraceSecs() + " s: logging out");
        logout(false);
    }

    /**
     * Ends the session on the server.
     *
     * @param keepGames leave the player's games running (the server treats it as a lost connection)
     */
    void logout(boolean keepGames) {
        if (ended) {
            return;
        }
        end();
        expectDisconnect = true;
        try {
            session.connectStop(false, keepGames);
        } catch (RuntimeException e) {
            logger.log(Level.FINE, "logout failed", e);
        } finally {
            expectDisconnect = false;
        }
    }

    /**
     * Proxy shutdown: the server session is left to expire instead. An explicit logout removes the player from every
     * table, while a lost connection keeps the tables for the next login with the restore token.
     */
    void abandon() {
        end();
    }

    private void end() {
        synchronized (this) {
            if (ended) {
                return;
            }
            ended = true;
            if (keepAlive != null) {
                keepAlive.cancel(false);
            }
            if (grace != null) {
                grace.cancel(false);
            }
        }
        registry.remove(this);
        sequencer.reset();
        callbackExecutor.shutdownNow();
    }

    // ============================ game prompts ============================

    /** The player answered the game's open question. */
    void promptAnswered(UUID gameId) {
        if (gameId != null) {
            pendingPrompts.remove(gameId);
        }
    }

    /**
     * Sends the game's open question again (a reply or the question itself was lost on the way).
     *
     * @return false when nothing waits for an answer from this player
     */
    boolean resendPrompt(UUID gameId) {
        String prompt = gameId == null ? null : pendingPrompts.get(gameId);
        RpcLink current = link;
        if (prompt == null || current == null) {
            return false;
        }
        current.send(prompt);
        return true;
    }

    // ============================ MageClient ============================

    @Override
    public MageVersion getVersion() {
        return version;
    }

    @Override
    public void connected(String message) {
        connected = true;
        List<ClientCallback> buffered;
        synchronized (handshakeBuffer) {
            buffered = new ArrayList<>(handshakeBuffer);
            handshakeBuffer.clear();
        }
        for (ClientCallback callback : buffered) {
            callbackExecutor.execute(() -> processCallback(callback));
        }
    }

    @Override
    public void disconnected(boolean askToReconnect, boolean keepMySessionActive) {
        connected = false;
        if (expectDisconnect || ended) {
            return;
        }
        boolean superseded = isSuperseded();
        logger.info("Lost the server session of " + userName + (superseded ? ": signed in somewhere else" : ""));
        RpcLink current = link;
        end();
        if (current != null) {
            current.detachSession(this);
            if (superseded) {
                current.close(RpcServer.CLOSE_SIGNED_IN_ELSEWHERE, "Signed in somewhere else");
            } else {
                // the client reconnects and logs in again with its restore token
                current.close(RpcServer.CLOSE_SERVER_LINK_LOST, "Lost the link to the XMage server");
            }
        }
    }

    @Override
    public void showMessage(String message) {
        serverMessages.capture(message);
    }

    @Override
    public void showError(String message) {
        serverMessages.capture(message);
    }

    @Override
    public void onNewConnection() {
    }

    @Override
    public void onCallback(ClientCallback callback) {
        if (!ended) {
            sequencer.offer(callback);
        }
    }

    private void processCallback(ClientCallback callback) {
        try {
            callback.decompressData();
            ClientCallbackMethod method = callback.getMethod();
            if (method == ClientCallbackMethod.SHOW_USERMESSAGE) {
                String text = ServerMessageMailbox.userMessageText(callback.getData());
                if (text != null) {
                    serverMessages.capture(ServerMessageMailbox.stripServerErrorPrefix(text));
                }
            }
            // messages before the login finished (news, disclaimer) go out after it
            if (!connected && method.getType() == ClientCallbackType.MESSAGE) {
                synchronized (handshakeBuffer) {
                    handshakeBuffer.add(callback);
                }
                return;
            }
            if (isOutdated(callback)) {
                return;
            }
            send(callback);
        } catch (Throwable e) {
            // Throwable: an Error here would kill the session's only callback thread for good
            logger.log(Level.SEVERE, "Error forwarding callback " + callback.getInfo(), e);
        }
    }

    /** Updates older than one already forwarded are dropped, as the desktop client does on a bad network. */
    private boolean isOutdated(ClientCallback callback) {
        ClientCallbackType type = callback.getMethod().getType();
        if (type == ClientCallbackType.CLIENT_SIDE_EVENT) {
            return false;
        }
        if (highestMessageId > callback.getMessageId() && type.mustIgnoreOnOutdated()) {
            logger.fine("Dropped outdated " + callback.getMethod() + " (" + callback.getMessageId() + " < " + highestMessageId + ")");
            return true;
        }
        if (!type.canComeInAnyOrder() && callback.getMessageId() > highestMessageId) {
            highestMessageId = callback.getMessageId();
        }
        return false;
    }

    private void send(ClientCallback callback) {
        JsonObject message = toJson(callback);
        String json = JsonCodec.GSON.toJson(message);
        UUID gameId = callback.getObjectId();
        ClientCallbackMethod method = callback.getMethod();
        if (gameId != null) {
            if (PROMPTS.contains(method)) {
                pendingPrompts.put(gameId, json);
            } else if (method == ClientCallbackMethod.START_GAME) {
                gameStarts.put(gameId, json);
            } else if (method == ClientCallbackMethod.GAME_OVER) {
                pendingPrompts.remove(gameId);
                gameStarts.remove(gameId);
                gameStates.remove(gameId);
            }
            String state = asGameInit(message);
            if (state != null && gameStarts.containsKey(gameId)) {
                gameStates.put(gameId, state);
            }
        }
        RpcLink current = link;
        if (current != null) {
            current.send(json);
        }
    }

    /**
     * The game's state in a message, as a GAME_INIT: whole states (GAME_INIT, GAME_UPDATE) and the state inside an
     * update with a message or a question. Null when the message carries none.
     */
    static String asGameInit(JsonObject message) {
        String method = message.has("method") ? message.get("method").getAsString() : "";
        JsonObject data = message.has("data") && message.get("data").isJsonObject() ? message.getAsJsonObject("data") : null;
        if (data == null) {
            return null;
        }
        JsonObject view;
        if (method.equals("GAME_INIT") || method.equals("GAME_UPDATE")) {
            view = data;
        } else if (data.has("gameView") && data.get("gameView").isJsonObject()) {
            view = data.getAsJsonObject("gameView");
        } else {
            return null;
        }
        JsonObject init = new JsonObject();
        init.addProperty("method", "GAME_INIT");
        init.add("objectId", message.get("objectId"));
        init.add("messageId", message.get("messageId"));
        init.add("data", view);
        return init.toString();
    }

    /**
     * Sends a connection that took the session over what it needs to show the running games: each game's start, its
     * latest state and its open question. Runs after the callbacks already queued, so nothing older follows it.
     */
    void replayGames(RpcLink to) {
        callbackExecutor.execute(() -> {
            if (link != to) {
                return;
            }
            gameStarts.forEach((gameId, start) -> {
                to.send(start);
                String state = gameStates.get(gameId);
                if (state != null) {
                    to.send(state);
                }
                String prompt = pendingPrompts.get(gameId);
                if (prompt != null) {
                    to.send(prompt);
                }
            });
        });
    }

    /** The web client's message for a callback, with the pre-game prompt markers and the slim end of game summary. */
    static JsonObject toJson(ClientCallback callback) {
        JsonObject json = JsonCodec.GSON.toJsonTree(callback).getAsJsonObject();
        ClientCallbackMethod method = callback.getMethod();
        if (method == ClientCallbackMethod.GAME_ASK || method == ClientCallbackMethod.GAME_TARGET) {
            PromptMarkers.annotate(json);
        } else if (method == ClientCallbackMethod.END_GAME_INFO) {
            EndGameInfo.slim(json);
        }
        return json;
    }
}
