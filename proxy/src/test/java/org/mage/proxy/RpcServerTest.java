package org.mage.proxy;

import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import mage.interfaces.callback.ClientCallback;
import mage.interfaces.callback.ClientCallbackMethod;
import mage.view.GameClientMessage;
import mage.view.TableClientMessage;
import org.java_websocket.WebSocket;
import org.java_websocket.client.WebSocketClient;
import org.java_websocket.handshake.ServerHandshake;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.net.URI;
import java.util.Collections;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * The web client's endpoint, over a real socket: the JSON-RPC envelope, its errors, and sessions moving between
 * connections. Nothing here reaches an XMage server.
 */
public class RpcServerTest {

    private StockSessions sessions;
    private RpcServer server;

    private static final class Client extends WebSocketClient {
        final BlockingQueue<JsonObject> messages = new LinkedBlockingQueue<>();
        final CompletableFuture<Integer> closed = new CompletableFuture<>();

        Client(URI uri, Map<String, String> headers) {
            super(uri, headers);
        }

        @Override
        public void onOpen(ServerHandshake handshake) {
        }

        @Override
        public void onMessage(String message) {
            messages.add(JsonParser.parseString(message).getAsJsonObject());
        }

        @Override
        public void onClose(int code, String reason, boolean remote) {
            closed.complete(code);
        }

        @Override
        public void onError(Exception ex) {
        }

        JsonObject next() throws InterruptedException {
            JsonObject message = messages.poll(5, TimeUnit.SECONDS);
            assertThat(message).as("a message from the proxy").isNotNull();
            return message;
        }

        JsonObject call(int id, String method, String params) throws InterruptedException {
            send("{\"jsonrpc\":\"2.0\",\"id\":" + id + ",\"method\":\"" + method + "\",\"params\":" + params + "}");
            return next();
        }
    }

    @BeforeEach
    void start() throws Exception {
        Config config = Config.parse(new String[]{"--wsPort", "0", "--graceSecs", "1", "--host", "127.0.0.1", "--port", "1"});
        sessions = new StockSessions(config);
        server = new RpcServer(config, new StockApi(config, sessions).registry());
        server.start();
        for (int i = 0; i < 100 && server.getPort() <= 0; i++) {
            Thread.sleep(20);
        }
    }

    @AfterEach
    void stop() throws Exception {
        server.stop(1000);
        sessions.shutdown();
    }

    private Client connect() throws Exception {
        return connect(Collections.emptyMap());
    }

    private Client connect(Map<String, String> headers) throws Exception {
        Client client = new Client(new URI("ws://127.0.0.1:" + server.getPort() + "/"), headers);
        assertThat(client.connectBlocking(5, TimeUnit.SECONDS)).isTrue();
        return client;
    }

    /** The server side of the newest connection. */
    private RpcLink lastLink() throws InterruptedException {
        for (int i = 0; i < 100; i++) {
            RpcLink newest = null;
            for (WebSocket socket : server.getConnections()) {
                RpcLink link = socket.getAttachment();
                if (link != null && link.session() == null) {
                    newest = link;
                }
            }
            if (newest != null) {
                return newest;
            }
            Thread.sleep(20);
        }
        throw new AssertionError("no connection");
    }

    @Test
    void answersWithTheRequestId() throws Exception {
        Client client = connect();
        JsonObject response = client.call(7, "ping", "[\"\",\"web-heartbeat\"]");
        assertThat(response.get("jsonrpc").getAsString()).isEqualTo("2.0");
        assertThat(response.get("id").getAsInt()).isEqualTo(7);
        assertThat(response.get("result").getAsBoolean()).isTrue();
    }

    @Test
    void notificationsGetNoAnswer() throws Exception {
        Client client = connect();
        client.send("{\"jsonrpc\":\"2.0\",\"method\":\"setCapabilities\",\"params\":[[\"stateDiffs\"]]}");
        JsonObject response = client.call(1, "ping", "[]");
        assertThat(response.get("id").getAsInt()).isEqualTo(1);
    }

    @Test
    void reportsErrorsInTheClientsCodes() throws Exception {
        Client client = connect();
        assertThat(client.call(1, "noSuchMethod", "[]").getAsJsonObject("error").get("code").getAsInt())
                .isEqualTo(RpcException.METHOD_NOT_FOUND);
        assertThat(client.call(2, "roomGetAllTables", "[]").getAsJsonObject("error").get("code").getAsInt())
                .isEqualTo(RpcException.INVALID_PARAMS);
        JsonObject notLoggedIn = client.call(3, "roomGetAllTables", "[\"" + UUID.randomUUID() + "\"]").getAsJsonObject("error");
        assertThat(notLoggedIn.get("code").getAsInt()).isEqualTo(RpcException.NOT_AUTHORIZED);
        assertThat(notLoggedIn.get("message").getAsString()).startsWith("Not connected");

        client.send("not json");
        JsonObject unreadable = client.next();
        assertThat(unreadable.get("id").isJsonNull()).isTrue();
        assertThat(unreadable.getAsJsonObject("error").get("code").getAsInt()).isEqualTo(RpcException.PARSE_ERROR);
    }

    @Test
    void refusesPagesFromOtherSites() throws Exception {
        Map<String, String> headers = new HashMap<>();
        headers.put("Origin", "https://example.com");
        Client foreign = new Client(new URI("ws://127.0.0.1:" + server.getPort() + "/"), headers);
        foreign.connectBlocking(5, TimeUnit.SECONDS);
        assertThat(foreign.closed.get(5, TimeUnit.SECONDS)).isEqualTo(1008);

        headers.put("Origin", "http://localhost:5173");
        assertThat(connect(headers).call(1, "ping", "[]").get("result").getAsBoolean()).isTrue();
    }

    @Test
    void sendsCallbacksAndTheOpenQuestionAgain() throws Exception {
        Client client = connect();
        StockSession session = sessions.create();
        lastLink().bind(session);

        UUID gameId = UUID.randomUUID();
        ClientCallback ask = new ClientCallback(ClientCallbackMethod.GAME_ASK, gameId,
                new GameClientMessage(null, new HashMap<>(), "Keep this hand?"));
        ask.setMessageId(1);
        session.onCallback(ask);

        JsonObject event = client.next();
        assertThat(event.get("method").getAsString()).isEqualTo("GAME_ASK");
        assertThat(event.get("objectId").getAsString()).isEqualTo(gameId.toString());
        assertThat(event.get("messageId").getAsInt()).isEqualTo(1);
        assertThat(event.getAsJsonObject("data").get("message").getAsString()).isEqualTo("Keep this hand?");

        // the question goes out again before the answer to the call
        assertThat(client.call(1, "gameResync", "[\"" + gameId + "\",\"\"]")).isEqualTo(event);
        assertThat(client.next().get("result").getAsBoolean()).isTrue();

        session.promptAnswered(gameId);
        assertThat(client.call(2, "gameResync", "[\"" + gameId + "\",\"\"]").get("result").getAsBoolean()).isFalse();
    }

    @Test
    void aSecondConnectionTakesTheSessionOver() throws Exception {
        Client first = connect();
        StockSession session = sessions.create();
        lastLink().bind(session);
        Client second = connect();
        lastLink().bind(session);

        assertThat(first.closed.get(5, TimeUnit.SECONDS)).isEqualTo(RpcServer.CLOSE_SIGNED_IN_ELSEWHERE);
        assertThat(second.call(1, "gameResync", "[\"" + UUID.randomUUID() + "\",\"\"]").get("result").getAsBoolean()).isFalse();
    }

    @Test
    void aConnectionThatTakesTheSessionOverGetsItsGamesBack() throws Exception {
        Client first = connect();
        StockSession session = sessions.create();
        lastLink().bind(session);
        UUID gameId = UUID.randomUUID();
        ClientCallback start = new ClientCallback(ClientCallbackMethod.START_GAME, gameId,
                new TableClientMessage().withGame(gameId).withTable(UUID.randomUUID(), null));
        start.setMessageId(1);
        session.onCallback(start);
        ClientCallback ask = new ClientCallback(ClientCallbackMethod.GAME_ASK, gameId,
                new GameClientMessage(null, new HashMap<>(), "Keep this hand?"));
        ask.setMessageId(2);
        session.onCallback(ask);
        JsonObject sentStart = first.next();
        JsonObject sentAsk = first.next();

        Client second = connect();
        RpcLink link = lastLink();
        link.bind(session);
        session.replayGames(link);

        assertThat(second.next()).isEqualTo(sentStart);
        assertThat(second.next()).isEqualTo(sentAsk);
    }

    @Test
    void afterLoggingOutTheConnectionAsksForALogin() throws Exception {
        Client client = connect();
        StockSession session = sessions.create();
        lastLink().bind(session);

        assertThat(client.call(1, "disconnectSession", "[\"\",false]").get("result").getAsBoolean()).isTrue();
        assertThat(session.isEnded()).isTrue();
        JsonObject error = client.call(2, "serverGetMainRoomId", "[]").getAsJsonObject("error");
        assertThat(error.get("message").getAsString()).startsWith("Not connected: log in");
        assertThat(error.has("data")).isFalse();
    }

    @Test
    void aSessionWithoutAConnectionEndsAfterTheGracePeriod() throws Exception {
        Client client = connect();
        StockSession session = sessions.create();
        lastLink().bind(session);
        client.closeBlocking();

        for (int i = 0; i < 100 && !session.isEnded(); i++) {
            Thread.sleep(50);
        }
        assertThat(session.isEnded()).isTrue();
        assertThat(sessions.size()).isZero();
    }
}
