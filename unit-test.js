const assert = require('assert');
const path = require('path');

// Mock localStorage in Node
const store = new Map();
global.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
  clear: () => store.clear()
};

const Levels = require(path.join(__dirname, '../defense-grid/js/levels'));
const NodeManager = require(path.join(__dirname, '../defense-grid/js/nodes'));
const ConnectionManager = require(path.join(__dirname, '../defense-grid/js/connections'));
const ResourceManager = require(path.join(__dirname, '../defense-grid/js/resources'));
const ScoringManager = require(path.join(__dirname, '../defense-grid/js/scoring'));
const CountdownTimer = require(path.join(__dirname, '../defense-grid/js/timer'));
const DefenseGridGame = require(path.join(__dirname, '../defense-grid/js/game'));

global.DG = {
  Levels,
  NodeManager,
  ConnectionManager,
  ResourceManager,
  ScoringManager,
  CountdownTimer,
  DefenseGridGame
};

function runUnitTests() {
  console.log('--- Running G0082 Defense Grid Unit Tests ---');

  // 1. Initial progression
  localStorage.clear();
  let prog = DefenseGridGame.getProgress();
  assert.strictEqual(prog.unlockedLevel, 1);
  assert.deepStrictEqual(prog.completedLevels, []);

  // 2. Level 1 tests: valid, invalid, duplicate, disconnect, win, timeout lose
  let wonPayload = null;
  let lostPayload = null;
  const game = new DefenseGridGame({
    onWin: (p) => { wonPayload = p; },
    onLose: (p) => { lostPayload = p; }
  });

  game.startLevel(1);
  assert.strictEqual(game.state, 'playing');
  assert.strictEqual(game.resources.availableEnergy, 120);

  // Invalid incompatible connection
  const badRes = game.attemptConnection('R0', 'N2');
  assert.strictEqual(badRes.ok, false);
  assert.strictEqual(badRes.reason, 'incompatible');
  assert.strictEqual(game.scoring.score, 0); // never negative

  // Valid connection R0-N1
  const ok1 = game.attemptConnection('R0', 'N1');
  assert.strictEqual(ok1.ok, true);
  assert.strictEqual(game.resources.availableEnergy, 110);
  assert.strictEqual(game.activeNodesCount, 1);

  // Duplicate connection
  const dup = game.attemptConnection('R0', 'N1');
  assert.strictEqual(dup.ok, false);
  assert.strictEqual(dup.reason, 'duplicate');

  // Disconnect refunds 100% in L1
  assert.strictEqual(game.disconnectConnection('N1--R0'), true);
  assert.strictEqual(game.resources.availableEnergy, 120);
  assert.strictEqual(game.activeNodesCount, 0);

  // Complete all 8 required links in L1
  const l1Edges = [
    ['R0', 'N1'], ['R0', 'N4'],
    ['N1', 'N2'], ['N2', 'N3'], ['N3', 'N4'],
    ['N4', 'N5'], ['N5', 'N6'], ['N6', 'N1']
  ];
  for (const [a, b] of l1Edges) {
    assert.strictEqual(game.attemptConnection(a, b).ok, true);
  }
  assert.strictEqual(game.state, 'won');
  assert(wonPayload && wonPayload.level.id === 1);
  assert.strictEqual(DefenseGridGame.getProgress().unlockedLevel, 2);

  // Level 1 timeout lose condition
  lostPayload = null;
  game.startLevel(1);
  game.update(91);
  assert.strictEqual(game.state, 'lost');
  assert.strictEqual(lostPayload.reason, 'timeout');

  // 3. Level 2 tests: switches, severing, decoy energy depletion lose, win
  wonPayload = null;
  lostPayload = null;
  game.startLevel(2);
  // Attempting switch-locked conduit fails
  const lockedRes = game.attemptConnection('R0', 'N1');
  assert.strictEqual(lockedRes.ok, false);
  assert.strictEqual(lockedRes.reason, 'switch_locked');

  // Toggle SW-A ON then connect R0-N1, then toggle OFF severs R0-N1
  assert.strictEqual(game.toggleSwitch('SW-A'), true);
  assert.strictEqual(game.attemptConnection('R0', 'N1').ok, true);
  assert.strictEqual(game.resources.availableEnergy, 110);
  assert.strictEqual(game.toggleSwitch('SW-A'), true); // turns OFF
  assert.strictEqual(game.connectionManager.hasConnection('R0', 'N1'), false);
  assert.strictEqual(game.resources.availableEnergy, 115); // 50% salvage

  // Spend on expensive decoys -> triggers insufficient energy lose condition
  game.startLevel(2);
  game.attemptConnection('R0', 'N2'); // -25 -> 95
  game.attemptConnection('R0', 'N4'); // -25 -> 70 (max recoverable = 70 + 12 + 12 = 94 < 100 required!)
  assert.strictEqual(game.state, 'lost');
  assert.strictEqual(lostPayload.reason, 'energy');

  // Complete Level 2 cleanly
  wonPayload = null;
  game.startLevel(2);
  game.toggleSwitch('SW-A');
  game.toggleSwitch('SW-B');
  game.toggleSwitch('SW-C');
  const l2Edges = [
    ['R0', 'N1'], ['R0', 'N3'],
    ['N1', 'N5'], ['N5', 'N2'], ['N2', 'N6'], ['N6', 'N3'],
    ['N3', 'N7'], ['N7', 'N4'], ['N4', 'N8'], ['N8', 'N1']
  ];
  for (const [a, b] of l2Edges) {
    assert.strictEqual(game.attemptConnection(a, b).ok, true);
  }
  assert.strictEqual(game.state, 'won');
  assert.strictEqual(wonPayload.energyRemaining, 20);
  assert.strictEqual(DefenseGridGame.getProgress().unlockedLevel, 3);

  // 4. Level 3 tests: unstable zone surcharge, wrong sequence overload, critical overload lose, win
  lostPayload = null;
  game.startLevel(3);
  assert.strictEqual(game.zoneStates.Z1.active, true);
  assert.strictEqual(game.zoneStates.Z2.active, false);

  // Build R0-N1, N1-N5 through ACTIVE Z1 -> surcharge +8 (cost 18) & +12% overload
  assert.strictEqual(game.attemptConnection('R0', 'N1').ok, true);
  const z1Res = game.attemptConnection('N1', 'N5');
  assert.strictEqual(z1Res.ok, true);
  assert.strictEqual(z1Res.zoneActive, true);
  assert.strictEqual(z1Res.cost, 18);
  assert(game.overload > 25);

  // Unpowered stabilization fails
  const unpowStab = game.activateStabilizationNode('N6');
  assert.strictEqual(unpowStab.ok, false);
  assert.strictEqual(unpowStab.reason, 'unpowered');

  // Wrong sequence on powered N6 before N2 (after powering N2 & N6)
  game.startLevel(3);
  game.update(6); // Z1 becomes stable (since activeSec=5, stableSec=7)
  assert.strictEqual(game.zoneStates.Z1.active, false);
  game.attemptConnection('R0', 'N1');
  game.attemptConnection('N1', 'N2');
  game.attemptConnection('N1', 'N5');
  game.attemptConnection('N5', 'N6');
  const wrongSeq = game.activateStabilizationNode('N6');
  assert.strictEqual(wrongSeq.ok, false);
  assert.strictEqual(wrongSeq.reason, 'wrong_sequence');

  // Trigger overload >= 100 lose condition
  lostPayload = null;
  game.activateStabilizationNode('N6');
  game.activateStabilizationNode('N6');
  game.activateStabilizationNode('N6');
  game.activateStabilizationNode('N6');
  assert.strictEqual(game.state, 'lost');
  assert.strictEqual(lostPayload.reason, 'overload');

  // Complete Level 3 cleanly by timing zones and stabilizing S1 -> S2 -> S3
  wonPayload = null;
  game.startLevel(3);
  // Wait 6s so Z1 is stable
  game.update(6);
  assert.strictEqual(game.zoneStates.Z1.active, false);
  assert.strictEqual(game.zoneStates.Z2.active, true);

  // Build East + North + Z1 links while Z1 is stable
  for (const [a, b] of [
    ['R0', 'N1'], ['N1', 'N2'], ['N1', 'N5'], ['N5', 'N6'], ['N6', 'N7'], ['N7', 'N3'], ['R0', 'N3']
  ]) {
    assert.strictEqual(game.attemptConnection(a, b).ok, true);
  }
  // Stabilize S1 (N2) then S2 (N6)
  assert.strictEqual(game.activateStabilizationNode('N2').ok, true);
  assert.strictEqual(game.activateStabilizationNode('N6').ok, true);

  // Wait 6s so Z2 becomes stable (elapsed = 12s -> pos = 18 % 12 = 6 >= 5 -> stable!)
  game.update(6);
  assert.strictEqual(game.zoneStates.Z2.active, false);
  for (const [a, b] of [
    ['N3', 'N4'], ['N3', 'N8'], ['N8', 'N9'], ['N9', 'N10'], ['N10', 'N1']
  ]) {
    assert.strictEqual(game.attemptConnection(a, b).ok, true);
  }
  // Not won yet until S3 stabilized!
  assert.strictEqual(game.state, 'playing');
  assert.strictEqual(game.activateStabilizationNode('N9').ok, true);
  assert.strictEqual(game.state, 'won');
  assert.strictEqual(wonPayload.level.id, 3);
  assert.strictEqual(wonPayload.energyRemaining, 25);
  assert.strictEqual(wonPayload.successfulConnections, 12);
  assert(ScoringManager.getBestScore() >= wonPayload.score);

  console.log('ALL UNIT TESTS PASSED!');
}

runUnitTests();

