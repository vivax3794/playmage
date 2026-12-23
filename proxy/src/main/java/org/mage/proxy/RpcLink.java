package org.mage.proxy;

import org.java_websocket.WebSocket;
import org.java_websocket.exceptions.WebsocketNotConnectedException;

import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.RejectedExecutionException;

/**
 * One web client connection: its requests run one after the other, in the order they came, and it talks to at most
 * one {@link StockSession}.
 */
final class RpcLink {

    private final WebSocket socket;
    private final ExecutorService requests = Executors.newSingleThreadExecutor(StockSessions.daemon("rpc-requests"));
    private volatile StockSession session;
    /** The session this connection lost to another login of the same player, to tell the client why. */
    private volatile boolean signedInElsewhere = false;

    RpcLink(WebSocket socket) {
        this.socket = socket;
    }

    void submit(Runnable request) throws RejectedExecutionException {
        requests.execute(request);
    }

    StockSession session() {
        return session;
    }

    /** Talks to this session from now on; the one before is left waiting for its own connection. */
    void bind(StockSession next) {
        StockSession previous = session;
        session = next;
        signedInElsewhere = false;
        if (previous != null && previous != next) {
            previous.detach(this);
        }
        next.attach(this);
    }

    /** The session ended or moved to another connection. */
    void detachSession(StockSession ended) {
        if (session == ended) {
            session = null;
            signedInElsewhere = ended.isSuperseded() || !ended.isEnded();
        }
    }

    StockSession requireSession(String method) throws RpcException {
        StockSession current = session;
        if (current != null && !current.isEnded()) {
            return current;
        }
        if (signedInElsewhere) {
            throw RpcException.notAuthorized("Not connected: you signed in somewhere else")
                    .withReason(RpcException.SIGNED_IN_ELSEWHERE);
        }
        throw RpcException.notAuthorized("Not connected: log in before calling " + method);
    }

    /**
     * Sends one message. Responses and server callbacks are sent from different threads, and the permessage-deflate
     * encoder keeps per-connection state that isn't thread safe, so sends on one connection take turns.
     */
    void send(String json) {
        synchronized (socket) {
            if (!socket.isOpen()) {
                return;
            }
            try {
                socket.send(json);
            } catch (WebsocketNotConnectedException ignored) {
                // closed meanwhile: the close handler cleans up
            }
        }
    }

    void close(int code, String reason) {
        socket.close(code, reason);
    }

    /** The socket closed: the session waits for a connection to take it back. */
    void closed() {
        StockSession current = session;
        session = null;
        if (current != null) {
            current.detach(this);
        }
        requests.shutdown();
    }
}
