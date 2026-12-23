/**
 * English for the About page, which loads with the page. Fan Content Policy wording stays in English in every
 * language (Wizards asks for that exact text); a translation is shown beside it.
 */
export default {
  'about.back': 'Back',
  'about.title': 'About {app}',
  // {version}: v1.2.3, sha-abc1234 or dev
  'about.version': 'Version {version}',
  'about.lede': '{app} is a free web client for XMage, the open-source Magic: The Gathering rules engine. It plays on stock XMage servers and on Playmat servers. Nobody pays to play, and nothing here is for sale.',
  'about.wotc': 'Wizards of the Coast',
  // {policy} is the link to the Fan Content Policy
  'about.wotc.policy': '{app} is unofficial Fan Content permitted under the {policy}. Not approved/endorsed by Wizards. Portions of the materials used are property of Wizards of the Coast. ©Wizards of the Coast LLC.',
  'about.wotc.policyLink': 'Fan Content Policy',
  // the policy text in the reader's language; empty in English, where the original above is enough
  'about.wotc.translation': '',
  'about.wotc.trademarks': 'Magic: The Gathering, its card names, mana symbols and card text are trademarks and copyright of Wizards of the Coast.',
  'about.origin': 'Where it comes from',
  // {playmat} is a link
  'about.origin.text': "{app} grew out of the web client of {playmat}, an XMage fork with its own server and platform, and still shares parts of it. Most of the match experience has been rebuilt since, and Playmat's platform and server side are gone.",
  'about.origin.ai': 'Every line of {app} is written by an AI (Claude). The person who maintains it plays it, checks what it does and makes design decisions, but does not read the code line by line.',
  'about.credits': 'Credits and licences',
  // {xmage} is a link
  'about.credits.xmage': 'The rules engine, card implementations, AI and server are {xmage}, by its many contributors since 2010, under the MIT licence.',
  // {playmat} is a link
  'about.credits.playmat': "{playmat}'s authors wrote the client {app} grew from, under the MIT licence.",
  // {nexus} is a link
  'about.credits.nexus': 'The connection to stock XMage servers is built on the proxy from {nexus}, under the MIT licence.',
  // {repository} is a link
  'about.credits.source': "{app}'s own code is in {repository}, under the MIT licence.",
  'about.credits.repository': 'its repository',
  'about.images': 'Card images',
  // {scryfall} is the link to Scryfall
  'about.images.text': 'Card images and card search data come from {scryfall}. {app} is not produced by or endorsed by Scryfall. Your browser keeps the images it has shown, so Scryfall is asked for each card only once.',
  'about.type': 'Type and symbols',
  'about.type.barlow': 'Barlow and Barlow Condensed by Jeremy Tribby, SIL Open Font License.',
  'about.type.mana': 'Mana by Andrew Gioia: font under the SIL Open Font License, code under MIT.',
  'about.type.ui': 'Lucide icons, ISC licence. Radix UI primitives, MIT licence.',
  'about.data': 'Your data',
  'about.data.browser': 'Your decks, settings and saved answers stay in this browser. {app} has no accounts of its own.',
  'about.data.server': 'The XMage server you play on sees your player name, the decks you play and your games. What it keeps is up to whoever runs it.',
  'about.backTo': 'Back to {app}',
} as const;
