(function (global) {
  'use strict';

  /**
   * Countdown timer with pause/resume support and elapsed time tracking.
   */
  class CountdownTimer {
    constructor(durationSeconds) {
      this.duration = durationSeconds;
      this.remaining = durationSeconds;
      this.elapsed = 0;
      this.paused = false;
      this.expired = false;
    }

    update(dtSeconds) {
      if (this.paused || this.expired) return false;
      this.elapsed += dtSeconds;
      this.remaining = Math.max(0, this.remaining - dtSeconds);
      if (this.remaining <= 0) {
        this.expired = true;
        return true;
      }
      return false;
    }

    pause() {
      this.paused = true;
    }

    resume() {
      this.paused = false;
    }

    getTimeTaken() {
      return Math.min(this.duration, Math.round(this.elapsed));
    }

    static formatSeconds(sec) {
      const s = Math.max(0, Math.ceil(sec));
      const mins = Math.floor(s / 60);
      const rem = s % 60;
      return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
    }
  }

  global.DG = global.DG || {};
  global.DG.CountdownTimer = CountdownTimer;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = CountdownTimer;
  }
})(typeof window !== 'undefined' ? window : globalThis);

