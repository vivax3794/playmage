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
import java.util.List;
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
     * The deck checked against a format: the validator's verdict and errors, and the EDH power level stock computes
     * for Commander decks.
     */
    static JsonObject validate(String deckType, DeckCardLists cards) throws RpcException {
        CardSearch.requireCards();
        DeckValidator validator = DeckValidatorFactory.instance.createDeckValidator(deckType);
        if (validator == null) {
            throw RpcException.invalidParams("Unknown deck type: " + deckType);
        }
        Deck deck;
        try {
            deck = Deck.load(cards, false, false);
        } catch (Exception e) {
            throw RpcException.serverError("The deck could not be loaded: " + e.getMessage());
        }
        boolean valid = validator.validate(deck);
        JsonObject result = new JsonObject();
        result.addProperty("deckType", deckType);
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
