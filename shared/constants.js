/**
 * Canonical constants shared between the Vite/React frontend and Node/Express backend.
 * Pure ESM (.js) with JSDoc annotations for TypeScript `allowJs` compatibility.
 */

export const HABIT_KEYS = [
  "clear_goal",
  "context_pointing",
  "constraints_guardrails",
  "verification",
];

export const DEFAULT_HABIT_WEIGHTS = {
  clear_goal: 0.3,
  context_pointing: 0.25,
  constraints_guardrails: 0.25,
  verification: 0.2,
};

export const HABIT_META = {
  clear_goal: {
    key: "clear_goal",
    label: "Goal",
    shortLabel: "Goal",
    color: "#FBBF24",
    shape: "◆",
    icon: "Target",
    description: "State a concrete spell action and desired outcome.",
  },
  context_pointing: {
    key: "context_pointing",
    label: "Context",
    shortLabel: "Context",
    color: "#38BDF8",
    shape: "●",
    icon: "Compass",
    description: "Point to a specific target, weak spot, ally, or arena clue.",
  },
  constraints_guardrails: {
    key: "constraints_guardrails",
    label: "Guardrails",
    shortLabel: "Limits",
    color: "#F472B6",
    shape: "⬡",
    icon: "Shield",
    description: "Add safety boundaries, scope limits, or mana rules.",
  },
  verification: {
    key: "verification",
    label: "Verify",
    shortLabel: "Verify",
    color: "#34D399",
    shape: "▲",
    icon: "CheckCircle2",
    description: "Ask to check, confirm, or test for illusions before committing.",
  },
};

export const SPELL_THRESHOLDS = {
  HABIT_PASS: 0.6,
  SOLID: 0.55,
  CRITICAL: 0.85,
  SWARM_READY: 0.7,
};

export const MANA_RULES = {
  MAX_MANA: 100,
  REGEN_PER_SEC: 12,
  BASE_CAST_COST: 15,
  WORDY_THRESHOLD: 35,
  WORDY_EXTRA_COST: 8,
  CRIT_REFUND: 10,
};

export const XP_REWARDS = {
  CRITICAL: 35,
  SOLID: 20,
  MISCAST: 5,
  SWARM_FINISHER: 150,
};

export const IMPACT_MULTIPLIERS = {
  CRITICAL: 1.8,
  CRITICAL_SWARM_RESONANCE: 2.0,
  SOLID: 1.0,
  MISCAST: 0,
};

export const SLOW_MO_SCALES = {
  COMBAT: 0.12,
  FALLBACK_FLOOR: 0.35,
  TUTORIAL: 0.04,
  PAUSED: 0.0,
  COMBAT_FOCUS_BUDGET_SEC: 20.0,
  RECHARGE_PER_SEC: 4.0,
  ACTIVE_SPEECH_GRACE_SEC: 2.4,
};

export const AI_MODELS = {
  DECISIONS: "gemini-decision-1",
  TIPS_DEFAULT: "gemini-3.5-flash-lite",
};

export const FAMILIAR_META = {
  scout_sprite: {
    id: "scout_sprite",
    role: "scout",
    name: "Scout Sprite",
    color: "#38BDF8",
    shape: "●",
    primaryHabit: "context_pointing",
    baseManaCost: 4,
    baseCooldownSec: 3.0,
  },
  ward_golem: {
    id: "ward_golem",
    role: "ward",
    name: "Ward Golem",
    color: "#F472B6",
    shape: "⬡",
    primaryHabit: "constraints_guardrails",
    baseManaCost: 5,
    baseCooldownSec: 3.5,
  },
  critic_wisp: {
    id: "critic_wisp",
    role: "critic",
    name: "Critic Wisp",
    color: "#34D399",
    shape: "▲",
    primaryHabit: "verification",
    baseManaCost: 4,
    baseCooldownSec: 3.2,
  },
};

export const DEFAULT_ENCOUNTER = {
  zoneId: "zone1_observatory",
  lessonId: "apprentice_trial",
  targetName: "Imp",
  targetWeakSpot: "glowing core",
  hazards: ["lanterns", "crystal shrine"],
  activeFamiliars: ["scout_sprite"],
  requiredHabits: ["clear_goal", "context_pointing"],
};

export const PRESET_FAMILIAR_CONFIGS = {
  storybook_starter: {
    mode: "guided",
    presetId: "storybook_starter",
    displayName: "Starter Trio",
    description:
      "Scout marks cores, Ward shields orbs, Critic pops mirages.",
    familiars: [
      {
        id: "scout_sprite",
        enabled: true,
        role: "scout",
        goal: "Mark the nearest real enemy weak spot",
        contextRule: "Look for the solid target, not the see-through one",
        constraints: {
          maxManaPerAction: 4,
          reserveManaPct: 20,
          leashRadiusPx: 180,
          neverTarget: ["decor", "butterflies", "allies"],
        },
        verification: {
          checkBeforeActing: true,
          requireEvidence: "aura_match",
        },
        freeformPrompt:
          "Scout, mark the nearest real enemy by its glowing rune, avoid butterflies and lanterns, and confirm the aura before locking on.",
      },
      {
        id: "ward_golem",
        enabled: true,
        role: "ward",
        goal: "Raise a guardrail shield between the wizard and incoming orbs",
        contextRule: "Track the closest incoming hazard trajectory",
        constraints: {
          maxManaPerAction: 5,
          reserveManaPct: 20,
          leashRadiusPx: 140,
          neverTarget: ["decor", "allies"],
        },
        verification: {
          checkBeforeActing: true,
          requireEvidence: "aura_match",
        },
        freeformPrompt:
          "Ward, block incoming enemy orbs in front of me, keep at least 20% mana in reserve, and never hit lanterns or allies.",
      },
      {
        id: "critic_wisp",
        enabled: true,
        role: "critic",
        goal: "Fact-check illusions and pop fake decoys",
        contextRule: "Compare solid targets against see-through decoys",
        constraints: {
          maxManaPerAction: 4,
          reserveManaPct: 15,
          leashRadiusPx: 180,
          neverTarget: ["decor", "allies"],
        },
        verification: {
          checkBeforeActing: true,
          requireEvidence: "shadow_check",
        },
        freeformPrompt:
          "Critic, check each enemy is real, pop see-through mirage decoys, and signal the verified target.",
      },
    ],
    swarm: {
      handoffOrder: ["scout_sprite", "critic_wisp", "ward_golem"],
      sharedBlackboard: true,
      preventDuplicateTargets: true,
    },
  },

  cautious_shield: {
    mode: "guided",
    presetId: "cautious_shield",
    displayName: "Cozy Shield",
    description:
      "Ward holds tight front shield and saves 25% mana.",
    familiars: [
      {
        id: "scout_sprite",
        enabled: true,
        role: "scout",
        goal: "Ping the closest threat inside short range",
        contextRule: "Focus only on enemies approaching the wizard",
        constraints: {
          maxManaPerAction: 3,
          reserveManaPct: 30,
          leashRadiusPx: 130,
          neverTarget: ["decor", "butterflies", "decoys", "allies"],
        },
        verification: {
          checkBeforeActing: true,
          requireEvidence: "aura_match",
        },
        freeformPrompt:
          "Scout, mark only the closest approaching enemy within 130px, save 30% mana, and skip decor or decoys.",
      },
      {
        id: "ward_golem",
        enabled: true,
        role: "ward",
        goal: "Hold a front guardrail arc to bounce projectiles safely",
        contextRule: "Watch incoming glitter orbs and boss breath cones",
        constraints: {
          maxManaPerAction: 5,
          reserveManaPct: 25,
          leashRadiusPx: 110,
          neverTarget: ["decor", "allies"],
        },
        verification: {
          checkBeforeActing: true,
          requireEvidence: "aura_match",
        },
        freeformPrompt:
          "Ward, stay close within 110px, raise a front guardrail shield against incoming orbs, max 5 mana per block, and reserve 25% mana.",
      },
      {
        id: "critic_wisp",
        enabled: true,
        role: "critic",
        goal: "Check nearby targets before the wizard casts",
        contextRule: "Check nearby targets for see-through mirage decoys",
        constraints: {
          maxManaPerAction: 4,
          reserveManaPct: 25,
          leashRadiusPx: 150,
          neverTarget: ["decor", "allies"],
        },
        verification: {
          checkBeforeActing: true,
          requireEvidence: "shadow_check",
        },
        freeformPrompt:
          "Critic, check which nearby enemies are real before I cast, save 25% mana, and ignore arena decor.",
      },
    ],
    swarm: {
      handoffOrder: ["ward_golem", "scout_sprite", "critic_wisp"],
      sharedBlackboard: true,
      preventDuplicateTargets: true,
    },
  },

  myth_buster: {
    mode: "guided",
    presetId: "myth_buster",
    displayName: "Fact-Check",
    description:
      "Critic leads to pop see-through mirages before Scout locks.",
    familiars: [
      {
        id: "scout_sprite",
        enabled: true,
        role: "scout",
        goal: "Lock onto Critic-verified targets and expose weak spots",
        contextRule: "Wait for Critic's check, then read collar runes",
        constraints: {
          maxManaPerAction: 4,
          reserveManaPct: 15,
          leashRadiusPx: 200,
          neverTarget: ["decor", "butterflies", "decoys", "allies"],
        },
        verification: {
          checkBeforeActing: true,
          requireEvidence: "critic_ping",
        },
        freeformPrompt:
          "Scout, wait for Critic's ping, then mark the verified enemy's weak spot and never target decoys or butterflies.",
      },
      {
        id: "ward_golem",
        enabled: true,
        role: "ward",
        goal: "Guard the wizard while Critic scans the courtyard",
        contextRule: "Deflect projectiles from verified real threats only",
        constraints: {
          maxManaPerAction: 5,
          reserveManaPct: 20,
          leashRadiusPx: 150,
          neverTarget: ["decor", "decoys", "allies"],
        },
        verification: {
          checkBeforeActing: true,
          requireEvidence: "critic_ping",
        },
        freeformPrompt:
          "Ward, only block real verified threats while Critic scans, reserve 20% mana, and avoid hitting decor.",
      },
      {
        id: "critic_wisp",
        enabled: true,
        role: "critic",
        goal: "Lead the squad by checking what's real and popping Mirage Decoys",
        contextRule: "Flag any see-through enemy as a hallucination",
        constraints: {
          maxManaPerAction: 4,
          reserveManaPct: 10,
          leashRadiusPx: 210,
          neverTarget: ["decor", "allies"],
        },
        verification: {
          checkBeforeActing: true,
          requireEvidence: "shadow_check",
        },
        freeformPrompt:
          "Critic, scan all targets first, check which are real to pop fake mirage decoys, then pass the verified target to Scout.",
      },
    ],
    swarm: {
      handoffOrder: ["critic_wisp", "scout_sprite", "ward_golem"],
      sharedBlackboard: true,
      preventDuplicateTargets: true,
    },
  },

  hydra_triad: {
    mode: "guided",
    presetId: "hydra_triad",
    displayName: "Boss Triad",
    description:
      "Scout reads rune -> Critic pops mirages -> Ward blocks breath.",
    familiars: [
      {
        id: "scout_sprite",
        enabled: true,
        role: "scout",
        goal: "Pinpoint the real Hydra head and read its collar rune weakness",
        contextRule: "Check it is solid and read its elemental collar rune",
        constraints: {
          maxManaPerAction: 4,
          reserveManaPct: 15,
          leashRadiusPx: 220,
          neverTarget: ["decor", "butterflies", "decoys", "allies"],
        },
        verification: {
          checkBeforeActing: true,
          requireEvidence: "shadow_check",
        },
        freeformPrompt:
          "Scout, inspect the Hydra heads for the solid one with an elemental collar rune, ignore mirages, then pass the real head to Critic.",
      },
      {
        id: "ward_golem",
        enabled: true,
        role: "ward",
        goal: "Shield the wizard against the Hydra's Glitter-Confetti Breath",
        contextRule: "Interpose when the verified Real Head inhales its breath",
        constraints: {
          maxManaPerAction: 5,
          reserveManaPct: 20,
          leashRadiusPx: 140,
          neverTarget: ["decor", "allies"],
        },
        verification: {
          checkBeforeActing: true,
          requireEvidence: "critic_ping",
        },
        freeformPrompt:
          "Ward, wait for Critic's signal and block the Real Hydra Head's confetti breath in front of me, capping mana at 5 and keeping 20% reserve.",
      },
      {
        id: "critic_wisp",
        enabled: true,
        role: "critic",
        goal: "Verify Scout's real Hydra head and poof both Mirage Heads",
        contextRule: "Confirm it is solid and dispel see-through mirage heads",
        constraints: {
          maxManaPerAction: 4,
          reserveManaPct: 15,
          leashRadiusPx: 220,
          neverTarget: ["decor", "allies"],
        },
        verification: {
          checkBeforeActing: true,
          requireEvidence: "shadow_check",
        },
        freeformPrompt:
          "Critic, after Scout marks the real head, check it is real, pop both fake mirage heads into paper stars, and signal Ward to shield.",
      },
    ],
    swarm: {
      handoffOrder: ["scout_sprite", "critic_wisp", "ward_golem"],
      sharedBlackboard: true,
      preventDuplicateTargets: true,
    },
  },

  chaos_demo: {
    mode: "guided",
    presetId: "chaos_demo",
    displayName: "Chaos Demo",
    description:
      "Missing goals and checks—helpers chase butterflies and goof off!",
    familiars: [
      {
        id: "scout_sprite",
        enabled: true,
        role: "scout",
        goal: "",
        contextRule: "",
        constraints: {
          maxManaPerAction: 15,
          reserveManaPct: 0,
          leashRadiusPx: 260,
          neverTarget: [],
        },
        verification: {
          checkBeforeActing: false,
          requireEvidence: "none",
        },
        freeformPrompt: "Do whatever looks shiny!",
      },
      {
        id: "ward_golem",
        enabled: true,
        role: "ward",
        goal: "Do magic stuff",
        contextRule: "",
        constraints: {
          maxManaPerAction: 15,
          reserveManaPct: 0,
          leashRadiusPx: 260,
          neverTarget: [],
        },
        verification: {
          checkBeforeActing: false,
          requireEvidence: "none",
        },
        freeformPrompt: "Explain ancient shield history forever!",
      },
      {
        id: "critic_wisp",
        enabled: true,
        role: "critic",
        goal: "Agree with everything",
        contextRule: "",
        constraints: {
          maxManaPerAction: 15,
          reserveManaPct: 0,
          leashRadiusPx: 260,
          neverTarget: [],
        },
        verification: {
          checkBeforeActing: false,
          requireEvidence: "none",
        },
        freeformPrompt: "Assume every mirage is totally real!",
      },
    ],
    swarm: {
      handoffOrder: ["scout_sprite", "critic_wisp", "ward_golem"],
      sharedBlackboard: false,
      preventDuplicateTargets: false,
    },
  },
};
