package org.mage.proxy;

import org.junit.jupiter.api.Test;

import java.util.Arrays;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class ConfigTest {

    @Test
    void defaultsAreLocalAndBounded() {
        Config config = Config.parse(new String[0]);

        assertEquals(Config.DEFAULT_BIND_ADDRESS, config.getBindAddress());
        assertEquals(Config.DEFAULT_WS_PORT, config.getWsPort());
        assertEquals(Config.DEFAULT_MAX_MESSAGE_BYTES, config.getMaxMessageBytes());
        assertEquals(Config.DEFAULT_GRACE_SECS, config.getGraceSecs());
        assertTrue(config.getAllowedOrigins().isEmpty());
    }

    @Test
    void parsesSecurityOptionsAndTrimsOrigins() {
        Config config = Config.parse(new String[]{
                "--bind", "127.0.0.1",
                "--wsPort", "9001",
                "--allowedOrigins", " http://localhost:5173,https://example.test ",
                "--maxMessageBytes", "2048",
                "--maxSessions", "3"
        });

        assertEquals("127.0.0.1", config.getBindAddress());
        assertEquals(9001, config.getWsPort());
        assertEquals(2048, config.getMaxMessageBytes());
        assertEquals(3, config.getMaxSessions());
        assertEquals(
                new java.util.HashSet<>(Arrays.asList("http://localhost:5173", "https://example.test")),
                config.getAllowedOrigins()
        );
    }

    @Test
    void localhostIsDialledAsItsLiteralAddress() {
        assertEquals("127.0.0.1", Config.parse(new String[]{"--host", "localhost"}).getServerHost());
        assertEquals("mage.example", Config.parse(new String[]{"--host", "mage.example"}).getServerHost());
    }

    @Test
    void invalidIntegersUseDefaults() {
        Config config = Config.parse(new String[]{
                "--wsPort", "not-a-port",
                "--maxMessageBytes", "nope"
        });

        assertEquals(Config.DEFAULT_WS_PORT, config.getWsPort());
        assertEquals(Config.DEFAULT_MAX_MESSAGE_BYTES, config.getMaxMessageBytes());
    }

    @Test
    void aFlagIsNeverTakenAsTheValueOfThePreviousOne() {
        // --host --port 17171 would dial host "--port" on the default port with nothing in the log
        IllegalArgumentException ex = assertThrows(IllegalArgumentException.class, () -> Config.parse(new String[]{
                "--host", "--port", "17171"
        }));
        assertTrue(ex.getMessage().contains("--host"), ex.getMessage());
    }

    @Test
    void aTrailingFlagWithoutAValueIsRejected() {
        assertThrows(IllegalArgumentException.class, () -> Config.parse(new String[]{"--graceSecs"}));
        assertThrows(IllegalArgumentException.class, () -> Config.parse(new String[]{"--wsPort", "9001", "--bind"}));
    }

    @Test
    void nonFlagArgumentsAreIgnored() {
        Config config = Config.parse(new String[]{"java", "-jar", "proxy.jar", "--wsPort", "9001"});

        assertEquals(9001, config.getWsPort());
    }
}
