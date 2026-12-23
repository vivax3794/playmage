package org.mage.proxy;

import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * The game state a session keeps for a connection that takes it over.
 */
public class StockSessionTest {

    private static JsonObject json(String text) {
        return JsonParser.parseString(text).getAsJsonObject();
    }

    @Test
    void anUpdateBecomesAGameInit() {
        String init = StockSession.asGameInit(json("{\"method\":\"GAME_UPDATE\",\"objectId\":\"g\",\"messageId\":7,\"data\":{\"turn\":3}}"));

        assertThat(json(init)).isEqualTo(json("{\"method\":\"GAME_INIT\",\"objectId\":\"g\",\"messageId\":7,\"data\":{\"turn\":3}}"));
    }

    @Test
    void aQuestionGivesTheStateItCarries() {
        String init = StockSession.asGameInit(json(
                "{\"method\":\"GAME_TARGET\",\"objectId\":\"g\",\"messageId\":8,\"data\":{\"message\":\"Discard\",\"gameView\":{\"turn\":4}}}"));

        assertThat(json(init).getAsJsonObject("data")).isEqualTo(json("{\"turn\":4}"));
    }

    @Test
    void aMessageWithoutAStateGivesNone() {
        assertThat(StockSession.asGameInit(json("{\"method\":\"START_GAME\",\"objectId\":\"g\",\"messageId\":1,\"data\":{\"gameId\":\"g\"}}"))).isNull();
        assertThat(StockSession.asGameInit(json("{\"method\":\"GAME_OVER\",\"objectId\":\"g\",\"messageId\":9,\"data\":\"You won\"}"))).isNull();
    }
}
