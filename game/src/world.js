// Embervale Arcade's rules and state, with no drawing and no browser in it: the survivor,
// the trees, rocks and berry bushes to gather, the campfires and walls to build, the wolves
// that hunt at night, and the day/night clock that drives them all. step() advances one fixed
// step and returns what happened as bit flags, so the caller can react without the world
// knowing about screens or sound.
//
// The loop the game is built around: gather wood, stone and berries by day, spend them on a
// campfire before dark, and stay inside its glow at night — wolves will not step into the
// light, and the fire slowly heals you. Eat berries when hunger runs low, or you starve.

import { ARCADE, COSTS, DAY, FIELD, PLAYER, POND, RESOURCE, WOLF } from './config.js';

export const KIND_TREE = 0;
export const KIND_ROCK = 1;
export const KIND_BERRY = 2;

export const EVENT_HIT = 1;
export const EVENT_GATHER = 2;
export const EVENT_BUILD = 4;
export const EVENT_OVER = 8;
export const EVENT_EAT = 16;
export const EVENT_DAY = 32;
export const EVENT_KILL = 64;
/** A life was lost: the run continues with one fewer life, the wave restarts at dawn. */
export const EVENT_LIFE = 128;

function distance(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

/** True once the sun has set for the current day. */
export function isNight(state) {
  return state.timeOfDay >= DAY.nightStart;
}

/** How dark the world is, 0 in full daylight, 1 in deep night. */
export function darkness(state) {
  const t = state.timeOfDay;
  if (t < DAY.daylightEnd) return 0;
  if (t < DAY.nightStart) return (t - DAY.daylightEnd) / (DAY.nightStart - DAY.daylightEnd) * 0.45;
  return 0.6;
}

export function createArcadeWorld(random) {
  const player = {
    x: FIELD.width / 2, y: FIELD.height / 2 + 20, facing: 0, moving: false,
    health: PLAYER.maxHealth, hunger: PLAYER.maxHunger,
    invulnerable: 0, attackCooldown: 0, swing: 0, gatherTime: 0, gatherTarget: null,
  };
  const inventory = { wood: 0, stone: 0, food: 0 };
  const state = {
    player, inventory,
    day: 1, timeOfDay: 0.12, elapsed: 0,
    score: 0, gathered: 0, built: 0, kills: 0,
    /** Arcade combo: wolves driven off within 3 s of the last one stack a combo. */
    combo: 0, lastKillAt: -99,
    lives: ARCADE.lives, lifeBannerUntil: 0,
    resources: [], wolves: [], campfires: [], walls: [], floaters: [],
    particles: [], shake: 0, healTimer: 0,
    respawnTimer: RESOURCE.respawnSeconds, wolfTimer: 4,
  };

  function addFloater(x, y, text, color, life) {
    state.floaters.push({ x, y, text, life: life ?? 1.4, maxLife: life ?? 1.4, color: color ?? '#ffd23f' });
  }

  /** A short-lived visual particle: gather chips, hit sparks, heal sparkles, embers. */
  function spawnParticle(x, y, vx, vy, life, color, size) {
    if (state.particles.length > 120) return;
    state.particles.push({ x, y, vx, vy, life, maxLife: life, color, size });
  }

  function burst(x, y, count, color, speed) {
    for (let index = 0; index < count; index += 1) {
      const angle = (index / count) * Math.PI * 2 + state.elapsed;
      spawnParticle(x, y, Math.cos(angle) * speed, Math.sin(angle) * speed - 20, 0.5 + Math.random() * 0.3, color, 2 + Math.random() * 2.5);
    }
  }

  function spawnResource(kind) {
    for (let attempt = 0; attempt < 12; attempt += 1) {
      const x = 70 + random() * (FIELD.width - 140);
      const y = 110 + random() * (FIELD.height - 190);
      if (distance(x, y, player.x, player.y) < 90) continue;
      // Keep the moon's corner of the sky clear: no tree or rock under it.
      if (distance(x, y, 1180, 150) < 110) continue;
      // Keep resources out of the pond: nothing gathers from the water.
      const pondDx = (x - POND.x) / (POND.rx + 30);
      const pondDy = (y - POND.y) / (POND.ry + 30);
      if (pondDx * pondDx + pondDy * pondDy < 1) continue;
      let crowded = false;
      for (const other of state.resources) {
        if (distance(x, y, other.x, other.y) < 56) { crowded = true; break; }
      }
      if (crowded) continue;
      const picked = kind ?? (random() < 0.45 ? KIND_TREE : random() < 0.55 ? KIND_ROCK : KIND_BERRY);
      const hits = picked === KIND_TREE ? RESOURCE.treeHits : picked === KIND_ROCK ? RESOURCE.rockHits : RESOURCE.berryHits;
      // Trees come in two visual species (pine vs oak) — same hits, same rules, different silhouette.
      const species = picked === KIND_TREE ? (random() < 0.5 ? 'pine' : 'oak') : null;
      state.resources.push({ kind: picked, species, x, y, hits, maxHits: hits, sway: random() * Math.PI * 2 });
      return;
    }
  }

  function spawnWolf() {
    const edge = Math.floor(random() * 4);
    const x = edge === 0 ? 30 : edge === 1 ? FIELD.width - 30 : 40 + random() * (FIELD.width - 80);
    const y = edge === 2 ? 100 : edge === 3 ? FIELD.height - 30 : 120 + random() * (FIELD.height - 240);
    state.wolves.push({ x, y, health: WOLF.health, biteCooldown: 0, howl: random() * Math.PI * 2, flash: 0, lunge: 0 });
  }

  function nearestResource() {
    let best = null;
    let bestDistance = Infinity;
    for (const resource of state.resources) {
      const d = distance(player.x, player.y, resource.x, resource.y);
      if (d < bestDistance) { bestDistance = d; best = resource; }
    }
    return best === null ? null : { resource: best, distance: bestDistance };
  }

  function nearestCampfire() {
    let best = Infinity;
    for (const fire of state.campfires) best = Math.min(best, distance(player.x, player.y, fire.x, fire.y));
    return best;
  }

  function reset() {
    player.x = FIELD.width / 2;
    player.y = FIELD.height / 2 + 20;
    player.facing = -Math.PI / 2;
    player.health = PLAYER.maxHealth;
    player.hunger = PLAYER.maxHunger;
    player.invulnerable = 0;
    player.attackCooldown = 0;
    player.swing = 0;
    player.gatherTime = 0;
    player.gatherTarget = null;
    inventory.wood = 0;
    inventory.stone = 0;
    inventory.food = 0;
    state.day = 1;
    state.timeOfDay = 0.12;
    state.elapsed = 0;
    state.score = 0;
    state.gathered = 0;
    state.built = 0;
    state.kills = 0;
    state.combo = 0;
    state.lastKillAt = -99;
    state.lives = ARCADE.lives;
    state.lifeBannerUntil = 0;
    state.resources = [];
    state.wolves = [];
    state.campfires = [];
    state.walls = [];
    state.floaters = [];
    state.particles = [];
    state.shake = 0;
    state.healTimer = 0;
    state.respawnTimer = RESOURCE.respawnSeconds;
    state.wolfTimer = 4;
    for (let index = 0; index < RESOURCE.count; index += 1) spawnResource();
  }

  function tryBuildCampfire() {
    if (inventory.wood < COSTS.campfire.wood || inventory.stone < COSTS.campfire.stone) return false;
    if (nearestCampfire() < 110) return false;
    inventory.wood -= COSTS.campfire.wood;
    inventory.stone -= COSTS.campfire.stone;
    state.campfires.push({ x: player.x + Math.cos(player.facing) * 34, y: player.y + Math.sin(player.facing) * 34 + 10, lit: true });
    burst(player.x + Math.cos(player.facing) * 34, player.y + Math.sin(player.facing) * 34, 10, '#ffb43c', 60);
    state.built += 1;
    state.score += 15;
    addFloater(player.x, player.y - 52, 'Campfire built — wolves keep their distance', '#ffd23f', 2.4);
    return true;
  }

  function tryBuildWall() {
    if (inventory.wood < COSTS.wall.wood) return false;
    inventory.wood -= COSTS.wall.wood;
    const cx = player.x + Math.cos(player.facing) * 46;
    const cy = player.y + Math.sin(player.facing) * 46;
    state.walls.push({ x: cx - 27, y: cy - 7, width: 54, height: 14 });
    state.built += 1;
    state.score += 10;
    addFloater(player.x, player.y - 52, 'Wall raised!', '#ffd23f', 1.8);
    return true;
  }

  /**
   * Arcade death: losing all health costs one life and restarts the current wave at
   * dawn — full health and hunger, wolves gone, inventory and score kept. Returns true
   * when no life is left and the run is over.
   */
  function loseLife() {
    state.lives -= 1;
    if (state.lives <= 0) return true;
    player.health = PLAYER.maxHealth;
    player.hunger = PLAYER.maxHunger;
    player.invulnerable = 2.5;
    player.x = FIELD.width / 2;
    player.y = FIELD.height / 2 + 20;
    player.facing = -Math.PI / 2;
    player.gatherTarget = null;
    player.gatherTime = 0;
    state.timeOfDay = 0.12;
    state.wolves = [];
    state.wolfTimer = 4;
    state.lifeBannerUntil = state.elapsed + 2.6;
    addFloater(player.x, player.y - 52, `Life lost — ${state.lives} ${state.lives === 1 ? 'life' : 'lives'} left`, '#ff9d9d', 2.4);
    return false;
  }

  /**
   * One fixed step. `input` is { mx, my, gather, build, eat, attack }: mx/my a -1..1 move
   * vector, gather held to chop/mine/pick, build 'campfire' | 'wall' | null, eat and attack
   * one-shot presses. With `harmless` set (the title screen's backdrop) time passes but
   * nothing hurts the player and nothing scores.
   */
  function step(dt, input, harmless) {
    let events = 0;
    state.elapsed += dt;
    state.timeOfDay += dt / DAY.seconds;
    if (state.timeOfDay >= 1) {
      state.timeOfDay -= 1;
      state.day += 1;
      state.score += ARCADE.waveClearBonus;
      events |= EVENT_DAY;
      addFloater(player.x, player.y - 52, `Wave ${state.day - 1} cleared! +${ARCADE.waveClearBonus}`, '#ffd23f', 2.4);
      spawnResource();
      spawnResource();
    }

    const nearFire = nearestCampfire() < 130;
    if (!harmless) {
      player.hunger = Math.max(0, player.hunger - DAY.hungerPerSecond * (nearFire ? 0.5 : 1) * dt);
      if (player.hunger <= 0) {
        player.health -= DAY.starveDamagePerSecond * dt;
        if (player.health <= 0) {
          if (loseLife()) {
            player.health = 0;
            return events | EVENT_OVER;
          }
          return events | EVENT_LIFE;
        }
      }
      if (nearFire) {
        player.health = Math.min(PLAYER.maxHealth, player.health + DAY.campfireHealPerSecond * dt);
        // Warm sparkles rise off the survivor while the fire heals them.
        state.healTimer += dt;
        if (state.healTimer > 0.4 && player.health < PLAYER.maxHealth) {
          state.healTimer = 0;
          spawnParticle(player.x + (Math.random() - 0.5) * 30, player.y - 10, 0, -28, 0.8, '#ffd23f', 2.5);
        }
      }
    }
    if (player.invulnerable > 0) player.invulnerable = Math.max(0, player.invulnerable - dt);
    if (state.shake > 0) state.shake = Math.max(0, state.shake - dt * 22);
    if (player.attackCooldown > 0) player.attackCooldown = Math.max(0, player.attackCooldown - dt);
    if (player.swing > 0) player.swing = Math.max(0, player.swing - dt);

    // Movement, with walls as solid rectangles the player slides around.
    const length = Math.hypot(input.mx, input.my);
    player.moving = length > 0.01;
    if (length > 0.01) {
      const nx = input.mx / Math.max(1, length);
      const ny = input.my / Math.max(1, length);
      player.facing = Math.atan2(ny, nx);
      player.x = Math.min(FIELD.width - 30, Math.max(30, player.x + nx * PLAYER.speed * dt));
      player.y = Math.min(FIELD.height - 30, Math.max(96, player.y + ny * PLAYER.speed * dt));
      for (const wall of state.walls) {
        const closestX = Math.min(wall.x + wall.width, Math.max(wall.x, player.x));
        const closestY = Math.min(wall.y + wall.height, Math.max(wall.y, player.y));
        const d = distance(player.x, player.y, closestX, closestY);
        if (d < PLAYER.radius) {
          const push = PLAYER.radius - d || 1;
          const dx = player.x - closestX;
          const dy = player.y - closestY;
          const dl = Math.hypot(dx, dy) || 1;
          player.x += (dx / dl) * push;
          player.y += (dy / dl) * push;
        }
      }
    }

    // Gathering: hold E near a tree, rock or berry bush to work it down.
    const near = nearestResource();
    if (!harmless && input.gather && near !== null && near.distance < PLAYER.gatherRange + 14) {
      player.gatherTarget = near.resource;
      player.gatherTime += dt;
      if (player.gatherTime >= PLAYER.gatherSeconds) {
        player.gatherTime = 0;
        const resource = near.resource;
        resource.hits -= 1;
        state.gathered += 1;
        state.score += 2;
        if (resource.kind === KIND_TREE) { inventory.wood += 1; addFloater(resource.x, resource.y - 52, '+1 Wood'); burst(resource.x, resource.y - 14, 6, '#7ec850', 55); }
        else if (resource.kind === KIND_ROCK) { inventory.stone += 1; addFloater(resource.x, resource.y - 52, '+1 Stone'); burst(resource.x, resource.y - 8, 6, '#b9bec6', 55); }
        else { inventory.food += 1; addFloater(resource.x, resource.y - 52, '+1 Berries'); burst(resource.x, resource.y - 10, 6, '#e5484d', 55); }
        events |= EVENT_GATHER;
        if (resource.hits <= 0) {
          state.resources.splice(state.resources.indexOf(resource), 1);
          player.gatherTarget = null;
        }
      }
    } else {
      player.gatherTime = 0;
      player.gatherTarget = null;
    }

    if (!harmless && input.build === 'campfire' && tryBuildCampfire()) events |= EVENT_BUILD;
    if (!harmless && input.build === 'wall' && tryBuildWall()) events |= EVENT_BUILD;
    if (!harmless && input.eat && inventory.food > 0 && player.hunger < PLAYER.maxHunger) {
      inventory.food -= 1;
      player.hunger = Math.min(PLAYER.maxHunger, player.hunger + COSTS.eatHunger);
      addFloater(player.x, player.y - 52, 'Ate berries +30', '#a5e08a');
      burst(player.x, player.y - 12, 5, '#7ec850', 40);
      events |= EVENT_EAT;
    }

    // Axe swing: wolves in range and in front of the player take a hit and are knocked back.
    if (!harmless && input.attack && player.attackCooldown <= 0) {
      player.attackCooldown = PLAYER.attackCooldown;
      player.swing = 0.28;
      for (let index = state.wolves.length - 1; index >= 0; index -= 1) {
        const wolf = state.wolves[index];
        const d = distance(player.x, player.y, wolf.x, wolf.y);
        if (d > PLAYER.attackRange + WOLF.radius) continue;
        const angle = Math.atan2(wolf.y - player.y, wolf.x - player.x);
        let diff = Math.abs(angle - player.facing);
        if (diff > Math.PI) diff = Math.PI * 2 - diff;
        if (diff > 1.2) continue;
        wolf.health -= PLAYER.attackDamage;
        wolf.flash = 0.3;
        state.shake = Math.max(state.shake, 4);
        burst(wolf.x, wolf.y, 7, '#ffd23f', 80);
        wolf.x += Math.cos(angle) * 42;
        wolf.y += Math.sin(angle) * 42;
        if (wolf.health <= 0) {
          state.wolves.splice(index, 1);
          state.kills += 1;
          state.score += 20;
          // Arcade combo: a wolf driven off within 3 s of the last one stacks the
          // combo and the popup says so — the kill reads as a streak, not a chore.
          state.combo = (state.elapsed - state.lastKillAt < 3) ? state.combo + 1 : 1;
          state.lastKillAt = state.elapsed;
          addFloater(wolf.x, wolf.y - 44, state.combo > 1 ? `Wolf driven off! +20  •  COMBO x${state.combo}` : 'Wolf driven off! +20');
          events |= EVENT_KILL;
        } else {
          // Damage number on the hit itself, so the axe swing reads even when the wolf survives.
          addFloater(wolf.x, wolf.y - 44, '-12', '#ff7a7a');
        }
      }
    }

    // Wolves hunt only at night, and will not step inside a campfire's glow.
    if (!harmless && isNight(state)) {
      state.wolfTimer -= dt;
      const wanted = Math.min(1 + state.day, WOLF.maxAtOnce);
      if (state.wolfTimer <= 0 && state.wolves.length < wanted) {
        spawnWolf();
        state.wolfTimer = 3;
      }
    }
    for (const wolf of state.wolves) {
      wolf.biteCooldown = Math.max(0, wolf.biteCooldown - dt);
      wolf.flash = Math.max(0, wolf.flash - dt);
      wolf.lunge = Math.max(0, wolf.lunge - dt);
      wolf.howl += dt * 0.4;
      let fireDistance = Infinity;
      for (const fire of state.campfires) fireDistance = Math.min(fireDistance, distance(wolf.x, wolf.y, fire.x, fire.y));
      const dx = player.x - wolf.x;
      const dy = player.y - wolf.y;
      const d = Math.hypot(dx, dy) || 1;
      let speed = WOLF.speed;
      let moveX = dx / d;
      let moveY = dy / d;
      if (fireDistance < WOLF.campfireKeepOut) {
        // Circle the firelight's edge instead of charging through it.
        moveX = -moveX * 0.4 + (-dy / d) * 0.9;
        moveY = -moveY * 0.4 + (dx / d) * 0.9;
        speed *= 0.7;
      }
      wolf.x = Math.min(FIELD.width - 20, Math.max(20, wolf.x + moveX * speed * dt));
      wolf.y = Math.min(FIELD.height - 20, Math.max(100, wolf.y + moveY * speed * dt));
      if (!harmless && d < PLAYER.radius + WOLF.radius + 4 && wolf.biteCooldown <= 0 && player.invulnerable <= 0) {
        wolf.biteCooldown = WOLF.biteCooldown;
        wolf.lunge = 0.45;
        player.health -= WOLF.biteDamage;
        player.invulnerable = PLAYER.invulnerable;
        state.shake = Math.max(state.shake, 7);
        burst(player.x, player.y - 8, 8, '#e5484d', 70);
        addFloater(player.x, player.y - 52, '-12 HP!', '#ff8a8a');
        events |= EVENT_HIT;
        if (player.health <= 0) {
          if (loseLife()) {
            player.health = 0;
            return events | EVENT_OVER;
          }
          return events | EVENT_LIFE;
        }
      }
    }

    // Resources regrow over time so the world never runs dry.
    state.respawnTimer -= dt;
    if (state.respawnTimer <= 0) {
      state.respawnTimer = RESOURCE.respawnSeconds;
      if (state.resources.length < RESOURCE.count) spawnResource();
    }
    for (let index = state.floaters.length - 1; index >= 0; index -= 1) {
      const floater = state.floaters[index];
      floater.life -= dt;
      floater.y -= 14 * dt;
      if (floater.life <= 0) state.floaters.splice(index, 1);
    }
    for (let index = state.particles.length - 1; index >= 0; index -= 1) {
      const particle = state.particles[index];
      particle.life -= dt;
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
      particle.vy += 60 * dt;
      if (particle.life <= 0) state.particles.splice(index, 1);
    }
    return events;
  }

  reset();
  return { state, reset, step, nearestResource, nearestCampfire, tryBuildCampfire };
}
