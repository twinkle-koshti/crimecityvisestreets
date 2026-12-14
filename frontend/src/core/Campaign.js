// Six-level story campaign data. Everything here is original content and is
// driven by the generic mission types handled in Missions.js / Game.js.

export const MAX_STORY_LEVEL = 6;

export const CORE_TYPES = {
  ember: { id: 'ember', name: 'Ember Core', color: 0xff7a1a, css: '#ff7a1a' },
  arc: { id: 'arc', name: 'Arc Core', color: 0x3fb6ff, css: '#3fb6ff' },
  void: { id: 'void', name: 'Void Core', color: 0xb06bff, css: '#b06bff' },
};

export const CORE_FOR_VARIANT = {
  emberbot: 'ember',
  arcbot: 'arc',
  voidling: 'void',
};

export const UPGRADES = [
  {
    id: 'overcharge_punch',
    name: 'Overcharge Gauntlet',
    cores: ['ember', 'ember'],
    desc: 'Punch damage +20% (permanent).',
  },
  {
    id: 'rapid_bolt',
    name: 'Rapid Capacitor',
    cores: ['arc', 'arc'],
    desc: 'Bolt cooldown -20% (permanent).',
  },
  {
    id: 'plasma_nova',
    name: 'Plasma Nova',
    cores: ['ember', 'arc'],
    desc: 'Nova radius +20% (permanent).',
  },
  {
    id: 'nano_plating',
    name: 'Nano Plating',
    cores: ['void', 'void'],
    desc: 'Max HP +15 (permanent).',
  },
];

export const UPGRADE_IDS = UPGRADES.map((u) => u.id);

export function upgradeById(id) {
  return UPGRADES.find((u) => u.id === id) || null;
}

export function craftableRecipes(inventory) {
  return UPGRADES.filter((recipe) => {
    const need = {};
    for (const core of recipe.cores) need[core] = (need[core] || 0) + 1;
    return Object.entries(need).every(([core, count]) => (inventory[core] || 0) >= count);
  });
}

export function spendCores(inventory, cores) {
  for (const core of cores) {
    inventory[core] = Math.max(0, (inventory[core] || 0) - 1);
  }
}

// Clue positions are kept in the open centre of the arena so every clue is
// reachable regardless of the level layout.
export const CLUE_ERAS = [
  {
    id: 'incident',
    name: 'ERA I - INCIDENT DAY',
    tint: 'rgba(255, 122, 26, 0.12)',
    clues: [
      {
        x: -6,
        z: -4,
        title: 'Maintenance Log',
        text: 'Power spike at 02:14. Rift experiment approved by Dr. Vey.',
      },
      {
        x: 7,
        z: -5,
        title: 'Scorched Badge',
        text: 'Rift Lab clearance: INSIDE. The badge was used to open the chamber.',
      },
    ],
  },
  {
    id: 'lockdown',
    name: 'ERA II - LOCKDOWN',
    tint: 'rgba(63, 182, 255, 0.12)',
    clues: [
      {
        x: -5,
        z: 7,
        title: 'Security Feed',
        text: 'Staff evacuated, but one figure stayed behind at the console.',
      },
      {
        x: 8,
        z: 4,
        title: 'Torn Note',
        text: "If you're reading this, the override came from inside.",
      },
    ],
  },
  {
    id: 'aftermath',
    name: 'ERA III - AFTERMATH',
    tint: 'rgba(176, 107, 255, 0.14)',
    clues: [
      {
        x: -8,
        z: 1,
        title: 'Void Residue Sample',
        text: "Residue matches the lab's own reactor - not an outside attack.",
      },
      {
        x: 6,
        z: 8,
        title: 'Audio Recording',
        text: "Someone opened the rift from inside. I'm sealing the lab.",
      },
    ],
  },
  {
    id: 'present',
    name: 'ERA IV - PRESENT',
    tint: 'rgba(69, 224, 255, 0.13)',
    clues: [
      {
        x: -7,
        z: -7,
        title: 'Sealed Door',
        text: 'No forced entry. The door was opened with a lab key.',
      },
      {
        x: 8,
        z: -2,
        title: 'Final Entry',
        text: 'NEXUS-9 remembers the override. Stop it before it fuses with the arena.',
      },
    ],
  },
];

export const LAB_THEORY = {
  id: 'lab_theory',
  title: 'Connect the Clues',
  question: 'All eight clues point to one cause. Which theory is correct?',
  detail: 'Pick the answer that matches the evidence you collected across the four eras.',
  correct: 'inside',
  options: [
    {
      id: 'reactor',
      label: 'The reactor failed on its own',
      hint: 'The maintenance log mentions a deliberate override signal. Re-read the clues.',
    },
    {
      id: 'inside',
      label: 'Someone opened the rift from inside',
      hint: '',
    },
    {
      id: 'outside',
      label: 'Voidbots attacked from outside',
      hint: "The residue matches the lab's own reactor, not an external source. Re-read the clues.",
    },
  ],
};

export const STORY_LEVELS = [
  {
    level: 1,
    id: 'training_grounds',
    title: 'Training Grounds',
    tagline: 'Learn the basics',
    intro:
      'Welcome, recruit. Before the city needs you, prove you can move, aim and strike. Four harmless training dummies are waiting in the arena.',
    objectives: [
      'Move with WASD (or the joystick) and turn the camera with the mouse / drag.',
      'Destroy 4 training dummies using Punch (LMB), Bolt (RMB / Q) or Nova (F).',
      'Dummies never attack, so use them to learn your ranges and cooldowns.',
    ],
    steps: [
      {
        type: 'training',
        title: 'Rookie Drills',
        desc: 'Destroy 4 training dummies with punch, bolt or nova',
        target: 4,
        xp: 80,
      },
    ],
    optional: {
      id: 'no_damage',
      text: 'Take no damage during the drill',
      xp: 30,
    },
    rewardXp: 60,
  },
  {
    level: 2,
    id: 'city_rescue',
    title: 'City Rescue',
    tagline: 'Every second counts',
    intro:
      'Voidbot raiders are swarming the plaza while a rescue beacon powers the evacuation lift. Push them back, then make a hard call.',
    objectives: [
      'Defeat 4 Voidbot raiders to clear the plaza.',
      'Make a decision: reinforce the relay or chase the fleeing raiders.',
      'Protect the rescue beacon until the evacuation completes.',
    ],
    steps: [
      {
        type: 'eliminate',
        title: 'Clear the Plaza',
        desc: 'Push back the Voidbot raiders',
        target: 4,
        xp: 60,
      },
      {
        type: 'decision',
        title: 'Split Decision',
        desc: 'The relay is sparking and raiders are fleeing with supplies',
        xp: 0,
        decision: {
          id: 'city_rescue',
          kind: 'branch',
          question: 'Where do you go?',
          detail: 'Your choice changes the defence that follows.',
          options: [
            {
              id: 'relay',
              label: 'Hold the Relay',
              detail: 'Reinforce the beacon (+120 HP) - safer protect phase',
              outcome: 'relay reinforced, beacon +120 HP',
              xp: 20,
              effects: { beaconBonusHp: 120 },
            },
            {
              id: 'pursue',
              label: 'Chase the Raiders',
              detail: 'Recover raider supplies (+60 XP) - 2 extra raiders hit the beacon',
              outcome: 'raiders chased, +60 XP, extra raiders incoming',
              xp: 60,
              effects: { extraEnemies: 2 },
            },
          ],
        },
      },
      {
        type: 'protect',
        title: 'Guard the Rescue Beacon',
        desc: 'Keep the beacon online until evacuation',
        seconds: 30,
        xp: 80,
      },
    ],
    optional: {
      id: 'beacon_half',
      text: 'Keep the beacon above 50% health',
      xp: 40,
    },
    rewardXp: 80,
  },
  {
    level: 3,
    id: 'abandoned_laboratory',
    title: 'Abandoned Laboratory',
    tagline: 'Four hours, one room',
    intro:
      'The old rift lab flickers between four moments in time. Explore the same room in every era, read the echoes, then connect the clues.',
    objectives: [
      'Walk into the glowing echo markers to read 2 clues in each of the 4 time periods.',
      'Each period re-skins the room and shows different evidence.',
      'After all 8 clues, answer the theory prompt correctly to progress.',
    ],
    steps: [
      {
        type: 'clues',
        title: 'Four Hours, One Room',
        desc: 'Collect 2 clues in each time period (8 total)',
        xp: 120,
      },
      {
        type: 'decision',
        title: 'Connect the Clues',
        desc: 'Use the evidence from all four eras',
        xp: 0,
        decision: {
          ...LAB_THEORY,
          kind: 'theory',
        },
      },
    ],
    optional: {
      id: 'theory_first_try',
      text: 'Solve the theory on the first attempt',
      xp: 50,
    },
    rewardXp: 100,
  },
  {
    level: 4,
    id: 'space_station',
    title: 'Space Station',
    tagline: 'Breathe while you fight',
    intro:
      'The orbital station is venting oxygen. Your suit tank drains constantly, and every ability and decision spends it. Secure the station before the air runs out.',
    objectives: [
      'OXYGEN drains over time and faster while sprinting.',
      'Bolt costs 2 O2 and Nova costs 5 O2; Punch is free; kills add +6 O2.',
      'Clear 5 station guards, make the air-routing decision, then survive until docking.',
      'If oxygen reaches 0, the mission fails.',
    ],
    steps: [
      {
        type: 'eliminate',
        title: 'Secure the Docking Ring',
        desc: 'Clear station guards before life support fails',
        target: 5,
        xp: 70,
      },
      {
        type: 'decision',
        title: 'Auxiliary Power',
        desc: 'Auxiliary power is routing to the air scrubbers',
        xp: 0,
        decision: {
          id: 'station_o2',
          kind: 'branch',
          question: 'How do you stabilise the air supply?',
          detail: 'Oxygen is limited. Pick the trade-off you can survive.',
          options: [
            {
              id: 'vent',
              label: 'Vent the Cargo Bay',
              detail: '+25 oxygen, but 2 extra enemies breach the station',
              outcome: 'cargo bay vented, +25 oxygen, breach detected',
              xp: 0,
              effects: { oxygen: 25, extraEnemies: 2 },
            },
            {
              id: 'seal',
              label: 'Seal the Bulkhead',
              detail: 'No extra oxygen and fewer enemies',
              outcome: 'bulkhead sealed, no breach',
              xp: 15,
              effects: {},
            },
          ],
        },
      },
      {
        type: 'survive',
        title: 'Wait for Docking',
        desc: 'Hold out until the rescue shuttle docks',
        seconds: 25,
        xp: 90,
      },
    ],
    resource: {
      label: 'OXYGEN',
      max: 100,
      drain: 1.0,
      runDrain: 0.8,
      boltCost: 2,
      novaCost: 5,
      meleeCost: 0,
      killGain: 6,
    },
    optional: {
      id: 'oxygen_left',
      text: 'Finish with at least 40 oxygen',
      xp: 50,
    },
    rewardXp: 100,
  },
  {
    level: 5,
    id: 'fusion_lab',
    title: 'Enemy Fusion Lab',
    tagline: 'Turn their power into yours',
    intro:
      'Voidbot variants are being built here: Ember, Arc and Void units. Defeat them, harvest their cores, then fuse a matching pair into a permanent upgrade.',
    objectives: [
      'Variant Voidbots drop glowing cores (Ember, Arc, Void) when defeated.',
      'Walk over a core to collect it. Collect 4 cores for the fusion chamber.',
      'Fuse a compatible pair to unlock a permanent upgrade.',
      'Destroy the remaining variants to shut the line down.',
    ],
    steps: [
      {
        type: 'collectCores',
        title: 'Harvest Enemy Cores',
        desc: 'Defeat variant Voidbots and collect 4 cores',
        target: 4,
        xp: 80,
      },
      {
        type: 'fuse',
        title: 'Stabilize a Fusion',
        desc: 'Combine a matching pair of cores into a permanent upgrade',
        xp: 80,
      },
      {
        type: 'eliminate',
        title: 'Shut Down the Line',
        desc: 'Destroy 5 remaining variants',
        target: 5,
        xp: 90,
      },
    ],
    optional: {
      id: 'no_deaths',
      text: 'Complete the lab without dying',
      xp: 60,
    },
    rewardXp: 120,
  },
  {
    level: 6,
    id: 'nexus_final',
    title: 'NEXUS-9 Final Boss',
    tagline: 'End the override',
    intro:
      'NEXUS-9 has fused with the arena core. Break its outer guard, then defeat it through all three combat phases. Phase transitions stagger it - use that window.',
    objectives: [
      'Defeat 3 outer guard units to expose NEXUS-9.',
      'Fight NEXUS-9 through Phase 1, Phase 2 (66% HP) and Phase 3 (33% HP).',
      'The boss gets faster, attacks faster, dodges more and unlocks Nova + Summon from Phase 2.',
      'Victory grants the campaign reward and the Arena Champion achievement.',
    ],
    steps: [
      {
        type: 'eliminate',
        title: 'Break the Outer Guard',
        desc: 'Defeat the units guarding the core chamber',
        target: 3,
        xp: 60,
      },
      {
        type: 'boss',
        title: 'NEXUS-9 Final Stand',
        desc: 'Defeat NEXUS-9 through all three phases',
        xp: 250,
      },
    ],
    optional: {
      id: 'no_deaths',
      text: 'Defeat NEXUS-9 without dying',
      xp: 80,
    },
    rewardXp: 200,
  },
];

export function storyLevelConfig(level) {
  const n = Math.max(1, Math.min(MAX_STORY_LEVEL, Number(level) || 1));
  return STORY_LEVELS[n - 1];
}
