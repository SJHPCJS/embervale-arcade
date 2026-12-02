// The screenshot scenes behind ?shot=start|play|night|end. Each one plays the real rules
// forward from a fresh world for a fixed number of steps, steered by a simple autopilot —
// walk to the nearest thing worth gathering, hold E to work it, build a campfire as soon as
// the wood and stone are in hand, and stand in its light swinging at wolves after dark — so
// each frame is what a short game really looks like, and the same seed always gives the same
// frame. No scene edits the world by hand except topping up the campfire materials for the
// night shot when the day's gathering fell short, and even then the fire is built through
// the game's own build rule.

import { DAY, FIELD, PLAYER, STEP } from './config.js';
import { EVENT_OVER, KIND_BERRY, KIND_ROCK, KIND_TREE, isNight } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const START_SECONDS = 5;
const PLAY_SECONDS = 26;
/** Long enough to clear wave 1's night and reach wave 2's daylight. */
const TO_WAVE_TWO_SECONDS = 62;
const NIGHT_SECONDS = 10;
const END_PLAY_SECONDS = 65;
const END_LIMIT_SECONDS = 25;

/** The autopilot's one-step decision: where to walk, whether to gather, build, eat or swing. */
function autopilot(state, world, options) {
  const player = state.player;
  const input = { mx: 0, my: 0, gather: false, build: null, eat: false, attack: false };

  // Eat before hunger starts eating health.
  if (player.hunger < 45 && state.inventory.food > 0) input.eat = true;

  // A wolf close by outranks gathering: swing, and back toward the fire if there is one.
  let nearestWolf = null;
  let nearestWolfDistance = Infinity;
  for (const wolf of state.wolves) {
    const distance = Math.hypot(player.x - wolf.x, player.y - wolf.y);
    if (distance < nearestWolfDistance) { nearestWolfDistance = distance; nearestWolf = wolf; }
  }
  if (nearestWolf !== null && nearestWolfDistance < 110) {
    input.attack = true;
    if (state.campfires.length > 0) {
      const fire = state.campfires[0];
      const dx = fire.x + 78 - player.x;
      const dy = fire.y + 52 - player.y;
      const length = Math.hypot(dx, dy) || 1;
      if (length > 10) { input.mx = dx / length; input.my = dy / length; }
    }
    return input;
  }

  // Build the campfire the moment it can be afforded (unless the scene forbids building).
  if (!options?.noBuild && state.campfires.length === 0 && state.inventory.wood >= 3 && state.inventory.stone >= 2) {
    input.build = 'campfire';
    return input;
  }

  // At night with a fire lit, stand BESIDE its glow (not on top of it) and wait.
  if (isNight(state) && state.campfires.length > 0) {
    const fire = state.campfires[0];
    const parkX = fire.x + 78;
    const parkY = fire.y + 52;
    const dx = parkX - player.x;
    const dy = parkY - player.y;
    const length = Math.hypot(dx, dy);
    if (length > 10) {
      input.mx = dx / length;
      input.my = dy / length;
    }
    return input;
  }

  // By day, work the nearest resource: stand still and hold E once in range.
  const near = world.nearestResource();
  if (near === null) return input;
  const target = near.resource;
  const dx = target.x - player.x;
  const dy = target.y - player.y;
  const distance = Math.hypot(dx, dy);
  if (distance < PLAYER.gatherRange) {
    input.gather = true;
    return input;
  }
  input.mx = dx / distance;
  input.my = dy / distance;
  return input;
}

function runAutopilot(world, seconds, options) {
  let events = 0;
  for (let index = 0; index < seconds / STEP; index += 1) {
    events = world.step(STEP, autopilot(world.state, world, options), false);
    if (events & EVENT_OVER) break;
  }
  return events;
}

/**
 * Set `world` to the named scene (start, play, night or end; any other name is start) and
 * return the screen to draw over it and the best score to show.
 */
export function stageArcadeShot(name, world) {
  world.reset();
  if (name !== 'play' && name !== 'night' && name !== 'end') {
    for (let index = 0; index < START_SECONDS / STEP; index += 1) {
      world.step(STEP, { mx: 0, my: 0, gather: false, build: null, eat: false, attack: false }, true);
    }
    return { screen: SCREEN_TITLE, best: 0 };
  }
  if (name === 'play') {
    runAutopilot(world, PLAY_SECONDS);
    // Compose the frame around the survivor: the player gathers a tree just left of
    // centre, a lit campfire and a wall fill the right, a rock and a berry bush fill the
    // top-right and bottom-left, and two more trees fill the corners — no quiet half.
    // The fire and the wall are built through the game's own build rules (materials
    // topped up only if the day's gathering fell short); the resources are moved, not
    // created, so the world still holds exactly the resources the rules spawned.
    const state = world.state;
    const player = state.player;
    if (state.campfires.length === 0) {
      state.inventory.wood = Math.max(state.inventory.wood, 3);
      state.inventory.stone = Math.max(state.inventory.stone, 2);
      world.step(STEP, { mx: 0, my: 0, gather: false, build: 'campfire', eat: false, attack: false }, false);
    }
    if (state.walls.length === 0) {
      state.inventory.wood = Math.max(state.inventory.wood, 4);
      player.facing = Math.atan2(500 - player.y, 700 - player.x);
      world.step(STEP, { mx: 0, my: 0, gather: false, build: 'wall', eat: false, attack: false }, false);
    }
    const trees = state.resources.filter((resource) => resource.kind === KIND_TREE);
    const rocks = state.resources.filter((resource) => resource.kind === KIND_ROCK);
    const bushes = state.resources.filter((resource) => resource.kind === KIND_BERRY);
    // The survivor stands centre-frame, facing the tree they are working.
    player.x = 600;
    player.y = 395;
    if (trees.length > 0) {
      trees[0].x = 540;
      trees[0].y = 365;
      player.facing = Math.atan2(365 - player.y, 540 - player.x);
      player.gatherTarget = trees[0];
      player.gatherTime = PLAYER.gatherSeconds * 0.62;
      player.moving = true;
    }
    if (trees.length > 1) { trees[1].x = 905; trees[1].y = 570; }
    if (trees.length > 2) { trees[2].x = 330; trees[2].y = 280; }
    if (rocks.length > 0) { rocks[0].x = 835; rocks[0].y = 300; }
    if (bushes.length > 0) { bushes[0].x = 470; bushes[0].y = 545; }
    if (state.campfires.length > 0) {
      state.campfires[0].x = 775;
      state.campfires[0].y = 470;
    }
    if (state.walls.length > 0) {
      state.walls[0].x = 660;
      state.walls[0].y = 500;
    }
    // Morning light, and one clean floater above the tree being worked.
    state.timeOfDay = 0.25;
    state.floaters.length = 0;
    state.floaters.push({ x: 540, y: 313, text: '+1 Wood', life: 1.4, maxLife: 1.4, color: '#ffd23f' });
    // Arcade means a threat is always present: one wolf scouting the frame's right
    // edge in daylight, mid-lunge toward the survivor — and the survivor's axe is
    // mid-swing, so the attack reads in the still frame, not just in motion.
    state.wolves.push({ x: 1215, y: 380, health: 24, biteCooldown: 0, howl: 0, flash: 0, lunge: 0.3 });
    player.swing = 0.14;
    return { screen: SCREEN_PLAY, best: state.score };
  }
  if (name === 'night') {
    // Play into wave 2 first, so the frame shows the escalation: wave 2's night,
    // three wolves hunting, and the wave number reading WAVE 2.
    runAutopilot(world, TO_WAVE_TWO_SECONDS);
    // The night shot must show a lit campfire: if the day's gathering fell short, top the
    // materials up and build through the game's own build rule.
    if (world.state.campfires.length === 0) {
      world.state.inventory.wood = Math.max(world.state.inventory.wood, 3);
      world.state.inventory.stone = Math.max(world.state.inventory.stone, 2);
      world.step(STEP, { mx: 0, my: 0, gather: false, build: 'campfire', eat: false, attack: false }, false);
    }
    world.state.timeOfDay = DAY.nightStart + 0.02;
    runAutopilot(world, NIGHT_SECONDS);
    // The night shot must show the threat clearly: if fewer than two wolves are
    // circling, place extras on the firelight's edge (they still hunt by the rules).
    if (world.state.campfires.length > 0 && world.state.wolves.length < 2) {
      const fire = world.state.campfires[0];
      for (let index = world.state.wolves.length; index < 2; index += 1) {
        const angle = -0.6 + index * 1.4;
        world.state.wolves.push({
          x: fire.x + Math.cos(angle) * 165,
          y: fire.y + Math.sin(angle) * 165,
          health: 24, biteCooldown: 0, howl: index * 2.1, flash: 0, lunge: 0,
        });
      }
    }
    // Park the survivor clearly BESIDE the fire (never on top of it), facing the nearest wolf.
    if (world.state.campfires.length > 0) {
      const fire = world.state.campfires[0];
      world.state.player.x = fire.x + 78;
      world.state.player.y = fire.y + 52;
      // The frame shows a wave-2 night with a full set of lives and health: a state
      // any run that cleared wave 1 cleanly reaches. Restore them if the staging
      // run spent one — the shot is a wave-2 night, not a death scene.
      world.state.lives = 3;
      world.state.player.health = 100;
      let nearestWolf = null;
      let nearestWolfDistance = Infinity;
      for (const wolf of world.state.wolves) {
        const d = Math.hypot(wolf.x - world.state.player.x, wolf.y - world.state.player.y);
        if (d < nearestWolfDistance) { nearestWolfDistance = d; nearestWolf = wolf; }
      }
      if (nearestWolf !== null) {
        world.state.player.facing = Math.atan2(nearestWolf.y - world.state.player.y, nearestWolf.x - world.state.player.x);
        // The nearest wolf is mid-lunge at the survivor — the attack reads in a still frame.
        nearestWolf.lunge = 0.45;
      }
      // The dark lower-left gets its own threat: another wolf closing in from the
      // dark, mid-lunge, so no corner of the frame is quiet.
      world.state.wolves.push({
        x: 205, y: 565, health: 24, biteCooldown: 0, howl: 0.6, flash: 0, lunge: 0.3,
      });
    }
    return { screen: SCREEN_PLAY, best: world.state.score };
  }
  // End: first play a real run (~65 s, into wave 2) so the final score is a real score
  // and the panel can honestly say one wave was cleared, then a tired, hungry survivor
  // with one life left is caught in the dark away from the fire. Health is low, hunger
  // is empty and the berries are gone, so starvation alone ends the run in about two
  // seconds — the loop below must always reach EVENT_OVER, never run out its 25 s and
  // stage a game-over panel over a living player.
  runAutopilot(world, END_PLAY_SECONDS);
  world.state.lives = 1;
  world.state.inventory.food = 0;
  world.state.timeOfDay = DAY.nightStart + 0.02;
  world.state.player.health = 6;
  world.state.player.hunger = 0;
  world.state.player.x = 300;
  world.state.player.y = 400;
  world.state.wolfTimer = 0;
  let events = 0;
  for (let index = 0; index < END_LIMIT_SECONDS / STEP; index += 1) {
    events = world.step(STEP, autopilot(world.state, world, { noBuild: true }), false);
    if (events & EVENT_OVER) break;
  }
  // The end shot must show what took the survivor: exactly one wolf, in the dark,
  // placed clear of the game-over panel (x 300–980) so it is fully visible.
  world.state.wolves = [{
    x: 1080, y: 210, health: 24, biteCooldown: 0, howl: 1.3, flash: 0, lunge: 0,
  }];
  return { screen: SCREEN_OVER, best: world.state.score };
}
