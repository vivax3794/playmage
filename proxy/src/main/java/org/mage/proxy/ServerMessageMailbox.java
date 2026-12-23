package org.mage.proxy;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;

import java.util.Locale;
import java.util.Map;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.locks.Condition;
import java.util.concurrent.locks.ReentrantLock;

/**
 * The last user-facing message the server sent this session ({@code SHOW_USERMESSAGE},
 * {@code showMessage}, {@code showError}): a rejected command only says "failed", and the real
 * reason arrives on its own a little later through the callback channel.
 *
 * <p>Guarded by a leaf lock that is never held across a call out, so the waiting command thread
 * and the callback thread that captures the message cannot deadlock against anything else.
 */
final class ServerMessageMailbox {

    private final ReentrantLock lock = new ReentrantLock();
    private final Condition signal = lock.newCondition();
    private volatile String message = null;
    private volatile long at = 0;

    void capture(String message) {
        capture(message, System.currentTimeMillis());
    }

    /** {@code at} is explicit for tests that pre-seed a message that never goes stale. */
    void capture(String message, long at) {
        if (message == null || message.isEmpty()) {
            return;
        }
        lock.lock();
        try {
            this.message = message;
            this.at = at;
            signal.signalAll();
        } finally {
            lock.unlock();
        }
    }

    /**
     * Waits for the server's {@code SHOW_USERMESSAGE} detail that follows a rejected command, and
     * returns the moment it is captured: the wait holds the connection's request queue.
     */
    String await(long sinceMillis, long timeoutMs) {
        long deadline = System.currentTimeMillis() + timeoutMs;
        lock.lock();
        try {
            while (true) {
                String msg = message;
                if (msg != null && at >= sinceMillis) {
                    return msg;
                }
                long remaining = deadline - System.currentTimeMillis();
                if (remaining <= 0) {
                    break;
                }
                try {
                    signal.await(remaining, TimeUnit.MILLISECONDS);
                } catch (InterruptedException ignored) {
                    Thread.currentThread().interrupt();
                    break;
                }
            }
        } finally {
            lock.unlock();
        }
        String msg = message;
        long capturedAt = at;
        if (msg != null && capturedAt >= sinceMillis && System.currentTimeMillis() - capturedAt < 4000) {
            return msg;
        }
        return null;
    }

    /** The message without the prefix SessionImpl puts on server errors. */
    static String stripServerErrorPrefix(String msg) {
        if (msg == null) return null;
        if (msg.startsWith("Server error: ")) return msg.substring("Server error: ".length());
        if (msg.startsWith("Remote task error: ")) return msg.substring("Remote task error: ".length());
        return msg;
    }

    /** The text of a {@code SHOW_USERMESSAGE} callback's data, or null. */
    static String userMessageText(Object data) {
        if (data == null) {
            return null;
        }
        String json = JsonCodec.GSON.toJson(data);
        JsonElement el = JsonParser.parseString(json);
        String extracted = null;
        if (el.isJsonArray()) {
            // sendErrorMessageToClient sends a List<String>: ["Error while connecting to server", detail]
            StringBuilder sb = new StringBuilder();
            for (JsonElement item : el.getAsJsonArray()) {
                if (item.isJsonPrimitive()) {
                    if (sb.length() > 0) sb.append('\n');
                    sb.append(item.getAsString());
                }
            }
            extracted = sb.length() > 0 ? sb.toString() : null;
        } else if (el.isJsonObject()) {
            JsonObject o = el.getAsJsonObject();
            if (o.has("message") && o.get("message").isJsonPrimitive()) extracted = o.get("message").getAsString();
            else if (o.has("Message") && o.get("Message").isJsonPrimitive()) extracted = o.get("Message").getAsString();
            if (extracted == null || extracted.isEmpty()) {
                for (Map.Entry<String, JsonElement> e : o.entrySet()) {
                    if (!e.getValue().isJsonPrimitive()) continue;
                    String v = e.getValue().getAsString().toLowerCase(Locale.ROOT);
                    if (looksLikeRejection(v)) {
                        extracted = e.getValue().getAsString();
                        break;
                    }
                }
            }
            if (extracted == null && o.has("text") && o.get("text").isJsonPrimitive()) extracted = o.get("text").getAsString();
            if (extracted == null && json.length() < 2000) extracted = json;
        }
        return extracted == null || extracted.isEmpty() ? null : extracted;
    }

    private static boolean looksLikeRejection(String v) {
        return v.contains("card not found") || v.contains("quit ratio") || v.contains("invalid deck") || v.contains("rating") || v.contains("not started") || v.contains("no valid deck") || v.contains("must contain") || v.contains("too few")
                || v.contains("too powerful") || v.contains("power level") || v.contains("requested no") || v.contains("appropriate for the selected format") || v.contains("select a deck") || v.contains("player can't join") || v.contains("could not create player")
                || v.contains("no available seats") || v.contains("table is full") || v.contains("can join a table only") || v.contains("wrong password");
    }
}
