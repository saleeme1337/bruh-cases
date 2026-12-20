import assert from "node:assert/strict";
import { chromium } from "playwright";

const browser = await chromium.launch({ headless: true });
const pageErrors = [];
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
    await page.waitForFunction(() => window.switchTab && document.querySelectorAll("#caseGrid .case-card").length === 26, null, { timeout: 15000 });

    assert.equal(await page.locator("#caseGrid .case-card").count(), 26, "all cases should render");
    const collectibleAudit = await page.evaluate(() => ({
      graffiti: catalog.filter(item => item.category === "graffiti").length,
      pins: catalog.filter(item => item.category === "pin").length,
      graffitiCase: cases.find(box => box.name === "Граффити")?.drops.length,
      pinCase: cases.find(box => box.name === "Значки")?.drops.length
    }));
    assert.ok(collectibleAudit.graffiti >= 2144, "all CS2 graffiti should be in the catalog and case");
    assert.ok(collectibleAudit.pins >= 45, "all CS2 pins should be in the catalog and case");
    assert.equal(collectibleAudit.graffitiCase, collectibleAudit.graffiti, "graffiti case should include the complete catalog");
    assert.equal(collectibleAudit.pinCase, collectibleAudit.pins, "pin case should include the complete catalog");
    await page.evaluate(() => window.showCaseDetails(cases.findIndex(box => box.name === "Граффити")));
    await page.waitForSelector("#caseMoreDropsBtn");
    assert.equal(await page.locator("#caseDetailsGrid .drop-preview-card").count(), 80, "large case preview should render in batches");
    await page.locator("#caseMoreDropsBtn").click();
    assert.equal(await page.locator("#caseDetailsGrid .drop-preview-card").count(), 160, "large case preview should append the next batch");
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => !document.getElementById("caseModal").classList.contains("show"));

    assert.equal(await page.locator("#caseGrid .drop-chip, #caseGrid .case-drops").count(), 0, "case tiles must not show drop odds");

    await page.locator("#caseGrid .case-open-btn").first().click();
    await page.waitForSelector("#caseModal.show");
    assert.equal(await page.locator("#caseDetailsGrid .drop-preview-chance").count(), 0, "case details must not show drop odds");
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => !document.getElementById("caseModal").classList.contains("show"));

    const upgradeSetup = await page.evaluate(() => {
      const candidates = catalog.map((item, id) => ({ item, id }))
        .filter(({ item }) => item && !item.seasonExclusive && Number.isSafeInteger(item.value) && item.value > 0)
        .sort((a, b) => a.item.value - b.item.value);
      const source = candidates[0];
      if (!source) throw new Error("No eligible upgrade source exists");
      const save = JSON.parse(localStorage.getItem("bruhDemo") || "{}");
      save.inventory = Array(60).fill(source.id);
      save.pendingDrop = null;
      localStorage.setItem("bruhDemo", JSON.stringify(save));
      return { sourceId: source.id, sourceValue: source.item.value };
    });
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => window.switchTab && document.querySelectorAll("#caseGrid .case-card").length === 26);
    await page.evaluate(() => window.switchTab("upgrade", false));
    await page.waitForFunction(() => document.querySelectorAll("#upgradeSourceGrid .upgrade-choice").length === 48);
    assert.equal(await page.locator("#upgradeBatchSize").count(), 0, "upgrader should use one source item per attempt");
    await page.locator("#upgradeSourceMore").click();
    assert.equal(await page.locator("#upgradeSourceGrid .upgrade-choice").count(), 60, "source inventory should paginate without losing items");
    const targetId = await page.evaluate((sourceValue) => {
      const id = catalog.findIndex(item => item && !item.seasonExclusive && Number.isSafeInteger(item.value) && item.value >= sourceValue * 2);
      if (id < 0) throw new Error("No valid upgrade target exists");
      window.selectUpgradeSource(0);
      window.selectUpgradeTarget(id);
      return id;
    }, upgradeSetup.sourceValue);
    await page.waitForFunction(() => document.getElementById("upgradeBtn") && !document.getElementById("upgradeBtn").disabled);
    const upgradePreview = await page.evaluate(({ sourceValue, targetId }) => ({
      chance: document.getElementById("upgradeChanceBig").textContent,
      expected: document.getElementById("upgradeSelectionSummary").textContent,
      target: catalog[targetId].value,
      calculated: formatUpgradeChance(sourceValue / catalog[targetId].value * 100),
      targetCards: document.querySelectorAll("#upgradeTargetGrid .upgrade-choice").length,
      moreVisible: !document.getElementById("upgradeTargetMore").hidden
    }), { sourceValue: upgradeSetup.sourceValue, targetId });
    assert.equal(upgradePreview.chance, upgradePreview.calculated, "upgrade chance should match exact source/target values");
    assert.match(upgradePreview.expected, /100%/, "upgrade preview should disclose its expected value");
    assert.equal(upgradePreview.targetCards, 48, "target list should render only the first page");
    assert.ok(upgradePreview.moreVisible, "large target lists should offer pagination");
    await page.locator("#upgradeTargetMore").click();
    assert.equal(await page.locator("#upgradeTargetGrid .upgrade-choice").count(), 96, "target pagination should append the next page");
    await page.locator('[data-upgrade-multiplier="1.5"]').click();
    const lowRiskTarget = await page.evaluate((sourceValue) => {
      const id = catalog.findIndex(item => item && !item.seasonExclusive && Number.isSafeInteger(item.value) && item.value >= sourceValue * 1.5);
      if (id < 0) throw new Error("No valid 1.5x upgrade target exists");
      window.selectUpgradeTarget(id);
      return id;
    }, upgradeSetup.sourceValue);
    const lowRiskChance = await page.evaluate(({ sourceValue, targetId }) =>
      Number(document.getElementById("upgradeChanceBig").textContent.replace(",", ".").replace("%", "")), 
      { sourceValue: upgradeSetup.sourceValue, targetId: lowRiskTarget });
    assert.ok(lowRiskChance <= 66.666667 && lowRiskChance > 0, "1.5x preset should cap success chance at two thirds");
    await page.evaluate(() => {
      document.getElementById("upgradeInsurance").checked = false;
      document.getElementById("upgradeInsuranceToggle").setAttribute("aria-pressed", "false");
    });
    await page.locator("#upgradeInsuranceToggle").click();
    const insurancePreview = await page.evaluate(() => {
      const index = [...upgradeSourceSelection][0], targetId = document.getElementById("targetItem").value;
      return {
        checked: document.getElementById("upgradeInsurance").checked,
        hint: document.getElementById("upgradeInsuranceHint").textContent,
        pressed: document.getElementById("upgradeInsuranceToggle").getAttribute("aria-pressed"),
        sourceCount: upgradeSourceSelection.size,
        sourceValue: index === undefined ? null : catalog[state.inventory[index]].value,
        targetId,
        targetValue: targetId === "" ? null : catalog[Number(targetId)]?.value,
        multiplier: upgradeMultiplier,
        refreshType: typeof window.refreshUpgradeInsurance,
        toggleType: typeof window.toggleUpgradeInsurance,
        clickHandlerType: typeof document.getElementById("upgradeInsuranceToggle").onclick,
        debug: window.__upgradeInsuranceDebug
      };
    });
    assert.equal(insurancePreview.checked, true, "insurance toggle should stay enabled");
    assert.equal(insurancePreview.pressed, "true", "insurance toggle should expose its enabled state");
    assert.match(insurancePreview.hint, /Премия/, "insurance premium should be shown before launch: "+JSON.stringify(insurancePreview)+" pageErrors="+JSON.stringify(pageErrors));
    await page.locator("#upgradeInsuranceToggle").click();
    page.once("dialog", dialog => dialog.accept());
    await page.evaluate(() => { const original = Math.random; Math.random = () => { Math.random = original; return 0; }; });
    await page.locator("#upgradeBtn").click();
    await page.waitForSelector("#upgradeMachine.success", { timeout: 10000 });
    await page.waitForFunction(() => state.stats.upgrades === 1 && state.stats.wins === 1, null, { timeout: 5000 });
    const upgradeResult = await page.evaluate((targetId) => ({
      lastItem: state.inventory[state.inventory.length - 1],
      result: document.getElementById("upgradeResult").textContent
    }), lowRiskTarget);
    assert.equal(upgradeResult.lastItem, lowRiskTarget, "successful upgrade should replace the source with the exact selected target");
    assert.match(upgradeResult.result, /УСПЕХ/, "successful upgrade should show the awarded target");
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

    const tradeUpSetup = await page.evaluate(() => {
      const transitions = [{ source: "rare", target: "epic" }, { source: "epic", target: "legend" }, { source: "legend", target: "mythic" }];
      let viable = null;
      for (const { source, target } of transitions) {
        const sourceItems = catalog.map((item, id) => ({ item, id }))
          .filter(({ item }) => item && item.rarity === source && !item.seasonExclusive && item.contractEligible !== false && Number.isSafeInteger(item.value) && item.value > 0)
          .sort((a, b) => a.item.value - b.item.value);
        const targetPool = catalog.map((item, id) => ({ item, id })).filter(({ item }) => item && item.rarity === target && !item.seasonExclusive && item.contractEligible !== false && Number.isSafeInteger(item.value) && item.value > 0);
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
    await page.waitForFunction(() => window.switchTab && document.querySelectorAll("#caseGrid .case-card").length === 26);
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
    await page.waitForFunction(() => window.switchTab && document.querySelectorAll("#caseGrid .case-card").length === 26);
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
    await page.waitForFunction(() => window.switchTab && document.querySelectorAll("#caseGrid .case-card").length === 26);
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
  console.log(JSON.stringify({ result: "PASS", viewports: viewports.map(x => x.name), cases: 26,
    caseOddsHidden: true, interruptedOpeningRecovery: true, pageErrors }, null, 2));
} finally {
  await browser.close();
}
