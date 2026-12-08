(function (global) {
  'use strict';

  const STORAGE_KEY_PROGRESS = 'dg_g0082_progress';

  /**
   * Core game state machine & simulation controller for G0082: Defense Grid.
   */
  class DefenseGridGame {
    constructor(callbacks = {}) {
      this.callbacks = callbacks;
      this.state = 'idle'; // 'idle' | 'playing' | 'paused' | 'won' | 'lost'
      this.level = null;
      this.nodeManager = null;
      this.connectionManager = null;
      this.resources = null;
      this.scoring = null;
      this.timer = null;

      this.switchStates = {};
      this.zoneStates = {};
      this.stabilizedCount = 0;
      this.overload = 0;
      this.activeNodesCount = 0;
      this.protectionPercent = 0;
      this.reactorProtected = false;
      this.loseReason = null;

      this.statusMessage = '';
      this.statusType = 'info'; // 'info' | 'success' | 'warning' | 'error'
      this.statusUntil = 0;

      this.particles = [];
      this.floatingTexts = [];
      this.lastWarningSoundAt = 0;
      this.lastOverloadWarningTick = 0;
    }

    static getProgress() {
      try {
        const raw = global.localStorage ? global.localStorage.getItem(STORAGE_KEY_PROGRESS) : null;
        if (raw) {
          const parsed = JSON.parse(raw);
          return {
            unlockedLevel: Math.max(1, Math.min(3, Number(parsed.unlockedLevel) || 1)),
            completedLevels: Array.isArray(parsed.completedLevels) ? parsed.completedLevels : []
          };
        }
      } catch (_) {
        // Ignore storage restrictions
      }
      return { unlockedLevel: 1, completedLevels: [] };
    }

    static saveProgress(completedLevelId) {
      const progress = DefenseGridGame.getProgress();
      if (!progress.completedLevels.includes(completedLevelId)) {
        progress.completedLevels.push(completedLevelId);
      }
      if (completedLevelId >= 1 && completedLevelId < 3) {
        progress.unlockedLevel = Math.max(progress.unlockedLevel, completedLevelId + 1);
      }
      try {
        if (global.localStorage) {
          global.localStorage.setItem(STORAGE_KEY_PROGRESS, JSON.stringify(progress));
        }
      } catch (_) {
        // Ignore storage restrictions
      }
      return progress;
    }

    emitSound(name) {
      if (typeof this.callbacks.onSound === 'function') {
        this.callbacks.onSound(name);
      }
    }

    emitHudUpdate() {
      if (typeof this.callbacks.onHudUpdate === 'function') {
        this.callbacks.onHudUpdate(this.getHudSnapshot());
      }
    }

    setStatus(message, type = 'info', durationMs = 3200) {
      this.statusMessage = message;
      this.statusType = type;
      this.statusUntil = Date.now() + durationMs;
      if (typeof this.callbacks.onMessage === 'function') {
        this.callbacks.onMessage(message, type);
      }
    }

    spawnBurst(x, y, color, count = 16) {
      for (let i = 0; i < count; i += 1) {
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.35;
        const speed = 45 + Math.random() * 110;
        this.particles.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          life: 0,
          maxLife: 0.45 + Math.random() * 0.35,
          size: 2 + Math.random() * 2.5,
          color
        });
      }
    }

    spawnFloatingText(x, y, text, color = '#00f0ff') {
      this.floatingTexts.push({
        x,
        y,
        text,
        color,
        life: 0,
        maxLife: 1.05
      });
    }

    startLevel(levelId) {
      const LevelsMod = global.DG ? global.DG.Levels : require('./levels');
      const NodeManager = global.DG ? global.DG.NodeManager : require('./nodes');
      const ConnectionManager = global.DG ? global.DG.ConnectionManager : require('./connections');
      const ResourceManager = global.DG ? global.DG.ResourceManager : require('./resources');
      const ScoringManager = global.DG ? global.DG.ScoringManager : require('./scoring');
      const CountdownTimer = global.DG ? global.DG.CountdownTimer : require('./timer');

      const config = LevelsMod.getLevelById(levelId);
      if (!config) {
        throw new Error(`Unknown level id: ${levelId}`);
      }

      this.level = config;
      this.nodeManager = new NodeManager(config);
      this.connectionManager = new ConnectionManager(config);
      this.resources = new ResourceManager(config.initialEnergy, config.disconnectRefundRate);
      this.scoring = new ScoringManager();
      this.timer = new CountdownTimer(config.timeLimit);

      this.switchStates = {};
      for (const sw of config.switches) {
        this.switchStates[sw.id] = Boolean(sw.initialState);
      }

      this.zoneStates = {};
      this.stabilizedCount = 0;
      this.overload = config.overloadConfig ? config.overloadConfig.initial : 0;
      this.activeNodesCount = 0;
      this.protectionPercent = 0;
      this.reactorProtected = false;
      this.loseReason = null;
      this.particles = [];
      this.floatingTexts = [];
      this.state = 'playing';

      this.updateZoneStates();
      this.recalculateProtection();
      this.setStatus(`${config.fullTitle} initialized. Protect the Central Reactor!`, 'info', 4000);
      this.emitHudUpdate();
    }

    pause() {
      if (this.state !== 'playing') return false;
      this.state = 'paused';
      if (this.timer) this.timer.pause();
      this.emitHudUpdate();
      return true;
    }

    resume() {
      if (this.state !== 'paused') return false;
      this.state = 'playing';
      if (this.timer) this.timer.resume();
      this.emitHudUpdate();
      return true;
    }

    restart() {
      if (!this.level) return;
      this.startLevel(this.level.id);
    }

    updateZoneStates() {
      if (!this.level || !this.level.unstableZones.length) return;
      const allStabilized =
        this.level.stabilizationSequence.length > 0 &&
        this.stabilizedCount >= this.level.stabilizationSequence.length;

      const elapsed = this.timer ? this.timer.elapsed : 0;
      for (const z of this.level.unstableZones) {
        if (allStabilized) {
          this.zoneStates[z.id] = { active: false, permanentlyStable: true, timeToFlip: 0 };
          continue;
        }
        const cycle = z.activeSec + z.stableSec;
        const pos = (elapsed + z.phaseOffset) % cycle;
        const isActive = pos < z.activeSec;
        const timeToFlip = isActive ? z.activeSec - pos : cycle - pos;
        this.zoneStates[z.id] = {
          active: isActive,
          permanentlyStable: false,
          timeToFlip
        };
      }
    }

    getConduitEffectiveCost(conduit) {
      let cost = conduit.cost;
      let zoneActive = false;
      if (conduit.zoneId && this.zoneStates[conduit.zoneId]) {
        const zState = this.zoneStates[conduit.zoneId];
        if (zState.active) {
          const zConfig = this.level.unstableZones.find((z) => z.id === conduit.zoneId);
          cost += zConfig ? zConfig.surcharge : 0;
          zoneActive = true;
        }
      }
      return { cost, zoneActive };
    }

    update(dtSeconds) {
      // Animate particles & floating texts even briefly after win/lose
      for (let i = this.particles.length - 1; i >= 0; i -= 1) {
        const p = this.particles[i];
        p.life += dtSeconds;
        p.x += p.vx * dtSeconds;
        p.y += p.vy * dtSeconds;
        p.vx *= 0.94;
        p.vy *= 0.94;
        if (p.life >= p.maxLife) {
          this.particles.splice(i, 1);
        }
      }
      for (let i = this.floatingTexts.length - 1; i >= 0; i -= 1) {
        const ft = this.floatingTexts[i];
        ft.life += dtSeconds;
        ft.y -= 28 * dtSeconds;
        if (ft.life >= ft.maxLife) {
          this.floatingTexts.splice(i, 1);
        }
      }

      if (this.state !== 'playing') return;

      const expired = this.timer.update(dtSeconds);
      if (expired) {
        this.triggerLose('timeout', 'Countdown timer expired before the defense grid was completed.');
        return;
      }

      this.updateZoneStates();

      // Level 3 passive reactor overload drift until all stabilization nodes are active
      if (this.level.overloadConfig) {
        const allStab = this.stabilizedCount >= this.level.stabilizationSequence.length;
        if (!allStab) {
          this.overload = Math.min(
            this.level.overloadConfig.critical,
            this.overload + this.level.overloadConfig.passiveDriftPerSec * dtSeconds
          );
        }
        if (this.overload >= 75 && Date.now() - this.lastOverloadWarningTick > 4500) {
          this.lastOverloadWarningTick = Date.now();
          this.emitSound('warning');
        }
        if (this.overload >= this.level.overloadConfig.critical) {
          this.triggerLose('overload', 'Reactor overload reached the 100% critical threshold!');
          return;
        }
      }

      this.emitHudUpdate();
    }

    /**
     * Handles a pointer click/tap in logical world coordinates (1000 x 620).
     */
    handleWorldClick(worldX, worldY) {
      if (this.state !== 'playing') return;

      // 1. Level 3: check clickable stabilization trigger badges next to powered stabilization nodes
      if (this.level.stabilizationSequence.length > 0) {
        const stabNode = this.findStabilizeTriggerAt(worldX, worldY);
        if (stabNode) {
          this.activateStabilizationNode(stabNode.id);
          return;
        }
      }

      // 2. Level 2: check environmental switches on the board
      if (this.level.switches.length > 0) {
        const sw = this.findSwitchAt(worldX, worldY);
        if (sw) {
          this.toggleSwitch(sw.id);
          return;
        }
      }

      // 3. Check nodes & central reactor
      const entity = this.nodeManager.findEntityAt(worldX, worldY, 13);
      if (entity) {
        this.handleEntityClick(entity.id);
        return;
      }

      // 4. Check active connections to allow disconnection when permitted
      const activeConn = this.connectionManager.findActiveConnectionAt(
        worldX,
        worldY,
        this.nodeManager,
        14
      );
      if (activeConn) {
        this.disconnectConnection(activeConn.key);
        return;
      }

      // Clicking empty space clears current selection
      if (this.nodeManager.selectedId) {
        this.nodeManager.clearSelection();
      }
    }

    findSwitchAt(worldX, worldY) {
      for (const sw of this.level.switches) {
        const dx = Math.abs(worldX - sw.x);
        const dy = Math.abs(worldY - sw.y);
        if (dx <= 52 && dy <= 28) {
          return sw;
        }
      }
      return null;
    }

    findStabilizeTriggerAt(worldX, worldY) {
      for (const node of this.nodeManager.nodes) {
        if (!node.stabilizationOrder || node.stabilized) continue;
        // Badge sits directly below the stabilization node
        const bx = node.x;
        const by = node.y + node.radius + 22;
        if (Math.abs(worldX - bx) <= 44 && Math.abs(worldY - by) <= 15) {
          return node;
        }
      }
      return null;
    }

    handleEntityClick(entityId) {
      const selectedId = this.nodeManager.selectedId;
      if (!selectedId) {
        this.nodeManager.select(entityId);
        this.emitSound('select');
        const ent = this.nodeManager.getEntity(entityId);
        this.setStatus(`Selected ${ent.id} (${ent.role || 'Central Reactor'}). Choose a compatible node to connect.`, 'info', 2500);
        this.emitHudUpdate();
        return;
      }

      if (selectedId === entityId) {
        this.nodeManager.clearSelection();
        this.emitSound('select');
        this.setStatus('Node deselected.', 'info', 1500);
        this.emitHudUpdate();
        return;
      }

      this.attemptConnection(selectedId, entityId);
      this.nodeManager.clearSelection();
    }

    attemptConnection(fromId, toId) {
      if (this.state !== 'playing') return { ok: false, reason: 'not_playing' };

      const fromEnt = this.nodeManager.getEntity(fromId);
      const toEnt = this.nodeManager.getEntity(toId);
      if (!fromEnt || !toEnt || fromId === toId) {
        return { ok: false, reason: 'invalid_node' };
      }

      // Check duplicate connection
      if (this.connectionManager.hasConnection(fromId, toId)) {
        this.nodeManager.triggerFlash(fromId, 'red');
        this.nodeManager.triggerFlash(toId, 'red');
        this.scoring.applyPenalty(10);
        this.emitSound('invalid');
        this.setStatus(`Duplicate connection blocked: ${fromId} and ${toId} are already linked.`, 'error');
        this.emitHudUpdate();
        return { ok: false, reason: 'duplicate' };
      }

      // Check blueprint compatibility
      const conduit = this.connectionManager.getConduit(fromId, toId);
      if (!conduit) {
        this.nodeManager.triggerFlash(fromId, 'red');
        this.nodeManager.triggerFlash(toId, 'red');
        this.scoring.applyPenalty(15);
        this.applyOverloadPenalty(this.level.overloadConfig ? this.level.overloadConfig.invalidPenalty : 0);
        this.emitSound('invalid');
        this.setStatus(`Invalid connection: ${fromId} cannot link directly to ${toId}. Follow blueprint channels.`, 'error');
        this.checkLoseAfterAction();
        this.emitHudUpdate();
        return { ok: false, reason: 'incompatible' };
      }

      // Check Level 2 environmental switch lock
      if (conduit.switchId && !this.switchStates[conduit.switchId]) {
        this.nodeManager.triggerFlash(fromId, 'yellow');
        this.nodeManager.triggerFlash(toId, 'yellow');
        this.scoring.applyPenalty(10);
        this.emitSound('invalid');
        this.setStatus(`Conduit locked: Activate switch ${conduit.switchId} before connecting ${fromId}–${toId}.`, 'warning');
        this.emitHudUpdate();
        return { ok: false, reason: 'switch_locked' };
      }

      // Calculate effective energy cost (including Level 3 active unstable zone surcharge)
      const { cost, zoneActive } = this.getConduitEffectiveCost(conduit);

      if (!this.resources.canAfford(cost)) {
        this.nodeManager.triggerFlash(fromId, 'red');
        this.nodeManager.triggerFlash(toId, 'red');
        this.emitSound('invalid');
        this.setStatus(
          `Insufficient energy (${this.resources.availableEnergy}⚡ available, ${cost}⚡ needed).${zoneActive ? ' Wait for unstable zone to cool down!' : ''}`,
          'error'
        );
        this.checkLoseAfterAction();
        this.emitHudUpdate();
        return { ok: false, reason: 'insufficient_energy' };
      }

      // Spend energy & establish connection
      this.resources.spend(cost);
      this.connectionManager.addConnection(fromId, toId, cost);
      this.scoring.awardConnection(conduit.key, conduit.required);

      const midX = (fromEnt.x + toEnt.x) / 2;
      const midY = (fromEnt.y + toEnt.y) / 2;
      this.spawnBurst(midX, midY, zoneActive ? '#ffcc00' : '#00f0ff', 14);
      this.spawnFloatingText(midX, midY - 10, `-${cost}⚡`, zoneActive ? '#ffcc00' : '#00f0ff');

      // Apply unstable zone or decoy penalties in Level 3 / Level 2
      if (zoneActive && this.level.overloadConfig) {
        const zConf = this.level.unstableZones.find((z) => z.id === conduit.zoneId);
        const penalty = zConf ? zConf.overloadPenalty : this.level.overloadConfig.unstablePenalty;
        this.applyOverloadPenalty(penalty);
        this.scoring.applyPenalty(25);
        this.emitSound('warning');
        this.setStatus(
          `Warning: ${fromId}–${toId} crossed active ${zConf ? zConf.label : 'Unstable Zone'}! -${cost}⚡ & +${penalty}% Overload.`,
          'warning'
        );
      } else if (conduit.isDecoy) {
        if (this.level.overloadConfig) {
          this.applyOverloadPenalty(this.level.overloadConfig.decoyPenalty);
        }
        this.scoring.applyPenalty(15);
        this.emitSound('connect');
        this.setStatus(
          `Connected bypass ${fromId}–${toId} (-${cost}⚡). Note: inefficient route consumes extra energy.`,
          'warning'
        );
      } else {
        if (this.level.overloadConfig) {
          this.overload = Math.max(0, this.overload - this.level.overloadConfig.safeConduitReduction);
        }
        this.emitSound('connect');
        this.setStatus(`Conduit established: ${fromId} ↔ ${toId} (-${cost}⚡).`, 'success', 2400);
      }

      this.recalculateProtection();
      if (!this.checkVictory()) {
        this.checkLoseAfterAction();
      }
      this.emitHudUpdate();
      return { ok: true, cost, zoneActive };
    }

    disconnectConnection(edgeKey) {
      if (this.state !== 'playing') return false;
      const removed = this.connectionManager.removeConnection(edgeKey);
      if (!removed) return false;

      const refunded = this.resources.refundForDisconnect(removed.paidCost, removed.cost);
      const n1 = this.nodeManager.getEntity(removed.from);
      const n2 = this.nodeManager.getEntity(removed.to);
      if (n1 && n2) {
        const midX = (n1.x + n2.x) / 2;
        const midY = (n1.y + n2.y) / 2;
        this.spawnFloatingText(midX, midY - 8, `+${refunded}⚡`, '#00ff88');
      }

      this.emitSound('select');
      this.setStatus(
        `Disconnected ${removed.from}–${removed.to}. Recovered +${refunded}⚡ energy.`,
        'info',
        2500
      );
      this.recalculateProtection();
      this.checkLoseAfterAction();
      this.emitHudUpdate();
      return true;
    }

    toggleSwitch(switchId) {
      if (this.state !== 'playing') return false;
      const sw = this.level.switches.find((s) => s.id === switchId);
      if (!sw) return false;

      const nextState = !this.switchStates[switchId];
      this.switchStates[switchId] = nextState;
      this.emitSound('switch');
      this.spawnBurst(sw.x, sw.y, nextState ? '#00ff88' : '#ffcc00', 12);

      if (nextState) {
        const pts = this.scoring.awardSwitchActivation(switchId);
        this.setStatus(
          `${sw.label} (${sw.name}) ACTIVATED${pts ? ` (+${pts} pts)` : ''}. ${sw.description}.`,
          'success'
        );
      } else {
        const severed = this.connectionManager.severBySwitch(switchId);
        let recovered = 0;
        for (const conn of severed) {
          recovered += this.resources.refundForDisconnect(conn.paidCost, conn.cost);
        }
        this.setStatus(
          `${sw.label} DEACTIVATED. ${severed.length ? `${severed.length} conduit(s) severed (+${recovered}⚡ recovered).` : 'Controlled conduits locked.'}`,
          'warning'
        );
      }

      this.recalculateProtection();
      if (!this.checkVictory()) {
        this.checkLoseAfterAction();
      }
      this.emitHudUpdate();
      return true;
    }

    activateStabilizationNode(nodeId) {
      if (this.state !== 'playing' || !this.level.stabilizationSequence.length) {
        return { ok: false, reason: 'invalid_state' };
      }
      const node = this.nodeManager.getEntity(nodeId);
      if (!node || !node.stabilizationOrder) {
        return { ok: false, reason: 'not_stabilizer' };
      }

      if (node.stabilized) {
        this.setStatus(`${node.stabLabel} (${node.id}) is already stabilized.`, 'info', 2000);
        return { ok: false, reason: 'already_stabilized' };
      }

      if (!node.active) {
        this.nodeManager.triggerFlash(node.id, 'red');
        this.applyOverloadPenalty(10);
        this.scoring.applyPenalty(20);
        this.emitSound('warning');
        this.setStatus(
          `Cannot stabilize ${node.stabLabel} (${node.id}): connect it to the Central Reactor first! (+10% Overload)`,
          'error'
        );
        this.checkLoseAfterAction();
        this.emitHudUpdate();
        return { ok: false, reason: 'unpowered' };
      }

      const expectedId = this.level.stabilizationSequence[this.stabilizedCount];
      if (node.id !== expectedId) {
        const expectedNode = this.nodeManager.getEntity(expectedId);
        const penalty = this.level.overloadConfig.sequencePenalty;
        this.nodeManager.triggerFlash(node.id, 'red');
        this.applyOverloadPenalty(penalty);
        this.scoring.applyPenalty(35);
        this.emitSound('warning');
        this.setStatus(
          `Sequence Error! Activate ${expectedNode.stabLabel} (${expectedNode.id}) before ${node.stabLabel} (${node.id}). (+${penalty}% Overload)`,
          'error'
        );
        this.checkLoseAfterAction();
        this.emitHudUpdate();
        return { ok: false, reason: 'wrong_sequence' };
      }

      // Correct sequence activation
      node.stabilized = true;
      this.stabilizedCount += 1;
      const reduction = this.level.overloadConfig.stabilizeReduction;
      this.overload = Math.max(0, this.overload - reduction);
      const pts = this.scoring.awardStabilization(node.id);
      this.nodeManager.triggerFlash(node.id, 'green', 800);
      this.spawnBurst(node.x, node.y, '#00ff88', 22);
      this.spawnFloatingText(node.x, node.y - 26, `${node.stabLabel} ONLINE -${reduction}%`, '#00ff88');
      this.emitSound('stabilize');

      if (this.stabilizedCount >= this.level.stabilizationSequence.length) {
        this.updateZoneStates();
        this.setStatus(
          `All stabilization nodes online (+${pts} pts)! Unstable grid zones are now permanently stabilized!`,
          'success',
          4000
        );
      } else {
        const nextId = this.level.stabilizationSequence[this.stabilizedCount];
        const nextNode = this.nodeManager.getEntity(nextId);
        this.setStatus(
          `${node.stabLabel} stabilized (-${reduction}% Overload, +${pts} pts)! Next: ${nextNode.stabLabel} (${nextNode.id}).`,
          'success'
        );
      }

      this.recalculateProtection();
      if (!this.checkVictory()) {
        this.checkLoseAfterAction();
      }
      this.emitHudUpdate();
      return { ok: true };
    }

    applyOverloadPenalty(amount) {
      if (!this.level.overloadConfig || amount <= 0) return;
      this.overload = Math.min(this.level.overloadConfig.critical, this.overload + amount);
    }

    recalculateProtection() {
      const activeList = this.connectionManager.getActiveList();
      this.activeNodesCount = this.nodeManager.recomputePower(activeList);

      const reqConduits = this.connectionManager.getRequiredConduits();
      let reqConnected = 0;
      for (const c of reqConduits) {
        if (this.connectionManager.hasConnection(c.from, c.to)) {
          reqConnected += 1;
        }
      }

      const switchesTotal = this.level.switches.length;
      let switchesCorrect = 0;
      for (const sw of this.level.switches) {
        if (this.switchStates[sw.id] === sw.requiredState) {
          switchesCorrect += 1;
        }
      }

      const stabTotal = this.level.stabilizationSequence.length;
      const totalGoals = reqConduits.length + this.nodeManager.nodes.length + switchesTotal + stabTotal;
      const doneGoals = reqConnected + this.activeNodesCount + switchesCorrect + this.stabilizedCount;

      this.protectionPercent = totalGoals > 0 ? Math.round((doneGoals / totalGoals) * 100) : 0;

      const overloadOk =
        !this.level.overloadConfig || this.overload < this.level.overloadConfig.critical;
      this.reactorProtected =
        this.connectionManager.areAllRequiredConnected() &&
        this.activeNodesCount === this.nodeManager.nodes.length &&
        switchesCorrect === switchesTotal &&
        this.stabilizedCount === stabTotal &&
        overloadOk;
    }

    checkVictory() {
      this.recalculateProtection();
      if (!this.reactorProtected) return false;

      this.state = 'won';
      this.timer.pause();
      this.scoring.applyCompletionBonuses({
        timeRemaining: this.timer.remaining,
        energyRemaining: this.resources.availableEnergy,
        overload: this.overload,
        levelId: this.level.id
      });

      const savedScores = ScoringManagerAlias(this.level.id, this.scoring.score);
      const progress = DefenseGridGame.saveProgress(this.level.id);

      this.spawnBurst(this.nodeManager.reactor.x, this.nodeManager.reactor.y, '#00ff88', 36);
      this.emitSound('victory');
      this.emitHudUpdate();

      if (typeof this.callbacks.onWin === 'function') {
        this.callbacks.onWin({
          level: this.level,
          score: this.scoring.score,
          timeTaken: this.timer.getTimeTaken(),
          timeRemaining: Math.ceil(this.timer.remaining),
          energyRemaining: this.resources.availableEnergy,
          stability: Math.max(0, Math.round(100 - this.overload)),
          successfulConnections: this.connectionManager.totalSuccessfulBuilt,
          bestScores: savedScores,
          progress
        });
      }
      return true;
    }

    checkLoseAfterAction() {
      if (this.state !== 'playing') return false;

      if (this.level.overloadConfig && this.overload >= this.level.overloadConfig.critical) {
        this.triggerLose('overload', 'Reactor overload reached the 100% critical threshold!');
        return true;
      }

      if (!this.resources.canCompleteRemaining(this.connectionManager)) {
        this.triggerLose(
          'energy',
          'Insufficient energy remaining to complete the required defense grid!'
        );
        return true;
      }

      return false;
    }

    triggerLose(reason, message) {
      if (this.state !== 'playing') return;
      this.state = 'lost';
      this.loseReason = reason;
      this.timer.pause();
      this.emitSound('gameover');
      this.setStatus(message, 'error', 5000);
      this.emitHudUpdate();

      if (typeof this.callbacks.onLose === 'function') {
        this.callbacks.onLose({
          level: this.level,
          reason,
          message,
          score: this.scoring.score,
          timeTaken: this.timer.getTimeTaken(),
          energyRemaining: this.resources.availableEnergy
        });
      }
    }

    getHudSnapshot() {
      if (!this.level) return null;
      return {
        state: this.state,
        levelId: this.level.id,
        levelTitle: this.level.fullTitle,
        difficulty: this.level.difficulty,
        score: this.scoring.score,
        timeRemaining: this.timer.remaining,
        timeLimit: this.timer.duration,
        energy: this.resources.availableEnergy,
        initialEnergy: this.resources.initialEnergy,
        connectedNodes: this.activeNodesCount,
        totalNodes: this.nodeManager.nodes.length,
        protectionPercent: this.protectionPercent,
        reactorProtected: this.reactorProtected,
        switches: this.level.switches.map((sw) => ({
          id: sw.id,
          label: sw.label,
          name: sw.name,
          active: Boolean(this.switchStates[sw.id])
        })),
        overload: Math.round(this.overload),
        unstableZones: this.level.unstableZones.map((z) => ({
          id: z.id,
          label: z.label,
          ...(this.zoneStates[z.id] || { active: false, permanentlyStable: false, timeToFlip: 0 })
        })),
        stabilization: this.level.stabilizationSequence.map((nodeId, idx) => {
          const node = this.nodeManager.getEntity(nodeId);
          return {
            nodeId,
            stabLabel: node ? node.stabLabel : `S${idx + 1}`,
            powered: Boolean(node && node.active),
            stabilized: Boolean(node && node.stabilized),
            isNext: idx === this.stabilizedCount
          };
        }),
        stabilizedCount: this.stabilizedCount,
        stabilizationTotal: this.level.stabilizationSequence.length
      };
    }
  }

  function ScoringManagerAlias(levelId, score) {
    const ScoringManager = global.DG ? global.DG.ScoringManager : require('./scoring');
    return ScoringManager.saveBestScore(levelId, score);
  }

  global.DG = global.DG || {};
  global.DG.DefenseGridGame = DefenseGridGame;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = DefenseGridGame;
  }
})(typeof window !== 'undefined' ? window : globalThis);

