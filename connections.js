(function (global) {
  'use strict';

  function makeEdgeKey(a, b) {
    return a < b ? `${a}--${b}` : `${b}--${a}`;
  }

  /**
   * Distance from point (px, py) to line segment (x1, y1)-(x2, y2).
   */
  function pointToSegmentDistance(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq === 0) return Math.hypot(px - x1, py - y1);
    let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
    t = Math.max(0, Math.min(1, t));
    const projX = x1 + t * dx;
    const projY = y1 + t * dy;
    return Math.hypot(px - projX, py - projY);
  }

  /**
   * Manages valid conduit blueprints, active connections, switch locks, and disconnection.
   */
  class ConnectionManager {
    constructor(levelConfig) {
      this.conduits = levelConfig.conduits.map((c) => ({
        ...c,
        key: makeEdgeKey(c.from, c.to)
      }));
      this.conduitMap = new Map();
      for (const c of this.conduits) {
        this.conduitMap.set(c.key, c);
      }
      this.activeConnections = new Map();
      this.recentAnimations = [];
      this.totalSuccessfulBuilt = 0;
    }

    getConduit(a, b) {
      return this.conduitMap.get(makeEdgeKey(a, b)) || null;
    }

    hasConnection(a, b) {
      return this.activeConnections.has(makeEdgeKey(a, b));
    }

    getActiveList() {
      return Array.from(this.activeConnections.values());
    }

    getRequiredConduits() {
      return this.conduits.filter((c) => c.required);
    }

    areAllRequiredConnected() {
      for (const c of this.conduits) {
        if (c.required && !this.activeConnections.has(c.key)) {
          return false;
        }
      }
      return true;
    }

    getCompatibleTargets(nodeId, switchStates) {
      const targets = [];
      for (const c of this.conduits) {
        if (c.from !== nodeId && c.to !== nodeId) continue;
        if (this.activeConnections.has(c.key)) continue;
        const locked = c.switchId && !switchStates[c.switchId];
        const other = c.from === nodeId ? c.to : c.from;
        targets.push({ nodeId: other, conduit: c, locked: Boolean(locked) });
      }
      return targets;
    }

    addConnection(a, b, paidCost) {
      const conduit = this.getConduit(a, b);
      if (!conduit) return null;
      const conn = {
        ...conduit,
        paidCost,
        createdAt: Date.now()
      };
      this.activeConnections.set(conduit.key, conn);
      this.totalSuccessfulBuilt += 1;
      this.recentAnimations.push({
        from: conduit.from,
        to: conduit.to,
        startedAt: Date.now(),
        durationMs: 450
      });
      return conn;
    }

    removeConnection(key) {
      const existing = this.activeConnections.get(key);
      if (!existing) return null;
      this.activeConnections.delete(key);
      return existing;
    }

    /**
     * Severs all active connections controlled by a switch that was just deactivated.
     */
    severBySwitch(switchId) {
      const severed = [];
      for (const [key, conn] of this.activeConnections.entries()) {
        if (conn.switchId === switchId) {
          this.activeConnections.delete(key);
          severed.push(conn);
        }
      }
      return severed;
    }

    findActiveConnectionAt(worldX, worldY, nodeManager, maxDist = 14) {
      let best = null;
      let bestDist = maxDist;
      for (const conn of this.activeConnections.values()) {
        const n1 = nodeManager.getEntity(conn.from);
        const n2 = nodeManager.getEntity(conn.to);
        if (!n1 || !n2) continue;
        const d = pointToSegmentDistance(worldX, worldY, n1.x, n1.y, n2.x, n2.y);
        if (d <= bestDist) {
          bestDist = d;
          best = conn;
        }
      }
      return best;
    }
  }

  ConnectionManager.makeEdgeKey = makeEdgeKey;
  ConnectionManager.pointToSegmentDistance = pointToSegmentDistance;

  global.DG = global.DG || {};
  global.DG.ConnectionManager = ConnectionManager;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = ConnectionManager;
  }
})(typeof window !== 'undefined' ? window : globalThis);

