package org.mage.proxy;

import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * A Room's permanent tells which doors are unlocked, read from the name stock gives it.
 */
public class RoomDoorsTest {

    private final RoomDoors doors = new RoomDoors((setCode, cardNumber) ->
            setCode.equals("DSK") && cardNumber.equals("43") ? "Bottomless Pool // Locker Room" : null);

    private JsonObject room(String name) {
        JsonObject permanent = JsonParser.parseString("{\"subTypes\":[\"ROOM\"],\"expansionSetCode\":\"DSK\",\"cardNumber\":\"43\"}")
                .getAsJsonObject();
        permanent.addProperty("name", name);
        doors.addDoors(permanent);
        return permanent;
    }

    @Test
    public void readsTheUnlockedDoorsFromTheName() {
        JsonObject left = room("Bottomless Pool");
        assertThat(left.get("roomLeftDoor").getAsString()).isEqualTo("Bottomless Pool");
        assertThat(left.get("roomRightDoor").getAsString()).isEqualTo("Locker Room");
        assertThat(left.get("roomLeftUnlocked").getAsBoolean()).isTrue();
        assertThat(left.get("roomRightUnlocked").getAsBoolean()).isFalse();

        JsonObject right = room("Locker Room");
        assertThat(right.get("roomLeftUnlocked").getAsBoolean()).isFalse();
        assertThat(right.get("roomRightUnlocked").getAsBoolean()).isTrue();

        JsonObject both = room("Bottomless Pool // Locker Room");
        assertThat(both.get("roomLeftUnlocked").getAsBoolean()).isTrue();
        assertThat(both.get("roomRightUnlocked").getAsBoolean()).isTrue();

        JsonObject none = room("");
        assertThat(none.get("roomLeftUnlocked").getAsBoolean()).isFalse();
        assertThat(none.get("roomRightUnlocked").getAsBoolean()).isFalse();
    }

    @Test
    public void leavesOtherPermanentsAlone() {
        JsonObject bear = JsonParser.parseString("{\"name\":\"Grizzly Bears\",\"subTypes\":[\"BEAR\"],\"expansionSetCode\":\"M10\",\"cardNumber\":\"186\"}")
                .getAsJsonObject();
        doors.addDoors(bear);
        assertThat(bear.has("roomLeftDoor")).isFalse();

        JsonObject unknown = room("Bottomless Pool");
        unknown.addProperty("cardNumber", "999");
        unknown.remove("roomLeftDoor");
        doors.addDoors(unknown);
        assertThat(unknown.has("roomLeftDoor")).isFalse();
    }
}
