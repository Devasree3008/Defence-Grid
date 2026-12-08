(function (global) {
  'use strict';

  document.addEventListener('DOMContentLoaded', () => {
    const DG = global.DG;
    const gameCanvas = document.getElementById('game-canvas');
    const bgCanvas = document.getElementById('bg-canvas');
    const victoryCanvas = document.getElementById('victory-canvas');

    const soundManager = new DG.SoundManager();
    const renderer = new DG.GridRenderer(
      gameCanvas,
      DG.Levels.WORLD_WIDTH,
      DG.Levels.WORLD_HEIGHT
    );

    let ui = null;

    const game = new DG.DefenseGridGame({
      onSound: (name) => soundManager.play(name),
      onHudUpdate: (snapshot) => {
        if (ui) ui.updateHud(snapshot);
      },
      onMessage: (msg, type) => {
        if (ui) ui.showToast(msg, type);
      },
      onWin: (payload) => {
        if (ui) ui.showLevelComplete(payload);
      },
      onLose: (payload) => {
        if (ui) ui.showGameOver(payload);
      }
    });

    ui = new DG.UIManager({
      soundManager,
      onStartLevel: (levelId) => {
        ui.showScreen('gameplay');
        renderer.resize();
        game.startLevel(levelId);
      },
      onPause: () => {
        if (game.pause()) {
          ui.showScreen('pause');
        }
      },
      onResume: () => {
        if (game.resume()) {
          ui.showScreen('gameplay');
          renderer.resize();
        }
      },
      onRestart: () => {
        ui.showScreen('gameplay');
        renderer.resize();
        game.restart();
      },
      onToggleSwitch: (switchId) => {
        game.toggleSwitch(switchId);
      },
      onStabilize: (nodeId) => {
        game.activateStabilizationNode(nodeId);
      }
    });

    // Expose read-only debug/test hook for automated verification if needed
    global.DG.activeGame = game;
    global.DG.activeUI = ui;

    // Pointer interaction (unified mouse + touch via Pointer Events)
    function handleCanvasPointer(clientX, clientY) {
      if (game.state !== 'playing') return;
      const worldPt = renderer.clientToWorld(clientX, clientY);
      game.handleWorldClick(worldPt.x, worldPt.y);
    }

    gameCanvas.addEventListener('pointerdown', (ev) => {
      if (ev.button !== undefined && ev.button !== 0 && ev.pointerType === 'mouse') return;
      ev.preventDefault();
      handleCanvasPointer(ev.clientX, ev.clientY);
    });

    // Keyboard Escape to Pause / Resume
    document.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape') {
        if (game.state === 'playing') {
          if (game.pause()) ui.showScreen('pause');
        } else if (game.state === 'paused') {
          if (game.resume()) {
            ui.showScreen('gameplay');
            renderer.resize();
          }
        }
      }
    });

    window.addEventListener('resize', () => {
      renderer.resize();
      resizeBgCanvas();
    });

    // Animated sci-fi menu background
    const bgCtx = bgCanvas.getContext('2d');
    const bgParticles = Array.from({ length: 44 }, () => ({
      x: Math.random(),
      y: Math.random(),
      vx: (Math.random() - 0.5) * 0.015,
      vy: (Math.random() - 0.5) * 0.015,
      r: 1.5 + Math.random() * 2.2
    }));

    function resizeBgCanvas() {
      bgCanvas.width = window.innerWidth;
      bgCanvas.height = window.innerHeight;
    }
    resizeBgCanvas();

    function renderBackground(dt) {
      const w = bgCanvas.width;
      const h = bgCanvas.height;
      bgCtx.clearRect(0, 0, w, h);

      // Subtle glowing grid lines
      bgCtx.strokeStyle = 'rgba(0, 240, 255, 0.06)';
      bgCtx.lineWidth = 1;
      for (let x = 0; x < w; x += 64) {
        bgCtx.beginPath();
        bgCtx.moveTo(x, 0);
        bgCtx.lineTo(x, h);
        bgCtx.stroke();
      }
      for (let y = 0; y < h; y += 64) {
        bgCtx.beginPath();
        bgCtx.moveTo(0, y);
        bgCtx.lineTo(w, y);
        bgCtx.stroke();
      }

      // Floating network nodes & faint links
      for (const p of bgParticles) {
        p.x = (p.x + p.vx * dt + 1) % 1;
        p.y = (p.y + p.vy * dt + 1) % 1;
      }

      for (let i = 0; i < bgParticles.length; i += 1) {
        const a = bgParticles[i];
        const ax = a.x * w;
        const ay = a.y * h;
        for (let j = i + 1; j < bgParticles.length; j += 1) {
          const b = bgParticles[j];
          const bx = b.x * w;
          const by = b.y * h;
          const dist = Math.hypot(ax - bx, ay - by);
          if (dist < 165) {
            bgCtx.strokeStyle = `rgba(46, 125, 255, ${(1 - dist / 165) * 0.22})`;
            bgCtx.beginPath();
            bgCtx.moveTo(ax, ay);
            bgCtx.lineTo(bx, by);
            bgCtx.stroke();
          }
        }
        bgCtx.fillStyle = 'rgba(0, 240, 255, 0.55)';
        bgCtx.beginPath();
        bgCtx.arc(ax, ay, a.r, 0, Math.PI * 2);
        bgCtx.fill();
      }
    }

    // Special Final Victory celebration canvas
    let victoryTimer = null;
    DG.startVictoryAnimation = function startVictoryAnimation() {
      if (!victoryCanvas) return;
      if (victoryTimer) cancelAnimationFrame(victoryTimer);
      const vCtx = victoryCanvas.getContext('2d');
      const bursts = [];
      let elapsed = 0;

      function spawnCelebrationBurst() {
        const cx = 60 + Math.random() * (victoryCanvas.width - 120);
        const cy = 40 + Math.random() * (victoryCanvas.height - 90);
        const palette = ['#00f0ff', '#00ff88', '#2e7dff', '#ffcc00'];
        const color = palette[Math.floor(Math.random() * palette.length)];
        for (let i = 0; i < 24; i += 1) {
          const ang = (Math.PI * 2 * i) / 24;
          const spd = 45 + Math.random() * 90;
          bursts.push({
            x: cx,
            y: cy,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd,
            life: 0,
            maxLife: 1.2 + Math.random() * 0.5,
            color
          });
        }
      }

      spawnCelebrationBurst();
      let lastV = performance.now();

      function tickVictory(now) {
        if (ui.currentScreen !== 'victory') return;
        const dt = Math.min(0.05, (now - lastV) / 1000);
        lastV = now;
        elapsed += dt;
        if (elapsed > 0.65) {
          elapsed = 0;
          spawnCelebrationBurst();
        }

        vCtx.fillStyle = 'rgba(5, 11, 24, 0.26)';
        vCtx.fillRect(0, 0, victoryCanvas.width, victoryCanvas.height);

        for (let i = bursts.length - 1; i >= 0; i -= 1) {
          const p = bursts[i];
          p.life += dt;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.vy += 28 * dt;
          if (p.life >= p.maxLife) {
            bursts.splice(i, 1);
            continue;
          }
          vCtx.globalAlpha = 1 - p.life / p.maxLife;
          vCtx.fillStyle = p.color;
          vCtx.beginPath();
          vCtx.arc(p.x, p.y, 2.8, 0, Math.PI * 2);
          vCtx.fill();
        }
        vCtx.globalAlpha = 1;
        victoryTimer = requestAnimationFrame(tickVictory);
      }

      victoryTimer = requestAnimationFrame(tickVictory);
    };

    // Main loop
    let lastTime = performance.now();
    function loop(now) {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      renderBackground(dt);

      if (ui.currentScreen === 'gameplay' || ui.currentScreen === 'pause') {
        game.update(dt);
        renderer.render(game, dt);
      }

      requestAnimationFrame(loop);
    }

    renderer.resize();
    ui.showScreen('menu');
    requestAnimationFrame(loop);
  });
})(typeof window !== 'undefined' ? window : globalThis);

