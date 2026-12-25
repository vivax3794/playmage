package org.mage.proxy;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import mage.cards.decks.DeckCardInfo;
import mage.cards.decks.DeckCardLists;
import mage.view.CardView;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

/**
 * The deck editor's card calls against the release's own card database, and the formats from a server config.
 */
class CardSearchTest {

    @BeforeAll
    static void ensureCardDatabase() throws InterruptedException {
        DeckValidation.ensureCardDatabaseAsync();
        long deadline = System.currentTimeMillis() + TimeUnit.MINUTES.toMillis(6);
        while (System.currentTimeMillis() < deadline) {
            DeckValidation.State state = DeckValidation.getState();
            if (state == DeckValidation.State.READY || state == DeckValidation.State.FAILED) {
                break;
            }
            Thread.sleep(500);
        }
        assumeTrue(DeckValidation.getState() == DeckValidation.State.READY, "card db not available");
    }

    private static JsonObject json(String text) {
        return JsonParser.parseString(text).getAsJsonObject();
    }

    @Test
    void looksCardsUpBySetAndNumberElseByName() throws Exception {
        JsonArray entries = JsonParser.parseString("[{\"cardName\":\"Lightning Bolt\",\"setCode\":\"M11\",\"cardNumber\":\"149\"},"
                + "{\"cardName\":\"Grizzly Bears\"},{\"cardName\":\"No Such Card Anywhere\"}]").getAsJsonArray();

        List<CardView> cards = CardSearch.lookup(entries);

        assertThat(cards).hasSize(3);
        assertThat(cards.get(0).getName()).isEqualTo("Lightning Bolt");
        assertThat(cards.get(0).getExpansionSetCode()).isEqualTo("M11");
        assertThat(cards.get(1).getName()).isEqualTo("Grizzly Bears");
        assertThat(cards.get(2)).isNull();
    }

    @Test
    void searchesNamesWithTheFiltersStockLacks() throws Exception {
        List<CardView> bolts = CardSearch.search(json("{\"searchText\":\"lightning bolt\",\"searchNames\":true,"
                + "\"uniqueNames\":true,\"webColors\":[\"red\"],\"count\":20}"), null);

        assertThat(bolts).extracting(CardView::getName).contains("Lightning Bolt").doesNotHaveDuplicates();
    }

    @Test
    void keepsCardsInsideACommandersColors() throws Exception {
        List<CardView> cards = CardSearch.search(json("{\"searchText\":\"bolt\",\"searchNames\":true,\"count\":200}"),
                json("{\"colorIdentity\":\"G\"}"));

        assertThat(cards).extracting(CardView::getName).doesNotContain("Lightning Bolt");
    }

    @Test
    void manaValueRangesAndColorMatching() throws Exception {
        List<CardView> cheap = CardSearch.search(json("{\"searchText\":\"giant\",\"searchNames\":true,"
                + "\"manaValue\":2,\"manaValueOperator\":\"lte\",\"count\":100}"), null);

        assertThat(cheap).allSatisfy(card -> assertThat(card.getManaValue()).isLessThanOrEqualTo(2));
        assertThat(CardSearch.matchesColors(Set.of("red", "green"), List.of("red"), "exact")).isFalse();
        assertThat(CardSearch.matchesColors(Set.of("red", "green"), List.of("red"), "include")).isTrue();
        assertThat(CardSearch.matchesColors(Set.of(), List.of("colorless"), "any")).isTrue();
        assertThat(CardSearch.matchesAnyColor(Set.of("blue"), List.of("blue"))).isTrue();
    }

    @Test
    void listsSetsAndBasicLandSets() throws Exception {
        assertThat(CardSearch.expansionSets()).anySatisfy(set -> assertThat(set.get("setCode").getAsString()).isEqualTo("M11"));
        assertThat(CardSearch.basicLandSets()).allSatisfy(set -> assertThat(set.has("hasSnowBasics")).isTrue());
    }

    @Test
    void checksDecksWithTheFormatsTheServerConfigNames() throws Exception {
        Path config = Files.createTempFile("config", ".xml");
        Files.writeString(config, "<config><deckTypes>"
                + "<deckType name=\"Constructed - Vintage\" jar=\"mage-deck-constructed.jar\" className=\"mage.deck.Vintage\"/>"
                + "<deckType name=\"Missing\" jar=\"x.jar\" className=\"mage.deck.NotThere\"/>"
                + "</deckTypes></config>");
        assertThat(DeckFormats.register(config)).isEqualTo(1);

        DeckCardLists deck = new DeckCardLists();
        List<DeckCardInfo> cards = new ArrayList<>();
        cards.add(new DeckCardInfo("Lightning Bolt", "149", "M11", 4));
        deck.setCards(cards);
        deck.setSideboard(new ArrayList<>());
        JsonObject result = DeckFormats.validate("Constructed - Vintage", deck);

        assertThat(result.get("valid").getAsBoolean()).isFalse();
        assertThat(result.getAsJsonArray("errors")).isNotEmpty();
        assertThat(result.get("name").getAsString()).isNotEmpty();
    }

    @Test
    void refusesSeatsAndSubmittedDecksAsStockWordsIt() throws Exception {
        Path config = Files.createTempFile("config", ".xml");
        Files.writeString(config, "<config><deckTypes>"
                + "<deckType name=\"Constructed - Vintage\" jar=\"mage-deck-constructed.jar\" className=\"mage.deck.Vintage\"/>"
                + "<deckType name=\"Limited\" jar=\"mage-deck-limited.jar\" className=\"mage.deck.Limited\"/>"
                + "</deckTypes></config>");
        DeckFormats.register(config);

        DeckCardLists short_ = new DeckCardLists();
        short_.setCards(new ArrayList<>(List.of(new DeckCardInfo("Lightning Bolt", "149", "M11", 4))));
        short_.setSideboard(new ArrayList<>());
        DeckCardLists full = new DeckCardLists();
        full.setCards(new ArrayList<>(List.of(new DeckCardInfo("Lightning Bolt", "149", "M11", 4),
                new DeckCardInfo("Mountain", "238", "M11", 56))));
        full.setSideboard(new ArrayList<>());

        String seat = DeckFormats.joinRefusal("Constructed - Vintage", "AI 1", short_);
        assertThat(seat).startsWith("You (AI 1) have an invalid deck for the selected ")
                .contains(" Format. \n\n")
                .endsWith("\n\nSelect a deck that is appropriate for the selected format and try again!");
        assertThat(DeckFormats.submitRefusal("Limited", short_)).startsWith("Invalid deck for the selected ")
                .endsWith("\n\nAdd enough cards and try again!");
        assertThat(DeckFormats.joinRefusal("Constructed - Vintage", "Alice", full)).isNull();
        assertThat(DeckFormats.submitRefusal("Limited", full)).isNull();
    }

    @Test
    void findsATablesFormatByItsValidatorsNameAndBehindATournamentsBoosters() throws Exception {
        Path config = Files.createTempFile("config", ".xml");
        Files.writeString(config, "<config><deckTypes>"
                + "<deckType name=\"Limited\" jar=\"mage-deck-limited.jar\" className=\"mage.deck.Limited\"/>"
                + "<deckType name=\"Constructed - Vintage\" jar=\"mage-deck-constructed.jar\" className=\"mage.deck.Vintage\"/>"
                + "<deckType name=\"Variant Magic - Commander\" jar=\"mage-deck-constructed.jar\" className=\"mage.deck.Commander\"/>"
                + "</deckTypes></config>");
        DeckFormats.register(config);

        assertThat(DeckFormats.tableDeckType("Constructed - Vintage")).isEqualTo("Constructed - Vintage");
        assertThat(DeckFormats.tableDeckType("Commander")).isEqualTo("Variant Magic - Commander");
        assertThat(DeckFormats.tableDeckType("Limited M21 M21 M21")).isEqualTo("Limited");
        assertThat(DeckFormats.tableDeckType("Limitless")).isNull();
        assertThat(DeckFormats.tableDeckType(null)).isNull();

        DeckCardLists burn = new DeckCardLists();
        burn.setCards(new ArrayList<>(List.of(new DeckCardInfo("Lightning Bolt", "149", "M11", 4))));
        burn.setSideboard(new ArrayList<>());
        assertThat(DeckFormats.joinRefusal("Commander", "Alice", burn)).startsWith("You (Alice) have an invalid deck");
        assertThat(DeckFormats.validate("Commander", burn).get("deckType").getAsString()).isEqualTo("Variant Magic - Commander");
    }
}
