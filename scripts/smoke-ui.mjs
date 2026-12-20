import assert from "node:assert/strict";
import { chromium } from "playwright";

const browser = await chromium.launch({ headless: true });
const pageErrors = [];
const viewports = [
  { name: "desktop", width: 1440, height: 1000 },
  { name: "mobile", width: 390, height: 844 }
];

try {
  for (const viewport of viewports) {
    const page = await browser.newPage({ viewport: { width: viewport.width, height: viewport.height } });
    page.on("pageerror", (error) => pageErrors.push(viewport.name + ": " + error.message));
    await page.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.hostname === "127.0.0.1" || url.hostname === "localhost") return route.continue();
      return route.abort();
    });

    await page.goto("http://127.0.0.1:4173/index.html", { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => window.switchTab && document.querySelectorAll("#caseGrid .case-card").length === 23, null, { timeout: 15000 });

    assert.equal(await page.locator("#caseGrid .case-card").count(), 23, "all cases should render");
    assert.equal(await page.locator("#caseGrid .drop-chip, #caseGrid .case-drops").count(), 0, "case tiles must not show drop odds");

    await page.locator("#caseGrid .case-open-btn").first().click();
    await page.waitForSelector("#caseModal.show");
    assert.equal(await page.locator("#caseDetailsGrid .drop-preview-chance").count(), 0, "case details must not show drop odds");
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => !document.getElementById("caseModal").classList.contains("show"));

    for (const tab of ["cases", "inventory", "upgrade", "market", "jackpot", "pass", "daily"]) {
      await page.evaluate((name) => window.switchTab(name, false), tab);
      await page.waitForTimeout(80);
      const widths = await page.evaluate(() => ({
        viewport: document.documentElement.clientWidth,
        document: document.documentElement.scrollWidth
      }));
      assert.ok(widths.document <= widths.viewport + 1,
        viewport.name + " horizontal overflow on " + tab + ": " + JSON.stringify(widths));
    }

    await page.evaluate(() => {
      const transitions = [{ source: "rare", target: "epic" }, { source: "epic", target: "legend" }, { source: "legend", target: "mythic" }];
      const viable = transitions.map(({ source, target }) => {
        const sourceItems = catalog.map((item, id) => ({ item, id }))
          .filter(({ item }) => item.rarity === source && !item.seasonExclusive && Number.isSafeInteger(item.value))
          .sort((a, b) => b.item.value - a.item.value);
        const targetMin = Math.min(...catalog.filter(item => item.rarity === target && !item.seasonExclusive).map(item => item.value));
        return sourceItems[0] && Number.isFinite(targetMin) && sourceItems[0].item.value * 5 * .95 >= targetMin
          ? { id: sourceItems[0].id, source } : null;
      }).filter(Boolean);
      if (!viable.length) throw new Error("No viable rarity transition for trade-up preview test");
      const saved = JSON.parse(localStorage.getItem("bruhDemo") || "{}");
      saved.inventory = Array(5).fill(viable[0].id);
      saved.pendingDrop = null;
      localStorage.setItem("bruhDemo", JSON.stringify(saved));
    });
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => window.switchTab && document.querySelectorAll("#caseGrid .case-card").length === 23);
    await page.evaluate(() => window.switchTab("inventory", false));
    await page.waitForFunction(() => document.querySelectorAll("#inventoryList .bruh-skin-card").length === 5);
    const contractCheckboxes = page.locator("#inventoryList .bruh-skin-select input");
    for (let index = 0; index < 5; index++) await contractCheckboxes.nth(index).check();
    await page.waitForFunction(() => document.getElementById("contractPoolStake")?.textContent !== "—");
    const contractPreview = await page.evaluate(() => ({
      stake: document.getElementById("contractPoolStake").textContent,
      count: document.getElementById("contractPoolCount").textContent,
      returned: document.getElementById("contractPoolReturn").textContent,
      range: document.getElementById("contractPoolRange").textContent
    }));
    assert.match(contractPreview.stake, /₽/, "trade-up preview should show the stake");
    assert.match(contractPreview.count, /предметов/, "trade-up preview should show pool size");
    assert.match(contractPreview.returned, /%/, "trade-up preview should show expected return");
    assert.match(contractPreview.range, /–/, "trade-up preview should show the payout range");
    await page.locator("#contractPoolDetails summary").click();
    const rewardRows = page.locator("#contractPoolItems .contract-pool-row");
    const rewardCount = await rewardRows.count();
    assert.ok(rewardCount > 0, "trade-up preview should list possible rewards");
    const probabilityTotal = (await page.locator("#contractPoolItems .contract-pool-row em").allTextContents())
      .reduce((sum, label) => sum + Number(label.replace("%", "").replace(",", ".")), 0);
    assert.ok(Math.abs(probabilityTotal - 100) < 0.25,
      "displayed trade-up reward probabilities should total 100%, got " + probabilityTotal);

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
  console.log(JSON.stringify({ result: "PASS", viewports: viewports.map(x => x.name), cases: 23,
    caseOddsHidden: true, interruptedOpeningRecovery: true, pageErrors }, null, 2));
} finally {
  await browser.close();
}
