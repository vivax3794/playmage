#!/usr/bin/env node
// Adds the payments MTG Arena's auto-tap chose to src/core/game/__fixtures__/arenaAutoTap.json, which
// manaPlan.arena.test.ts checks auto-pay against. Arena's server sends the whole payment for every action the player
// could take (`autoTapSolution`), and Player.log records it with the board.
//
// usage: node scripts/arena-autotap-fixtures.mjs <Raw_CardDatabase_*.mtga> <Player.log>...
//   The card database is in MTGA_Data/Downloads/Raw/ of the Arena install; Player.log and Player-prev.log are in
//   AppData/LocalLow/Wizards Of The Coast/MTGA/ (enable Options → Account → Detailed Logs). Needs Node 22.5+ (node:sqlite).
//   Only card names and rules text are kept.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const OUT = fileURLToPath(new URL('../src/core/game/__fixtures__/arenaAutoTap.json', import.meta.url));
const [dbPath, ...logs] = process.argv.slice(2);
if (!dbPath || logs.length === 0) {
  console.error('usage: node scripts/arena-autotap-fixtures.mjs <Raw_CardDatabase_*.mtga> <Player.log>...');
  process.exit(1);
}

const db = new DatabaseSync(dbPath, { readOnly: true });
const loc = db.prepare('SELECT Loc FROM Localizations_enUS WHERE LocId = ? LIMIT 1');
const cardRow = db.prepare('SELECT TitleId, AbilityIds FROM Cards WHERE GrpId = ?');
const abilityRow = db.prepare('SELECT TextId FROM Abilities WHERE Id = ?');
const cardName = (grpId) => {
  const card = cardRow.get(Number(grpId));
  return card ? loc.get(card.TitleId)?.Loc : String(grpId);
};
// Arena writes symbols as {oT} and {CoC}: {T} and {C}{C}
const abilityText = (id) => {
  const ability = abilityRow.get(Number(id));
  return ability ? (loc.get(ability.TextId)?.Loc ?? '')
    .replace(/\{o?([^}]+)\}/g, (_, symbols) => symbols.split('o').map((symbol) => `{${symbol}}`).join(''))
    .replace(/<[^>]*>/g, '') : '';
};
const rulesOf = (grpId) => {
  const name = cardName(grpId);
  return String(cardRow.get(Number(grpId))?.AbilityIds ?? '').split(',').map((entry) => entry.split(':')[0]).filter(Boolean)
    .map(abilityText).filter(Boolean).map((text) => text.replace(/CARDNAME/g, name));
};
const SYMBOL = { Generic: null, Colorless: 'C', White: 'W', Blue: 'U', Black: 'B', Red: 'R', Green: 'G' };
const BASIC_TYPES = ['PLAINS', 'ISLAND', 'SWAMP', 'MOUNTAIN', 'FOREST'];

function walk(value, visit) {
  if (Array.isArray(value)) value.forEach((item) => walk(item, visit));
  else if (value && typeof value === 'object') {
    visit(value);
    Object.values(value).forEach((item) => walk(item, visit));
  }
}

const existing = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : { cards: {}, payments: [] };
const cards = { ...existing.cards };
const payments = new Map(existing.payments.map((payment) => [JSON.stringify([payment.cost, payment.board, payment.arena]), payment]));
const before = payments.size;

for (const log of logs) {
  const objects = new Map();
  let battlefield = new Set();
  for (const line of readFileSync(log, 'utf8').split('\n')) {
    const start = line.indexOf('{');
    if (start < 0 || !line.includes('greToClientEvent')) continue;
    let message;
    try { message = JSON.parse(line.slice(start)); } catch { continue; }
    walk(message, (node) => {
      if (Array.isArray(node.zones)) {
        for (const zone of node.zones) if (zone.type === 'ZoneType_Battlefield') battlefield = new Set(zone.objectInstanceIds ?? []);
      }
      if (Array.isArray(node.gameObjects)) {
        for (const object of node.gameObjects) {
          objects.set(object.instanceId, {
            grpId: object.grpId, tapped: !!object.isTapped, controller: object.controllerSeatId,
            types: (object.cardTypes ?? []).map((type) => type.replace('CardType_', '').toUpperCase()),
            subs: (object.subtypes ?? []).map((type) => type.replace('SubType_', '').toUpperCase()),
          });
        }
      }
      const solution = node.autoTapSolution?.autoTapActions;
      if (!solution?.length || !node.actionType || !solution.every((tap) => tap.instanceId)) return;
      const parts = node.manaCost ?? [];
      // X, hybrid and the like: left out
      if (parts.some((part) => part.color.length !== 1 || !(part.color[0].replace('ManaColor_', '') in SYMBOL))) return;
      const cost = parts.map((part) => {
        const symbol = SYMBOL[part.color[0].replace('ManaColor_', '')];
        return symbol ? `{${symbol}}`.repeat(part.count) : `{${part.count}}`;
      }).join('');
      const controller = objects.get(solution[0].instanceId)?.controller;
      const board = [...battlefield].map((id) => [id, objects.get(id)])
        .filter(([id, object]) => object && !object.tapped && object.controller === controller && id !== node.instanceId)
        .map(([, object]) => ({ name: cardName(object.grpId), rules: rulesOf(object.grpId), cardTypes: object.types, subTypes: object.subs }))
        .filter((source) => source.rules.some((rule) => /^[^"]*:\s*Add\b/i.test(rule)) || source.subTypes.some((type) => BASIC_TYPES.includes(type)))
        .sort((a, b) => a.name.localeCompare(b.name));
      for (const { name, ...card } of board) cards[name] = card;
      const names = board.map((source) => source.name);
      const arena = solution.map((tap) => cardName(objects.get(tap.instanceId)?.grpId)).sort();
      const key = JSON.stringify([cost, names, arena]);
      const action = `${node.actionType.replace('ActionType_', '').replace('_', ' ')} ${cardName(node.grpId)}`;
      if (!payments.has(key)) payments.set(key, { action, cost, board: names, arena });
    });
  }
}

const sortedCards = Object.fromEntries(Object.entries(cards).sort(([a], [b]) => a.localeCompare(b)));
const lines = [
  '{',
  ` "cards": ${JSON.stringify(sortedCards, null, 1).replace(/\n/g, '\n ')},`,
  ' "payments": [',
  [...payments.values()].map((payment) => `  ${JSON.stringify(payment)}`).join(',\n'),
  ' ]',
  '}',
];
writeFileSync(OUT, `${lines.join('\n')}\n`);
console.log(`${payments.size - before} new payments, ${payments.size} in all`);
