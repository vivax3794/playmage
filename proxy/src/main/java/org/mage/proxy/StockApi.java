package org.mage.proxy;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonPrimitive;
import mage.cards.decks.DeckCardLists;
import mage.constants.ManaType;
import mage.constants.PlayerAction;
import mage.interfaces.MageClient;
import mage.interfaces.ServerState;
import mage.interfaces.callback.ClientCallback;
import mage.players.PlayerType;
import mage.players.net.UserData;
import mage.remote.Connection;
import mage.remote.SessionImpl;
import mage.utils.MageVersion;
import mage.view.TableView;

import java.lang.reflect.Field;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import static org.mage.proxy.RpcMethod.named;

/**
 * The web client's calls that map onto the XMage server's own ({@link SessionImpl}), plus the few the proxy answers
 * itself: capabilities, the restore token, a game's open question again, and what it knows of the server.
 */
final class StockApi {

    /** Who the proxy logs players in as, for the server's multi-account checks. */
    static final String USER_ID = "playmage-proxy";
    static final String DEFAULT_FLAG = "world.png";
    static final int DEFAULT_AVATAR = 51;

    @FunctionalInterface
    private interface ServerCall {
        boolean run(SessionImpl server) throws Exception;
    }

    @FunctionalInterface
    private interface ServerQuery<T> {
        T run(SessionImpl server) throws Exception;
    }

    @FunctionalInterface
    private interface AuthCall {
        boolean run(SessionImpl server, Connection connection);
    }

    private final Config config;
    private final StockSessions sessions;

    StockApi(Config config, StockSessions sessions) {
        this.config = config;
        this.sessions = sessions;
    }

    RpcRegistry registry() {
        RpcRegistry registry = new RpcRegistry();
        registry.registerAll(sessionMethods());
        registry.registerAll(lobbyMethods());
        registry.registerAll(gameMethods());
        registry.registerAll(eventMethods());
        return registry;
    }

    // ============================ session ============================

    private List<RpcMethod> sessionMethods() {
        return Arrays.asList(
                named("ping").publicAccess().params("sessionId?", "pingInfo?").handler(call -> true),
                // no optional protocol features: game states always go out whole
                named("setCapabilities").publicAccess().params("capabilities").handler(call -> Collections.emptyList()),
                named("serverInfo").publicAccess().handler(call -> serverInfo()),
                named("connectUser").publicAccess()
                        .params("userName", "password", "sessionId", "restoreSessionId?", "clientVersion?", "userIdStr?",
                                "rememberToken?", "idTokenRef?")
                        .handler(call -> connectUser(call.link(), call.string(0), call.string(1), call.optString(3, ""))),
                named("sessionUserName").params("sessionId").handler(call -> call.session().getUserName()),
                named("sessionGetRestoreToken").params("sessionId").handler(call -> call.session().restoreToken()),
                named("disconnectSession").params("sessionId", "keepGames?").handler(call -> {
                    StockSession session = call.session();
                    session.logout(call.optBool(1, false));
                    call.link().detachSession(session);
                    return true;
                }),
                named("connectSetUserData").params("userName", "sessionId", "userData", "clientVersion?", "userIdStr?")
                        .handler(call -> {
                            StockSession session = call.session();
                            UserData userData = userData(session.getConnection().getUserData(), call.jsonObject(2));
                            return done(session, server -> server.updatePreferencesForServer(userData));
                        }),
                named("sendFeedback").params("sessionId", "userName", "title", "type", "message", "email?")
                        .handler(call -> done(call.session(), server -> server.sendFeedback(
                                call.string(2), call.string(3), call.string(4), call.optString(5, "")))),
                named("authRegister").publicAccess()
                        .params("sessionId", "userName", "password", "email", "inviteCode?", "turnstileToken?")
                        .handler(call -> {
                            Connection connection = connection(call.string(1), call.string(2));
                            connection.setEmail(call.string(3));
                            return authCall(connection, SessionImpl::sendAuthRegister);
                        }),
                named("authSendTokenToEmail").publicAccess().params("sessionId", "email").handler(call -> {
                    Connection connection = connection("", "");
                    connection.setEmail(call.string(1));
                    return authCall(connection, SessionImpl::sendAuthSendTokenToEmail);
                }),
                named("authResetPassword").publicAccess().params("sessionId", "email", "authToken", "password")
                        .handler(call -> {
                            Connection connection = connection("", call.string(3));
                            connection.setEmail(call.string(1));
                            connection.setAuthToken(call.string(2));
                            return authCall(connection, SessionImpl::sendAuthResetPassword);
                        }),
                named("serverGetMainRoomId").handler(call -> query(call.session(), SessionImpl::getMainRoomId)),
                named("serverGetPromotionMessages").params("sessionId?")
                        .handler(call -> query(call.session(), SessionImpl::getServerMessages)),
                named("getServerState").handler(call -> serverState(call.session().server())),
                named("getGameTypes").handler(call -> query(call.session(), SessionImpl::getGameTypes)),
                named("getTournamentGameTypes").handler(call -> query(call.session(), SessionImpl::getTournamentGameTypes)),
                named("getTournamentTypes").handler(call -> query(call.session(), SessionImpl::getTournamentTypes)),
                named("getPlayerTypes").handler(call -> {
                    List<String> names = new ArrayList<>();
                    for (PlayerType type : query(call.session(), SessionImpl::getPlayerTypes)) {
                        names.add(type.name());
                    }
                    return names;
                }),
                named("getDeckTypes").handler(call -> query(call.session(), SessionImpl::getDeckTypes)),
                named("getDraftCubes").handler(call -> query(call.session(), SessionImpl::getDraftCubes)),
                named("getExpansionSets").publicAccess().handler(call -> CardSearch.expansionSets()),
                named("getBasicLandSets").publicAccess().handler(call -> CardSearch.basicLandSets()),
                named("searchCards").publicAccess().params("criteria", "filters?")
                        .handler(call -> CardSearch.search(call.jsonObject(0), call.has(1) ? call.jsonObject(1) : null)),
                named("lookupCards").publicAccess().params("cards").handler(call -> CardSearch.lookup(call.jsonArray(0))),
                named("deckValidate").publicAccess().params("deckType", "deck")
                        .handler(call -> DeckFormats.validate(call.string(0), deck(call, 1)))
        );
    }

    /**
     * Logs the connection in. A restore token of a session the proxy still holds takes that session over (a reload or
     * a dropped connection coming back) without a new login; otherwise the token goes to the server as the restore id
     * of the player's lost session.
     */
    private boolean connectUser(RpcLink link, String userName, String password, String restoreToken) throws RpcException {
        StockSession held = sessions.findByToken(restoreToken);
        if (held != null && held.isConnected() && userName.equalsIgnoreCase(held.getUserName())) {
            link.bind(held);
            // queued behind this call, so the client has its login reply before its games
            link.submit(() -> held.replayGames(link));
            return true;
        }
        StockSession session = sessions.create();
        List<StockSession> others = sessions.othersOf(userName, session);
        others.forEach(StockSession::markSuperseded);
        long started = System.currentTimeMillis();
        if (!session.login(connection(userName, password), restoreToken)) {
            others.forEach(StockSession::clearSuperseded);
            String detail = session.failureDetail(started, StockSession.LOGIN_FAILURE_DETAIL_WAIT_MS);
            session.abandon();
            if (detail != null) {
                throw RpcException.serverError(detail);
            }
            return false;
        }
        link.bind(session);
        return true;
    }

    private Connection connection(String userName, String password) {
        Connection connection = new Connection();
        connection.setHost(config.getServerHost());
        connection.setPort(config.getServerPort());
        connection.setUsername(userName);
        connection.setPassword(password);
        connection.setUserIdStr(USER_ID);
        connection.setProxyType(Connection.ProxyType.NONE);
        UserData userData = UserData.getDefaultUserDataView();
        userData.setFlagName(DEFAULT_FLAG);
        userData.setAvatarId(DEFAULT_AVATAR);
        // as the desktop client: without it the server turns down every request to see the player's hand
        userData.setAllowRequestShowHandCards(true);
        connection.setUserData(userData);
        return connection;
    }

    /** The client's preferences over the ones the session has: fields it leaves out keep their value. */
    static UserData userData(UserData current, JsonObject given) {
        JsonObject merged = JsonCodec.GSON.toJsonTree(current == null ? UserData.getDefaultUserDataView() : current)
                .getAsJsonObject();
        for (Map.Entry<String, JsonElement> entry : given.entrySet()) {
            if (!entry.getValue().isJsonNull()) {
                merged.add(entry.getKey(), entry.getValue());
            }
        }
        return JsonCodec.GSON.fromJson(merged, UserData.class);
    }

    /** Registration and password reset run on a connection of their own, before any login. */
    private Object authCall(Connection connection, AuthCall call) throws RpcException {
        ServerMessageMailbox messages = new ServerMessageMailbox();
        SessionImpl server = new SessionImpl(new AuthClient(messages));
        long started = System.currentTimeMillis();
        if (call.run(server, connection)) {
            return true;
        }
        String detail = messages.await(started, StockSession.FAILURE_DETAIL_WAIT_MS);
        if (detail == null) {
            detail = ServerMessageMailbox.stripServerErrorPrefix(server.getLastError());
        }
        throw RpcException.serverError(detail == null || detail.isEmpty() ? "The server refused it" : detail);
    }

    private JsonObject serverInfo() {
        JsonObject info = new JsonObject();
        info.addProperty("serverName", config.getServerHost());
        info.addProperty("version", new MageVersion(StockApi.class).toString());
        return info;
    }

    /** The server state the session got at login (SessionImpl keeps it to itself). */
    static ServerState serverState(SessionImpl server) throws RpcException {
        try {
            Field field = SessionImpl.class.getDeclaredField("serverState");
            field.setAccessible(true);
            ServerState state = (ServerState) field.get(server);
            if (state == null) {
                throw RpcException.serverError("The server hasn't sent its state yet");
            }
            return state;
        } catch (ReflectiveOperationException e) {
            throw new RpcException(RpcException.INTERNAL_ERROR, "Can't read the server state: " + e);
        }
    }

    // ============================ lobby and chat ============================

    private List<RpcMethod> lobbyMethods() {
        return Arrays.asList(
                named("roomGetAllTables").params("roomId").handler(call -> query(call.session(), s -> s.getTables(call.uuid(0)))),
                named("roomGetTableById").params("roomId", "tableId")
                        .handler(call -> query(call.session(), s -> s.getTable(call.uuid(0), call.uuid(1)).orElse(null))),
                named("roomGetFinishedMatches").params("roomId")
                        .handler(call -> query(call.session(), s -> s.getFinishedMatches(call.uuid(0)))),
                named("roomGetUsers").params("roomId").handler(call -> query(call.session(), s -> s.getRoomUsers(call.uuid(0)))),
                named("roomCreateTable").params("sessionId", "roomId", "options").handler(call -> {
                    StockSession session = call.session();
                    UUID roomId = call.uuid(1);
                    mage.game.match.MatchOptions options = OptionsMapper.toMatchOptions(call.jsonObject(2));
                    return created(session, server -> server.createTable(roomId, options));
                }),
                named("roomCreateTournament").params("sessionId", "roomId", "options").handler(call -> {
                    StockSession session = call.session();
                    UUID roomId = call.uuid(1);
                    mage.game.tournament.TournamentOptions options = OptionsMapper.toTournamentOptions(call.jsonObject(2));
                    return created(session, server -> server.createTournamentTable(roomId, options));
                }),
                named("roomJoinTable")
                        .params("sessionId", "roomId", "tableId", "name", "playerType", "skill", "deck", "password?")
                        .handler(call -> {
                            DeckCardLists deck = deck(call, 6);
                            PlayerType type = OptionsMapper.toPlayerType(call.string(4));
                            checkSeat(call.session(), call.uuid(1), call.uuid(2), call.string(3), deck);
                            return done(call.session(), s -> s.joinTable(call.uuid(1), call.uuid(2), call.string(3), type,
                                    call.integer(5), deck, call.optString(7, "")));
                        }),
                named("roomJoinTournament")
                        .params("sessionId", "roomId", "tableId", "name", "playerType", "skill", "deck", "password?")
                        .handler(call -> {
                            DeckCardLists deck = call.has(6) ? deck(call, 6) : null;
                            PlayerType type = OptionsMapper.toPlayerType(call.string(4));
                            if (deck != null) {
                                checkSeat(call.session(), call.uuid(1), call.uuid(2), call.string(3), deck);
                            }
                            return done(call.session(), s -> s.joinTournamentTable(call.uuid(1), call.uuid(2), call.string(3),
                                    type, call.integer(5), deck, call.optString(7, "")));
                        }),
                named("roomLeaveTableOrTournament").params("sessionId", "roomId", "tableId")
                        .handler(call -> done(call.session(), s -> s.leaveTable(call.uuid(1), call.uuid(2)))),
                named("roomWatchTable").params("sessionId", "roomId", "tableId")
                        .handler(call -> done(call.session(), s -> s.watchTable(call.uuid(1), call.uuid(2)))),
                named("roomWatchTournament").params("sessionId", "tableId")
                        .handler(call -> done(call.session(), s -> s.watchTournamentTable(call.uuid(1)))),
                named("matchStart").params("sessionId", "roomId", "tableId")
                        .handler(call -> done(call.session(), s -> s.startMatch(call.uuid(1), call.uuid(2)))),
                named("tableRemove").params("sessionId", "roomId", "tableId")
                        .handler(call -> done(call.session(), s -> s.removeTable(call.uuid(1), call.uuid(2)))),
                named("tableSwapSeats").params("sessionId", "roomId", "tableId", "seatNum1", "seatNum2")
                        .handler(call -> done(call.session(), s -> s.swapSeats(call.uuid(1), call.uuid(2),
                                call.integer(3), call.integer(4)))),
                named("tableIsOwner").params("sessionId", "roomId", "tableId")
                        .handler(call -> call.session().server().isTableOwner(call.uuid(1), call.uuid(2))),
                named("deckSubmit").params("sessionId", "tableId", "deck").handler(call -> {
                    DeckCardLists deck = deck(call, 2);
                    checkSubmitted(call.session(), call.uuid(1), deck);
                    return done(call.session(), s -> s.submitDeck(call.uuid(1), deck));
                }),
                named("deckSave").params("sessionId", "tableId", "deck").handler(call -> {
                    DeckCardLists deck = deck(call, 2);
                    return done(call.session(), s -> s.updateDeck(call.uuid(1), deck));
                }),
                named("chatJoin").params("chatId", "sessionId", "userName?")
                        .handler(call -> done(call.session(), s -> s.joinChat(call.uuid(0)))),
                named("chatLeave").params("chatId", "sessionId")
                        .handler(call -> done(call.session(), s -> s.leaveChat(call.uuid(0)))),
                named("chatSendMessage").params("chatId", "userName", "message")
                        .handler(call -> done(call.session(), s -> s.sendChatMessage(call.uuid(0), call.string(2)))),
                named("chatFindByGame").params("gameId")
                        .handler(call -> query(call.session(), s -> s.getGameChatId(call.uuid(0)).orElse(null))),
                named("chatFindByRoom").params("roomId")
                        .handler(call -> query(call.session(), s -> s.getRoomChatId(call.uuid(0)).orElse(null))),
                named("chatFindByTable").params("tableId")
                        .handler(call -> query(call.session(), s -> s.getTableChatId(call.uuid(0)).orElse(null))),
                named("chatFindByTournament").params("tournamentId")
                        .handler(call -> query(call.session(), s -> s.getTournamentChatId(call.uuid(0)).orElse(null)))
        );
    }

    // ============================ games ============================

    private List<RpcMethod> gameMethods() {
        return Arrays.asList(
                named("gameJoin").params("gameId", "sessionId").handler(call -> done(call.session(), s -> s.joinGame(call.uuid(0)))),
                named("matchQuit").params("gameId", "sessionId").handler(call -> done(call.session(), s -> s.quitMatch(call.uuid(0)))),
                named("gameWatchStart").params("gameId", "sessionId")
                        .handler(call -> done(call.session(), s -> s.watchGame(call.uuid(0)))),
                named("gameWatchStop").params("gameId", "sessionId")
                        .handler(call -> done(call.session(), s -> s.stopWatching(call.uuid(0)))),
                named("replayStop").params("gameId", "sessionId").handler(call -> done(call.session(), s -> s.stopReplay(call.uuid(0)))),
                named("gameResync").params("gameId", "sessionId").handler(call -> call.session().resendPrompt(call.uuid(0))),
                // a test-mode server answers with a question: which group of its config/init.txt to run
                named("cheatShow").params("gameId", "sessionId", "playerId")
                        .handler(call -> done(call.session(), s -> s.cheatShow(call.uuid(0), call.uuid(2)))),
                // game states always go out whole, so there is never a patch to recover from
                named("gameStateResync").params("gameId", "sessionId").handler(call -> false),
                named("sendPlayerUUID").params("gameId", "sessionId", "data?").handler(call -> {
                    UUID data = call.optUuid(2);
                    return answer(call, s -> s.sendPlayerUUID(call.uuid(0), data));
                }),
                named("sendPlayerString").params("gameId", "sessionId", "data")
                        .handler(call -> answer(call, s -> s.sendPlayerString(call.uuid(0), call.string(2)))),
                named("sendPlayerBoolean").params("gameId", "sessionId", "data")
                        .handler(call -> answer(call, s -> s.sendPlayerBoolean(call.uuid(0), call.bool(2)))),
                named("sendPlayerInteger").params("gameId", "sessionId", "data")
                        .handler(call -> answer(call, s -> s.sendPlayerInteger(call.uuid(0), call.integer(2)))),
                named("sendPlayerManaType").params("gameId", "playerId", "sessionId", "manaType").handler(call -> {
                    ManaType manaType = enumValue(ManaType.class, call.string(3), "mana type");
                    return answer(call, s -> s.sendPlayerManaType(call.uuid(0), call.uuid(1), manaType));
                }),
                named("sendPlayerAction").params("action", "gameId", "sessionId", "data?").handler(call -> {
                    PlayerAction action = enumValue(PlayerAction.class, call.string(0), "player action");
                    Object data = call.has(3) ? actionData(call.raw(3)) : null;
                    StockSession session = call.session();
                    if (action == PlayerAction.UNDO || action == PlayerAction.CONCEDE || action.name().startsWith("PASS_PRIORITY_")) {
                        // these answer (or replace) the open question
                        session.promptAnswered(call.uuid(1));
                    }
                    return done(session, s -> s.sendPlayerAction(action, call.uuid(1), data));
                })
        );
    }

    /** An answer to the game's open question. */
    private static boolean answer(RpcCall call, ServerCall send) throws Exception {
        StockSession session = call.session();
        session.promptAnswered(call.uuid(0));
        return done(session, send);
    }

    static Object actionData(JsonElement data) throws RpcException {
        if (!data.isJsonPrimitive()) {
            throw RpcException.invalidParams("Player action data must be a string, number or boolean");
        }
        JsonPrimitive primitive = data.getAsJsonPrimitive();
        if (primitive.isBoolean()) {
            return primitive.getAsBoolean();
        }
        if (primitive.isNumber()) {
            return primitive.getAsInt();
        }
        String text = primitive.getAsString();
        try {
            return UUID.fromString(text);
        } catch (IllegalArgumentException e) {
            return text;
        }
    }

    // ============================ tournaments and drafts ============================

    private List<RpcMethod> eventMethods() {
        return Arrays.asList(
                named("tournamentFindById").params("tournamentId")
                        .handler(call -> query(call.session(), s -> s.getTournament(call.uuid(0)))),
                named("tournamentJoin").params("tournamentId", "sessionId")
                        .handler(call -> done(call.session(), s -> s.joinTournament(call.uuid(0)))),
                named("tournamentQuit").params("tournamentId", "sessionId")
                        .handler(call -> done(call.session(), s -> s.quitTournament(call.uuid(0)))),
                named("tournamentStart").params("sessionId", "roomId", "tableId")
                        .handler(call -> done(call.session(), s -> s.startTournament(call.uuid(1), call.uuid(2)))),
                named("draftJoin").params("draftId", "sessionId").handler(call -> done(call.session(), s -> s.joinDraft(call.uuid(0)))),
                named("draftQuit").params("draftId", "sessionId").handler(call -> done(call.session(), s -> s.quitDraft(call.uuid(0)))),
                named("draftSetBoosterLoaded").params("draftId", "sessionId")
                        .handler(call -> done(call.session(), s -> s.setBoosterLoaded(call.uuid(0)))),
                named("sendDraftCardPick").params("draftId", "sessionId", "cardId", "hiddenCards?").handler(call -> {
                    Set<UUID> hidden = new HashSet<>();
                    if (call.has(3)) {
                        for (JsonElement id : call.jsonArray(3)) {
                            hidden.add(UUID.fromString(id.getAsString()));
                        }
                    }
                    return query(call.session(), s -> s.sendCardPick(call.uuid(0), call.uuid(2), hidden));
                }),
                named("sendDraftCardMark").params("draftId", "sessionId", "cardId?").handler(call -> {
                    query(call.session(), s -> s.sendCardMark(call.uuid(0), call.optUuid(2)));
                    return true;
                })
        );
    }

    // ============================ helpers ============================

    /**
     * Runs a server call that answers true or false. A false that comes with the server's reason (a message it sends
     * on its own, a moment later) becomes an error with that reason.
     */
    private static boolean done(StockSession session, ServerCall call) throws Exception {
        long started = System.currentTimeMillis();
        if (call.run(session.server())) {
            return true;
        }
        String detail = session.failureDetail(started, StockSession.FAILURE_DETAIL_WAIT_MS);
        if (detail != null) {
            throw RpcException.serverError(detail);
        }
        return false;
    }

    /** Runs a server call that creates something; null from the server is a refusal. */
    private static <T> T created(StockSession session, ServerQuery<T> call) throws Exception {
        long started = System.currentTimeMillis();
        T result = call.run(session.server());
        if (result != null) {
            return result;
        }
        String detail = session.failureDetail(started, StockSession.FAILURE_DETAIL_WAIT_MS);
        throw RpcException.serverError(detail == null ? "The server refused it" : detail);
    }

    private static <T> T query(StockSession session, ServerQuery<T> call) throws Exception {
        return call.run(session.server());
    }

    /*
     * Stock checks decks against the table's format only outside test mode (TableController: `!Main.isTestMode() &&
     * !validate(deck)`), so a test server seats any deck. The proxy checks every seat and submitted deck itself, with
     * stock's validators and wording. A table whose format it can't tell (not listed in the room, or a deck type the
     * proxy hasn't registered) is left to the server.
     */

    /** Refuses a seat whose deck the table's format doesn't allow; like stock, the owner's refusal removes the table. */
    private static void checkSeat(StockSession session, UUID roomId, UUID tableId, String playerName, DeckCardLists deck)
            throws Exception {
        TableView table = session.server().getTable(roomId, tableId).orElse(null);
        if (table == null || (table.isTournament() && table.isLimited())) {
            return;
        }
        String deckType = DeckFormats.tableDeckType(table.getDeckType());
        String refusal = deckType == null ? null : DeckFormats.joinRefusal(deckType, playerName, deck);
        if (refusal == null) {
            return;
        }
        if (session.server().isTableOwner(roomId, tableId)) {
            session.server().removeTable(roomId, tableId);
        }
        throw RpcException.serverError(refusal);
    }

    /** Refuses a deck submitted between games or for a limited event when the table's format doesn't allow it. */
    private static void checkSubmitted(StockSession session, UUID tableId, DeckCardLists deck) throws Exception {
        UUID roomId = session.server().getMainRoomId();
        TableView table = roomId == null ? null : session.server().getTable(roomId, tableId).orElse(null);
        String deckType = table == null ? null : DeckFormats.tableDeckType(table.getDeckType());
        String refusal = deckType == null ? null : DeckFormats.submitRefusal(deckType, deck);
        if (refusal != null) {
            throw RpcException.serverError(refusal);
        }
    }

    /**
     * The client's deck with a printing for every card: the client may name cards only, and the server finds cards
     * by set and number alone.
     */
    private static DeckCardLists deck(RpcCall call, int index) throws RpcException {
        try {
            return DeckJson.parse(call.jsonObject(index));
        } catch (RuntimeException e) {
            throw RpcException.invalidParams("The deck is malformed: " + e.getMessage());
        }
    }

    private static <E extends Enum<E>> E enumValue(Class<E> type, String value, String what) throws RpcException {
        try {
            return Enum.valueOf(type, value);
        } catch (IllegalArgumentException e) {
            throw RpcException.invalidParams("Unknown " + what + ": " + value);
        }
    }

    /** Collects what the server says on a connection that logs nobody in (registration, password reset). */
    private static final class AuthClient implements MageClient {
        private final ServerMessageMailbox messages;
        private final MageVersion version = new MageVersion(AuthClient.class);

        AuthClient(ServerMessageMailbox messages) {
            this.messages = messages;
        }

        @Override
        public MageVersion getVersion() {
            return version;
        }

        @Override
        public void connected(String message) {
        }

        @Override
        public void disconnected(boolean askToReconnect, boolean keepMySessionActive) {
        }

        @Override
        public void showMessage(String message) {
            messages.capture(message);
        }

        @Override
        public void showError(String message) {
            messages.capture(message);
        }

        @Override
        public void onNewConnection() {
        }

        @Override
        public void onCallback(ClientCallback callback) {
        }
    }
}
