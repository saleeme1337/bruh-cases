#!/usr/bin/env node
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import vm from "node:vm";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const read = (name) => readFileSync(resolve(root, name), "utf8");
const files = ["data.js", "game.js", "state.js", "ui.js", "index.html"];
const sources = Object.fromEntries(files.map((name) => [name, read(name)]));
for (const [name, source] of Object.entries(sources)) if (name.endsWith(".js") || name.endsWith(".mjs")) new vm.Script(source, { filename: name });

const context = vm.createContext({ window: {} });
vm.runInContext(sources["data.js"] + "\nglobalThis.__auditData = { catalog, cases };", context);
const { catalog, cases } = context.__auditData;

// Audit every catalog record that feeds an item card.
const allowedRarities = new Set(["common", "uncommon", "rare", "epic", "legend", "mythic", "exclusive"]);
const catalogIssues = [];
const seenNames = new Set();
for (const [id, item] of catalog.entries()) {
  if (!item || typeof item.name !== "string" || !item.name.trim()) catalogIssues.push(`item #${id}: missing name`);
  if (!Number.isSafeInteger(item?.value) || item.value <= 0) catalogIssues.push(`item #${id}: invalid value`);
  if (!allowedRarities.has(item?.rarity)) catalogIssues.push(`item #${id}: invalid rarity ${item?.rarity}`);
  if (item?.name && seenNames.has(item.name)) catalogIssues.push(`item #${id}: duplicate name ${item.name}`);
  if (item?.name) seenNames.add(item.name);
  if (item?.image && typeof item.image !== "string") catalogIssues.push(`item #${id}: invalid image field`);
  if (typeof item?.image === "string" && item.image && !item.image.startsWith("https://")
    && !existsSync(resolve(root, item.image))) catalogIssues.push(`item #${id}: missing local art ${item.image}`);
  if (!item?.image && !item?.collectorItem && !item?.seasonExclusive && !item?.bruhOriginal) {
    catalogIssues.push(`item #${id}: no image and no dedicated art fallback`);
  }
}
if (catalogIssues.length) throw new Error("Catalog/card audit failed:\\n" + catalogIssues.join("\\n"));

const agentItems = catalog.filter((item) => item.category === "agent");
const agentArtIndexes = agentItems.map((item) => item.agentArtIndex).sort((a, b) => a - b);
if (agentItems.length !== 63 || agentArtIndexes.some((index, i) => index !== i)) {
  throw new Error("Agent card audit failed: expected 63 unique portrait-sheet slots 0–62");
}
const collectorCounts = Object.fromEntries(["graffiti", "pin", "music"].map((category) => [
  category, catalog.filter((item) => item.category === category && item.collectorItem).length
]));
if (Object.values(collectorCounts).some((count) => count < 3)) {
  throw new Error("Collector card audit failed: a collector category has fewer than three entries");
}

const collectorPriceIssues = [];
for (const [id, item] of catalog.entries()) {
  if (!item?.collectorItem) continue;
  if (!["agent", "graffiti", "pin", "music"].includes(item.category)) {
    collectorPriceIssues.push(`item #${id}: unknown collector category ${item.category}`);
  }
  const quote = item.marketQuote;
  if (!quote) continue; // Original BRUH collector content may intentionally have no external quote.
  const sourcePrice = Number.isFinite(quote.usd) ? quote.usd : quote.eur;
  const rate = quote.rate;
  if (!Number.isFinite(sourcePrice) || sourcePrice <= 0 || !Number.isFinite(rate) || rate <= 0) {
    collectorPriceIssues.push(`item #${id}: malformed market quote`);
    continue;
  }
  const expectedValue = Math.max(1, Math.round(sourcePrice * rate));
  if (item.value !== expectedValue) {
    collectorPriceIssues.push(`item #${id}: value ${item.value} does not match quote conversion ${expectedValue}`);
  }
  if (!quote.checked || !(quote.url || "").startsWith("https://")) {
    collectorPriceIssues.push(`item #${id}: market quote lacks a check date or HTTPS source`);
  }
}
if (collectorPriceIssues.length) {
  throw new Error("Collector market-reference audit failed:\\n" + collectorPriceIssues.join("\\n"));
}
const collectorCaseCategory = { agent: "Агенты CS2", graffiti: "Граффити", pin: "Значки", music: "Музыкальные наборы" };
for (const [category, caseName] of Object.entries(collectorCaseCategory)) {
  const box = cases.find((entry) => entry.name === caseName);
  if (!box) throw new Error(`Missing dedicated collector case: ${caseName}`);
  const included = new Set(box.drops.map((drop) => drop.id));
  const missing = catalog.map((item, id) => ({ item, id }))
    .filter(({ item }) => item.collectorItem && item.category === category)
    .filter(({ id }) => !included.has(id));
  if (missing.length) {
    throw new Error(`${caseName}: ${missing.length} collector cards are not obtainable from its dedicated case`);
  }
}
for (const box of cases) {
  const ids = box.drops.map((drop) => drop.id);
  if (new Set(ids).size !== ids.length) throw new Error(`${box.name}: duplicate reward IDs`);
  if (ids.some((id) => !Number.isInteger(id) || !catalog[id])) throw new Error(`${box.name}: reward points outside catalog`);
  if (!Number.isSafeInteger(box.price) || box.price <= 0) throw new Error(`${box.name}: invalid case price`);
}
const game = sources["game.js"];
const helperStart = game.indexOf("function getBalancedContractDistribution");
const helperEnd = game.indexOf("function formatUpgradeChance", helperStart);
if (helperStart < 0 || helperEnd < 0) throw new Error("Contract distribution helpers not found");
vm.runInContext(game.slice(helperStart, helperEnd) + "\nglobalThis.__contract = { getBalancedContractDistribution, pickBalancedContractDrop, isTradeUpContractAllowed };", context);
const contract = context.__contract;

const starterCaseNames=["Первый шаг","Арсенал","Охотник","Снайперский"];
const starterCases=starterCaseNames.map(name=>cases.find(box=>box.name===name));
if(starterCases.some(box=>!box||box.drops.length!==10)){
  throw new Error("Starter case diversity audit failed: each starter case must contain 10 drops");
}
for(let left=0;left<starterCases.length;left++){
  for(let right=left+1;right<starterCases.length;right++){
    const leftIds=new Set(starterCases[left].drops.map(drop=>drop.id));
    const overlap=starterCases[right].drops.filter(drop=>leftIds.has(drop.id)).length;
    if(overlap>1)throw new Error(`Starter case overlap too high: ${starterCases[left].name} / ${starterCases[right].name} share ${overlap} drops`);
  }
}
const caseRows = cases.map((box) => {
  const total = box.drops.reduce((sum, drop) => sum + drop.weight, 0);
  const expected = box.drops.reduce((sum, drop) => sum + drop.weight * catalog[drop.id].value, 0) / total;
  const returnPct = expected / box.price * 100;
  if (Math.abs(total - 100) > 0.001) throw new Error(`${box.name}: drop weights total ${total}`);
  if (Math.abs(returnPct - 90) > 0.2) throw new Error(`${box.name}: expected return ${returnPct.toFixed(2)}%`);
  return { name: box.name, price: box.price, items: box.drops.length, returnPct: +returnPct.toFixed(2) };
});

const nextRarity = { rare: "epic", epic: "legend", legend: "mythic" };
const contractChecks = [];
for (const [sourceRarity, targetRarity] of Object.entries(nextRarity)) {
  const basePool = catalog.map((item, id) => ({ item, id }))
    .filter(({ item }) => item.rarity === targetRarity && !item.seasonExclusive
      && Number.isSafeInteger(item.value) && item.value > 0);
  for (const stake of [1000, 5000, 10000, 50000, 100000, 500000]) {
    const pool = basePool;
    const distribution = contract.getBalancedContractDistribution(pool, stake);
    const allowed = contract.isTradeUpContractAllowed(distribution, stake);
    if (allowed !== (!!distribution && distribution.expectedValue >= stake * 0.80 && distribution.expectedValue <= stake * 0.95)) throw new Error("Contract eligibility helper returned an inconsistent result");
    if (distribution) {
      const weightTotal = distribution.weights.reduce((sum, weight) => sum + weight, 0);
      if (distribution.weights.length !== pool.length || distribution.weights.some((weight) => !Number.isFinite(weight) || weight < 0)
        || Math.abs(weightTotal - 100) > 0.001) throw new Error("Contract probability weights are invalid");
      if (distribution.minValue !== Math.min(...pool.map((entry) => entry.item.value))
        || distribution.maxValue !== Math.max(...pool.map((entry) => entry.item.value))) throw new Error("Contract payout range is inaccurate");
      const ordered = pool.map((entry, index) => ({ value: entry.item.value, weight: distribution.weights[index] }))
        .sort((left, right) => left.value - right.value);
      for (let index = 1; index < ordered.length; index++) {
        if (ordered[index].value > ordered[index - 1].value
          && ordered[index].weight > ordered[index - 1].weight + 0.000001) {
          throw new Error(`Expensive contract reward has a higher probability: ${sourceRarity}, stake ${stake}`);
        }
      }
      if (distribution.expectedValue < distribution.minValue - 0.001 || distribution.expectedValue > distribution.maxValue + 0.001) {
        throw new Error("Contract expected return is outside the possible payout range");
      }
    }
    contractChecks.push({ sourceRarity, stake, candidates: pool.length,
      expectedReturnPct: distribution ? +(distribution.expectedValue / stake * 100).toFixed(2) : null,
      allowed });
  }
}
const realContractCombinationChecks = [];
for (const [sourceRarity, targetRarity] of Object.entries(nextRarity)) {
  const inputs = catalog.filter((item) => item.rarity === sourceRarity && !item.seasonExclusive
    && Number.isSafeInteger(item.value) && item.value > 0).map((item) => item.value).sort((a, b) => a - b);
  const rewardPool = catalog.map((item, id) => ({ item, id }))
    .filter(({ item }) => item.rarity === targetRarity && !item.seasonExclusive
      && Number.isSafeInteger(item.value) && item.value > 0);
  const sampledStakes = new Set();
  // Deterministic stratified sample avoids enumerating tens of millions of five-item combinations
  // as the real catalog grows, while covering low, middle, high and mixed-value stakes.
  for (const quantile of [0, .05, .1, .25, .5, .75, .9, .95, 1]) {
    const start = Math.floor((inputs.length - 5) * quantile);
    sampledStakes.add(inputs.slice(start, start + 5).reduce((sum, value) => sum + value, 0));
  }
  const offsets = [3, 11, 19, 29, 41];
  const strides = [17, 31, 47, 67, 89];
  for (let sample = 0; sample < 512; sample++) {
    const stake = offsets.reduce((sum, offset, index) =>
      sum + inputs[(sample * strides[index] + offset) % inputs.length], 0);
    sampledStakes.add(stake);
  }
  let total = 0, eligible = 0, below80 = 0, above95 = 0, invalid = 0;
  let minStake = Infinity, maxStake = 0, minEligibleReturn = Infinity, maxEligibleReturn = 0;
  for (const stake of sampledStakes) {
    total++;
    minStake = Math.min(minStake, stake);
    maxStake = Math.max(maxStake, stake);
    const distribution = contract.getBalancedContractDistribution(rewardPool, stake);
    if (!distribution) { invalid++; continue; }
    const allowed = contract.isTradeUpContractAllowed(distribution, stake);
    const returnPct = distribution.expectedValue / stake * 100;
    if (allowed) {
      eligible++;
      minEligibleReturn = Math.min(minEligibleReturn, returnPct);
      maxEligibleReturn = Math.max(maxEligibleReturn, returnPct);
      if (returnPct < 80 - 0.001 || returnPct > 95 + 0.001) {
        throw new Error(`Sampled real input combination escaped the 80–95% return band: ${sourceRarity}, stake ${stake}`);
      }
    } else if (returnPct < 80) below80++;
    else if (returnPct > 95) above95++;
    else throw new Error(`Contract eligibility mismatch for ${sourceRarity}, stake ${stake}`);
  }
  if (!total || eligible + below80 + above95 + invalid !== total) {
    throw new Error(`Incomplete sampled contract audit for ${sourceRarity}`);
  }
  realContractCombinationChecks.push({
    sourceRarity, targetRarity, inputItems: inputs.length,
    sampling: "512 deterministic mixed-value combinations plus nine quantile boundaries",
    sampledStakes: total, eligible, eligiblePct: +(eligible / total * 100).toFixed(2),
    below80, above95, invalid, stakeRange: [minStake, maxStake],
    eligibleReturnPctRange: eligible ? [+minEligibleReturn.toFixed(2), +maxEligibleReturn.toFixed(2)] : null
  });
}

const loadPendingDrop = (pendingDrop) => {
  const saved = JSON.stringify({ schemaVersion: 3, balance: 1000, pendingDrop });
  const storage = {
    getItem: (key) => key === "bruhDemo" ? saved : null,
    setItem: () => {}
  };
  const stateContext = vm.createContext({ window: {}, localStorage: storage, console: { warn: () => {} } });
  vm.runInContext(sources["data.js"], stateContext);
  vm.runInContext(sources["state.js"] + "\nglobalThis.__loadedState = state;", stateContext);
  return stateContext.__loadedState.pendingDrop;
};
const validCaseIndex = cases.findIndex((box) => box.drops.length > 0);
const validDropId = cases[validCaseIndex].drops[0].id;
const restoredPendingDrop = loadPendingDrop({ id: validDropId, caseIndex: validCaseIndex });
if (!restoredPendingDrop || restoredPendingDrop.id !== validDropId) throw new Error("Valid interrupted case opening was not restored");
const invalidDropId = catalog.findIndex((item, id) => !cases[validCaseIndex].drops.some((drop) => drop.id === id));
if (invalidDropId < 0 || loadPendingDrop({ id: invalidDropId, caseIndex: validCaseIndex }) !== null) {
  throw new Error("Pending reward outside the selected case pool was accepted");
}
if (loadPendingDrop({ id: validDropId, caseIndex: 999 }) !== null) throw new Error("Pending reward with invalid case index was accepted");

const upgradeChecks = [];
for (const sourceValue of [100, 350, 1200, 5200, 25000]) {
  for (const multiplier of [2, 5, 10]) {
    const targetValue = sourceValue * multiplier;
    const chance = sourceValue / targetValue * 100;
    const expectedValue = chance / 100 * targetValue;
    if (Math.abs(expectedValue - sourceValue) > 0.000001) throw new Error("Upgrade expected value drift");
    const fee = Math.ceil(sourceValue * 0.15 * (1 - chance / 100) * 1.10);
    const expectedProtection = sourceValue * 0.15 * (1 - chance / 100);
    if (fee + 0.000001 < expectedProtection * 1.10) throw new Error("Insurance margin below 10%");
    upgradeChecks.push({ sourceValue, multiplier, chancePct: chance, expectedReturnPct: 100,
      insuranceMarkupPct: +((fee / Math.max(0.000001, expectedProtection) - 1) * 100).toFixed(2) });
  }
}
const jackpotChecks = [];
for (const mine of [100, 1000, 10000]) {
  for (const botRatio of [0.5, 1, 2.5]) {
    const total = mine + Math.ceil(mine * botRatio);
    const expectedPayout = mine / total * Math.floor(total * 0.95);
    const returnPct = expectedPayout / mine * 100;
    if (returnPct > 95.001 || returnPct < 94.0) throw new Error("Jackpot house edge is not near 5%");
    jackpotChecks.push({ mine, botRatio, returnPct: +returnPct.toFixed(3) });
  }
}
if (!/isTradeUpContractAllowed\(distribution,stake\)/.test(game)) throw new Error("Trade-up guard helper is not used by game flow");
if (!game.includes('action==="sell"&&item.seasonExclusive')) throw new Error("Season-exclusive case drops can be sold");
if (!sources["ui.js"].includes('sellDropBtn").disabled=!!item.seasonExclusive')) throw new Error("Season-exclusive reward is not keep-only in the UI");
if (!/isTradeUpContractAllowed\(distribution,stake\)/.test(sources["ui.js"])) throw new Error("Trade-up guard helper is not used by UI");
if (/value<=cap/.test(game) || /value<=cap/.test(sources["ui.js"])) throw new Error("Trade-up pool still excludes jackpot-tier rewards");
if (!game.includes("distribution.expectedValue<=stake*.95")) throw new Error("Trade-up upper expected-return guard missing");
if (!/drops\.some\(drop=>drop&&drop\.id===savedPendingDrop\.id\)/.test(sources["state.js"])) throw new Error("Pending case reward is not checked against its case pool");
if (!sources["ui.js"].includes('modal.classList.add("show","revealed");modal.setAttribute("aria-hidden","false")')) throw new Error("Recovered case reward modal is not made visible");
const validContract = (expectedValue, minValue = 500, maxValue = 1500, weights = [100]) => ({ weights, expectedValue, minValue, maxValue });
if (contract.isTradeUpContractAllowed(null, 1000)
  || contract.isTradeUpContractAllowed(validContract(799), 1000)
  || !contract.isTradeUpContractAllowed(validContract(800), 1000)
  || !contract.isTradeUpContractAllowed(validContract(950), 1000)
  || contract.isTradeUpContractAllowed(validContract(951), 1000)
  || contract.isTradeUpContractAllowed(validContract(900, 950, 1000), 1000)
  || !contract.isTradeUpContractAllowed(validContract(900, 500, 1500, [50, 50]), 1000)
  || contract.isTradeUpContractAllowed(validContract(900, 500, 1500, [100, -1]), 1000)
  || contract.isTradeUpContractAllowed(validContract(900, 1000, 500), 1000)
  || contract.getBalancedContractDistribution([{ item: { value: 10.5 } }], 1000) !== null
  || contract.pickBalancedContractDrop([{ item: { value: 100 } }], 1000, { weights: [100], expectedValue: 900, minValue: 100, maxValue: 100 }) !== null) {
  throw new Error("Trade-up 80–95% return band/input validation failed");
}
if (!game.includes("if(!window.confirm(confirmText))return;")) throw new Error("Irreversible trade-up confirmation missing");
if (!sources["index.html"].includes('id="contractPoolCount"') || !sources["index.html"].includes('id="contractPoolRange"')
  || !sources["index.html"].includes('id="contractPoolReturn"') || !sources["index.html"].includes('id="contractPoolStake"')) {
  throw new Error("Trade-up preview panel is incomplete");
}
if (!sources["index.html"].includes('id="contractPoolItems"') || !sources["ui.js"].includes('weight.toFixed(3)')) {
  throw new Error("Trade-up precise reward odds list is missing");
}
if (!sources["index.html"].includes('id="contractPoolBreakEven"') || !sources["ui.js"].includes('breakEvenPct.toFixed(3)')) {
  throw new Error("Trade-up break-even probability preview is missing");
}
if (!sources["ui.js"].includes('contractPoolCount') || !sources["ui.js"].includes('contractPoolRange')
  || !sources["ui.js"].includes('contractPoolReturn') || !sources["ui.js"].includes('contractPoolStake')) {
  throw new Error("Trade-up preview values are not updated by inventory UI");
}
if (!sources["ui.js"].includes("function findContractSwapSuggestion(")
  || !sources["ui.js"].includes("function applyContractSwapSuggestion(")
  || !sources["index.html"].includes('id="contractSuggestion"')) {
  throw new Error("Actionable trade-up replacement hints are missing");
}
if (!sources["ui.js"].includes("isTradeUpContractAllowed(distribution,nextStake)")
  || !sources["ui.js"].includes("Одной заменой из текущего инвентаря")) {
  throw new Error("Trade-up suggestions do not validate replacement affordability or explain unavailable swaps");
}
if (!game.includes('action==="sell"&&item.value>=10000&&!window.confirm("ДОРОГОЙ ДРОП')
  || !game.includes('Продажа необратима. Точно продать?')
  || !game.includes('ДОРОГОЙ ПРЕДМЕТ\\n\\n')
  || !game.includes('ВНИМАНИЕ: среди них дорогие предметы:\\n')) {
  throw new Error("High-value sale confirmations or readable line breaks are missing");
}
if (!sources["ui.js"].includes('format:"BRUH_CASES_SAVE"')
  || !sources["index.html"].includes('id="saveExportBtn"')
  || !sources["index.html"].includes('id="saveImportInput"')
  || !sources["ui.js"].includes("candidate.syncUpdatedAt=Date.now()")
  || !sources["ui.js"].includes('localStorage.setItem("bruhDemoPreImportBackup",previous)')) {
  throw new Error("Save export/import or pre-import backup protection is missing");
}
if (!/80–95%/.test(sources["index.html"])) throw new Error("Contract 80–95% return disclosure missing");
if (/drop-chip|case-drops|Средний возврат|expectedReturn|d\.weight\}%/.test(sources["ui.js"])) throw new Error("Drop odds still appear in case UI");

console.log(JSON.stringify({
  syntax: "PASS",
  catalogItems: catalog.length,
  itemCards: "PASS",
  agentPortraits: agentItems.length,
  collectorCounts,
  cases: caseRows.length,
  caseReturnChecks: caseRows,
  contractGuard: "PASS",
  contractChecks,
  pendingDropRecovery: "PASS",
  noVisibleCaseOdds: "PASS"
}, null, 2));
