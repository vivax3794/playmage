package org.mage.proxy;

import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.google.gson.JsonPrimitive;
import mage.game.match.MatchOptions;
import mage.players.PlayerType;
import mage.players.net.UserData;
import org.junit.jupiter.api.Test;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * How the web client's arguments become the XMage server's.
 */
public class StockApiTest {

    @Test
    void preferencesTheClientLeavesOutKeepTheirValue() {
        UserData current = UserData.getDefaultUserDataView();
        current.setFlagName("de.png");
        current.setAvatarId(12);
        JsonObject given = JsonParser.parseString("{\"avatarId\":30,\"autoOrderTrigger\":false,\"flagName\":null}")
                .getAsJsonObject();

        UserData merged = StockApi.userData(current, given);

        assertThat(merged.getAvatarId()).isEqualTo(30);
        assertThat(merged.isAutoOrderTrigger()).isFalse();
        assertThat(merged.getFlagName()).isEqualTo("de.png");
    }

    @Test
    void playerActionDataKeepsItsType() throws Exception {
        UUID id = UUID.randomUUID();
        assertThat(StockApi.actionData(new JsonPrimitive(3))).isEqualTo(3);
        assertThat(StockApi.actionData(new JsonPrimitive(true))).isEqualTo(true);
        assertThat(StockApi.actionData(new JsonPrimitive(id.toString()))).isEqualTo(id);
        assertThat(StockApi.actionData(new JsonPrimitive("text"))).isEqualTo("text");
        assertThatThrownBy(() -> StockApi.actionData(new JsonObject())).isInstanceOf(RpcException.class);
    }

    @Test
    void tableOptionsBecomeMatchOptions() throws Exception {
        MatchOptions options = OptionsMapper.toMatchOptions(JsonParser.parseString(
                "{\"name\":\"Duel\",\"gameType\":\"Two Player Duel\",\"deckType\":\"Constructed - Standard\","
                        + "\"winsNeeded\":2,\"playerTypes\":[\"HUMAN\",\"Computer - mad\"],\"unknownKey\":1}").getAsJsonObject());

        assertThat(options.getName()).isEqualTo("Duel");
        assertThat(options.getDeckType()).isEqualTo("Constructed - Standard");
        assertThat(options.getWinsNeeded()).isEqualTo(2);
        assertThat(options.getPlayerTypes()).containsExactly(PlayerType.HUMAN, PlayerType.COMPUTER_MAD);
        assertThat(options.getQuitRatio()).isEqualTo(100);
    }

    @Test
    void malformedOptionsAreInvalidParams() {
        assertThatThrownBy(() -> OptionsMapper.toMatchOptions(JsonParser.parseString("{\"winsNeeded\":\"two\"}").getAsJsonObject()))
                .isInstanceOfSatisfying(RpcException.class, e -> assertThat(e.getCode()).isEqualTo(RpcException.INVALID_PARAMS));
        assertThatThrownBy(() -> OptionsMapper.toPlayerType("NOBODY")).isInstanceOf(RpcException.class);
    }
}
