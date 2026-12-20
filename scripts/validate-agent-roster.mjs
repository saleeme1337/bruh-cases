#!/usr/bin/env node
/**
 * Validate BRUH CASES' 63-agent collectible roster and portrait wiring.
 * Run from the repository root: node scripts/validate-agent-roster.mjs
 * Add --require-portraits after the new image assets have been generated.
 */
import fs from "node:fs";
import path from "node:path";
import process from "node:process";

const root = process.cwd();
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const fail = (message) => {
  console.error("FAIL:", message);
  process.exitCode = 1;
};
const assert = (condition, message) => {
  if (!condition) fail(message);
};

const data = read("data.js");
const ui = read("ui.js");
const html = read("index.html");
const atlas = read("assets/agents/agent-roster.svg");
const manifest = JSON.parse(read("assets/agents/portrait-manifest.json"));

const catalogMatch = data.match(
  /const cs2AgentCatalog\s*=\s*(\[[\s\S]*?\])\s*;\s*const agentTierData/
);
assert(Boolean(catalogMatch), "Could not locate cs2AgentCatalog in data.js");
if (!catalogMatch) process.exit(1);

const catalog = JSON.parse(catalogMatch[1]);
const rarityByTier = {
  Distinguished: "common",
  Exceptional: "uncommon",
  Superior: "epic",
  Master: "legend",
};

assert(catalog.length === 63, `Expected 63 catalog entries, found ${catalog.length}`);
assert(manifest.agents.length === 63, `Expected 63 manifest entries, found ${manifest.agents.length}`);
assert((atlas.match(/<g\b/g) || []).length === 63, "Atlas must contain exactly 63 portrait cells");

const assetPaths = new Set();
catalog.forEach(([name, side, faction, tier], index) => {
  const agent = manifest.agents[index];
  if (!agent) return fail(`Manifest is missing roster index ${index}`);
  assert(agent.index === index, `Wrong manifest index for ${name} at ${index}`);
  assert(agent.name === name, `Name mismatch at index ${index}: ${name}`);
  assert(agent.side === side, `Side mismatch for ${name}`);
  assert(agent.faction === faction, `Faction mismatch for ${name}`);
  assert(agent.tier === tier, `Tier mismatch for ${name}`);
  assert(agent.rarity === rarityByTier[tier], `Rarity mismatch for ${name}`);
  assert(agent.id === `agent-${String(index).padStart(2, "0")}`, `Bad stable ID at index ${index}`);
  assert(!assetPaths.has(agent.asset), `Duplicate future portrait path: ${agent.asset}`);
  assetPaths.add(agent.asset);
  assert(agent.visualBrief && agent.visualBrief.length > 20, `Missing visual brief for ${name}`);
});

for (const tier of Object.values(rarityByTier)) {
  assert(html.includes(`.collector-agent-portrait.rarity-${tier}`), `Missing CSS treatment for rarity ${tier}`);
}
assert(ui.includes("if(item.collectorItem)return collectorItemArt(item)"), "Collector item renderer does not dispatch to agent art");
assert(data.includes("collectorItems.slice(0,3).forEach"), "Legacy collector entries are not mapped");
assert(data.includes("cs2AgentCatalog.slice(3).forEach"), "Remaining agent entries are not mapped");
assert(data.includes("agentArtIndex:index+3"), "Agent atlas indices are not offset correctly");
assert(html.includes(".reel-art .collector-agent-portrait"), "Compact case-reel card styling is missing");
assert(html.includes(".bruh-skin-stage>.collector-agent-portrait"), "Collection card portrait sizing is missing");
assert(html.includes(".inventory-detail-art>.collector-agent-portrait"), "Inventory detail portrait sizing is missing");
assert(ui.includes("function collectorItemArt(item)"), "Agent card renderer is missing");
assert(ui.includes("agent-card-name"), "Agent card name label is missing");
assert(html.includes("bruh-agent-cards"), "Unified agent card stylesheet is missing");

if (process.argv.includes("--require-portraits")) {
  for (const asset of assetPaths) {
    assert(fs.existsSync(path.join(root, asset)), `Generated portrait not found: ${asset}`);
  }
}

if (process.exitCode) {
  console.error("Agent roster validation failed.");
} else {
  console.log("Agent roster validation passed.");
  console.log(`- ${catalog.length} catalog entries match the manifest`);
  console.log("- 63 atlas cells and 63 unique portrait destinations");
  console.log("- Names, factions, sides, tiers, rarity classes and card renderer verified");
  if (process.argv.includes("--require-portraits")) {
    console.log("- All 63 generated portrait files exist");
  } else {
    console.log("- Portrait file existence check skipped (generation pending)");
  }
}
