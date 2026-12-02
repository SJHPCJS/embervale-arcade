// Boot and the one loop: input is read every frame, the world advances in fixed 1/60 s steps
// (several in a slow frame, none in a fast one), and the renderer paints what is there. The game
// moves between four screens: title, play, paused and game over.
//
// ?seed=N fixes the world. ?shot=start|play|night|end (with &seed=N) stages that scene instead
// of running the loop, paints it twice and sets window.__shotReady for a screenshot.
import { BEST_KEY, STEP } from './config.js';
import { createSeededRandom } from './random.js';
import { createArcadeWorld, EVENT_BUILD, EVENT_DAY, EVENT_EAT, EVENT_GATHER, EVENT_HIT, EVENT_KILL, EVENT_LIFE, EVENT_OVER } from './world.js';
import {
  ACTION_ATTACK,
  ACTION_BUILD_CAMPFIRE,
  ACTION_BUILD_WALL,
  ACTION_CONFIRM,
  ACTION_EAT,
  ACTION_PAUSE,
  createArcadeInput,
} from './input.js';
import { createArcadeRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { createArcadeSound } from './sound.js';
import { stageArcadeShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createArcadeWorld(createSeededRandom(seed));
const renderer = createArcadeRenderer(canvas);

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best score then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageArcadeShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.best);
    painted += 1;
    // Five paints: the camera and the animated bars ease to their settled values,
    // so the still frame shows the bars the numbers claim.
    if (painted < 5) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createArcadeInput(canvas, (x, y) => renderer.toField(x, y));
  const sound = createArcadeSound();
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  let wolfCount = 0;

  // Sound unlocks only on a real gesture — never on load, never in a screenshot run
  // (runShot never creates the sound module at all). M toggles mute at any time.
  window.addEventListener('pointerdown', () => sound.unlock());
  window.addEventListener('keydown', (event) => {
    sound.unlock();
    if (event.code === 'KeyM' && !event.repeat) {
      announce(sound.toggleMute() ? 'Sound muted.' : 'Sound on.');
    }
  });

  // Screen readers (and anyone watching the page's text) hear the screen changes and each hit.
  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    world.reset();
    wolfCount = 0;
    accumulator = 0;
    screen = SCREEN_PLAY;
    announce('Playing. Gather by day, build a campfire before dark. Three lives — each night is a wave.');
  }

  function endGame() {
    screen = SCREEN_OVER;
    if (world.state.score > best) {
      best = world.state.score;
      saveBest(best);
    }
    announce(`Game over. Final score ${world.state.score}. Best ${best}.`);
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & (ACTION_CONFIRM | ACTION_PAUSE)) sound.click();
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) startGame();
    else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    }
    return actions;
  }

  function step(actions) {
    if (screen === SCREEN_TITLE) {
      world.step(STEP, { mx: 0, my: 0, gather: false, build: null, eat: false, attack: false }, true);
      return;
    }
    const move = input.moveVector(world.state.player);
    const events = world.step(STEP, {
      mx: move.mx,
      my: move.my,
      gather: input.gatherHeld(),
      build: actions & ACTION_BUILD_CAMPFIRE ? 'campfire' : actions & ACTION_BUILD_WALL ? 'wall' : null,
      eat: Boolean(actions & ACTION_EAT),
      attack: Boolean(actions & ACTION_ATTACK),
    }, false);
    // World events become sounds: a chop on a gather, a growl on a bite or a new wolf.
    if (events & EVENT_GATHER) { sound.chop(); sound.pickup(); }
    if (events & EVENT_BUILD) sound.build();
    if (events & EVENT_EAT) sound.eat();
    if (events & EVENT_KILL) sound.kill();
    if (events & EVENT_DAY) sound.day();
    if (events & EVENT_LIFE) sound.life();
    if (events & EVENT_HIT) { sound.bite(); sound.growl(); }
    if (world.state.wolves.length > wolfCount) sound.growl();
    wolfCount = world.state.wolves.length;
    if (events & EVENT_OVER) endGame();
    else if (events & EVENT_LIFE) announce(`Life lost. ${world.state.lives} ${world.state.lives === 1 ? 'life' : 'lives'} left — wave ${world.state.day} restarts at dawn.`);
    else if (events & EVENT_HIT) announce(`A wolf bit you. Health ${Math.ceil(world.state.player.health)}.`);
    else if (events & EVENT_DAY) announce(`Wave ${world.state.day}.`);
    else if (events & EVENT_GATHER) announce(`Gathered. Wood ${world.state.inventory.wood}, stone ${world.state.inventory.stone}, food ${world.state.inventory.food}.`);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    const actions = handleActions();
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step(actions);
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    // Fire crackle: random pops only while the survivor stands near a lit campfire.
    if (screen === SCREEN_PLAY) {
      const player = world.state.player;
      let nearFire = false;
      for (const fire of world.state.campfires) {
        if (Math.hypot(player.x - fire.x, player.y - fire.y) < 160) { nearFire = true; break; }
      }
      sound.crackleTick(STEP, nearFire);
    }
    renderer.draw(world.state, screen, best);
  }

  // Leaving the tab pauses a running game rather than letting wolves hunt unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Embervale Arcade. Press Space or click to start.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
