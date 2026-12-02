// Embervale Arcade: every tuning number and colour in one place. The playfield is a fixed
// 1280x720 logical area; the renderer scales it to the window, so no rule below depends on the
// screen size. One in-game day lasts DAY_SECONDS seconds: the first part is daylight, the last
// part is night, when wolves come out and the campfire matters. Each day is one WAVE of the
// arcade run: clear the night to score the wave bonus and face the next, harder wave.

export const FIELD = { width: 1280, height: 720 };

export const ARCADE = {
  /** Lives in one run: losing all health costs one life and restarts the wave at dawn. */
  lives: 3,
  /** Points for clearing a wave (surviving the night). */
  waveClearBonus: 50,
};

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

export const PLAYER = {
  radius: 16,
  speed: 205,
  maxHealth: 100,
  maxHunger: 100,
  invulnerable: 0.9,
  gatherRange: 62,
  gatherSeconds: 0.55,
  attackRange: 68,
  attackDamage: 12,
  attackCooldown: 0.5,
};

export const DAY = {
  /** Seconds in one full day/night cycle. */
  seconds: 60,
  /** Fraction of the cycle that is daylight (the rest is dusk, then night). */
  daylightEnd: 0.62,
  nightStart: 0.72,
  hungerPerSecond: 0.55,
  starveDamagePerSecond: 3,
  campfireHealPerSecond: 2.5,
};

export const COSTS = {
  campfire: { wood: 3, stone: 2 },
  wall: { wood: 4 },
  eatHunger: 30,
};

export const WOLF = {
  radius: 15,
  speed: 96,
  biteDamage: 12,
  biteCooldown: 1.2,
  health: 24,
  /** Wolves will not step inside a lit campfire's glow. */
  campfireKeepOut: 150,
  maxAtOnce: 5,
};

export const RESOURCE = {
  treeHits: 3,
  rockHits: 3,
  berryHits: 2,
  count: 18,
  respawnSeconds: 6,
};

/** The pond's spot on the field (visual only — resources never spawn in it). */
export const POND = { x: 1060, y: 565, rx: 135, ry: 58 };

export const PALETTE = {
  backdrop: '#10141c',
  dayGrass: '#69a854',
  grassLight: '#7cb45e',
  grassDeep: '#5b984a',
  dayGrassDark: '#5d9a4a',
  nightGrass: '#2c4636',
  nightGrassDark: '#263d2f',
  duskGrass: '#7d8a52',
  dirt: '#8a6b46',
  treeTrunk: '#6b4a2f',
  trunkDark: '#54371f',
  treeLeaf: '#2f7a33',
  treeLeafDark: '#256b2b',
  treeLeafLight: '#57b25a',
  pineLeaf: '#1f5c2e',
  pineDark: '#143d1e',
  pineLight: '#3a8a48',
  oakLeaf: '#3f8f3a',
  oakDark: '#2c6b28',
  oakLight: '#6fbf5e',
  mushroomCap: '#d95f4b',
  mushroomStem: '#f2e6cf',
  pond: '#4d8fb5',
  pondDeep: '#2f6b8f',
  pondShallow: '#7fb8d4',
  firefly: '#d8ff7a',
  nightTreeLeaf: '#1d4d2a',
  rock: '#8d9299',
  rockLight: '#a8adb4',
  rockDark: '#6e737a',
  berryBush: '#3c7a3a',
  berryLeaf: '#2f6b2e',
  berry: '#e5484d',
  playerCloak: '#e8821e',
  playerCloakDark: '#b85a14',
  playerBoots: '#3d2b1a',
  playerHood: '#f5a623',
  playerSkin: '#f2c9a0',
  wolf: '#7d838d',
  wolfDark: '#5b6068',
  wolfBack: '#5b6068',
  wolfEye: '#ff4d4d',
  fireCore: '#ffd23f',
  fireMid: '#ff7b24',
  fireEdge: '#e5484d',
  wall: '#a9804e',
  wallDark: '#8a6a3e',
  hudPanel: 'rgba(16, 20, 28, 0.82)',
  hudText: '#f2ede0',
  hudMuted: '#b9b3a4',
  scoreGold: '#ffd23f',
  livesRed: '#ff5b5b',
  livesEmpty: '#2c313a',
  healthBar: '#e5484d',
  hungerBar: '#f5a623',
  barBack: '#2c313a',
  panel: '#20242e',
  panelEdge: '#f5a623',
  moon: '#f4f1de',
  sun: '#ffd23f',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best score is kept between visits (this browser only). */
export const BEST_KEY = 'embervale-arcade.best';
