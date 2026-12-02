// Keyboard and pointer input for Embervale Arcade. Held keys steer and gather; one-shot
// presses (start, pause, build, eat, swing) are queued as bit flags and taken once by the loop,
// so a press between two frames is never lost and never counted twice. Clicking the field sets
// a walk target the survivor follows until a key is pressed.

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_BUILD_CAMPFIRE = 4;
export const ACTION_BUILD_WALL = 8;
export const ACTION_EAT = 16;
export const ACTION_ATTACK = 32;

const UP = new Set(['ArrowUp', 'KeyW']);
const DOWN = new Set(['ArrowDown', 'KeyS']);
const LEFT = new Set(['ArrowLeft', 'KeyA']);
const RIGHT = new Set(['ArrowRight', 'KeyD']);
const GATHER = new Set(['KeyE']);
const ATTACK = new Set(['KeyF']);
const CONFIRM = new Set(['Space', 'Enter']);
const PAUSE = new Set(['KeyP', 'Escape']);
const BUILD_CAMPFIRE = new Set(['Digit1']);
const BUILD_WALL = new Set(['Digit2']);
const EAT = new Set(['Digit3']);

export function createArcadeInput(canvas, toField) {
  let up = false;
  let down = false;
  let left = false;
  let right = false;
  let gather = false;
  let actions = 0;
  let target = null;

  window.addEventListener('keydown', (event) => {
    if (UP.has(event.code)) up = true;
    else if (DOWN.has(event.code)) down = true;
    else if (LEFT.has(event.code)) left = true;
    else if (RIGHT.has(event.code)) right = true;
    else if (GATHER.has(event.code)) gather = true;
    else if (ATTACK.has(event.code)) {
      if (!event.repeat) actions |= ACTION_ATTACK;
    } else if (CONFIRM.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else if (PAUSE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else if (BUILD_CAMPFIRE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_BUILD_CAMPFIRE;
    } else if (BUILD_WALL.has(event.code)) {
      if (!event.repeat) actions |= ACTION_BUILD_WALL;
    } else if (EAT.has(event.code)) {
      if (!event.repeat) actions |= ACTION_EAT;
    } else return;
    if (!GATHER.has(event.code)) target = null;
    event.preventDefault();
  });
  window.addEventListener('keyup', (event) => {
    if (UP.has(event.code)) up = false;
    else if (DOWN.has(event.code)) down = false;
    else if (LEFT.has(event.code)) left = false;
    else if (RIGHT.has(event.code)) right = false;
    else if (GATHER.has(event.code)) gather = false;
  });
  // A key released while the tab is hidden never sends keyup: let go of everything on blur.
  window.addEventListener('blur', () => {
    up = false; down = false; left = false; right = false; gather = false;
  });
  canvas.addEventListener('pointerdown', (event) => {
    const point = toField(event.clientX, event.clientY);
    if (point === null) {
      actions |= ACTION_CONFIRM;
      return;
    }
    target = point;
    actions |= ACTION_CONFIRM;
  });

  return {
    /** Move vector from keys, or toward the clicked walk target when no key is held. */
    moveVector(player) {
      const mx = (right ? 1 : 0) - (left ? 1 : 0);
      const my = (down ? 1 : 0) - (up ? 1 : 0);
      if (mx !== 0 || my !== 0) {
        target = null;
        return { mx, my };
      }
      if (target !== null && player) {
        const dx = target.x - player.x;
        const dy = target.y - player.y;
        const length = Math.hypot(dx, dy);
        if (length < 14) {
          target = null;
          return { mx: 0, my: 0 };
        }
        return { mx: dx / length, my: dy / length };
      }
      return { mx: 0, my: 0 };
    },
    gatherHeld() {
      return gather;
    },
    /** The one-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
  };
}
