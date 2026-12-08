const assert = require('assert');
const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright-core');

const ROOT_DIR = path.join(__dirname, '../defense-grid');
const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.wav': 'audio/wav',
  '.png': 'image/png',
  '.json': 'application/json'
};

function startStaticServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const cleanPath = (req.url || '/').split('?')[0];
      const rel = cleanPath === '/' ? 'index.html' : cleanPath.replace(/^\/+/, '');
      const fullPath = path.join(ROOT_DIR, rel);
      if (!fullPath.startsWith(ROOT_DIR) || !fs.existsSync(fullPath)) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      const ext = path.extname(fullPath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
      fs.createReadStream(fullPath).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ server, url: `http://127.0.0.1:${port}` });
    });
  });
}

async function clickWorld(page, worldX, worldY) {
  const clientPt = await page.evaluate(({ wx, wy }) => {
    const canvas = document.getElementById('game-canvas');
    const rect = canvas.getBoundingClientRect();
    const scaleX = rect.width / 1000;
    const scaleY = rect.height / 620;
    const scale = Math.min(scaleX, scaleY);
    const offsetX = (rect.width - 1000 * scale) / 2;
    const offsetY = (rect.height - 620 * scale) / 2;
    return {
      x: rect.left + offsetX + wx * scale,
      y: rect.top + offsetY + wy * scale
    };
  }, { wx: worldX, wy: worldY });
  await page.mouse.click(clientPt.x, clientPt.y);
}

async function getCoordsMap(page) {
  return page.evaluate(() => {
    const g = window.DG.activeGame;
    const map = {};
    map[g.nodeManager.reactor.id] = { x: g.nodeManager.reactor.x, y: g.nodeManager.reactor.y };
    for (const n of g.nodeManager.nodes) {
      map[n.id] = { x: n.x, y: n.y };
    }
    for (const sw of g.level.switches) {
      map[sw.id] = { x: sw.x, y: sw.y };
    }
    return map;
  });
}

async function runE2E() {
  console.log('--- Running G0082 Defense Grid Browser E2E Tests ---');
  const { server, url } = await startStaticServer();
  const browser = await chromium.launch({
    channel: 'msedge',
    headless: true
  });

  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();

    const errors = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto(url, { waitUntil: 'networkidle' });
    await page.evaluate(() => localStorage.clear());
    await page.reload({ waitUntil: 'networkidle' });

    // 1. Main Menu verification
    assert.strictEqual(await page.textContent('.game-title'), 'DEFENSE GRID');
    assert.strictEqual(await page.textContent('#menu-best-score'), '0');
    await page.click('#btn-sound-menu');
    assert.strictEqual(await page.textContent('#btn-sound-menu'), 'SOUND: OFF');
    await page.click('#btn-sound-menu');
    assert.strictEqual(await page.textContent('#btn-sound-menu'), 'SOUND: ON');

    // 2. Instructions Screen
    await page.click('#btn-instructions');
    assert.strictEqual(await page.isVisible('#screen-instructions'), true);
    await page.click('#btn-instructions-back');
    assert.strictEqual(await page.isVisible('#screen-menu'), true);

    // 3. Level Selection: L1 unlocked, L2 & L3 locked initially
    await page.click('#btn-level-select');
    assert.strictEqual(await page.isVisible('#screen-levels'), true);
    assert.strictEqual(await page.isDisabled('button[data-launch-level="1"]'), false);
    assert.strictEqual(await page.isDisabled('button[data-launch-level="2"]'), true);
    assert.strictEqual(await page.isDisabled('button[data-launch-level="3"]'), true);

    // Launch Level 1
    await page.click('button[data-launch-level="1"]');
    await page.waitForSelector('#screen-gameplay.active');
    let coords = await getCoordsMap(page);

    // Test invalid connection on canvas (R0 -> N2)
    await clickWorld(page, coords.R0.x, coords.R0.y);
    await clickWorld(page, coords.N2.x, coords.N2.y);
    const toastInvalid = await page.textContent('#game-toast');
    assert(toastInvalid.includes('Invalid connection'), `Expected invalid message, got: ${toastInvalid}`);

    // Test Pause (Escape) & Resume
    await page.keyboard.press('Escape');
    assert.strictEqual(await page.isVisible('#screen-pause'), true);
    await page.click('#btn-pause-resume');
    assert.strictEqual(await page.isVisible('#screen-pause'), false);

    // Test Restart & Disconnect by clicking active connection midpoint
    await clickWorld(page, coords.R0.x, coords.R0.y);
    await clickWorld(page, coords.N1.x, coords.N1.y);
    assert.strictEqual(await page.textContent('#hud-nodes'), '1 / 6');
    await clickWorld(page, (coords.R0.x + coords.N1.x) / 2, (coords.R0.y + coords.N1.y) / 2);
    assert.strictEqual(await page.textContent('#hud-nodes'), '0 / 6');

    await clickWorld(page, coords.R0.x, coords.R0.y);
    await clickWorld(page, coords.N1.x, coords.N1.y);
    await page.click('#btn-hud-restart');
    assert.strictEqual(await page.textContent('#hud-nodes'), '0 / 6');

    // Complete Level 1 via canvas clicks
    for (const [a, b] of [
      ['R0', 'N1'], ['R0', 'N4'],
      ['N1', 'N2'], ['N2', 'N3'], ['N3', 'N4'],
      ['N4', 'N5'], ['N5', 'N6'], ['N6', 'N1']
    ]) {
      await clickWorld(page, coords[a].x, coords[a].y);
      await clickWorld(page, coords[b].x, coords[b].y);
    }

    await page.waitForSelector('#screen-level-complete.active');
    assert.strictEqual(await page.textContent('#complete-title'), 'LEVEL 1 COMPLETED!');

    // 4. Advance to Level 2 & verify Game Over on energy depletion + Retry
    await page.click('#btn-complete-next');
    await page.waitForSelector('#hud-level2-bar:not(.hidden)');
    coords = await getCoordsMap(page);

    await clickWorld(page, coords.R0.x, coords.R0.y);
    await clickWorld(page, coords.N2.x, coords.N2.y); // 25⚡ decoy
    await clickWorld(page, coords.R0.x, coords.R0.y);
    await clickWorld(page, coords.N4.x, coords.N4.y); // 25⚡ decoy -> triggers energy deficit Game Over
    await page.waitForSelector('#screen-gameover.active');
    const goReason = await page.textContent('#gameover-reason');
    assert(goReason.includes('Insufficient energy'), `Expected energy game-over, got: ${goReason}`);
    await page.click('#btn-gameover-retry');
    await page.waitForSelector('#screen-gameplay.active');
    assert.strictEqual(await page.textContent('#hud-energy'), '120 / 120⚡');

    // Activate switches SW-A, SW-B, SW-C by clicking them directly on the canvas!
    await clickWorld(page, coords['SW-A'].x, coords['SW-A'].y);
    await clickWorld(page, coords['SW-B'].x, coords['SW-B'].y);
    await clickWorld(page, coords['SW-C'].x, coords['SW-C'].y);

    for (const [a, b] of [
      ['R0', 'N1'], ['R0', 'N3'],
      ['N1', 'N5'], ['N5', 'N2'], ['N2', 'N6'], ['N6', 'N3'],
      ['N3', 'N7'], ['N7', 'N4'], ['N4', 'N8'], ['N8', 'N1']
    ]) {
      await clickWorld(page, coords[a].x, coords[a].y);
      await clickWorld(page, coords[b].x, coords[b].y);
    }

    await page.waitForSelector('#screen-level-complete.active');
    assert.strictEqual(await page.textContent('#complete-title'), 'LEVEL 2 COMPLETED!');

    // 5. Advance to Level 3
    await page.click('#btn-complete-next');
    await page.waitForSelector('#hud-level3-bar:not(.hidden)');
    coords = await getCoordsMap(page);

    // Wait for Zone Alpha (Z1) to cycle to stable so we pay 0 surcharge
    await page.waitForFunction(() => {
      const g = window.DG.activeGame;
      return g && g.zoneStates && g.zoneStates.Z1 && !g.zoneStates.Z1.active;
    }, null, { timeout: 10000 });

    for (const [a, b] of [
      ['R0', 'N1'], ['N1', 'N2'], ['N1', 'N5'], ['N5', 'N6'], ['N6', 'N7'], ['N7', 'N3'], ['R0', 'N3']
    ]) {
      await clickWorld(page, coords[a].x, coords[a].y);
      await clickWorld(page, coords[b].x, coords[b].y);
    }

    // Test wrong sequence penalty via canvas badge click on S2 (N6) before S1 (N2)
    const beforeOverload = await page.evaluate(() => window.DG.activeGame.overload);
    await clickWorld(page, coords.N6.x, coords.N6.y + 24 + 22);
    const afterOverload = await page.evaluate(() => window.DG.activeGame.overload);
    assert(afterOverload > beforeOverload, 'Wrong sequence must increase overload');

    // Click S1 (N2) then S2 (N6) stabilizer trigger badges on canvas
    await clickWorld(page, coords.N2.x, coords.N2.y + 24 + 22);
    await clickWorld(page, coords.N6.x, coords.N6.y + 24 + 22);

    // Wait for Zone Beta (Z2) to cycle to stable
    await page.waitForFunction(() => {
      const g = window.DG.activeGame;
      return g && g.zoneStates && g.zoneStates.Z2 && !g.zoneStates.Z2.active;
    }, null, { timeout: 10000 });

    for (const [a, b] of [
      ['N3', 'N4'], ['N3', 'N8'], ['N8', 'N9'], ['N9', 'N10'], ['N10', 'N1']
    ]) {
      await clickWorld(page, coords[a].x, coords[a].y);
      await clickWorld(page, coords[b].x, coords[b].y);
    }

    // Activate S3 (N9) via canvas badge
    await clickWorld(page, coords.N9.x, coords.N9.y + 24 + 22);

    await page.waitForSelector('#screen-level-complete.active');
    assert.strictEqual(await page.textContent('#complete-title'), 'LEVEL 3 COMPLETED!');
    assert.strictEqual(await page.isVisible('#complete-l3-extras'), true);

    // Open Final Victory Screen
    await page.click('#btn-complete-victory');
    await page.waitForSelector('#screen-victory.active');
    const finalBest = parseInt(await page.textContent('#victory-best'), 10);
    assert(finalBest > 0, 'Final best score must be > 0');

    // Reload and verify Best Score & Completed indicators persist in localStorage
    await page.reload({ waitUntil: 'networkidle' });
    assert.strictEqual(parseInt(await page.textContent('#menu-best-score'), 10), finalBest);
    await page.click('#btn-level-select');
    const completedBadges = await page.locator('.status-completed').count();
    assert.strictEqual(completedBadges, 3);

    // 6. Mobile viewport responsiveness & touch tap verification
    const mobilePage = await browser.newPage({
      viewport: { width: 390, height: 844 },
      hasTouch: true
    });
    mobilePage.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    mobilePage.on('pageerror', (err) => errors.push(err.message));

    await mobilePage.goto(url, { waitUntil: 'networkidle' });
    await mobilePage.tap('#btn-start-game');
    await mobilePage.waitForSelector('#screen-gameplay.active');
    const mCoords = await getCoordsMap(mobilePage);
    // Tap R0 and N1 on mobile
    const tapPt = async (wx, wy) => {
      const pt = await mobilePage.evaluate(({ x, y }) => {
        const canvas = document.getElementById('game-canvas');
        const rect = canvas.getBoundingClientRect();
        const scale = Math.min(rect.width / 1000, rect.height / 620);
        const ox = (rect.width - 1000 * scale) / 2;
        const oy = (rect.height - 620 * scale) / 2;
        return { cx: rect.left + ox + x * scale, cy: rect.top + oy + y * scale };
      }, { x: wx, y: wy });
      await mobilePage.touchscreen.tap(pt.cx, pt.cy);
    };
    await tapPt(mCoords.R0.x, mCoords.R0.y);
    await tapPt(mCoords.N1.x, mCoords.N1.y);
    assert.strictEqual(await mobilePage.textContent('#hud-nodes'), '1 / 6');
    const canvasBox = await mobilePage.locator('#game-canvas').boundingBox();
    assert(canvasBox && canvasBox.height >= 250, `Mobile canvas height too small: ${canvasBox && canvasBox.height}`);

    assert.strictEqual(errors.length, 0, `Console/Page errors occurred: ${errors.join('; ')}`);
    console.log('ALL BROWSER E2E TESTS PASSED (Desktop + Mobile, Zero Console Errors)!');
  } finally {
    await browser.close();
    server.close();
  }
}

runE2E().catch((err) => {
  console.error(err);
  process.exit(1);
});

