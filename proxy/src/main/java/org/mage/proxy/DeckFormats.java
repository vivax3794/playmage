package org.mage.proxy;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import mage.cards.decks.Deck;
import mage.cards.decks.DeckCardLists;
import mage.cards.decks.DeckValidator;
import mage.cards.decks.DeckValidatorError;
import mage.cards.decks.DeckValidatorFactory;
import org.w3c.dom.Element;
import org.w3c.dom.NodeList;

import javax.xml.parsers.DocumentBuilderFactory;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.logging.Level;
import java.util.logging.Logger;

/**
 * The server's deck formats and their checks: the validators its {@code config.xml} names, from its own deck plugin
 * jars, so a deck is judged as the server judges it when the player joins a table.
 */
final class DeckFormats {

    private static final Logger logger = Logger.getLogger(DeckFormats.class.getName());

    private DeckFormats() {
    }

    /** Registers every deck type in the server's config.xml whose validator class is on the class path. */
    static int register(Path configXml) {
        int registered = 0;
        try {
            DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
            factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
            NodeList types = factory.newDocumentBuilder().parse(configXml.toFile()).getElementsByTagName("deckType");
            for (int i = 0; i < types.getLength(); i++) {
                Element type = (Element) types.item(i);
                String name = type.getAttribute("name");
                String className = type.getAttribute("className");
                try {
                    DeckValidatorFactory.instance.addDeckType(name, Class.forName(className));
                    registered++;
                } catch (ClassNotFoundException | LinkageError e) {
                    logger.warning("deck type " + name + ": no " + className + " on the class path");
                }
            }
        } catch (Exception e) {
            logger.log(Level.WARNING, "could not read the deck types from " + configXml, e);
        }
        return registered;
    }

    /**
     * The registered deck type for a deck type as given: registered ("Variant Magic - Commander"), or as a table shows
     * it, which is its validator's name ("Commander"), with a tournament's boosters after it ("Limited M21"). Null when
     * nothing matches, or when the name belongs to validators of different types.
     */
    static String tableDeckType(String shown) {
        if (shown == null) {
            return null;
        }
        if (DeckValidatorFactory.instance.getDeckTypes().contains(shown)) {
            return shown;
        }
        String best = null;
        String bestType = null;
        for (Map.Entry<String, String> named : typesByName().entrySet()) {
            String name = named.getKey();
            boolean matches = shown.equals(name) || shown.startsWith(name + " ");
            if (matches && (best == null || name.length() > best.length())) {
                best = name;
                bestType = named.getValue();
            }
        }
        return bestType;
    }

    private static Map<String, String> namesSeen = Map.of();
    private static Set<String> namedTypes = Set.of();

    /** Each name a table can show for a registered type: the type itself, and its validator's name. */
    private static synchronized Map<String, String> typesByName() {
        Set<String> types = DeckValidatorFactory.instance.getDeckTypes();
        if (!types.equals(namedTypes)) {
            Map<String, String> names = new HashMap<>();
            Set<String> ambiguous = new HashSet<>();
            for (String type : types) {
                names.put(type, type);
                DeckValidator validator = DeckValidatorFactory.instance.createDeckValidator(type);
                String name = validator == null ? null : validator.getName();
                if (name == null || name.equals(type) || types.contains(name)) {
                    continue;
                }
                String other = names.putIfAbsent(name, type);
                if (other != null && !other.equals(type)) {
                    ambiguous.add(name);
                }
            }
            names.keySet().removeAll(ambiguous);
            namesSeen = names;
            namedTypes = new HashSet<>(types);
        }
        return namesSeen;
    }

    /**
     * The server's refusal for a seat whose deck its table's format doesn't allow, worded as stock's
     * {@code TableController.joinTable}; null when the deck passes.
     */
    static String joinRefusal(String deckType, String playerName, DeckCardLists cards) throws RpcException {
        DeckValidator failed = failedCheck(deckType, cards);
        if (failed == null) {
            return null;
        }
        return "You (" + playerName + ") have an invalid deck for the selected " + failed.getName() + " Format. \n\n"
                + errorLines(failed) + "\n\nSelect a deck that is appropriate for the selected format and try again!";
    }

    /**
     * The server's refusal for a submitted deck (sideboarding, a limited event's deck) its table's format doesn't
     * allow, worded as stock's {@code TableController.submitDeck}; null when the deck passes.
     */
    static String submitRefusal(String deckType, DeckCardLists cards) throws RpcException {
        DeckValidator failed = failedCheck(deckType, cards);
        if (failed == null) {
            return null;
        }
        return "Invalid deck for the selected " + failed.getName() + " format. \n\n" + errorLines(failed)
                + "\n\nAdd enough cards and try again!";
    }

    private static DeckValidator failedCheck(String deckType, DeckCardLists cards) throws RpcException {
        DeckValidator validator = validator(deckType);
        return validator.validate(load(cards)) ? null : validator;
    }

    private static String errorLines(DeckValidator validator) {
        StringBuilder lines = new StringBuilder();
        for (DeckValidatorError error : validator.getErrorsListSorted()) {
            lines.append(error.getGroup()).append(": ").append(error.getMessage()).append('\n');
        }
        return lines.toString();
    }

    private static DeckValidator validator(String deckType) throws RpcException {
        CardSearch.requireCards();
        String type = tableDeckType(deckType);
        DeckValidator validator = type == null ? null : DeckValidatorFactory.instance.createDeckValidator(type);
        if (validator == null) {
            throw RpcException.invalidParams("Unknown deck type: " + deckType);
        }
        return validator;
    }

    private static Deck load(DeckCardLists cards) throws RpcException {
        try {
            return Deck.load(cards, false, false);
        } catch (Exception e) {
            throw RpcException.serverError("The deck could not be loaded: " + e.getMessage());
        }
    }

    /**
     * The deck checked against a format: the validator's verdict and errors, and the EDH power level stock computes
     * for Commander decks.
     */
    static JsonObject validate(String deckType, DeckCardLists cards) throws RpcException {
        DeckValidator validator = validator(deckType);
        Deck deck = load(cards);
        boolean valid = validator.validate(deck);
        JsonObject result = new JsonObject();
        result.addProperty("deckType", tableDeckType(deckType));
        result.addProperty("name", validator.getName());
        result.addProperty("shortName", validator.getShortName());
        result.addProperty("valid", valid);
        result.addProperty("partlyValid", validator.isPartlyValid());
        JsonArray errors = new JsonArray();
        for (DeckValidatorError error : validator.getErrorsListSorted()) {
            JsonObject json = new JsonObject();
            json.addProperty("type", error.getErrorType().name());
            json.addProperty("group", error.getGroup());
            json.addProperty("message", error.getMessage());
            json.addProperty("cardName", error.getCardName());
            errors.add(json);
        }
        result.add("errors", errors);
        List<String> powerCards = new ArrayList<>();
        List<String> powerDetails = new ArrayList<>();
        result.addProperty("edhPowerLevel", validator.getEdhPowerLevel(deck, powerCards, powerDetails));
        result.add("edhPowerCards", JsonCodec.GSON.toJsonTree(powerCards));
        result.add("edhPowerDetails", JsonCodec.GSON.toJsonTree(powerDetails));
        result.add("commanderBrackets", new JsonArray());
        return result;
    }
}
