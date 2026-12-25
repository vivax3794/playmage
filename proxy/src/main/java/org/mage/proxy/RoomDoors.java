package org.mage.proxy;

import com.google.gson.Gson;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.TypeAdapter;
import com.google.gson.TypeAdapterFactory;
import com.google.gson.reflect.TypeToken;
import com.google.gson.stream.JsonReader;
import com.google.gson.stream.JsonWriter;
import mage.cards.repository.CardInfo;
import mage.cards.repository.CardRepository;
import mage.view.PermanentView;

import java.io.IOException;
import java.util.function.BiFunction;

/**
 * A Room's doors on its permanent: {@code roomLeftDoor}, {@code roomRightDoor}, {@code roomLeftUnlocked} and
 * {@code roomRightUnlocked}. Stock's {@code PermanentView} has no door state, but its name holds only the unlocked
 * doors ({@code RoomCharacteristicsEffect}): empty, one door's name, or both joined by " // ".
 */
final class RoomDoors implements TypeAdapterFactory {

    private final BiFunction<String, String, String> fullName;

    RoomDoors() {
        this((setCode, cardNumber) -> {
            CardInfo card = CardRepository.instance.findCard(setCode, cardNumber);
            return card == null ? null : card.getName();
        });
    }

    RoomDoors(BiFunction<String, String, String> fullName) {
        this.fullName = fullName;
    }

    @Override
    @SuppressWarnings("unchecked")
    public <T> TypeAdapter<T> create(Gson gson, TypeToken<T> type) {
        if (!PermanentView.class.isAssignableFrom(type.getRawType())) {
            return null;
        }
        TypeAdapter<T> delegate = gson.getDelegateAdapter(this, type);
        TypeAdapter<JsonElement> elements = gson.getAdapter(JsonElement.class);
        return new TypeAdapter<T>() {
            @Override
            public void write(JsonWriter out, T value) throws IOException {
                JsonElement json = delegate.toJsonTree(value);
                if (json.isJsonObject()) {
                    addDoors(json.getAsJsonObject());
                }
                elements.write(out, json);
            }

            @Override
            public T read(JsonReader in) throws IOException {
                return delegate.read(in);
            }
        };
    }

    void addDoors(JsonObject permanent) {
        if (!permanent.has("subTypes") || !permanent.get("subTypes").toString().contains("\"ROOM\"")) {
            return;
        }
        String full = fullName.apply(text(permanent, "expansionSetCode"), text(permanent, "cardNumber"));
        String[] doors = full == null ? new String[0] : full.split(" // ");
        if (doors.length != 2) {
            return;
        }
        String name = text(permanent, "name");
        boolean both = name.equals(full);
        permanent.addProperty("roomLeftDoor", doors[0]);
        permanent.addProperty("roomRightDoor", doors[1]);
        permanent.addProperty("roomLeftUnlocked", both || name.equals(doors[0]));
        permanent.addProperty("roomRightUnlocked", both || name.equals(doors[1]));
    }

    private static String text(JsonObject json, String key) {
        JsonElement value = json.get(key);
        return value == null || value.isJsonNull() ? "" : value.getAsString();
    }
}
