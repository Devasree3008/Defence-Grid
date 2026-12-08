(function (global) {
  'use strict';

  /**
   * Manages Central Reactor, defensive nodes, selection, and power reachability.
   */
  class NodeManager {
    constructor(levelConfig) {
      this.reactor = {
        ...levelConfig.reactor,
        isReactor: true,
        active: true,
        radius: 34,
        flashType: null,
        flashUntil: 0
      };

      this.nodes = levelConfig.nodes.map((n) => ({
        ...n,
        isReactor: false,
        active: false,
        stabilized: false,
        radius: n.stabilizationOrder ? 24 : 21,
        flashType: null,
        flashUntil: 0
      }));

      this.selectedId = null;
      this.hoveredId = null;
    }

    getEntity(id) {
      if (id === this.reactor.id) return this.reactor;
      return this.nodes.find((n) => n.id === id) || null;
    }

    getAllEntities() {
      return [this.reactor, ...this.nodes];
    }

    getDefensiveNodes() {
      return this.nodes;
    }

    select(id) {
      this.selectedId = id;
    }

    clearSelection() {
      this.selectedId = null;
    }

    setHovered(id) {
      this.hoveredId = id;
    }

    triggerFlash(id, type, durationMs = 550) {
      const entity = this.getEntity(id);
      if (!entity) return;
      entity.flashType = type;
      entity.flashUntil = Date.now() + durationMs;
    }

    /**
     * Computes power reachability from Central Reactor via active connections.
     * Updates each defensive node's `active` status and returns count of active nodes.
     */
    recomputePower(activeConnections) {
      const adjacency = new Map();
      adjacency.set(this.reactor.id, []);
      for (const node of this.nodes) {
        node.active = false;
        adjacency.set(node.id, []);
      }

      for (const conn of activeConnections) {
        if (!adjacency.has(conn.from)) adjacency.set(conn.from, []);
        if (!adjacency.has(conn.to)) adjacency.set(conn.to, []);
        adjacency.get(conn.from).push(conn.to);
        adjacency.get(conn.to).push(conn.from);
      }

      const visited = new Set([this.reactor.id]);
      const queue = [this.reactor.id];
      while (queue.length > 0) {
        const current = queue.shift();
        const neighbors = adjacency.get(current) || [];
        for (const next of neighbors) {
          if (!visited.has(next)) {
            visited.add(next);
            queue.push(next);
          }
        }
      }

      let activeCount = 0;
      for (const node of this.nodes) {
        if (visited.has(node.id)) {
          node.active = true;
          activeCount += 1;
        }
      }
      return activeCount;
    }

    findEntityAt(worldX, worldY, hitPadding = 12) {
      const entities = this.getAllEntities();
      for (const entity of entities) {
        const dx = worldX - entity.x;
        const dy = worldY - entity.y;
        const hitR = entity.radius + hitPadding;
        if (dx * dx + dy * dy <= hitR * hitR) {
          return entity;
        }
      }
      return null;
    }
  }

  global.DG = global.DG || {};
  global.DG.NodeManager = NodeManager;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = NodeManager;
  }
})(typeof window !== 'undefined' ? window : globalThis);

