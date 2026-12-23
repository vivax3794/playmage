package org.mage.proxy;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import mage.ObjectColor;
import mage.cards.decks.Constructed;
import mage.cards.decks.DeckCardInfo;
import mage.cards.decks.DeckValidator;
import mage.cards.decks.DeckValidatorFactory;
import mage.cards.repository.CardCriteria;
import mage.cards.repository.CardInfo;
import mage.cards.repository.CardRepository;
import mage.cards.repository.ExpansionInfo;
import mage.cards.repository.ExpansionRepository;
import mage.constants.Rarity;
import mage.filter.FilterMana;
import mage.filter.predicate.card.CardTextPredicate;
import mage.view.CardView;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import java.util.stream.Stream;

/**
 * The deck editor's card database calls over this server's own cards (ported from Playmat's CardSearchService).
 * The client's criteria are stock {@link CardCriteria} plus filters stock lacks (text search, colour matching, mana
 * value ranges, excluded rarities, one printing per name, a format's sets), applied here after the query.
 */
final class CardSearch {

    private static final long DEFAULT_PAGE_SIZE = 100L;
    private static final long MAX_PAGE_SIZE = 1000L;
    private static final int MAX_LOOKUP = 500;
    private static final Map<String, Character> COLOR_LETTERS = Map.of(
            "white", 'W', "blue", 'U', "black", 'B', "red", 'R', "green", 'G');

    private CardSearch() {
    }

    /** The client's filters that stock's query can't apply. */
    static final class Refinements {
        String searchText;
        boolean searchNames;
        boolean searchTypes;
        boolean searchRules;
        boolean uniqueNames;
        String colorMatch;
        String manaValueOperator;
        String format;
        List<String> webColors = new ArrayList<>();
        List<String> webExcludedColors = new ArrayList<>();
        List<Rarity> excludedRarities = new ArrayList<>();

        boolean textSearch() {
            return searchText != null && !searchText.trim().isEmpty() && (searchNames || searchTypes || searchRules);
        }
    }

    static List<CardView> search(JsonObject json, JsonObject filters) throws RpcException {
        requireCards();
        CardCriteria criteria;
        Refinements refine;
        try {
            criteria = JsonCodec.GSON.fromJson(json, CardCriteria.class);
            refine = JsonCodec.GSON.fromJson(json, Refinements.class);
        } catch (RuntimeException e) {
            throw RpcException.invalidParams("The search is malformed: " + e.getMessage());
        }
        String identityLetters = filters != null && filters.has("colorIdentity") && !filters.get("colorIdentity").isJsonNull()
                ? filters.get("colorIdentity").getAsString() : null;
        Set<Character> identity = identityLetters == null ? null : identityOf(identityLetters);
        long start = criteria.getStart() == null ? 0L : Math.max(0L, criteria.getStart());
        long count = criteria.getCount() == null ? DEFAULT_PAGE_SIZE : Math.max(0L, Math.min(MAX_PAGE_SIZE, criteria.getCount()));

        Integer manaValue = criteria.getManaValue();
        String operator = refine.manaValueOperator;
        boolean manaRange = manaValue != null && operator != null && !operator.equals("eq");
        boolean refined = refine.textSearch() || identity != null || refine.uniqueNames || manaRange
                || !refine.webColors.isEmpty() || !refine.webExcludedColors.isEmpty() || !refine.excludedRarities.isEmpty();
        if (refined) {
            // filters run in memory: the database returns the whole unpaged list
            criteria.start(null);
            criteria.count(null);
        } else {
            criteria.start(start);
            criteria.count(count);
        }
        if (!restrictToFormat(criteria, refine.format)) {
            return Collections.emptyList();
        }
        if (manaRange) {
            // the database only matches a mana value exactly
            criteria.manaValue(null);
        }

        Stream<CardInfo> cards = CardRepository.instance.findCards(criteria).stream();
        if (refine.textSearch()) {
            CardTextPredicate text = new CardTextPredicate(refine.searchText, refine.searchNames, refine.searchTypes,
                    refine.searchRules, refine.uniqueNames);
            cards = cards.filter(info -> text.apply(info.createMockCard(), null));
        }
        if (refined) {
            cards = cards.filter(info -> matchesColors(colorsOf(info), refine.webColors, refine.colorMatch)
                    && !matchesAnyColor(colorsOf(info), refine.webExcludedColors)
                    && !refine.excludedRarities.contains(info.getRarity())
                    && matchesManaValue(info, manaRange ? manaValue : null, operator)
                    && (identity == null || withinIdentity(info, identity)));
            if (refine.uniqueNames) {
                Set<String> seen = new HashSet<>();
                cards = cards.filter(info -> seen.add(info.getName()));
            }
            cards = cards.skip(start).limit(count);
        }
        return cards.map(info -> new CardView(info.createMockCard())).collect(Collectors.toList());
    }

    /** A format's legal sets narrow the search; false when no set is left. */
    private static boolean restrictToFormat(CardCriteria criteria, String format) {
        if (format == null || format.isEmpty()) {
            return true;
        }
        DeckValidator validator = DeckValidatorFactory.instance.createDeckValidator(format);
        if (!(validator instanceof Constructed)) {
            return true;
        }
        List<String> formatSets = ((Constructed) validator).getSetCodes();
        if (formatSets == null || formatSets.isEmpty()) {
            return true;
        }
        if (criteria.getSetCodes().isEmpty()) {
            criteria.setCodes(formatSets);
            return true;
        }
        criteria.getSetCodes().retainAll(new HashSet<>(formatSets));
        return !criteria.getSetCodes().isEmpty();
    }

    /** Card details for deck entries in order, by set and number, else by name; null where the card is unknown. */
    static List<CardView> lookup(JsonArray entries) throws RpcException {
        requireCards();
        List<CardView> result = new ArrayList<>();
        for (int i = 0; i < Math.min(entries.size(), MAX_LOOKUP); i++) {
            JsonElement entry = entries.get(i);
            DeckCardInfo card = entry == null || !entry.isJsonObject() ? null : JsonCodec.GSON.fromJson(entry, DeckCardInfo.class);
            CardInfo info = card == null ? null : findEntry(card);
            result.add(info == null ? null : new CardView(info.createMockCard()));
        }
        return result;
    }

    private static CardInfo findEntry(DeckCardInfo entry) {
        String setCode = entry.getSetCode();
        String number = entry.getCardNumber();
        if (setCode != null && !setCode.isEmpty() && number != null && !number.isEmpty()) {
            CardInfo exact = CardRepository.instance.findCard(setCode, number);
            if (exact != null) {
                return exact;
            }
        }
        String name = entry.getCardName();
        if (name == null || name.isEmpty()) {
            return null;
        }
        return setCode == null || setCode.isEmpty()
                ? CardRepository.instance.findPreferredCoreExpansionCard(name)
                : CardRepository.instance.findPreferredCoreExpansionCard(name, setCode);
    }

    static List<JsonObject> expansionSets() throws RpcException {
        requireCards();
        return ExpansionRepository.instance.getAll().stream().map(CardSearch::setInfo).collect(Collectors.toList());
    }

    static List<JsonObject> basicLandSets() throws RpcException {
        requireCards();
        return ExpansionRepository.instance.getSetsWithBasicLandsByReleaseDate().stream()
                .map(info -> {
                    JsonObject json = setInfo(info);
                    json.addProperty("hasSnowBasics", CardRepository.haveSnowLands(info.getCode()));
                    return json;
                })
                .collect(Collectors.toList());
    }

    private static JsonObject setInfo(ExpansionInfo info) {
        JsonObject json = new JsonObject();
        json.addProperty("setCode", info.getCode());
        json.addProperty("name", info.getName());
        json.addProperty("blockName", info.getBlockName());
        json.addProperty("releaseDate", info.getReleaseDate() == null ? 0L : info.getReleaseDate().getTime());
        json.addProperty("type", info.getType() == null ? "" : info.getType().name());
        json.addProperty("hasBoosters", info.hasBoosters());
        json.addProperty("hasBasicLands", info.hasBasicLands());
        return json;
    }

    /** The card database is built from the server's jars when the proxy first starts, which takes minutes. */
    static void requireCards() throws RpcException {
        DeckValidation.State state = DeckValidation.getState();
        if (state == DeckValidation.State.READY) {
            return;
        }
        throw new RpcException(RpcException.SERVER_BUSY, state == DeckValidation.State.FAILED
                ? "The card database could not be built"
                : "The card database is still being built, try again in a minute");
    }

    static Set<Character> identityOf(String letters) {
        Set<Character> identity = new HashSet<>();
        for (char letter : letters.toUpperCase(Locale.ENGLISH).toCharArray()) {
            if ("WUBRG".indexOf(letter) >= 0) {
                identity.add(letter);
            }
        }
        return identity;
    }

    /** The card's colour identity fits inside the allowed colours (Commander deck building, rule 903.4). */
    private static boolean withinIdentity(CardInfo info, Set<Character> identity) {
        for (String color : colorsOf(info)) {
            if (!identity.contains(COLOR_LETTERS.get(color))) {
                return false;
            }
        }
        FilterMana cardIdentity = info.createMockCard().getColorIdentity();
        return (!cardIdentity.isWhite() || identity.contains('W'))
                && (!cardIdentity.isBlue() || identity.contains('U'))
                && (!cardIdentity.isBlack() || identity.contains('B'))
                && (!cardIdentity.isRed() || identity.contains('R'))
                && (!cardIdentity.isGreen() || identity.contains('G'));
    }

    static boolean matchesManaValue(CardInfo info, Integer manaValue, String operator) {
        if (manaValue == null || operator == null) {
            return true;
        }
        switch (operator) {
            case "lte":
                return info.getManaValue() <= manaValue;
            case "gte":
                return info.getManaValue() >= manaValue;
            default:
                return true;
        }
    }

    static boolean matchesColors(Set<String> cardColors, List<String> colors, String colorMatch) {
        if (colors.isEmpty()) {
            return true;
        }
        Set<String> requested = normalize(colors);
        if (cardColors.isEmpty()) {
            return requested.contains("colorless");
        }
        requested.remove("colorless");
        if (requested.isEmpty()) {
            return false;
        }
        switch (colorMatch == null ? "any" : colorMatch) {
            case "exact":
                return cardColors.equals(requested);
            case "include":
                return cardColors.containsAll(requested);
            default:
                return requested.stream().anyMatch(cardColors::contains);
        }
    }

    static boolean matchesAnyColor(Set<String> cardColors, List<String> colors) {
        if (colors.isEmpty()) {
            return false;
        }
        Set<String> excluded = normalize(colors);
        if (cardColors.isEmpty()) {
            return excluded.contains("colorless");
        }
        return excluded.stream().anyMatch(cardColors::contains);
    }

    private static Set<String> normalize(List<String> colors) {
        return colors.stream()
                .filter(color -> color != null && !color.trim().isEmpty())
                .map(color -> color.trim().toLowerCase(Locale.ENGLISH))
                .collect(Collectors.toSet());
    }

    private static Set<String> colorsOf(CardInfo info) {
        ObjectColor color = info.getColor();
        Set<String> colors = new HashSet<>();
        if (color.isWhite()) colors.add("white");
        if (color.isBlue()) colors.add("blue");
        if (color.isBlack()) colors.add("black");
        if (color.isRed()) colors.add("red");
        if (color.isGreen()) colors.add("green");
        return colors;
    }
}
