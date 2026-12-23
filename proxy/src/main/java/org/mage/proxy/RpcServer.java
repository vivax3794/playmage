package org.mage.proxy;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import mage.MageException;
import org.java_websocket.WebSocket;
import org.java_websocket.drafts.Draft;
import org.java_websocket.drafts.Draft_6455;
import org.java_websocket.extensions.permessage_deflate.PerMessageDeflateExtension;
import org.java_websocket.framing.CloseFrame;
import org.java_websocket.handshake.ClientHandshake;
import org.java_websocket.protocols.Protocol;
import org.java_websocket.server.WebSocketServer;

import java.net.InetSocketAddress;
import java.net.URI;
import java.util.Collections;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.RejectedExecutionException;
import java.util.logging.Level;
import java.util.logging.Logger;

/**
 * The web client's endpoint: JSON-RPC 2.0 over WebSocket.
 * <p>
 * Requests are {@code {"jsonrpc": "2.0", "id": 1, "method": "roomGetAllTables", "params": [...]}} with positional
 * params; responses {@code {"jsonrpc": "2.0", "id": 1, "result": ...}} or
 * {@code {..., "error": {"code": -32602, "message": "...", "data": {"reason": ...}}}}. A request without an id is a
 * notification and gets no response. Server callbacks are pushed by {@link StockSession}.
 */
final class RpcServer extends WebSocketServer {

    private static final Logger logger = Logger.getLogger(RpcServer.class.getName());

    /** Another login as the same player took the session over; the client must not log back in by itself. */
    static final int CLOSE_SIGNED_IN_ELSEWHERE = 4001;
    /** The session lost its link to the XMage server; the client logs in again with its restore token. */
    static final int CLOSE_SERVER_LINK_LOST = CloseFrame.SERVICE_RESTART;

    private final Config config;
    private final RpcRegistry registry;

    RpcServer(Config config, RpcRegistry registry) {
        super(new InetSocketAddress(config.getBindAddress(), config.getWsPort()), drafts(config.getMaxMessageBytes()));
        this.config = config;
        this.registry = registry;
        setReuseAddr(true);
    }

    static List<Draft> drafts(int maxMessageBytes) {
        // the empty protocol accepts clients that ask for no subprotocol, as browsers do by default
        return Collections.<Draft>singletonList(new Draft_6455(
                Collections.singletonList(new PerMessageDeflateExtension()),
                Collections.singletonList(new Protocol("")),
                maxMessageBytes));
    }

    /**
     * Connections without an Origin (scripts, tests) and from localhost pages are allowed; with
     * {@code --allowedOrigins} only those exact origins are.
     */
    static boolean originAllowed(String origin, Set<String> allowed) {
        if (origin == null || origin.isEmpty()) {
            return true;
        }
        if (!allowed.isEmpty()) {
            return allowed.contains(origin);
        }
        try {
            String host = new URI(origin).getHost();
            if (host == null) {
                return false;
            }
            String h = host.toLowerCase(Locale.ROOT);
            return h.equals("localhost") || h.equals("127.0.0.1") || h.equals("[::1]") || h.equals("::1");
        } catch (Exception e) {
            return false;
        }
    }

    @Override
    public void onOpen(WebSocket socket, ClientHandshake handshake) {
        String origin = handshake.getFieldValue("Origin");
        if (!originAllowed(origin, config.getAllowedOrigins())) {
            logger.warning("Refused a connection from origin " + origin);
            socket.close(CloseFrame.POLICY_VALIDATION, "Origin not allowed");
            return;
        }
        socket.setAttachment(new RpcLink(socket));
    }

    @Override
    public void onClose(WebSocket socket, int code, String reason, boolean remote) {
        RpcLink link = socket.getAttachment();
        if (link != null) {
            link.closed();
        }
    }

    @Override
    public void onMessage(WebSocket socket, String message) {
        RpcLink link = socket.getAttachment();
        if (link == null) {
            return;
        }
        JsonObject request;
        try {
            request = JsonParser.parseString(message).getAsJsonObject();
        } catch (RuntimeException e) {
            link.send(error(null, new RpcException(RpcException.PARSE_ERROR, "Request is not a JSON object")));
            return;
        }
        JsonElement id = request.get("id");
        JsonElement method = request.get("method");
        if (method == null || !method.isJsonPrimitive()) {
            link.send(error(id, new RpcException(RpcException.INVALID_REQUEST, "Request has no method")));
            return;
        }
        JsonElement params = request.get("params");
        if (params != null && !params.isJsonNull() && !params.isJsonArray()) {
            link.send(error(id, new RpcException(RpcException.INVALID_REQUEST, "params must be an array")));
            return;
        }
        JsonArray paramList = params == null || params.isJsonNull() ? new JsonArray() : params.getAsJsonArray();
        String name = method.getAsString();
        try {
            link.submit(() -> execute(link, id, name, paramList));
        } catch (RejectedExecutionException e) {
            link.send(error(id, new RpcException(RpcException.SERVER_BUSY, "The connection is closing")));
        }
    }

    private void execute(RpcLink link, JsonElement id, String method, JsonArray params) {
        String response;
        try {
            Object result = registry.dispatch(method, params, link);
            if (id == null || id.isJsonNull()) {
                return;
            }
            JsonObject json = new JsonObject();
            json.addProperty("jsonrpc", "2.0");
            json.add("id", id);
            json.add("result", JsonCodec.GSON.toJsonTree(result));
            response = json.toString();
        } catch (RpcException e) {
            response = error(id, e);
        } catch (MageException e) {
            // never log the params: they can hold passwords
            logger.warning("RPC " + method + " failed: " + e.getMessage());
            response = error(id, RpcException.serverError(message(e)));
        } catch (Throwable e) {
            logger.log(Level.SEVERE, "RPC " + method + " failed", e);
            response = error(id, new RpcException(RpcException.INTERNAL_ERROR, message(e)));
        }
        if (id != null && !id.isJsonNull()) {
            link.send(response);
        }
    }

    private static String message(Throwable e) {
        String message = e.getMessage();
        return message == null || message.isEmpty() ? e.getClass().getSimpleName() : message;
    }

    static String error(JsonElement id, RpcException error) {
        JsonObject body = new JsonObject();
        body.addProperty("code", error.getCode());
        body.addProperty("message", error.getMessage());
        if (error.getReason() != null) {
            JsonObject data = new JsonObject();
            data.addProperty("reason", error.getReason());
            body.add("data", data);
        }
        JsonObject json = new JsonObject();
        json.addProperty("jsonrpc", "2.0");
        json.add("id", id);
        json.add("error", body);
        // toString keeps "id": null, which the codec's Gson would leave out
        return json.toString();
    }

    @Override
    public void onError(WebSocket socket, Exception e) {
        logger.log(Level.WARNING, "WebSocket error" + (socket == null ? "" : " on " + socket.getRemoteSocketAddress()), e);
    }

    @Override
    public void onStart() {
        logger.info("Web clients connect to ws://" + config.getBindAddress() + ":" + getPort() + "/");
    }
}
