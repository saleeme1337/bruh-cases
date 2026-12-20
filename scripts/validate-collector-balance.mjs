#!/usr/bin/env node
/**
 * Verify the authoritative server snapshot for Коллекционер BRUH.
 * Run from repository root: node scripts/validate-collector-balance.mjs
 */
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import vm from "node:vm";

const read = (file) => fs.readFileSync(path.join(process.cwd(), file), "utf8");
const errors = [];
const assert = (ok, message) => { if (!ok) errors.push(message); };

const clientSource = read("data.js");
const uiSource = read("ui.js");
const catalogSource = read("tgcloud/lib/catalog.js");
const casesSource = read("tgcloud/lib/cases.js");
const manifest = JSON.parse(read("assets/agents/portrait-manifest.json"));

const catalogMatch = catalogSource.match(/export const CATALOG = (\[[\s\S]*?\]);/);
const casesMatch = casesSource.match(/export const CASES = (\[[\s\S]*?\]);/);
assert(Boolean(catalogMatch), "Server catalog snapshot is missing or is not JSON data");
assert(Boolean(casesMatch), "Server cases snapshot is missing or is not JSON data");
if (!catalogMatch || !casesMatch) process.exit(1);

const catalog = JSON.parse(catalogMatch[1]);
const cases = JSON.parse(casesMatch[1]);
const box = cases.find((entry) => entry.name === "Коллекционер BRUH");
assert(Boolean(box), "Коллекционер BRUH is missing from server cases");
if (!box) process.exit(1);

const rarityByTier = {
  Distinguished: "common",
  Exceptional: "uncommon",
  Superior: "epic",
  Master: "legend",
};
const valueByTier = {
  Distinguished: 600,
  Exceptional: 1100,
  Superior: 2400,
  Master: 5200,
};
const rawWeightByTier = {
  Distinguished: 9,
  Exceptional: 4,
  Superior: 1.5,
  Master: 0.6,
};
const miscRawWeight = (name) => {
  if (name.startsWith("Граффити |")) return 8;
  if (name.startsWith("Значок |")) return 5;
  if (name.startsWith("Музыкальный набор |")) return 1.5;
  return 0;
};

assert(!uiSource.includes("ШАНС ВЫПАДЕНИЯ") && !uiSource.includes("drop-preview-chance"), "Case detail cards must not expose individual drop odds");
assert(uiSource.includes("Средняя выплата") && uiSource.includes("Возврат игроку") && uiSource.includes("Маржа кейса"), "Case details are missing transparent economy metrics");
assert(box.id === 22, `Unexpected collector case ID: ${box.id}`);
assert(box.price === 1320, `Collector case price changed: ${box.price}`);
assert(box.drops.length === 72, `Expected 72 drops, found ${box.drops.length}`);
assert(new Set(box.drops.map((drop) => drop.itemId)).size === box.drops.length, "Duplicate item IDs in collector drop table");

const resolved = box.drops.map((drop) => {
  const item = catalog[drop.itemId];
  assert(Boolean(item), `Missing server catalog item ${drop.itemId}`);
  return { ...drop, item };
});
assert(resolved.every((drop) => drop.item && Number.isSafeInteger(drop.item.value) && drop.item.value > 0), "One or more drops have an invalid catalog value");

const clientContext = { window: {} };
vm.runInNewContext(clientSource + "\nglobalThis.__BRUH_DATA__ = { cases, catalog };", clientContext);
const clientData = clientContext.__BRUH_DATA__;
const clientBox = clientData.cases.find((entry) => entry.name === "Коллекционер BRUH");
assert(Boolean(clientBox), "Client data.js is missing Коллекционер BRUH");
if (clientBox) {
  assert(clientBox.price === box.price, "Client/server collector case prices differ");
  assert(clientBox.drops.length === box.drops.length, "Client/server collector drop counts differ");
  const clientByName = new Map(clientBox.drops.map((drop) => [clientData.catalog[drop.id]?.name, { ...drop, item: clientData.catalog[drop.id] }]));
  for (const drop of resolved) {
    const clientDrop = clientByName.get(drop.item.name);
    assert(Boolean(clientDrop), `Client snapshot is missing ${drop.item.name}`);
    if (!clientDrop) continue;
    assert(clientDrop.item.value === drop.item.value, `Client/server value mismatch for ${drop.item.name}`);
    assert(Math.abs(clientDrop.weight - drop.weight) < 0.00015, `Client/server odds mismatch for ${drop.item.name}`);
  }
}
const roster = manifest.agents;
assert(roster.length === 63, `Expected 63 manifest agents, found ${roster.length}`);
const agentRows = [];
for (const agent of roster) {
  const expectedName = `${agent.name} | ${agent.faction}`;
  const found = resolved.filter((drop) => drop.item?.name === expectedName);
  assert(found.length === 1, `Expected exactly one server drop for ${expectedName}, found ${found.length}`);
  if (found.length !== 1) continue;
  const drop = found[0];
  assert(drop.item.value === valueByTier[agent.tier], `Wrong value for ${expectedName}: ${drop.item.value}`);
  assert(drop.item.rarity === rarityByTier[agent.tier], `Wrong rarity for ${expectedName}: ${drop.item.rarity}`);
  agentRows.push({ ...drop, tier: agent.tier, rawWeight: rawWeightByTier[agent.tier] });
}

const miscRows = resolved.filter((drop) => !roster.some((agent) => drop.item?.name === `${agent.name} | ${agent.faction}`));
assert(miscRows.length === 9, `Expected 9 non-agent collectibles, found ${miscRows.length}`);
for (const drop of miscRows) {
  const rawWeight = miscRawWeight(drop.item.name);
  assert(rawWeight > 0, `Unknown collector item category: ${drop.item.name}`);
  drop.rawWeight = rawWeight;
}

const rawTotal = [...agentRows, ...miscRows].reduce((sum, drop) => sum + drop.rawWeight, 0);
const weightTotal = resolved.reduce((sum, drop) => sum + drop.weight, 0);
const expectedValue = resolved.reduce((sum, drop) => sum + drop.item.value * drop.weight / 100, 0);
const returnPercent = expectedValue / box.price * 100;
const marginPercent = 100 - returnPercent;

assert(Math.abs(weightTotal - 100) < 0.001, `Drop weights must total 100%, got ${weightTotal}`);
assert(Math.abs(returnPercent - 90.1) < 0.2, `Expected collector RTP near 90.1%, got ${returnPercent.toFixed(4)}%`);

for (const drop of [...agentRows, ...miscRows]) {
  const expectedWeight = drop.rawWeight / rawTotal * 100;
  assert(Math.abs(drop.weight - expectedWeight) < 0.0002, `Weight drift for ${drop.item.name}: expected ${expectedWeight.toFixed(4)}%, got ${drop.weight}%`);
}

// Exercise the cumulative weighted-roll boundaries for every configured drop.
function rollAt(needle) {
  let cursor = 0;
  for (const drop of box.drops) {
    cursor += drop.weight;
    if (needle < cursor) return drop.itemId;
  }
  return box.drops[box.drops.length - 1].itemId;
}
let cumulative = 0;
for (const drop of box.drops) {
  const midpoint = cumulative + drop.weight / 2;
  assert(rollAt(midpoint) === drop.itemId, `Weighted roll cannot select ${drop.item.name}`);
  cumulative += drop.weight;
}

const tierSummary = {};
for (const drop of agentRows) {
  tierSummary[drop.tier] ??= { count: 0, chance: 0, value: drop.item.value };
  tierSummary[drop.tier].count += 1;
  tierSummary[drop.tier].chance += drop.weight;
}

if (errors.length) {
  console.error("Collector balance validation failed:");
  for (const error of errors) console.error("- " + error);
  process.exitCode = 1;
} else {
  console.log("Collector balance validation passed.");
  console.log(`- ${resolved.length} unique drops; total chance ${weightTotal.toFixed(4)}%`);
  console.log(`- Expected payout: ${expectedValue.toFixed(2)} ₽ on a ${box.price} ₽ case`);
  console.log(`- Player return: ${returnPercent.toFixed(2)}%; case margin: ${marginPercent.toFixed(2)}%`);
  for (const [tier, stats] of Object.entries(tierSummary)) {
    console.log(`- ${tier}: ${stats.count} agents, combined chance ${stats.chance.toFixed(4)}%, value ${stats.value} ₽ each`);
  }
  console.log("- Client and server snapshots match for all 72 drops");
  console.log("- All 72 weighted-roll intervals are reachable");
  console.log("- UI hides individual drop odds while retaining payout and margin summaries");
  console.log("- All 63 agent names, factions, values, rarities and odds match the portrait manifest");
}
