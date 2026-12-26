import assert from "node:assert/strict";
import { chromium } from "playwright";

const browser = await chromium.launch({ headless: true });
const pageErrors = [];
let testedCaseCount = 0;
const viewports = [
  { name: "desktop", width: 1440, height: 1000 },
  { name: "mobile", width: 390, height: 844 },
  { name: "small-mobile", width: 320, height: 740 }
];

try {
  for (const viewport of viewports) {
    const page = await browser.newPage({ viewport: { width: viewport.width, height: viewport.height }, acceptDownloads: true });
    page.on("pageerror", (error) => pageErrors.push(viewport.name + ": " + error.message));
    await page.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.protocol === "blob:" || url.protocol === "data:" || url.hostname === "127.0.0.1" || url.hostname === "localhost") return route.continue();
      return route.abort();
    });

    await page.goto("http://127.0.0.1:4173/index.html", { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => window.switchTab && document.querySelectorAll("#caseGrid .case-card").length === cases.length, null, { timeout: 15000 });

    testedCaseCount = await page.evaluate(() => cases.length);
    assert.equal(await page.locator("#caseGrid .case-card").count(), testedCaseCount, "all configured cases should render");
    await page.evaluate(() => window.switchTab("collection", false));
    assert.equal(await page.locator("#collectionGrid .collection-skin-card").count(), 60,
      "collection should initially render one page of cards");
    await page.locator("#collectionCategory").selectOption("graffiti");
    assert.equal(await page.locator("#collectionGrid .collection-skin-card").count(), 60,
      "category filter should render the first graffiti page");
    assert.equal(await page.locator("#collectionGrid .collection-skin-card:not([data-category='graffiti'])").count(), 0,
      "category filter should not leak items from other categories");
    await page.locator("#collectionSearch").fill("BRUH Anthem");
    await page.locator("#collectionCategory").selectOption("music");
    assert.equal(await page.locator("#collectionGrid .collection-skin-card").count(), 1,
      "collection search should find a named music kit");
    await page.locator("#collectionSearch").fill("");
    await page.locator("#collectionCategory").selectOption("all");
    await page.evaluate(() => {
      while (!document.getElementById("collectionLoadMore").hidden) window.loadMoreCollectionItems();
    });
    assert.equal(await page.locator("#collectionGrid .collection-skin-card").count(), await page.evaluate(() => catalog.length),
      "collection pagination should expose every catalog card");
    const collectionArtCoverage = await page.locator("#collectionGrid .collection-skin-card .bruh-skin-stage")
      .evaluateAll(stages => stages.filter(stage => !!stage.querySelector(".item-art")).length);
    assert.equal(collectionArtCoverage, await page.evaluate(() => catalog.length),
      "every collection card should include item artwork or its fallback");
    const artCoverage = await page.evaluate(() => ({
      expectedGenerated: catalog.filter(item => !item.image && !item.collectorItem && !item.seasonExclusive).length,
      generated: document.querySelectorAll("#collectionGrid .collection-skin-card .generated-skin-art").length,
      agentPortraits: document.querySelectorAll("#collectionGrid .collection-skin-card .collector-agent-portrait").length,
      collectorCounts: Object.fromEntries(["graffiti", "pin", "music"].map(category =>
        [category, catalog.filter(item => item.collectorItem && item.category === category).length]))
    }));
    assert.ok(artCoverage.generated >= artCoverage.expectedGenerated,
      "every skin without a market image should receive an illustrated fallback; unavailable remote images may add more: " + JSON.stringify(artCoverage));
    assert.equal(artCoverage.agentPortraits, 63, "all 63 agents should have individual portrait artwork");
    assert.deepEqual(artCoverage.collectorCounts, { graffiti: 102, pin: 48, music: 80 },
      "every imported collector item should render with category artwork");
    const imageFallbackWorks = await page.evaluate(() => {
      const image = document.querySelector("#collectionGrid .collection-skin-card .skin-image-art img");
      if (!image) return false;
      const art = image.parentElement;
      image.dispatchEvent(new Event("error"));
      return art.classList.contains("is-fallback") && !!art.querySelector(".generated-skin-art") && !art.querySelector("img");
    });
    assert.equal(imageFallbackWorks, true, "unavailable market image should switch to the generated item illustration");
    assert.equal(await page.locator("#caseGrid .drop-chip, #caseGrid .case-drops").count(), 0, "case tiles must not show drop odds");
    await page.evaluate(() => window.switchTab("cases", false));

    await page.locator("#caseGrid .case-open-btn").first().click();
    await page.waitForSelector("#caseModal.show");
    assert.equal(await page.locator("#caseDetailsGrid .drop-preview-chance").count(), 0, "case details must not show drop odds");
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => !document.getElementById("caseModal").classList.contains("show"));

    for (let caseIndex = 0; caseIndex < testedCaseCount; caseIndex++) {
      const expectedDrops = await page.evaluate(index => cases[index].drops.length, caseIndex);
      await page.evaluate(index => window.showCaseDetails(index), caseIndex);
      await page.waitForSelector("#caseModal.show");
      assert.equal(await page.locator("#caseDetailsGrid .bruh-skin-card").count(), expectedDrops,
        "case details should render every reward for case #" + caseIndex);
      assert.equal(await page.locator("#caseDetailsGrid .drop-preview-chance").count(), 0,
        "case details must keep drop odds hidden for case #" + caseIndex);
      const cardsWithArt = await page.locator("#caseDetailsGrid .bruh-skin-stage")
        .evaluateAll(stages => stages.filter(stage => !!stage.querySelector(".item-art")).length);
      assert.equal(cardsWithArt, expectedDrops,
        "every reward card should show artwork or fallback in case #" + caseIndex);
      await page.evaluate(() => window.closeCaseDetails());
      await page.waitForFunction(() => !document.getElementById("caseModal").classList.contains("show"));
    }

    for (const tab of ["cases", "inventory", "upgrade", "market", "jackpot", "pass", "daily", "profile", "modes", "collection", "ref", "admin"]) {
      await page.evaluate((name) => window.switchTab(name, false), tab);
      await page.waitForTimeout(80);
      const widths = await page.evaluate(() => ({
        viewport: document.documentElement.clientWidth,
        document: document.documentElement.scrollWidth
      }));
      assert.ok(widths.document <= widths.viewport + 1,
        viewport.name + " horizontal overflow on " + tab + ": " + JSON.stringify(widths));
      if (tab === "profile") {
        const saveTools = await page.evaluate(() => {
          const card = document.querySelector(".save-tools-card");
          return card ? { width: card.clientWidth, scrollWidth: card.scrollWidth } : null;
        });
        assert.ok(saveTools && saveTools.scrollWidth <= saveTools.width + 1,
          viewport.name + " save tools should fit inside the profile layout: " + JSON.stringify(saveTools));
      }
    }

    if (viewport.name === "desktop") {
      const upgradeSetup = await page.evaluate(() => {
        let sourceId = -1, targetId = -1;
        for (let id = 0; id < catalog.length && sourceId < 0; id++) {
          const source = catalog[id];
          if (!source || source.seasonExclusive || !Number.isSafeInteger(source.value) || source.value < 100) continue;
          const target = catalog.findIndex(item => item && !item.seasonExclusive && item.value >= source.value * 2);
          if (target >= 0) { sourceId = id; targetId = target; }
        }
        if (sourceId < 0 || targetId < 0) throw new Error("No valid ×2 upgrade pair exists in the catalog");
        const saved = JSON.parse(localStorage.getItem("bruhDemo") || "{}");
        saved.balance = 10000;
        saved.inventory = [sourceId];
        saved.pendingDrop = null;
        localStorage.setItem("bruhDemo", JSON.stringify(saved));
        return { sourceId, targetId, sourceValue: catalog[sourceId].value, targetValue: catalog[targetId].value };
      });
      await page.reload({ waitUntil: "domcontentloaded" });
      await page.waitForFunction(() => window.switchTab && document.querySelectorAll("#caseGrid .case-card").length === cases.length);
      await page.evaluate(() => window.switchTab("upgrade", false));
      await page.evaluate(({ sourceId, targetId }) => {
        window.selectUpgradeSource(0);
        window.selectUpgradeTarget(targetId);
        window.__bruhOriginalSleep = window.sleep;
        window.__bruhOriginalRandom = Math.random;
        window.sleep = async () => {};
        Math.random = () => 0;
      }, upgradeSetup);
      assert.equal(await page.locator("#upgradeBtn").isDisabled(), false,
        "valid ×2 upgrade should enable the execute button");
      await page.locator("#upgradeBtn").click();
      await page.waitForFunction((targetId) => state.inventory.includes(targetId) && state.stats.upgrades === 1 && state.stats.wins === 1,
        upgradeSetup.targetId, { timeout: 5000 });
      const upgradeResult = await page.evaluate(() => ({
        inventory: state.inventory.slice(),
        upgrades: state.stats.upgrades,
        wins: state.stats.wins,
        losses: state.stats.losses,
        balance: state.balance
      }));
      assert.deepEqual(upgradeResult.inventory, [upgradeSetup.targetId], "winning upgrade should replace the source item with the target");
      assert.equal(upgradeResult.upgrades, 1, "upgrade should increment the attempt counter");
      assert.equal(upgradeResult.wins, 1, "winning upgrade should increment wins");
      assert.equal(upgradeResult.losses, 0, "winning upgrade should not increment losses");
      assert.equal(upgradeResult.balance, 10000, "uninsured upgrade should not charge the wallet");
      await page.evaluate(() => {
        if (window.__bruhOriginalSleep) window.sleep = window.__bruhOriginalSleep;
        if (window.__bruhOriginalRandom) Math.random = window.__bruhOriginalRandom;
      });

      const marketSetup = await page.evaluate(() => {
        const saved = JSON.parse(localStorage.getItem("bruhDemo") || "{}");
        saved.balance = 10000;
        saved.inventory = [16];
        saved.market = { listings: [], nextId: 1 };
        saved.pendingDrop = null;
        localStorage.setItem("bruhDemo", JSON.stringify(saved));
        return { itemId: 16, price: catalog[16].value };
      });
      await page.reload({ waitUntil: "domcontentloaded" });
      await page.waitForFunction(() => window.switchTab && document.querySelectorAll("#caseGrid .case-card").length === cases.length);
      await page.evaluate(() => window.switchTab("market", false));
      const initialMarketListings = await page.evaluate(() => state.market.listings.length);
      await page.locator("#marketItem").selectOption("0");
      await page.locator("#marketPrice").fill(String(marketSetup.price));
      await page.locator("#marketListBtn").click();
      await page.evaluate(() => renderMarket());
      assert.equal(await page.evaluate(() => state.market.listings.filter(listing => listing.owner === "player").length), 1,
        "market should create one player listing from an inventory item");
      assert.equal(await page.evaluate(() => state.market.listings.length), initialMarketListings + 1,
        "creating a player listing should add exactly one market entry");
      assert.equal(await page.evaluate(() => state.inventory.length), 0,
        "market listing should move the item out of inventory");
      page.once("dialog", async dialog => {
        assert.match(dialog.message(), /без комиссии/);
        await dialog.accept();
      });
      await page.locator("#marketOwnListings button").first().click();
      await page.evaluate(() => renderMarket());
      const marketSale = await page.evaluate(() => ({
        balance: state.balance,
        inventory: state.inventory.slice(),
        listings: state.market.listings.length,
        sales: state.stats.sales
      }));
      assert.equal(marketSale.balance, 10000 + marketSetup.price,
        "bot buyout should pay 100% of the listed item's base value");
      assert.deepEqual(marketSale.inventory, [], "bot buyout should not return the sold item to inventory");
      assert.equal(marketSale.listings, initialMarketListings, "bot buyout should remove only the player listing");
      assert.equal(marketSale.sales, 1, "bot buyout should increment sales");

      await page.evaluate(() => {
        const saved = JSON.parse(localStorage.getItem("bruhDemo") || "{}");
        saved.balance = 10000;
        saved.jackpot = { entries: [], lastResult: "", botRatios: null, difficulty: "normal", history: [] };
        localStorage.setItem("bruhDemo", JSON.stringify(saved));
      });
      await page.reload({ waitUntil: "domcontentloaded" });
      await page.waitForFunction(() => window.switchTab && document.querySelectorAll("#caseGrid .case-card").length === cases.length);
      await page.evaluate(() => window.switchTab("jackpot", false));
      await page.locator("#jackpotBet").fill("500");
      await page.locator("#jackpotJoin").click();
      const jackpotJoin = await page.evaluate(() => ({
        balance: state.balance,
        mine: state.jackpot.entries.filter(entry => entry.name === "Ты").reduce((sum, entry) => sum + entry.amount, 0),
        entries: state.jackpot.entries.length
      }));
      assert.equal(jackpotJoin.balance, 9500, "joining jackpot should debit the selected stake");
      assert.equal(jackpotJoin.mine, 500, "jackpot should retain the player's exact stake");
      assert.ok(jackpotJoin.entries >= 1, "jackpot should contain the player's entry");

    }

    const tradeUpSetup = await page.evaluate(() => {
      const transitions = [{ source: "rare", target: "epic" }, { source: "epic", target: "legend" }, { source: "legend", target: "mythic" }];
      let viable = null;
      for (const { source, target } of transitions) {
        const sourceItems = catalog.map((item, id) => ({ item, id }))
          .filter(({ item }) => item && item.rarity === source && !item.seasonExclusive && Number.isSafeInteger(item.value) && item.value > 0)
          .sort((a, b) => a.item.value - b.item.value);
        const targetPool = catalog.map((item, id) => ({ item, id })).filter(({ item }) => item && item.rarity === target && !item.seasonExclusive && Number.isSafeInteger(item.value) && item.value > 0);
        for (const candidate of sourceItems) {
          const stake = candidate.item.value * 5;
          const distribution = getBalancedContractDistribution(targetPool, stake);
          if (isTradeUpContractAllowed(distribution, stake)) {
            viable = { id: candidate.id, source, target, stake };
            break;
          }
        }
        if (viable) break;
      }
      if (!viable) throw new Error("No valid 80–95% trade-up scenario exists in the catalog");
      const saved = JSON.parse(localStorage.getItem("bruhDemo") || "{}");
      saved.inventory = Array(5).fill(viable.id);
      saved.pendingDrop = null;
      localStorage.setItem("bruhDemo", JSON.stringify(saved));
      return viable;
    });
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => window.switchTab && document.querySelectorAll("#caseGrid .case-card").length === cases.length);
    await page.evaluate(() => window.switchTab("inventory", false));
    await page.waitForFunction(() => document.querySelectorAll("#inventoryList .bruh-skin-card").length === 5);
    const contractCheckboxes = page.locator("#inventoryList .bruh-skin-select input");
    for (let index = 0; index < 5; index++) await contractCheckboxes.nth(index).check();
    await page.waitForFunction(() => document.getElementById("contractPoolStake")?.textContent !== "—");
    const contractPreview = await page.evaluate(() => ({
      stake: document.getElementById("contractPoolStake").textContent,
      count: document.getElementById("contractPoolCount").textContent,
      returned: document.getElementById("contractPoolReturn").textContent,
      range: document.getElementById("contractPoolRange").textContent,
      breakEven: document.getElementById("contractPoolBreakEven").textContent
    }));
    assert.match(contractPreview.stake, /₽/, "trade-up preview should show the stake");
    assert.match(contractPreview.count, /предметов/, "trade-up preview should show pool size");
    assert.match(contractPreview.returned, /%/, "trade-up preview should show expected return");
    assert.match(contractPreview.range, /–/, "trade-up preview should show the payout range");
    assert.match(contractPreview.breakEven, /%/, "trade-up preview should show the chance to receive at least the stake");
    assert.equal(await page.locator("#contractBtn").isDisabled(), false, "valid trade-up contract should be enabled");
    await page.locator("#contractPoolDetails summary").click();
    const rewardRows = page.locator("#contractPoolItems .contract-pool-row");
    const rewardCount = await rewardRows.count();
    assert.ok(rewardCount > 0, "trade-up preview should list possible rewards");
    const probabilityTotal = (await page.locator("#contractPoolItems .contract-pool-row em").allTextContents())
      .reduce((sum, label) => sum + Number(label.replace("%", "").replace(",", ".")), 0);
    assert.ok(Math.abs(probabilityTotal - 100) < 0.05,
      "displayed trade-up reward probabilities should total 100%, got " + probabilityTotal);
    const jackpotRows = await rewardRows.evaluateAll(rows => rows.map(row => ({
      value: Number(row.querySelector("b")?.textContent.replace(/[^0-9]/g, "") || 0),
      odds: Number(row.querySelector("em")?.textContent.replace("%", "").replace(",", ".") || 0)
    })));
    assert.ok(jackpotRows.some(row => row.value > tradeUpSetup.stake && row.odds > 0),
      "trade-up pool should show at least one above-stake jackpot outcome with a visible non-zero chance");
    const calculatedBreakEven = jackpotRows.filter(row => row.value >= tradeUpSetup.stake)
      .reduce((sum, row) => sum + row.odds, 0);
    const displayedBreakEven = Number(contractPreview.breakEven.replace("%", "").replace(",", "."));
    assert.ok(Math.abs(calculatedBreakEven - displayedBreakEven) < 0.01,
      "displayed break-even chance should match the listed reward odds");

    const swapScenario = await page.evaluate(() => {
      const transitions = [{ source: "rare", target: "epic" }, { source: "epic", target: "legend" }, { source: "legend", target: "mythic" }];
      for (const { source, target } of transitions) {
        const sourceItems = catalog.map((item, id) => ({ item, id }))
          .filter(({ item }) => item && item.rarity === source && !item.seasonExclusive && Number.isSafeInteger(item.value) && item.value > 0);
        const targetPool = catalog.map((item, id) => ({ item, id }))
          .filter(({ item }) => item && item.rarity === target && !item.seasonExclusive && Number.isSafeInteger(item.value) && item.value > 0);
        for (const a of sourceItems) {
          const baseStake = a.item.value * 5;
          if (isTradeUpContractAllowed(getBalancedContractDistribution(targetPool, baseStake), baseStake)) continue;
          for (const b of sourceItems) {
            if (a.id === b.id || a.item.value === b.item.value) continue;
            const swappedStake = a.item.value * 4 + b.item.value;
            if (!isTradeUpContractAllowed(getBalancedContractDistribution(targetPool, swappedStake), swappedStake)) continue;
            const saved = JSON.parse(localStorage.getItem("bruhDemo") || "{}");
            saved.inventory = [b.id].concat(Array(5).fill(a.id));
            saved.pendingDrop = null;
            localStorage.setItem("bruhDemo", JSON.stringify(saved));
            return { source, target, fromId: a.id, toId: b.id, stake: baseStake };
          }
        }
      }
      return null;
    });
    assert.ok(swapScenario, "catalog should contain a blocked contract that becomes valid after one owned-item swap");
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => window.switchTab && document.querySelectorAll("#caseGrid .case-card").length === cases.length);
    await page.evaluate(() => window.switchTab("inventory", false));
    await page.waitForFunction(() => document.querySelectorAll("#inventoryList .bruh-skin-card").length === 6);
    const swapCheckboxes = page.locator("#inventoryList .bruh-skin-select input");
    for (let index = 0; index < 5; index++) await swapCheckboxes.nth(index).check();
    const suggestionState = await page.evaluate(() => ({
      selected: [...inventorySelection],
      rarities: [...inventorySelection].map(index => catalog[state.inventory[index]]?.rarity),
      suggestionExists: !!document.getElementById("contractSuggestion"),
      suggestionHidden: document.getElementById("contractSuggestion")?.hidden,
      suggestionText: document.getElementById("contractSuggestion")?.textContent,
      contractInfo: document.getElementById("contractInfo")?.textContent
    }));
    assert.equal(suggestionState.selected.length, 5, "five contract inputs should be selected: " + JSON.stringify(suggestionState));
    assert.equal(suggestionState.suggestionExists, true, "contract suggestion panel should exist");
    assert.equal(suggestionState.suggestionHidden, false, "blocked contract should show a hint: " + JSON.stringify(suggestionState));
    const suggestionText = await page.locator("#contractSuggestion").innerText();
    assert.match(suggestionText, /замени/i, "blocked contract should show a concrete replacement");
    assert.match(suggestionText, /ожидаемый возврат/i, "replacement hint should disclose expected return");
    await page.locator("#contractSuggestion button").click();
    assert.equal(await swapCheckboxes.nth(0).isChecked(), false, "applying a contract hint should unselect the suggested source item");
    assert.equal(await swapCheckboxes.nth(5).isChecked(), true, "applying a contract hint should select the suggested replacement");
    assert.equal(await page.locator("#contractBtn").isDisabled(), false, "suggested replacement should make the contract available");

    page.once("dialog", dialog => dialog.accept());
    await page.locator("#contractBtn").click();
    await page.waitForFunction((target) => {
      const saved = JSON.parse(localStorage.getItem("bruhDemo") || "null");
      return saved?.inventory?.length === 2 && saved.inventory.some(id => catalog[id]?.rarity === target);
    }, swapScenario.target, { timeout: 5000 });

    const valuableSaleSetup = await page.evaluate(() => {
      let chosen = null;
      for (let caseIndex = 0; caseIndex < cases.length && !chosen; caseIndex++) {
        for (const drop of cases[caseIndex].drops) {
          const item = catalog[drop.id];
          if (item && !item.seasonExclusive && item.value >= 10000) { chosen = { id: drop.id, caseIndex }; break; }
        }
      }
      if (!chosen) throw new Error("No high-value case reward is available for sale-confirmation testing");
      const saved = JSON.parse(localStorage.getItem("bruhDemo") || "{}");
      saved.inventory = [chosen.id];
      saved.pendingDrop = null;
      localStorage.setItem("bruhDemo", JSON.stringify(saved));
      return chosen;
    });
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => window.switchTab && document.querySelectorAll("#caseGrid .case-card").length === cases.length);
    await page.evaluate(() => window.switchTab("inventory", false));
    await page.waitForFunction(() => document.querySelectorAll("#inventoryList .bruh-skin-card").length === 1);
    const balanceBeforeCancel = await page.evaluate(() => state.balance);
    let inventorySalePrompt = "";
    page.once("dialog", async dialog => { inventorySalePrompt = dialog.message(); await dialog.dismiss(); });
    await page.locator("#inventoryList .sell-btn").first().click();
    assert.match(inventorySalePrompt, /\n\n/, "high-value inventory confirmation should use readable line breaks");
    const inventoryAfterCancel = await page.evaluate(() => ({
      ids: state.inventory.slice(),
      balance: state.balance
    }));
    assert.deepEqual(inventoryAfterCancel.ids, [valuableSaleSetup.id], "cancelled high-value inventory sale must preserve the item");
    assert.equal(inventoryAfterCancel.balance, balanceBeforeCancel, "cancelled inventory sale must not change balance");

    await page.evaluate(({ id, caseIndex }) => {
      const saved = JSON.parse(localStorage.getItem("bruhDemo") || "{}");
      saved.pendingDrop = { id, caseIndex };
      localStorage.setItem("bruhDemo", JSON.stringify(saved));
    }, valuableSaleSetup);
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForSelector("#caseModal.show #dropDecision:not(.hidden)", { timeout: 10000 });
    let revealSalePrompt = "";
    page.once("dialog", async dialog => { revealSalePrompt = dialog.message(); await dialog.dismiss(); });
    await page.locator("#sellDropBtn").click();
    assert.match(revealSalePrompt, /ДОРОГОЙ ДРОП/, "selling a high-value case reward should require explicit confirmation");
    const revealAfterCancel = await page.evaluate(() => ({
      pendingDrop: state.pendingDrop,
      balance: state.balance
    }));
    assert.equal(revealAfterCancel.pendingDrop?.id, valuableSaleSetup.id, "cancelled reveal sale must preserve the pending reward");
    assert.equal(revealAfterCancel.balance, balanceBeforeCancel, "cancelled reveal sale must not change balance");
    await page.locator("#keepDropBtn").click();
    await page.waitForFunction((id) => {
      const saved = JSON.parse(localStorage.getItem("bruhDemo") || "null");
      return saved?.pendingDrop === null && saved?.inventory?.includes(id);
    }, valuableSaleSetup.id, { timeout: 5000 });

    await page.evaluate(() => window.switchTab("profile", false));
    const exportCapture = await page.evaluate(async () => {
      let blob = null, anchor = null;
      const originalCreate = URL.createObjectURL;
      const originalClick = HTMLAnchorElement.prototype.click;
      URL.createObjectURL = value => { blob = value; return originalCreate.call(URL, value); };
      HTMLAnchorElement.prototype.click = function() { anchor = { download: this.download, href: this.href }; };
      try { exportGameSave(); }
      finally {
        URL.createObjectURL = originalCreate;
        HTMLAnchorElement.prototype.click = originalClick;
      }
      if (!blob || !anchor) throw new Error("Save export did not create a downloadable Blob link");
      return { filename: anchor.download, payload: JSON.parse(await blob.text()) };
    });
    assert.match(exportCapture.filename, /^bruh-cases-save-\d{4}-\d{2}-\d{2}\.json$/,
      "save export should prepare a dated JSON download");
    assert.equal(exportCapture.payload.format, "BRUH_CASES_SAVE", "exported backup should use the BRUH save format");
    const importFixture = {
      expectedInventory: exportCapture.payload.state.inventory.slice(),
      payload: exportCapture.payload
    };
    importFixture.payload.state.balance = 12345;
    page.once("dialog", async dialog => {
      assert.match(dialog.message(), /Импорт заменит текущий прогресс/);
      await dialog.accept();
    });
    await page.locator("#saveImportInput").setInputFiles({
      name: "bruh-cases-test-backup.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(importFixture.payload))
    });
    await page.waitForFunction((expectedLength) => {
      const saved = JSON.parse(localStorage.getItem("bruhDemo") || "null");
      return state.balance === 12345 && state.inventory.length === expectedLength
        && !!localStorage.getItem("bruhDemoPreImportBackup") && saved?.balance === 12345;
    }, importFixture.expectedInventory.length, { timeout: 10000 });
    const importedBackup = await page.evaluate(() => ({
      balance: state.balance,
      inventory: state.inventory.slice(),
      previousSave: JSON.parse(localStorage.getItem("bruhDemoPreImportBackup") || "null")?.balance
    }));
    assert.equal(importedBackup.balance, 12345, "save import should restore the selected balance");
    assert.deepEqual(importedBackup.inventory, importFixture.expectedInventory, "save import should restore inventory exactly");
    assert.notEqual(importedBackup.previousSave, 12345, "save import should preserve the previous local save as a backup");

    if (viewport.name === "mobile") {
      await page.evaluate(() => { void window.openCase(0, true); });
      await page.waitForFunction(() => {
        const saved = JSON.parse(localStorage.getItem("bruhDemo") || "null");
        return !!saved?.pendingDrop;
      }, null, { timeout: 5000 });
      await page.reload({ waitUntil: "domcontentloaded" });
      await page.waitForSelector("#caseModal.show #dropDecision:not(.hidden)", { timeout: 10000 });
      const restored = await page.evaluate(() => {
        const saved = JSON.parse(localStorage.getItem("bruhDemo") || "null");
        return {
          pending: saved?.pendingDrop,
          ariaHidden: document.getElementById("caseModal").getAttribute("aria-hidden")
        };
      });
      assert.ok(restored.pending, "paid case reward must survive reload");
      assert.equal(restored.ariaHidden, "false", "recovered reward modal must be accessible and visible");
      await page.locator("#keepDropBtn").click();
      await page.waitForFunction(() => {
        const saved = JSON.parse(localStorage.getItem("bruhDemo") || "null");
        return saved?.pendingDrop === null && saved?.inventory?.length > 0;
      }, null, { timeout: 5000 });
    }

    await page.close();
  }

  assert.deepEqual(pageErrors, [], "browser runtime should not throw page errors");
  console.log(JSON.stringify({ result: "PASS", viewports: viewports.map(x => x.name), cases: testedCaseCount,
    caseOddsHidden: true, interruptedOpeningRecovery: true, pageErrors }, null, 2));
} finally {
  await browser.close();
}
