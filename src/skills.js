// Skill definitions: 33 abilities in 3 branches, gated by player level + prerequisites.
export const BRANCHES = [
  { id: 'agility', name: 'Way of the Vine', color: '#4fc3f7' },
  { id: 'combat', name: 'Banana Arts', color: '#ffb300' },
  { id: 'spirit', name: 'Jungle Spirit', color: '#81c784' },
];

// tier = row in the tree UI (0..5)
export const SKILLS = [
  // ---------- AGILITY ----------
  { id: 'sprinter', branch: 'agility', tier: 0, name: 'Sprinter', icon: '🏃', cost: 1, minLevel: 1, prereq: null, desc: '+20% movement speed.' },
  { id: 'treeHopper', branch: 'agility', tier: 1, name: 'Tree Hopper', icon: '🦘', cost: 1, minLevel: 2, prereq: 'sprinter', desc: '+35% jump height.' },
  { id: 'evasiveRoll', branch: 'agility', tier: 1, name: 'Evasive Roll', icon: '🌀', cost: 1, minLevel: 5, prereq: 'sprinter', desc: 'Press C to roll with brief invulnerability. 3s cooldown.', key: 'C' },
  { id: 'doubleJump', branch: 'agility', tier: 2, name: 'Double Jump', icon: '⏫', cost: 1, minLevel: 3, prereq: 'treeHopper', desc: 'Jump again in mid-air.' },
  { id: 'softLanding', branch: 'agility', tier: 2, name: 'Soft Landing', icon: '🍃', cost: 1, minLevel: 5, prereq: 'treeHopper', desc: 'Never take fall damage.' },
  { id: 'vineSwing', branch: 'agility', tier: 3, name: 'Vine Swing', icon: '🌿', cost: 1, minLevel: 4, prereq: 'doubleJump', desc: 'Hold F to swing from tree canopies like a true monkey. Release to fly.', key: 'F' },
  { id: 'airDash', branch: 'agility', tier: 3, name: 'Air Dash', icon: '💨', cost: 1, minLevel: 6, prereq: 'doubleJump', desc: 'Press Shift in mid-air to dash forward. 4s cooldown.', key: 'Shift(air)' },
  { id: 'adrenaline', branch: 'agility', tier: 3, name: 'Adrenaline', icon: '⚡', cost: 1, minLevel: 7, prereq: 'evasiveRoll', desc: 'Kills grant +40% speed for 4s.' },
  { id: 'swingMaster', branch: 'agility', tier: 4, name: 'Swing Master', icon: '🎪', cost: 1, minLevel: 8, prereq: 'vineSwing', desc: '+50% swing range and a speed boost when you release.' },
  { id: 'monkeyReflexes', branch: 'agility', tier: 4, name: 'Monkey Reflexes', icon: '🧠', cost: 1, minLevel: 9, prereq: 'airDash', desc: 'Time slows while aiming in mid-air.' },
  { id: 'windrunner', branch: 'agility', tier: 5, name: 'Windrunner', icon: '🌪️', cost: 2, minLevel: 12, prereq: 'monkeyReflexes', desc: 'Capstone: +15% speed and air dash cooldown halved.' },

  // ---------- COMBAT ----------
  { id: 'heavyBananas', branch: 'combat', tier: 0, name: 'Heavy Bananas', icon: '🍌', cost: 1, minLevel: 1, prereq: null, desc: '+25% banana damage.' },
  { id: 'quickPeel', branch: 'combat', tier: 1, name: 'Quick Peel', icon: '⚡', cost: 1, minLevel: 2, prereq: 'heavyBananas', desc: '+25% fire rate.' },
  { id: 'criticalChomp', branch: 'combat', tier: 1, name: 'Critical Chomp', icon: '🎯', cost: 1, minLevel: 3, prereq: 'heavyBananas', desc: '+12% critical hit chance.' },
  { id: 'splitShot', branch: 'combat', tier: 2, name: 'Split Shot', icon: '🔱', cost: 1, minLevel: 5, prereq: 'quickPeel', desc: 'Throw 3 bananas in a spread.' },
  { id: 'sniperMonkey', branch: 'combat', tier: 2, name: 'Sniper Monkey', icon: '🔭', cost: 1, minLevel: 4, prereq: 'criticalChomp', desc: '+50% damage while aiming (RMB).' },
  { id: 'piercingPeel', branch: 'combat', tier: 3, name: 'Piercing Peel', icon: '➡️', cost: 1, minLevel: 6, prereq: 'splitShot', desc: 'Bananas pierce through 2 extra enemies.' },
  { id: 'ricochet', branch: 'combat', tier: 3, name: 'Ricochet', icon: '↩️', cost: 1, minLevel: 7, prereq: 'criticalChomp', desc: 'Bananas bounce to a nearby enemy and off the ground.' },
  { id: 'bananaFrenzy', branch: 'combat', tier: 4, name: 'Banana Frenzy', icon: '🔥', cost: 1, minLevel: 8, prereq: 'quickPeel', desc: 'Press Q: 6 seconds of wild rapid fire. 25s cooldown.', key: 'Q' },
  { id: 'explosiveBananas', branch: 'combat', tier: 4, name: 'Explosive Bananas', icon: '💥', cost: 1, minLevel: 9, prereq: 'splitShot', desc: 'Press R: lob a huge bomb banana. 10s cooldown.', key: 'R' },
  { id: 'boomerang', branch: 'combat', tier: 4, name: 'Banana Boomerang', icon: '🪃', cost: 1, minLevel: 10, prereq: 'ricochet', desc: 'Press V: a piercing banana that returns to you. 8s cooldown.', key: 'V' },
  { id: 'potassiumOverload', branch: 'combat', tier: 5, name: 'Potassium Overload', icon: '☢️', cost: 2, minLevel: 14, prereq: 'bananaFrenzy', desc: 'Capstone: Banana Frenzy bananas explode on impact.' },

  // ---------- SPIRIT ----------
  { id: 'thickFur', branch: 'spirit', tier: 0, name: 'Thick Fur', icon: '🛡️', cost: 1, minLevel: 1, prereq: null, desc: '+30 max health.' },
  { id: 'bananaFeast', branch: 'spirit', tier: 1, name: 'Banana Feast', icon: '😋', cost: 1, minLevel: 2, prereq: 'thickFur', desc: 'Banana pickups heal twice as much.' },
  { id: 'xpSage', branch: 'spirit', tier: 1, name: 'XP Sage', icon: '📜', cost: 1, minLevel: 3, prereq: 'thickFur', desc: '+25% experience gained.' },
  { id: 'regeneration', branch: 'spirit', tier: 2, name: 'Regeneration', icon: '💚', cost: 1, minLevel: 4, prereq: 'thickFur', desc: 'Regenerate 2 HP per second.' },
  { id: 'primalRoar', branch: 'spirit', tier: 2, name: 'Primal Roar', icon: '📢', cost: 1, minLevel: 5, prereq: 'thickFur', desc: 'Press E: knock back and stun nearby enemies. 18s cooldown.', key: 'E' },
  { id: 'stoneSkin', branch: 'spirit', tier: 3, name: 'Stone Skin', icon: '🗿', cost: 1, minLevel: 6, prereq: 'regeneration', desc: 'Take 20% less damage.' },
  { id: 'lifeSteal', branch: 'spirit', tier: 3, name: 'Life Steal', icon: '🩸', cost: 1, minLevel: 7, prereq: 'bananaFeast', desc: 'Heal for 8% of damage you deal.' },
  { id: 'groundPound', branch: 'spirit', tier: 3, name: 'Ground Pound', icon: '👊', cost: 1, minLevel: 8, prereq: 'primalRoar', desc: 'Press X in mid-air: slam down, damaging everything nearby. 6s cooldown.', key: 'X' },
  { id: 'spiritShield', branch: 'spirit', tier: 4, name: 'Spirit Shield', icon: '🔮', cost: 1, minLevel: 9, prereq: 'stoneSkin', desc: 'Press T: absorb the next 50 damage for 6s. 30s cooldown.', key: 'T' },
  { id: 'secondWind', branch: 'spirit', tier: 4, name: 'Second Wind', icon: '🕊️', cost: 1, minLevel: 10, prereq: 'spiritShield', desc: 'Cheat death once per minute, reviving at 40% HP.' },
  { id: 'goldenAura', branch: 'spirit', tier: 5, name: 'Golden Aura', icon: '✨', cost: 2, minLevel: 13, prereq: 'secondWind', desc: 'Capstone: enemies near you are slowed 35%. You shimmer with golden light.' },
];

export const skillById = (id) => SKILLS.find((s) => s.id === id);

export function computeStats(owned) {
  const has = (id) => owned.has(id);
  const s = {
    speed: 1, jump: 1, damage: 1, fireRate: 1, crit: 0.05, critMult: 1.9,
    maxHp: 100, regen: 0, lifesteal: 0, dr: 0, xpGain: 1, pickupHeal: 1,
    fallImmune: false, doubleJump: false, airDash: false, dashCd: 4,
    swing: false, swingRange: 30, swingBoost: false,
    slowmoAim: false, adrenaline: false, roll: false, frenzy: false,
    splitShot: false, ricochet: 0, pierce: 0, explosiveShot: false, boomerang: false,
    roar: false, shield: false, secondWind: false, goldenAura: false, groundPound: false,
    frenzyExplosive: false, aimDamage: 1,
  };
  if (has('sprinter')) s.speed += 0.2;
  if (has('treeHopper')) s.jump += 0.35;
  if (has('doubleJump')) s.doubleJump = true;
  if (has('softLanding')) s.fallImmune = true;
  if (has('vineSwing')) s.swing = true;
  if (has('swingMaster')) { s.swingRange = 45; s.swingBoost = true; }
  if (has('airDash')) s.airDash = true;
  if (has('evasiveRoll')) s.roll = true;
  if (has('monkeyReflexes')) s.slowmoAim = true;
  if (has('adrenaline')) s.adrenaline = true;
  if (has('windrunner')) { s.speed += 0.15; s.dashCd = 2; }
  if (has('heavyBananas')) s.damage += 0.25;
  if (has('quickPeel')) s.fireRate += 0.25;
  if (has('criticalChomp')) s.crit += 0.12;
  if (has('splitShot')) s.splitShot = true;
  if (has('sniperMonkey')) s.aimDamage = 1.5;
  if (has('piercingPeel')) s.pierce = 2;
  if (has('ricochet')) s.ricochet = 2;
  if (has('bananaFrenzy')) s.frenzy = true;
  if (has('explosiveBananas')) s.explosiveShot = true;
  if (has('boomerang')) s.boomerang = true;
  if (has('potassiumOverload')) s.frenzyExplosive = true;
  if (has('thickFur')) s.maxHp += 30;
  if (has('bananaFeast')) s.pickupHeal = 2;
  if (has('xpSage')) s.xpGain = 1.25;
  if (has('regeneration')) s.regen = 2;
  if (has('primalRoar')) s.roar = true;
  if (has('stoneSkin')) s.dr = 0.2;
  if (has('lifeSteal')) s.lifesteal = 0.08;
  if (has('groundPound')) s.groundPound = true;
  if (has('spiritShield')) s.shield = true;
  if (has('secondWind')) s.secondWind = true;
  if (has('goldenAura')) s.goldenAura = true;
  return s;
}

// XP needed to go from `level` to `level+1` — steepens fast, so pushing into
// harder zones means each level-up takes real work.
export const xpForLevel = (level) => Math.round(80 * Math.pow(level, 1.62));
export const MAX_LEVEL = 20;
export const pointsForLevel = () => 2; // skill points per level-up
