(function (global) {
  'use strict';

  const COLORS = {
    bgDark: '#050b18',
    gridLine: 'rgba(0, 240, 255, 0.08)',
    blue: '#2e7dff',
    cyan: '#00f0ff',
    green: '#00ff88',
    red: '#ff3355',
    yellow: '#ffcc00',
    text: '#e6f4ff',
    muted: '#7ba3c9'
  };

  /**
   * Renders the game board, Central Reactor, nodes, connections, switches,
   * unstable zones, animations, and tutorial guidance on an HTML5 Canvas.
   */
  class GridRenderer {
    constructor(canvas, worldWidth = 1000, worldHeight = 620) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.worldWidth = worldWidth;
      this.worldHeight = worldHeight;
      this.scale = 1;
      this.offsetX = 0;
      this.offsetY = 0;
      this.dpr = 1;
      this.time = 0;
    }

    resize() {
      const rect = this.canvas.parentElement
        ? this.canvas.parentElement.getBoundingClientRect()
        : this.canvas.getBoundingClientRect();
      const width = Math.max(300, rect.width);
      const height = Math.max(240, rect.height);
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);

      this.canvas.width = Math.round(width * this.dpr);
      this.canvas.height = Math.round(height * this.dpr);
      this.canvas.style.width = `${width}px`;
      this.canvas.style.height = `${height}px`;

      const scaleX = width / this.worldWidth;
      const scaleY = height / this.worldHeight;
      this.scale = Math.min(scaleX, scaleY);
      this.offsetX = (width - this.worldWidth * this.scale) / 2;
      this.offsetY = (height - this.worldHeight * this.scale) / 2;
    }

    clientToWorld(clientX, clientY) {
      const rect = this.canvas.getBoundingClientRect();
      const cssX = clientX - rect.left;
      const cssY = clientY - rect.top;
      return {
        x: (cssX - this.offsetX) / this.scale,
        y: (cssY - this.offsetY) / this.scale
      };
    }

    render(game, dtSeconds) {
      this.time += dtSeconds;
      const ctx = this.ctx;
      const cssW = this.canvas.width / this.dpr;
      const cssH = this.canvas.height / this.dpr;

      ctx.save();
      ctx.scale(this.dpr, this.dpr);
      ctx.clearRect(0, 0, cssW, cssH);

      // Background gradient
      const bgGrad = ctx.createRadialGradient(
        cssW / 2,
        cssH / 2,
        40,
        cssW / 2,
        cssH / 2,
        Math.max(cssW, cssH) * 0.75
      );
      bgGrad.addColorStop(0, '#0a1833');
      bgGrad.addColorStop(1, '#040914');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, cssW, cssH);

      ctx.translate(this.offsetX, this.offsetY);
      ctx.scale(this.scale, this.scale);

      this.drawTacticalGrid(ctx);

      if (game && game.level) {
        this.drawUnstableZones(ctx, game);
        this.drawBlueprintConduits(ctx, game);
        this.drawActiveConnections(ctx, game);
        this.drawSwitches(ctx, game);
        this.drawReactor(ctx, game);
        this.drawDefensiveNodes(ctx, game);
        this.drawParticles(ctx, game);
        this.drawFloatingTexts(ctx, game);
        this.drawTutorialOverlay(ctx, game);
      }

      ctx.restore();
    }

    drawTacticalGrid(ctx) {
      ctx.save();
      ctx.strokeStyle = COLORS.gridLine;
      ctx.lineWidth = 1;
      const step = 40;
      for (let x = 0; x <= this.worldWidth; x += step) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, this.worldHeight);
        ctx.stroke();
      }
      for (let y = 0; y <= this.worldHeight; y += step) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(this.worldWidth, y);
        ctx.stroke();
      }

      // Subtle concentric radar rings around reactor center
      ctx.strokeStyle = 'rgba(46, 125, 255, 0.14)';
      ctx.setLineDash([6, 8]);
      for (const r of [140, 240, 340]) {
        ctx.beginPath();
        ctx.arc(500, 310, r, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    drawUnstableZones(ctx, game) {
      for (const z of game.level.unstableZones) {
        const zState = game.zoneStates[z.id] || { active: false, permanentlyStable: false, timeToFlip: 0 };
        const pulse = 0.5 + 0.5 * Math.sin(this.time * 6);

        ctx.save();
        if (zState.permanentlyStable) {
          ctx.fillStyle = 'rgba(0, 255, 136, 0.06)';
          ctx.strokeStyle = 'rgba(0, 255, 136, 0.35)';
          ctx.lineWidth = 1.5;
        } else if (zState.active) {
          ctx.fillStyle = `rgba(255, 51, 85, ${0.12 + 0.08 * pulse})`;
          ctx.strokeStyle = `rgba(255, 51, 85, ${0.65 + 0.3 * pulse})`;
          ctx.lineWidth = 2.5;
        } else {
          ctx.fillStyle = 'rgba(255, 204, 0, 0.07)';
          ctx.strokeStyle = 'rgba(255, 204, 0, 0.45)';
          ctx.lineWidth = 1.5;
        }

        ctx.beginPath();
        ctx.arc(z.x, z.y, z.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.setLineDash(zState.active ? [10, 6] : [5, 6]);
        ctx.stroke();
        ctx.setLineDash([]);

        // Zone status badge at top edge of zone
        const labelY = z.y - z.radius + 18;
        ctx.font = 'bold 11px "Segoe UI", system-ui, sans-serif';
        ctx.textAlign = 'center';
        if (zState.permanentlyStable) {
          ctx.fillStyle = COLORS.green;
          ctx.fillText(`${z.label}: STABILIZED`, z.x, labelY);
        } else if (zState.active) {
          ctx.fillStyle = COLORS.red;
          ctx.fillText(
            `${z.label}: UNSTABLE +${z.surcharge}⚡ (${Math.ceil(zState.timeToFlip)}s)`,
            z.x,
            labelY
          );
        } else {
          ctx.fillStyle = COLORS.yellow;
          ctx.fillText(
            `${z.label}: STABLE (${Math.ceil(zState.timeToFlip)}s)`,
            z.x,
            labelY
          );
        }
        ctx.restore();
      }
    }

    drawBlueprintConduits(ctx, game) {
      const selectedId = game.nodeManager.selectedId;
      const compatIds = new Set();
      if (selectedId) {
        const targets = game.connectionManager.getCompatibleTargets(selectedId, game.switchStates);
        for (const t of targets) {
          if (!t.locked) compatIds.add(t.nodeId);
        }
      }

      for (const conduit of game.connectionManager.conduits) {
        if (game.connectionManager.hasConnection(conduit.from, conduit.to)) continue;
        const a = game.nodeManager.getEntity(conduit.from);
        const b = game.nodeManager.getEntity(conduit.to);
        if (!a || !b) continue;

        const locked = Boolean(conduit.switchId && !game.switchStates[conduit.switchId]);
        const isHighlighted =
          selectedId &&
          (conduit.from === selectedId || conduit.to === selectedId) &&
          !locked;

        ctx.save();
        if (locked) {
          ctx.strokeStyle = 'rgba(255, 204, 0, 0.24)';
          ctx.setLineDash([4, 7]);
          ctx.lineWidth = 1.5;
        } else if (isHighlighted) {
          ctx.strokeStyle = 'rgba(0, 240, 255, 0.55)';
          ctx.setLineDash([8, 6]);
          ctx.lineWidth = 2.5;
        } else if (conduit.isDecoy) {
          ctx.strokeStyle = 'rgba(255, 160, 60, 0.22)';
          ctx.setLineDash([3, 7]);
          ctx.lineWidth = 1.5;
        } else {
          ctx.strokeStyle = 'rgba(46, 125, 255, 0.24)';
          ctx.setLineDash([5, 6]);
          ctx.lineWidth = 1.5;
        }

        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
        ctx.setLineDash([]);

        // Midpoint tag for cost or switch lock
        const mx = (a.x + b.x) / 2;
        const my = (a.y + b.y) / 2;
        const { cost, zoneActive } = game.getConduitEffectiveCost(conduit);
        ctx.font = '600 11px "Segoe UI", system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        if (locked) {
          ctx.fillStyle = 'rgba(255, 204, 0, 0.78)';
          ctx.fillText(`[${conduit.switchId}]`, mx, my);
        } else if (isHighlighted || conduit.isDecoy || zoneActive) {
          ctx.fillStyle = zoneActive ? COLORS.red : conduit.isDecoy ? COLORS.yellow : COLORS.cyan;
          ctx.fillText(`${cost}⚡`, mx, my);
        }
        ctx.restore();
      }
    }

    drawActiveConnections(ctx, game) {
      const now = Date.now();
      for (const conn of game.connectionManager.getActiveList()) {
        const a = game.nodeManager.getEntity(conn.from);
        const b = game.nodeManager.getEntity(conn.to);
        if (!a || !b) continue;

        const powered = a.active && b.active;
        const lineColor = powered ? COLORS.cyan : COLORS.yellow;

        ctx.save();
        // Outer glow
        ctx.strokeStyle = powered ? 'rgba(0, 240, 255, 0.28)' : 'rgba(255, 204, 0, 0.25)';
        ctx.lineWidth = 9;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();

        // Core beam
        ctx.strokeStyle = lineColor;
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();

        // Traveling energy pulse orb along the conduit
        if (powered) {
          const t = (this.time * 0.9 + (conn.from.charCodeAt(1) || 0) * 0.17) % 1;
          const px = a.x + (b.x - a.x) * t;
          const py = a.y + (b.y - a.y) * t;
          ctx.fillStyle = '#ffffff';
          ctx.shadowColor = COLORS.cyan;
          ctx.shadowBlur = 10;
          ctx.beginPath();
          ctx.arc(px, py, 3.6, 0, Math.PI * 2);
          ctx.fill();
        }

        // Fresh connection flash ring
        const anim = game.connectionManager.recentAnimations.find(
          (an) => an.from === conn.from && an.to === conn.to && now - an.startedAt < an.durationMs
        );
        if (anim) {
          const p = (now - anim.startedAt) / anim.durationMs;
          ctx.strokeStyle = `rgba(0, 255, 136, ${1 - p})`;
          ctx.lineWidth = 4 * (1 - p);
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    drawSwitches(ctx, game) {
      for (const sw of game.level.switches) {
        const active = Boolean(game.switchStates[sw.id]);
        ctx.save();
        const w = 104;
        const h = 54;
        const x = sw.x - w / 2;
        const y = sw.y - h / 2;

        ctx.fillStyle = active ? 'rgba(0, 255, 136, 0.14)' : 'rgba(255, 204, 0, 0.1)';
        ctx.strokeStyle = active ? COLORS.green : COLORS.yellow;
        ctx.lineWidth = 2;
        ctx.shadowColor = active ? COLORS.green : COLORS.yellow;
        ctx.shadowBlur = active ? 12 : 6;

        this.roundRect(ctx, x, y, w, h, 10);
        ctx.fill();
        ctx.stroke();
        ctx.shadowBlur = 0;

        ctx.fillStyle = COLORS.text;
        ctx.font = 'bold 13px "Segoe UI", system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(sw.label, sw.x, sw.y - 7);

        ctx.fillStyle = active ? COLORS.green : COLORS.yellow;
        ctx.font = 'bold 11px "Segoe UI", system-ui, sans-serif';
        ctx.fillText(active ? '● ON' : '○ OFF (CLICK)', sw.x, sw.y + 13);
        ctx.restore();
      }
    }

    drawReactor(ctx, game) {
      const r = game.nodeManager.reactor;
      const isSelected = game.nodeManager.selectedId === r.id;
      const pulse = 0.5 + 0.5 * Math.sin(this.time * 4);
      const protectedState = game.reactorProtected;
      const overloadDanger = game.overload >= 75;

      const coreColor = protectedState
        ? COLORS.green
        : overloadDanger
          ? COLORS.red
          : COLORS.cyan;

      ctx.save();
      // Rotating outer segmented shield ring
      ctx.translate(r.x, r.y);
      ctx.rotate(this.time * (protectedState ? 0.9 : 0.45));
      ctx.strokeStyle = coreColor;
      ctx.lineWidth = 2.5;
      ctx.setLineDash([14, 9]);
      ctx.beginPath();
      ctx.arc(0, 0, r.radius + 11 + pulse * 3, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();

      ctx.save();
      // Selection ring
      if (isSelected) {
        ctx.strokeStyle = COLORS.yellow;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(r.x, r.y, r.radius + 18, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Main reactor body
      ctx.shadowColor = coreColor;
      ctx.shadowBlur = 22;
      const grad = ctx.createRadialGradient(r.x, r.y, 4, r.x, r.y, r.radius);
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.35, coreColor);
      grad.addColorStop(1, '#081b38');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.radius, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = coreColor;
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.shadowBlur = 0;

      ctx.fillStyle = '#031020';
      ctx.font = 'bold 12px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('R0', r.x, r.y - 1);

      ctx.fillStyle = coreColor;
      ctx.font = 'bold 11px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(protectedState ? 'PROTECTED' : 'REACTOR', r.x, r.y + r.radius + 20);
      ctx.restore();
    }

    drawDefensiveNodes(ctx, game) {
      const now = Date.now();
      const selectedId = game.nodeManager.selectedId;
      const compatSet = new Set();
      if (selectedId) {
        for (const t of game.connectionManager.getCompatibleTargets(selectedId, game.switchStates)) {
          if (!t.locked) compatSet.add(t.nodeId);
        }
      }

      for (const node of game.nodeManager.nodes) {
        const isSelected = selectedId === node.id;
        const isCompat = compatSet.has(node.id);
        const flashing = node.flashUntil > now ? node.flashType : null;

        let color = node.active ? COLORS.green : COLORS.blue;
        if (flashing === 'red') color = COLORS.red;
        else if (flashing === 'yellow') color = COLORS.yellow;
        else if (flashing === 'green') color = COLORS.green;
        else if (isSelected) color = COLORS.yellow;

        ctx.save();
        // Compatible target highlight halo
        if (isCompat) {
          const pulse = 0.5 + 0.5 * Math.sin(this.time * 7);
          ctx.strokeStyle = `rgba(0, 240, 255, ${0.45 + 0.45 * pulse})`;
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.arc(node.x, node.y, node.radius + 9 + pulse * 3, 0, Math.PI * 2);
          ctx.stroke();
        }

        if (isSelected) {
          ctx.strokeStyle = COLORS.yellow;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(node.x, node.y, node.radius + 7, 0, Math.PI * 2);
          ctx.stroke();
        }

        // Node circle glow
        ctx.shadowColor = color;
        ctx.shadowBlur = node.active || isSelected ? 16 : 10;
        ctx.fillStyle = '#091830';
        ctx.strokeStyle = color;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(node.x, node.y, node.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.shadowBlur = 0;

        // Inner core dot
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(node.x, node.y, node.active ? 7 : 5, 0, Math.PI * 2);
        ctx.fill();

        // Label
        ctx.fillStyle = COLORS.text;
        ctx.font = 'bold 12px "Segoe UI", system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        const topLabel = node.stabLabel ? `${node.id} [${node.stabLabel}]` : node.id;
        ctx.fillText(topLabel, node.x, node.y - node.radius - 5);

        // Level 3 Stabilization Node interactive trigger pill
        if (node.stabilizationOrder) {
          const bx = node.x;
          const by = node.y + node.radius + 22;
          const isNext =
            game.level.stabilizationSequence[game.stabilizedCount] === node.id;
          ctx.font = 'bold 10px "Segoe UI", system-ui, sans-serif';
          ctx.textBaseline = 'middle';

          if (node.stabilized) {
            ctx.fillStyle = 'rgba(0, 255, 136, 0.18)';
            ctx.strokeStyle = COLORS.green;
            this.roundRect(ctx, bx - 42, by - 11, 84, 22, 6);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = COLORS.green;
            ctx.fillText(`✓ ${node.stabLabel} STABLE`, bx, by);
          } else {
            const ready = node.active;
            ctx.fillStyle = ready ? 'rgba(0, 240, 255, 0.2)' : 'rgba(255, 204, 0, 0.12)';
            ctx.strokeStyle = ready && isNext ? COLORS.cyan : COLORS.yellow;
            ctx.lineWidth = ready && isNext ? 2 : 1.2;
            this.roundRect(ctx, bx - 44, by - 12, 88, 24, 6);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = ready ? COLORS.cyan : COLORS.yellow;
            ctx.fillText(ready ? `⚡ STABILIZE ${node.stabLabel}` : `LINK ${node.id} FIRST`, bx, by);
          }
        }

        ctx.restore();
      }
    }

    drawParticles(ctx, game) {
      for (const p of game.particles) {
        const alpha = Math.max(0, 1 - p.life / p.maxLife);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    drawFloatingTexts(ctx, game) {
      for (const ft of game.floatingTexts) {
        const alpha = Math.max(0, 1 - ft.life / ft.maxLife);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = ft.color;
        ctx.font = 'bold 13px "Segoe UI", system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(ft.text, ft.x, ft.y);
        ctx.restore();
      }
    }

    drawTutorialOverlay(ctx, game) {
      if (!game.level.tutorialSteps || !game.level.tutorialSteps.length) return;
      let hint = game.level.tutorialSteps[0];
      if (game.level.id === 1) {
        if (game.connectionManager.activeConnections.size === 0 && !game.nodeManager.selectedId) {
          hint = game.level.tutorialSteps[0];
        } else if (game.connectionManager.activeConnections.size < 2) {
          hint = game.level.tutorialSteps[1];
        } else {
          hint = game.level.tutorialSteps[2];
        }
      } else if (game.level.id === 2) {
        const allSwOn = game.level.switches.every((s) => game.switchStates[s.id]);
        hint = allSwOn ? game.level.tutorialSteps[1] : game.level.tutorialSteps[0];
      } else if (game.level.id === 3) {
        hint = game.stabilizedCount < 3 ? game.level.tutorialSteps[1] : game.level.tutorialSteps[0];
      }

      ctx.save();
      ctx.fillStyle = 'rgba(5, 13, 28, 0.82)';
      ctx.strokeStyle = 'rgba(0, 240, 255, 0.35)';
      ctx.lineWidth = 1;
      this.roundRect(ctx, 130, 12, 740, 32, 8);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#bce8ff';
      ctx.font = '600 12.5px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`TIP: ${hint}`, 500, 28);
      ctx.restore();
    }

    roundRect(ctx, x, y, w, h, r) {
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.lineTo(x + w - r, y);
      ctx.quadraticCurveTo(x + w, y, x + w, y + r);
      ctx.lineTo(x + w, y + h - r);
      ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
      ctx.lineTo(x + r, y + h);
      ctx.quadraticCurveTo(x, y + h, x, y + h - r);
      ctx.lineTo(x, y + r);
      ctx.quadraticCurveTo(x, y, x + r, y);
      ctx.closePath();
    }
  }

  global.DG = global.DG || {};
  global.DG.GridRenderer = GridRenderer;
  global.DG.COLORS = COLORS;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = GridRenderer;
  }
})(typeof window !== 'undefined' ? window : globalThis);

