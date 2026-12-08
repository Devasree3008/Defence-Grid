(function (global) {
  'use strict';

  const STORAGE_KEY_BEST_SCORE = 'dg_g0082_best_score';
  const STORAGE_KEY_LEVEL_SCORES = 'dg_g0082_level_scores';

  /**
   * Manages level scoring, penalties, bonus awards, and localStorage persistence.
   * Prevents negative scores and duplicated connection/switch/stabilization rewards.
   */
  class ScoringManager {
    constructor() {
      this.score = 0;
      this.rewardedConnections = new Set();
      this.rewardedSwitches = new Set();
      this.rewardedStabilizations = new Set();
      this.bonusApplied = false;
    }

    addPoints(amount) {
      this.score = Math.max(0, this.score + Math.round(amount));
      return this.score;
    }

    applyPenalty(amount) {
      this.score = Math.max(0, this.score - Math.abs(Math.round(amount)));
      return this.score;
    }

    awardConnection(edgeKey, isRequired) {
      if (this.rewardedConnections.has(edgeKey)) return 0;
      this.rewardedConnections.add(edgeKey);
      const pts = isRequired ? 100 : 25;
      this.addPoints(pts);
      return pts;
    }

    awardSwitchActivation(switchId) {
      if (this.rewardedSwitches.has(switchId)) return 0;
      this.rewardedSwitches.add(switchId);
      const pts = 75;
      this.addPoints(pts);
      return pts;
    }

    awardStabilization(nodeId) {
      if (this.rewardedStabilizations.has(nodeId)) return 0;
      this.rewardedStabilizations.add(nodeId);
      const pts = 150;
      this.addPoints(pts);
      return pts;
    }

    applyCompletionBonuses({ timeRemaining, energyRemaining, overload = 0, levelId = 1 }) {
      if (this.bonusApplied) return 0;
      this.bonusApplied = true;
      const levelClearBonus = levelId * 250;
      const timeBonus = Math.max(0, Math.round(timeRemaining) * 10);
      const energyBonus = Math.max(0, Math.round(energyRemaining) * 6);
      const stabilityBonus = levelId === 3 ? Math.max(0, Math.round(100 - overload) * 4) : 0;
      const totalBonus = levelClearBonus + timeBonus + energyBonus + stabilityBonus;
      this.addPoints(totalBonus);
      return totalBonus;
    }

    static getBestScore() {
      try {
        const raw = global.localStorage ? global.localStorage.getItem(STORAGE_KEY_BEST_SCORE) : null;
        return raw ? Math.max(0, parseInt(raw, 10) || 0) : 0;
      } catch (_) {
        return 0;
      }
    }

    static getLevelBestScores() {
      try {
        const raw = global.localStorage ? global.localStorage.getItem(STORAGE_KEY_LEVEL_SCORES) : null;
        return raw ? JSON.parse(raw) : {};
      } catch (_) {
        return {};
      }
    }

    static saveBestScore(levelId, levelScore) {
      const cleanScore = Math.max(0, Math.round(levelScore));
      let bestOverall = ScoringManager.getBestScore();
      const perLevel = ScoringManager.getLevelBestScores();
      const prevLevelBest = perLevel[levelId] || 0;
      if (cleanScore > prevLevelBest) {
        perLevel[levelId] = cleanScore;
      }
      if (cleanScore > bestOverall) {
        bestOverall = cleanScore;
      }
      try {
        if (global.localStorage) {
          global.localStorage.setItem(STORAGE_KEY_BEST_SCORE, String(bestOverall));
          global.localStorage.setItem(STORAGE_KEY_LEVEL_SCORES, JSON.stringify(perLevel));
        }
      } catch (_) {
        // Ignore storage errors in restricted environments
      }
      return { bestOverall, levelBest: perLevel[levelId] || cleanScore };
    }
  }

  global.DG = global.DG || {};
  global.DG.ScoringManager = ScoringManager;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = ScoringManager;
  }
})(typeof window !== 'undefined' ? window : globalThis);

