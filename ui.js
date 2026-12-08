(function (global) {
  'use strict';

  const STORAGE_KEY_SOUND = 'dg_g0082_sound_enabled';

  /**
   * Handles sound playback via local WAV assets with Web Audio API fallback.
   */
  class SoundManager {
    constructor() {
      this.enabled = this.loadSoundPreference();
      this.audioCtx = null;
      this.clips = {};
      this.soundFiles = {
        select: 'assets/sounds/select.wav',
        connect: 'assets/sounds/connect.wav',
        invalid: 'assets/sounds/invalid.wav',
        switch: 'assets/sounds/switch.wav',
        warning: 'assets/sounds/warning.wav',
        stabilize: 'assets/sounds/stabilize.wav',
        victory: 'assets/sounds/victory.wav',
        gameover: 'assets/sounds/gameover.wav'
      };
      this.preload();
    }

    loadSoundPreference() {
      try {
        const val = global.localStorage ? global.localStorage.getItem(STORAGE_KEY_SOUND) : null;
        return val === null ? true : val === 'true';
      } catch (_) {
        return true;
      }
    }

    setEnabled(enabled) {
      this.enabled = Boolean(enabled);
      try {
        if (global.localStorage) {
          global.localStorage.setItem(STORAGE_KEY_SOUND, String(this.enabled));
        }
      } catch (_) {
        // Ignore storage errors
      }
      return this.enabled;
    }

    toggle() {
      return this.setEnabled(!this.enabled);
    }

    preload() {
      if (typeof Audio === 'undefined') return;
      for (const [name, src] of Object.entries(this.soundFiles)) {
        try {
          const audio = new Audio(src);
          audio.preload = 'auto';
          audio.volume = 0.45;
          this.clips[name] = audio;
        } catch (_) {
          // Fallback synth will handle playback
        }
      }
    }

    play(name) {
      if (!this.enabled) return;
      const clip = this.clips[name];
      if (clip) {
        try {
          const clone = clip.cloneNode();
          clone.volume = 0.45;
          const p = clone.play();
          if (p && typeof p.catch === 'function') {
            p.catch(() => this.playSynthFallback(name));
          }
          return;
        } catch (_) {
          // Fall through to Web Audio fallback
        }
      }
      this.playSynthFallback(name);
    }

    playSynthFallback(name) {
      try {
        const AudioContext = global.AudioContext || global.webkitAudioContext;
        if (!AudioContext) return;
        if (!this.audioCtx) this.audioCtx = new AudioContext();
        if (this.audioCtx.state === 'suspended') {
          this.audioCtx.resume().catch(() => {});
        }
        const ctx = this.audioCtx;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const now = ctx.currentTime;

        const presets = {
          select: { freq: 680, endFreq: 960, dur: 0.08, type: 'sine' },
          connect: { freq: 520, endFreq: 780, dur: 0.14, type: 'triangle' },
          invalid: { freq: 180, endFreq: 130, dur: 0.2, type: 'sawtooth' },
          switch: { freq: 340, endFreq: 720, dur: 0.12, type: 'square' },
          warning: { freq: 440, endFreq: 280, dur: 0.26, type: 'sawtooth' },
          stabilize: { freq: 523, endFreq: 1046, dur: 0.24, type: 'triangle' },
          victory: { freq: 523, endFreq: 1046, dur: 0.45, type: 'triangle' },
          gameover: { freq: 380, endFreq: 140, dur: 0.42, type: 'sawtooth' }
        };
        const cfg = presets[name] || presets.select;
        osc.type = cfg.type;
        osc.frequency.setValueAtTime(cfg.freq, now);
        osc.frequency.exponentialRampToValueAtTime(Math.max(40, cfg.endFreq), now + cfg.dur);
        gain.gain.setValueAtTime(0.12, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + cfg.dur);

        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + cfg.dur);
      } catch (_) {
        // Ignore audio errors in headless/muted environments
      }
    }
  }

  /**
   * Coordinates DOM screens, HUD binding, level selection state, and modals.
   */
  class UIManager {
    constructor({ soundManager, onStartLevel, onPause, onResume, onRestart, onToggleSwitch, onStabilize }) {
      this.soundManager = soundManager;
      this.onStartLevel = onStartLevel;
      this.onPause = onPause;
      this.onResume = onResume;
      this.onRestart = onRestart;
      this.onToggleSwitch = onToggleSwitch;
      this.onStabilize = onStabilize;

      this.currentScreen = 'menu';
      this.screens = {
        menu: document.getElementById('screen-menu'),
        levels: document.getElementById('screen-levels'),
        instructions: document.getElementById('screen-instructions'),
        gameplay: document.getElementById('screen-gameplay'),
        pause: document.getElementById('screen-pause'),
        complete: document.getElementById('screen-level-complete'),
        gameover: document.getElementById('screen-gameover'),
        victory: document.getElementById('screen-victory')
      };

      this.lastWinPayload = null;
      this.bindEvents();
      this.refreshMenuStats();
      this.syncSoundButtons();
    }

    showScreen(name) {
      this.currentScreen = name;
      for (const [key, el] of Object.entries(this.screens)) {
        if (!el) continue;
        // Gameplay stays visible behind pause/complete/gameover overlays if needed, or toggles cleanly
        const isOverlay = key === 'pause';
        if (isOverlay) {
          el.classList.toggle('active', name === 'pause');
        } else if (key === 'gameplay') {
          el.classList.toggle('active', name === 'gameplay' || name === 'pause');
        } else {
          el.classList.toggle('active', key === name);
        }
      }

      if (name === 'menu') {
        this.refreshMenuStats();
      } else if (name === 'levels') {
        this.renderLevelCards();
      }
    }

    bindEvents() {
      const byId = (id) => document.getElementById(id);

      byId('btn-start-game').addEventListener('click', () => {
        this.soundManager.play('select');
        const progress = global.DG.DefenseGridGame.getProgress();
        this.onStartLevel(progress.unlockedLevel || 1);
      });

      byId('btn-level-select').addEventListener('click', () => {
        this.soundManager.play('select');
        this.showScreen('levels');
      });

      byId('btn-instructions').addEventListener('click', () => {
        this.soundManager.play('select');
        this.showScreen('instructions');
      });

      byId('btn-levels-back').addEventListener('click', () => {
        this.soundManager.play('select');
        this.showScreen('menu');
      });

      byId('btn-instructions-back').addEventListener('click', () => {
        this.soundManager.play('select');
        this.showScreen('menu');
      });

      byId('btn-instructions-start').addEventListener('click', () => {
        this.soundManager.play('select');
        const progress = global.DG.DefenseGridGame.getProgress();
        this.onStartLevel(progress.unlockedLevel || 1);
      });

      for (const btnId of ['btn-sound-menu', 'btn-sound-hud', 'btn-sound-pause']) {
        const el = byId(btnId);
        if (el) {
          el.addEventListener('click', () => {
            this.soundManager.toggle();
            this.syncSoundButtons();
            if (this.soundManager.enabled) this.soundManager.play('select');
          });
        }
      }

      byId('btn-hud-pause').addEventListener('click', () => {
        this.soundManager.play('select');
        this.onPause();
      });

      byId('btn-hud-restart').addEventListener('click', () => {
        this.soundManager.play('select');
        this.onRestart();
      });

      byId('btn-hud-menu').addEventListener('click', () => {
        this.soundManager.play('select');
        this.onPause();
        this.showScreen('menu');
      });

      byId('btn-pause-resume').addEventListener('click', () => {
        this.soundManager.play('select');
        this.onResume();
      });

      byId('btn-pause-restart').addEventListener('click', () => {
        this.soundManager.play('select');
        this.onRestart();
      });

      byId('btn-pause-levels').addEventListener('click', () => {
        this.soundManager.play('select');
        this.showScreen('levels');
      });

      byId('btn-pause-menu').addEventListener('click', () => {
        this.soundManager.play('select');
        this.showScreen('menu');
      });

      byId('btn-complete-next').addEventListener('click', () => {
        this.soundManager.play('select');
        if (!this.lastWinPayload) return;
        const nextId = this.lastWinPayload.level.id + 1;
        if (nextId <= 3) {
          this.onStartLevel(nextId);
        } else {
          this.showFinalVictory(this.lastWinPayload);
        }
      });

      byId('btn-complete-victory').addEventListener('click', () => {
        this.soundManager.play('select');
        if (this.lastWinPayload) {
          this.showFinalVictory(this.lastWinPayload);
        }
      });

      byId('btn-complete-replay').addEventListener('click', () => {
        this.soundManager.play('select');
        this.onRestart();
      });

      byId('btn-complete-menu').addEventListener('click', () => {
        this.soundManager.play('select');
        this.showScreen('menu');
      });

      byId('btn-gameover-retry').addEventListener('click', () => {
        this.soundManager.play('select');
        this.onRestart();
      });

      byId('btn-gameover-levels').addEventListener('click', () => {
        this.soundManager.play('select');
        this.showScreen('levels');
      });

      byId('btn-gameover-menu').addEventListener('click', () => {
        this.soundManager.play('select');
        this.showScreen('menu');
      });

      byId('btn-victory-replay').addEventListener('click', () => {
        this.soundManager.play('select');
        this.onStartLevel(1);
      });

      byId('btn-victory-levels').addEventListener('click', () => {
        this.soundManager.play('select');
        this.showScreen('levels');
      });

      byId('btn-victory-menu').addEventListener('click', () => {
        this.soundManager.play('select');
        this.showScreen('menu');
      });
    }

    syncSoundButtons() {
      const label = this.soundManager.enabled ? 'SOUND: ON' : 'SOUND: OFF';
      for (const btnId of ['btn-sound-menu', 'btn-sound-hud', 'btn-sound-pause']) {
        const el = document.getElementById(btnId);
        if (!el) continue;
        el.textContent = label;
        el.classList.toggle('is-muted', !this.soundManager.enabled);
      }
    }

    refreshMenuStats() {
      const bestEl = document.getElementById('menu-best-score');
      if (bestEl) {
        bestEl.textContent = String(global.DG.ScoringManager.getBestScore());
      }
    }

    renderLevelCards() {
      const container = document.getElementById('level-cards-container');
      if (!container) return;
      const levels = global.DG.Levels.getAllLevels();
      const progress = global.DG.DefenseGridGame.getProgress();
      const perLevelScores = global.DG.ScoringManager.getLevelBestScores();

      container.innerHTML = '';
      for (const lvl of levels) {
        const unlocked = lvl.id <= progress.unlockedLevel;
        const completed = progress.completedLevels.includes(lvl.id);
        const bestForLevel = perLevelScores[lvl.id] || 0;

        const card = document.createElement('div');
        card.className = `level-card ${unlocked ? 'unlocked' : 'locked'} ${completed ? 'completed' : ''}`;
        card.dataset.levelId = String(lvl.id);

        card.innerHTML = `
          <div class="level-card-header">
            <span class="level-badge">${lvl.code}</span>
            <span class="difficulty-pill diff-${lvl.difficulty.toLowerCase()}">${lvl.difficulty}</span>
          </div>
          <h3>${lvl.fullTitle}</h3>
          <p class="level-desc">${lvl.subtitle}</p>
          <div class="level-meta">
            <span>Nodes: ${lvl.nodes.length}</span>
            <span>Time: ${lvl.timeLimit}s</span>
            <span>Energy: ${lvl.initialEnergy}⚡</span>
          </div>
          <div class="level-card-footer">
            <div class="level-status-group">
              ${completed ? '<span class="status-completed">✓ COMPLETED</span>' : ''}
              ${bestForLevel > 0 ? `<span class="level-best">Best: ${bestForLevel}</span>` : ''}
            </div>
            <button class="btn ${unlocked ? 'btn-primary' : 'btn-disabled'}" ${unlocked ? '' : 'disabled'} data-launch-level="${lvl.id}">
              ${unlocked ? 'DEPLOY' : 'LOCKED'}
            </button>
          </div>
        `;

        const btn = card.querySelector('button[data-launch-level]');
        if (btn && unlocked) {
          btn.addEventListener('click', () => {
            this.soundManager.play('select');
            this.onStartLevel(lvl.id);
          });
        }
        container.appendChild(card);
      }
    }

    updateHud(snapshot) {
      if (!snapshot) return;
      const byId = (id) => document.getElementById(id);

      byId('hud-level').textContent = snapshot.levelTitle;
      byId('hud-score').textContent = String(snapshot.score);

      const timerEl = byId('hud-timer');
      timerEl.textContent = global.DG.CountdownTimer.formatSeconds(snapshot.timeRemaining);
      timerEl.classList.toggle('danger-text', snapshot.timeRemaining <= 15);

      const energyEl = byId('hud-energy');
      energyEl.textContent = `${snapshot.energy} / ${snapshot.initialEnergy}⚡`;
      energyEl.classList.toggle('warning-text', snapshot.energy <= 25);

      byId('hud-nodes').textContent = `${snapshot.connectedNodes} / ${snapshot.totalNodes}`;

      const protEl = byId('hud-protection');
      if (snapshot.reactorProtected) {
        protEl.textContent = 'PROTECTED (100%)';
        protEl.className = 'hud-value status-green';
      } else if (snapshot.protectionPercent >= 50) {
        protEl.textContent = `PARTIAL (${snapshot.protectionPercent}%)`;
        protEl.className = 'hud-value status-cyan';
      } else {
        protEl.textContent = `VULNERABLE (${snapshot.protectionPercent}%)`;
        protEl.className = 'hud-value status-yellow';
      }

      // Level 2 Switch Status Bar (diffed to avoid rebuilding buttons at 60fps)
      const l2Bar = byId('hud-level2-bar');
      const switchesList = byId('hud-switches-list');
      if (snapshot.levelId === 2) {
        l2Bar.classList.remove('hidden');
        const sig = snapshot.switches.map((s) => `${s.id}:${s.active}`).join('|');
        if (switchesList.dataset.sig !== sig) {
          switchesList.dataset.sig = sig;
          switchesList.innerHTML = '';
          for (const sw of snapshot.switches) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = `switch-pill ${sw.active ? 'is-on' : 'is-off'}`;
            btn.dataset.switchId = sw.id;
            btn.textContent = `${sw.label} (${sw.name}): ${sw.active ? 'ON' : 'OFF'}`;
            btn.addEventListener('click', () => this.onToggleSwitch(sw.id));
            switchesList.appendChild(btn);
          }
        }
      } else {
        l2Bar.classList.add('hidden');
      }

      // Level 3 Overload, Unstable Zones, Stabilization Bar
      const l3Bar = byId('hud-level3-bar');
      if (snapshot.levelId === 3) {
        l3Bar.classList.remove('hidden');

        const overloadText = byId('hud-overload-text');
        const overloadFill = byId('hud-overload-fill');
        overloadText.textContent = `${snapshot.overload}%`;
        overloadFill.style.width = `${Math.min(100, snapshot.overload)}%`;
        overloadFill.className =
          snapshot.overload >= 75
            ? 'meter-fill danger'
            : snapshot.overload >= 45
              ? 'meter-fill warning'
              : 'meter-fill safe';

        const zonesEl = byId('hud-zones-status');
        const zoneSig = snapshot.unstableZones
          .map((z) => `${z.id}:${z.permanentlyStable}:${z.active}:${Math.ceil(z.timeToFlip)}`)
          .join('|');
        if (zonesEl.dataset.sig !== zoneSig) {
          zonesEl.dataset.sig = zoneSig;
          zonesEl.innerHTML = '';
          for (const z of snapshot.unstableZones) {
            const pill = document.createElement('span');
            pill.className = `zone-pill ${
              z.permanentlyStable ? 'is-stabilized' : z.active ? 'is-active' : 'is-safe'
            }`;
            pill.textContent = z.permanentlyStable
              ? `${z.label}: STABILIZED`
              : z.active
                ? `${z.label}: ACTIVE (${Math.ceil(z.timeToFlip)}s)`
                : `${z.label}: STABLE (${Math.ceil(z.timeToFlip)}s)`;
            zonesEl.appendChild(pill);
          }
        }

        const stabEl = byId('hud-stabilization-list');
        const stabSig = snapshot.stabilization
          .map((s) => `${s.nodeId}:${s.powered}:${s.stabilized}:${s.isNext}`)
          .join('|');
        if (stabEl.dataset.sig !== stabSig) {
          stabEl.dataset.sig = stabSig;
          stabEl.innerHTML = '';
          for (const st of snapshot.stabilization) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = `stab-pill ${
              st.stabilized ? 'is-done' : st.powered && st.isNext ? 'is-ready' : 'is-pending'
            }`;
            btn.dataset.stabNodeId = st.nodeId;
            btn.textContent = st.stabilized
              ? `✓ ${st.stabLabel}`
              : st.powered
                ? `⚡ ${st.stabLabel} (${st.nodeId})`
                : `${st.stabLabel} (${st.nodeId})`;
            btn.addEventListener('click', () => this.onStabilize(st.nodeId));
            stabEl.appendChild(btn);
          }
        }
      } else {
        l3Bar.classList.add('hidden');
      }
    }

    showToast(message, type = 'info') {
      const toast = document.getElementById('game-toast');
      if (!toast) return;
      toast.textContent = message;
      toast.className = `game-toast type-${type}`;
    }

    showLevelComplete(payload) {
      this.lastWinPayload = payload;
      const byId = (id) => document.getElementById(id);

      byId('complete-title').textContent = `LEVEL ${payload.level.id} COMPLETED!`;
      byId('complete-subtitle').textContent = payload.level.fullTitle;
      byId('complete-score').textContent = String(payload.score);
      byId('complete-time').textContent = `${payload.timeTaken}s`;
      byId('complete-energy').textContent = `${payload.energyRemaining}⚡`;

      const l3Extras = byId('complete-l3-extras');
      const nextBtn = byId('btn-complete-next');
      const victoryBtn = byId('btn-complete-victory');

      if (payload.level.id === 3) {
        l3Extras.classList.remove('hidden');
        byId('complete-stability').textContent = `${payload.stability}%`;
        byId('complete-connections').textContent = String(payload.successfulConnections);
        nextBtn.classList.add('hidden');
        victoryBtn.classList.remove('hidden');
      } else {
        l3Extras.classList.add('hidden');
        nextBtn.classList.remove('hidden');
        victoryBtn.classList.add('hidden');
      }

      this.refreshMenuStats();
      this.showScreen('complete');
    }

    showGameOver(payload) {
      const byId = (id) => document.getElementById(id);
      byId('gameover-reason').textContent = payload.message;
      byId('gameover-score').textContent = String(payload.score);
      byId('gameover-time').textContent = `${payload.timeTaken}s`;
      byId('gameover-energy').textContent = `${payload.energyRemaining}⚡`;
      this.showScreen('gameover');
    }

    showFinalVictory(payload) {
      const byId = (id) => document.getElementById(id);
      byId('victory-score').textContent = String(payload.score);
      byId('victory-time').textContent = `${payload.timeTaken}s`;
      byId('victory-energy').textContent = `${payload.energyRemaining}⚡`;
      byId('victory-stability').textContent = `${payload.stability}%`;
      byId('victory-connections').textContent = String(payload.successfulConnections);
      byId('victory-best').textContent = String(global.DG.ScoringManager.getBestScore());
      this.showScreen('victory');
      if (typeof global.DG.startVictoryAnimation === 'function') {
        global.DG.startVictoryAnimation();
      }
    }
  }

  global.DG = global.DG || {};
  global.DG.SoundManager = SoundManager;
  global.DG.UIManager = UIManager;
})(typeof window !== 'undefined' ? window : globalThis);
