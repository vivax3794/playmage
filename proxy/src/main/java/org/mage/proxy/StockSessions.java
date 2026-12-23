package org.mage.proxy;

import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ThreadFactory;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * The proxy's sessions on the XMage server, including the ones waiting for their connection to come back, and the
 * threads they share.
 */
final class StockSessions {

    private final Config config;
    private final Set<StockSession> sessions = ConcurrentHashMap.newKeySet();
    /** Short tasks only (sequencer gaps, scheduling): anything that talks to the server runs on {@link #blocking}. */
    private final ScheduledExecutorService timers = Executors.newScheduledThreadPool(2, daemon("stock-timers"));
    private final ExecutorService blocking = Executors.newCachedThreadPool(daemon("stock-calls"));

    StockSessions(Config config) {
        this.config = config;
    }

    static ThreadFactory daemon(String name) {
        AtomicInteger number = new AtomicInteger();
        return runnable -> {
            Thread thread = new Thread(runnable, name + "-" + number.incrementAndGet());
            thread.setDaemon(true);
            return thread;
        };
    }

    ScheduledExecutorService timers() {
        return timers;
    }

    ExecutorService blocking() {
        return blocking;
    }

    /**
     * A new session, not logged in yet.
     *
     * @throws RpcException when the proxy holds as many sessions as it may
     */
    StockSession create() throws RpcException {
        int max = config.getMaxSessions();
        if (max > 0 && sessions.size() >= max) {
            throw new RpcException(RpcException.SERVER_BUSY, "The proxy is full, try again later");
        }
        StockSession session = new StockSession(config, this);
        sessions.add(session);
        return session;
    }

    void remove(StockSession session) {
        sessions.remove(session);
    }

    /** The live session a restore token belongs to, or null. */
    StockSession findByToken(String token) {
        for (StockSession session : sessions) {
            if (!session.isEnded() && session.hasToken(token)) {
                return session;
            }
        }
        return null;
    }

    /** The other live sessions of a player (another tab or device that logged in without our token). */
    List<StockSession> othersOf(String userName, StockSession except) {
        List<StockSession> result = new ArrayList<>();
        for (StockSession session : sessions) {
            if (session != except && !session.isEnded() && session.getUserName() != null
                    && session.getUserName().equalsIgnoreCase(userName)) {
                result.add(session);
            }
        }
        return result;
    }

    int size() {
        return sessions.size();
    }

    /** Proxy shutdown: every session is left for the server to expire (see {@link StockSession#abandon()}). */
    void shutdown() {
        for (StockSession session : new ArrayList<>(sessions)) {
            session.abandon();
        }
        timers.shutdownNow();
        blocking.shutdownNow();
    }
}
