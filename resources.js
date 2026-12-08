(function (global) {
  'use strict';

  /**
   * Manages energy budget, expenditures, salvage refunds, and unrecoverable deficit detection.
   */
  class ResourceManager {
    constructor(initialEnergy, disconnectRefundRate = 1.0) {
      this.initialEnergy = initialEnergy;
      this.availableEnergy = initialEnergy;
      this.disconnectRefundRate = disconnectRefundRate;
      this.totalSpent = 0;
      this.totalRefunded = 0;
    }

    canAfford(cost) {
      return this.availableEnergy >= cost;
    }

    spend(cost) {
      if (cost < 0 || this.availableEnergy < cost) return false;
      this.availableEnergy -= cost;
      this.totalSpent += cost;
      return true;
    }

    refundForDisconnect(paidCost, baseCost) {
      // Base cost governs salvage recovery so unstable-zone surcharges remain an irreversible penalty
      const base = typeof baseCost === 'number' ? baseCost : paidCost;
      const amount = Math.floor(base * this.disconnectRefundRate);
      this.availableEnergy += amount;
      this.totalRefunded += amount;
      return amount;
    }

    /**
     * Checks whether the player can still finish all missing required conduits,
     * factoring in potential salvage refunds from disconnecting non-required (decoy) links.
     */
    canCompleteRemaining(connectionManager) {
      const activeMap = connectionManager.activeConnections;
      let missingRequiredCost = 0;
      for (const conduit of connectionManager.conduits) {
        if (conduit.required && !activeMap.has(conduit.key)) {
          missingRequiredCost += conduit.cost;
        }
      }
      if (missingRequiredCost === 0) return true;

      let potentialSalvage = 0;
      for (const conn of activeMap.values()) {
        if (!conn.required) {
          potentialSalvage += Math.floor(conn.cost * this.disconnectRefundRate);
        }
      }

      return this.availableEnergy + potentialSalvage >= missingRequiredCost;
    }
  }

  global.DG = global.DG || {};
  global.DG.ResourceManager = ResourceManager;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = ResourceManager;
  }
})(typeof window !== 'undefined' ? window : globalThis);

