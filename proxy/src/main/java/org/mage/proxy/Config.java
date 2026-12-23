package org.mage.proxy;

import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;

/**
 * Proxy configuration from command line args: {@code --key value}.
 */
public class Config {

    public static final String DEFAULT_SERVER_HOST = "beta.xmage.today";
    public static final int DEFAULT_SERVER_PORT = 17171;
    public static final int DEFAULT_WS_PORT = 8787;
    public static final String DEFAULT_BIND_ADDRESS = "127.0.0.1";
    public static final int DEFAULT_MAX_MESSAGE_BYTES = 4 * 1024 * 1024;
    /**
     * Seconds an XMage session stays alive after its last WebSocket closed, so a reload, a
     * network switch or a phone in the background can re-attach to the running game. Matches
     * the window the server itself gives a desktop client that lost its connection
     * (UserManagerImpl.USER_CONNECTION_TIMEOUT_SESSION_EXPIRE_AFTER_SECS).
     */
    public static final int DEFAULT_GRACE_SECS = 180;

    private final Map<String, String> values = new HashMap<>();

    public static Config parse(String[] args) {
        Config config = new Config();
        for (int i = 0; i < args.length; i++) {
            String key = args[i];
            if (!key.startsWith("--")) {
                continue;
            }
            String name = key.substring(2);
            if (i + 1 >= args.length) {
                throw new IllegalArgumentException("missing value for --" + name);
            }
            String value = args[i + 1];
            if (value.startsWith("--")) {
                // a flag is never a value: --host --port 17171 would set host to "--port"
                throw new IllegalArgumentException("--" + name + " needs a value, got the flag " + value);
            }
            config.values.put(name, value);
            i++;
        }
        return config;
    }

    public String get(String key, String defaultValue) {
        return values.getOrDefault(key, defaultValue);
    }

    public int getInt(String key, int defaultValue) {
        try {
            return Integer.parseInt(get(key, String.valueOf(defaultValue)));
        } catch (NumberFormatException e) {
            return defaultValue;
        }
    }

    /** The XMage server every session of this proxy logs in to. */
    public String getServerHost() {
        // Connection.getURI() swaps "localhost" for the first non-loopback address of the machine,
        // which can be an unreachable VM bridge; the literal loopback address is used as it is
        String host = get("host", DEFAULT_SERVER_HOST);
        return "localhost".equalsIgnoreCase(host) ? "127.0.0.1" : host;
    }

    public int getServerPort() {
        return getInt("port", DEFAULT_SERVER_PORT);
    }

    public int getWsPort() {
        return getInt("wsPort", DEFAULT_WS_PORT);
    }

    /** Where the web client endpoint listens: loopback unless asked otherwise. */
    public String getBindAddress() {
        return get("bind", DEFAULT_BIND_ADDRESS);
    }

    /**
     * Exact WebSocket origins allowed, comma-separated. Empty: pages from localhost only (and
     * clients that send no origin, such as scripts).
     */
    public Set<String> getAllowedOrigins() {
        String raw = get("allowedOrigins", "");
        if (raw.trim().isEmpty()) {
            return Collections.emptySet();
        }
        Set<String> out = new HashSet<>();
        for (String part : raw.split(",")) {
            String trimmed = part.trim();
            if (!trimmed.isEmpty()) {
                out.add(trimmed);
            }
        }
        return out;
    }

    /** {@code --deserializationFilter log} only reports what {@link DeserializationFilter} would refuse. */
    public boolean isDeserializationFilterEnforced() {
        return !"log".equalsIgnoreCase(get("deserializationFilter", "on"));
    }

    /**
     * XMage sessions the proxy holds at once, counting the ones in their grace period; 0 = no
     * limit.
     */
    public int getMaxSessions() {
        return getInt("maxSessions", 0);
    }

    /** The largest request a client may send; decks and cubes are the biggest. */
    public int getMaxMessageBytes() {
        return getInt("maxMessageBytes", DEFAULT_MAX_MESSAGE_BYTES);
    }

    /** The server's {@code config.xml}, for its deck formats; empty when not given. */
    public String getServerConfig() {
        return get("serverConfig", "");
    }

    public int getGraceSecs() {
        return Math.max(1, getInt("graceSecs", DEFAULT_GRACE_SECS));
    }
}
