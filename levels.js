(function (global) {
  'use strict';

  const WORLD_WIDTH = 1000;
  const WORLD_HEIGHT = 620;

  const LEVELS = [
    {
      id: 1,
      code: 'LEVEL 1',
      name: 'BASIC GRID',
      fullTitle: 'LEVEL 1 – BASIC GRID',
      difficulty: 'Easy',
      subtitle: 'Establish the primary reactor defense ring.',
      timeLimit: 90,
      initialEnergy: 120,
      disconnectRefundRate: 1.0,
      reactor: { id: 'R0', x: 500, y: 310, label: 'REACTOR' },
      nodes: [
        { id: 'N1', label: 'N1', role: 'North Relay', x: 500, y: 105, isPrimary: true },
        { id: 'N2', label: 'N2', role: 'NE Emitter', x: 680, y: 205 },
        { id: 'N3', label: 'N3', role: 'SE Emitter', x: 680, y: 415 },
        { id: 'N4', label: 'N4', role: 'South Relay', x: 500, y: 515, isPrimary: true },
        { id: 'N5', label: 'N5', role: 'SW Emitter', x: 320, y: 415 },
        { id: 'N6', label: 'N6', role: 'NW Emitter', x: 320, y: 205 }
      ],
      conduits: [
        { from: 'R0', to: 'N1', cost: 10, required: true },
        { from: 'R0', to: 'N4', cost: 10, required: true },
        { from: 'N1', to: 'N2', cost: 10, required: true },
        { from: 'N2', to: 'N3', cost: 10, required: true },
        { from: 'N3', to: 'N4', cost: 10, required: true },
        { from: 'N4', to: 'N5', cost: 10, required: true },
        { from: 'N5', to: 'N6', cost: 10, required: true },
        { from: 'N6', to: 'N1', cost: 10, required: true }
      ],
      switches: [],
      unstableZones: [],
      stabilizationSequence: [],
      overloadConfig: null,
      tutorialSteps: [
        'Click the Central Reactor (R0) or any blue node to select it.',
        'Click a highlighted compatible node (e.g., N1 or N4) to build a cyan energy conduit.',
        'Connect R0 to N1 & N4, then link all 6 perimeter nodes (N1–N6) to close the shield ring.'
      ]
    },
    {
      id: 2,
      code: 'LEVEL 2',
      name: 'SWITCH CONTROL',
      fullTitle: 'LEVEL 2 – SWITCH CONTROL',
      difficulty: 'Medium',
      subtitle: 'Configure sector switches and conserve limited energy.',
      timeLimit: 110,
      initialEnergy: 120,
      disconnectRefundRate: 0.5,
      reactor: { id: 'R0', x: 500, y: 310, label: 'REACTOR' },
      nodes: [
        { id: 'N1', label: 'N1', role: 'North Relay', x: 500, y: 175, isPrimary: true },
        { id: 'N2', label: 'N2', role: 'East Relay', x: 655, y: 310 },
        { id: 'N3', label: 'N3', role: 'South Relay', x: 500, y: 445, isPrimary: true },
        { id: 'N4', label: 'N4', role: 'West Relay', x: 345, y: 310 },
        { id: 'N5', label: 'N5', role: 'NE Bastion', x: 735, y: 130 },
        { id: 'N6', label: 'N6', role: 'SE Bastion', x: 735, y: 490 },
        { id: 'N7', label: 'N7', role: 'SW Bastion', x: 265, y: 490 },
        { id: 'N8', label: 'N8', role: 'NW Bastion', x: 265, y: 130 }
      ],
      switches: [
        {
          id: 'SW-A',
          label: 'SW-A',
          name: 'NE Gate',
          x: 880,
          y: 195,
          initialState: false,
          requiredState: true,
          description: 'Unlocks R0-N1, N1-N5, N5-N2'
        },
        {
          id: 'SW-B',
          label: 'SW-B',
          name: 'SE Gate',
          x: 880,
          y: 425,
          initialState: false,
          requiredState: true,
          description: 'Unlocks R0-N3, N2-N6, N6-N3, N3-N7'
        },
        {
          id: 'SW-C',
          label: 'SW-C',
          name: 'West Gate',
          x: 120,
          y: 310,
          initialState: false,
          requiredState: true,
          description: 'Unlocks N7-N4, N4-N8, N8-N1'
        }
      ],
      conduits: [
        { from: 'R0', to: 'N1', cost: 10, required: true, switchId: 'SW-A' },
        { from: 'R0', to: 'N3', cost: 10, required: true, switchId: 'SW-B' },
        { from: 'N1', to: 'N5', cost: 10, required: true, switchId: 'SW-A' },
        { from: 'N5', to: 'N2', cost: 10, required: true, switchId: 'SW-A' },
        { from: 'N2', to: 'N6', cost: 10, required: true, switchId: 'SW-B' },
        { from: 'N6', to: 'N3', cost: 10, required: true, switchId: 'SW-B' },
        { from: 'N3', to: 'N7', cost: 10, required: true, switchId: 'SW-B' },
        { from: 'N7', to: 'N4', cost: 10, required: true, switchId: 'SW-C' },
        { from: 'N4', to: 'N8', cost: 10, required: true, switchId: 'SW-C' },
        { from: 'N8', to: 'N1', cost: 10, required: true, switchId: 'SW-C' },
        // High-cost optional bypass conduits (discouraged by tight energy budget)
        { from: 'R0', to: 'N2', cost: 25, required: false, isDecoy: true },
        { from: 'R0', to: 'N4', cost: 25, required: false, isDecoy: true },
        { from: 'N5', to: 'N6', cost: 22, required: false, isDecoy: true }
      ],
      unstableZones: [],
      stabilizationSequence: [],
      overloadConfig: null,
      tutorialSteps: [
        'Toggle switches SW-A, SW-B, and SW-C on the board to unlock sector conduits.',
        'Avoid expensive 22–25⚡ bypass links—use the 10⚡ switch-controlled conduits instead.'
      ]
    },
    {
      id: 3,
      code: 'LEVEL 3',
      name: 'OVERLOAD PROTOCOL',
      fullTitle: 'LEVEL 3 – OVERLOAD PROTOCOL',
      difficulty: 'Hard',
      subtitle: 'Navigate unstable zones, manage reactor overload, and stabilize S1 → S2 → S3.',
      timeLimit: 135,
      initialEnergy: 145,
      disconnectRefundRate: 0.5,
      reactor: { id: 'R0', x: 500, y: 310, label: 'REACTOR' },
      nodes: [
        { id: 'N1', label: 'N1', role: 'North Core', x: 500, y: 175, isPrimary: true },
        { id: 'N2', label: 'N2', role: 'Alpha Stabilizer', x: 650, y: 310, stabilizationOrder: 1, stabLabel: 'S1' },
        { id: 'N3', label: 'N3', role: 'South Core', x: 500, y: 445, isPrimary: true },
        { id: 'N4', label: 'N4', role: 'West Relay', x: 350, y: 310 },
        { id: 'N5', label: 'N5', role: 'NE Bastion', x: 690, y: 125 },
        { id: 'N6', label: 'N6', role: 'Beta Stabilizer', x: 840, y: 310, stabilizationOrder: 2, stabLabel: 'S2' },
        { id: 'N7', label: 'N7', role: 'SE Bastion', x: 690, y: 495 },
        { id: 'N8', label: 'N8', role: 'SW Bastion', x: 310, y: 495 },
        { id: 'N9', label: 'N9', role: 'Gamma Stabilizer', x: 160, y: 310, stabilizationOrder: 3, stabLabel: 'S3' },
        { id: 'N10', label: 'N10', role: 'NW Bastion', x: 310, y: 125 }
      ],
      switches: [],
      unstableZones: [
        {
          id: 'Z1',
          label: 'ZONE ALPHA',
          x: 675,
          y: 165,
          radius: 112,
          activeSec: 5,
          stableSec: 7,
          phaseOffset: 0,
          surcharge: 8,
          overloadPenalty: 12
        },
        {
          id: 'Z2',
          label: 'ZONE BETA',
          x: 325,
          y: 455,
          radius: 112,
          activeSec: 5,
          stableSec: 7,
          phaseOffset: 6,
          surcharge: 8,
          overloadPenalty: 12
        }
      ],
      conduits: [
        { from: 'R0', to: 'N1', cost: 10, required: true },
        { from: 'R0', to: 'N3', cost: 10, required: true },
        { from: 'N1', to: 'N2', cost: 10, required: true },
        { from: 'N3', to: 'N4', cost: 10, required: true },
        { from: 'N1', to: 'N5', cost: 10, required: true, zoneId: 'Z1' },
        { from: 'N5', to: 'N6', cost: 10, required: true, zoneId: 'Z1' },
        { from: 'N6', to: 'N7', cost: 10, required: true },
        { from: 'N7', to: 'N3', cost: 10, required: true },
        { from: 'N3', to: 'N8', cost: 10, required: true, zoneId: 'Z2' },
        { from: 'N8', to: 'N9', cost: 10, required: true, zoneId: 'Z2' },
        { from: 'N9', to: 'N10', cost: 10, required: true },
        { from: 'N10', to: 'N1', cost: 10, required: true },
        // High-cost emergency bypasses
        { from: 'R0', to: 'N2', cost: 24, required: false, isDecoy: true },
        { from: 'R0', to: 'N4', cost: 24, required: false, isDecoy: true },
        { from: 'N2', to: 'N6', cost: 20, required: false, isDecoy: true }
      ],
      stabilizationSequence: ['N2', 'N6', 'N9'],
      overloadConfig: {
        initial: 25,
        critical: 100,
        passiveDriftPerSec: 0.35,
        invalidPenalty: 8,
        unstablePenalty: 12,
        sequencePenalty: 20,
        decoyPenalty: 10,
        stabilizeReduction: 15,
        safeConduitReduction: 2
      },
      tutorialSteps: [
        'Wait for red Unstable Zones (Zone Alpha / Beta) to turn yellow/stable before building through them.',
        'Once connected to R0, activate Stabilizers in sequence: S1 (N2) → S2 (N6) → S3 (N9).'
      ]
    }
  ];

  function getLevelById(id) {
    return LEVELS.find((lvl) => lvl.id === Number(id)) || null;
  }

  function getAllLevels() {
    return LEVELS;
  }

  const api = {
    WORLD_WIDTH,
    WORLD_HEIGHT,
    LEVELS,
    getLevelById,
    getAllLevels
  };

  global.DG = global.DG || {};
  global.DG.Levels = api;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);

