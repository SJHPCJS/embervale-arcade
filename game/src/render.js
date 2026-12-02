// Drawing only: the world's state and the current screen in, pixels out. The 1280x720 playfield
// is scaled to fit the window and centred, the margin filled with the backdrop colour. Every
// sprite is drawn in code — no image files, no network — so the screenshots are renders of
// this file and the world file alone. Daylight is a textured green field with dappled sun;
// night is deep blue with a real moon, twinkling stars, and warm campfire light as the only
// warm pool. Entities are depth-sorted by their feet, so nearer things overlap farther ones.

import { ARCADE, DAY, FIELD, FONT, PALETTE, PLAYER, POND } from './config.js';
import { darkness, isNight, KIND_BERRY, KIND_ROCK, KIND_TREE } from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

/** The panel's width; its height grows with its lines: room for the title, the lines and the prompt. */
const PANEL = { width: 680, top: 150, line: 32, bottom: 72 };
const BAR = { width: 180, height: 18 };
/** The moon's fixed spot: top-right, clear of trees (the world keeps resources away) and of text. */
const MOON = { x: 1180, y: 150, radius: 26 };
/** Ground decoration stays below the HUD and the status pill. */
const GROUND_TOP = 128;

function mix(hexA, hexB, amount) {
  const a = Number.parseInt(hexA.slice(1), 16);
  const b = Number.parseInt(hexB.slice(1), 16);
  const r = Math.round(((a >> 16) & 255) * (1 - amount) + ((b >> 16) & 255) * amount);
  const g = Math.round(((a >> 8) & 255) * (1 - amount) + ((b >> 8) & 255) * amount);
  const bl = Math.round((a & 255) * (1 - amount) + (b & 255) * amount);
  return `rgb(${r}, ${g}, ${bl})`;
}

/** Deterministic pseudo-random from an integer, for grass tufts, flowers and stars. */
function hash(index) {
  const value = Math.sin(index * 127.1 + 311.7) * 43758.5453;
  return value - Math.floor(value);
}

export function createArcadeRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  // The camera: a gentle follow — the world drifts a little toward the survivor as they
  // move, so the frame feels alive instead of bolted down. The field is the viewport, so
  // the shift is small (±48 px) and the HUD never moves. Screenshots stage the action
  // centre-frame on top of this.
  let camX = 0;
  let camY = 0;
  // Day / dusk banners ("Day 2", "Night falls") — set when the clock crosses a boundary.
  let bannerText = null;
  let bannerUntil = 0;
  let prevDay = 1;
  let prevDark = 0;
  // Animated HUD bars ease toward their real values instead of jumping.
  let shownHealth = 100;
  let shownHunger = 100;

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  const fonts = new Map();
  function text(value, x, y, size, color, align, bold) {
    const key = `${size}-${bold ? 'b' : ''}`;
    if (!fonts.has(key)) fonts.set(key, `${bold ? '700 ' : ''}${size}px ${FONT}`);
    context.font = fonts.get(key);
    context.fillStyle = color;
    context.textAlign = align;
    context.textBaseline = 'alphabetic';
    context.fillText(value, x, y);
  }

  function circle(x, y, radius, color) {
    context.fillStyle = color;
    context.beginPath();
    context.arc(x, y, radius, 0, Math.PI * 2);
    context.fill();
  }

  function ellipse(x, y, rx, ry, color) {
    context.fillStyle = color;
    context.beginPath();
    context.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    context.fill();
  }

  /** A soft radial blob: a colour fading to transparent, for light, dirt and grass patches. */
  function blob(x, y, radius, color, alpha) {
    const gradient = context.createRadialGradient(x, y, 0, x, y, radius);
    gradient.addColorStop(0, color);
    gradient.addColorStop(1, 'rgba(0, 0, 0, 0)');
    context.globalAlpha = alpha;
    context.fillStyle = gradient;
    context.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    context.globalAlpha = 1;
  }

  /** Rounded rect with a plain-rect fallback; used for bars, slots and panels. */
  function rr(x, y, width, height, radius) {
    context.beginPath();
    if (typeof context.roundRect === 'function') context.roundRect(x, y, width, height, radius);
    else context.rect(x, y, width, height);
  }

  /** Soft ground shadow under an entity, offset down-right as if the sun were up-left. */
  function shadow(x, y, rx, ry) {
    context.fillStyle = 'rgba(0, 0, 0, 0.22)';
    context.beginPath();
    context.ellipse(x + 3, y, rx, ry, 0, 0, Math.PI * 2);
    context.fill();
  }

  /** A layered teardrop flame, flickering with time; reused by campfires and the title panel. */
  function drawFlame(x, y, scale, time, seed) {
    const flicker = Math.sin(time * 9 + seed) * 0.5 + Math.sin(time * 13.7 + seed * 2) * 0.5;
    const flame = (15 + flicker * 3) * scale;
    context.fillStyle = PALETTE.fireEdge;
    context.beginPath();
    context.moveTo(x, y - flame * 1.9);
    context.bezierCurveTo(x + flame * 0.9, y - flame * 0.7, x + flame * 0.75, y + flame * 0.4, x, y + flame * 0.5);
    context.bezierCurveTo(x - flame * 0.75, y + flame * 0.4, x - flame * 0.9, y - flame * 0.7, x, y - flame * 1.9);
    context.fill();
    context.fillStyle = PALETTE.fireMid;
    context.beginPath();
    context.moveTo(x, y - flame * 1.35);
    context.bezierCurveTo(x + flame * 0.6, y - flame * 0.4, x + flame * 0.5, y + flame * 0.35, x, y + flame * 0.42);
    context.bezierCurveTo(x - flame * 0.5, y + flame * 0.35, x - flame * 0.6, y - flame * 0.4, x, y - flame * 1.35);
    context.fill();
    context.fillStyle = PALETTE.fireCore;
    context.beginPath();
    context.moveTo(x, y - flame * 0.8);
    context.bezierCurveTo(x + flame * 0.35, y - flame * 0.2, x + flame * 0.3, y + flame * 0.3, x, y + flame * 0.35);
    context.bezierCurveTo(x - flame * 0.3, y + flame * 0.3, x - flame * 0.35, y - flame * 0.2, x, y - flame * 0.8);
    context.fill();
  }

  function drawGround(state) {
    const dark = darkness(state);
    // A vertical gradient: lighter and warmer at the far edge, deeper toward the viewer.
    const top = dark < 0.45
      ? mix(PALETTE.grassLight, PALETTE.duskGrass, dark / 0.45)
      : mix(PALETTE.duskGrass, PALETTE.nightGrass, (dark - 0.45) / 0.55);
    const bottom = dark < 0.45
      ? mix(PALETTE.grassDeep, PALETTE.duskGrass, dark / 0.45)
      : mix(PALETTE.duskGrass, PALETTE.nightGrassDark, (dark - 0.45) / 0.55);
    const gradient = context.createLinearGradient(0, 0, 0, FIELD.height);
    gradient.addColorStop(0, top);
    gradient.addColorStop(1, bottom);
    context.fillStyle = gradient;
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    // The pond, bottom-right: deep water, a shallow rim, shimmering light and reeds.
    // It is drawn into the ground so it never floats above anything standing on it.
    ellipse(POND.x, POND.y, POND.rx, POND.ry, PALETTE.pondDeep);
    ellipse(POND.x, POND.y - 4, POND.rx - 14, POND.ry - 10, PALETTE.pond);
    ellipse(POND.x - 20, POND.y - 8, POND.rx * 0.55, POND.ry * 0.45, PALETTE.pondShallow);
    if (dark < 0.45) {
      context.strokeStyle = `rgba(255, 255, 255, ${0.25 + 0.15 * Math.sin(state.elapsed * 1.8)})`;
      context.lineWidth = 2;
      for (let index = 0; index < 3; index += 1) {
        const sx = POND.x - 70 + index * 55;
        const sy = POND.y - 18 + index * 14;
        context.beginPath();
        context.arc(sx, sy, 16 + index * 5, Math.PI * 1.15, Math.PI * 1.85);
        context.stroke();
      }
      // Reeds at the water's edge and two lily pads.
      context.strokeStyle = '#3f7a3a';
      context.lineWidth = 3;
      for (let index = 0; index < 6; index += 1) {
        const rx = POND.x - POND.rx + 12 + index * 14;
        const ry = POND.y + POND.ry - 12 - (index % 2) * 8;
        context.beginPath();
        context.moveTo(rx, ry);
        context.lineTo(rx + (hash(index + 5100) - 0.5) * 8, ry - 22 - hash(index + 5200) * 10);
        context.stroke();
      }
      ellipse(POND.x + 48, POND.y + 16, 14, 5, '#3f8f3a');
      ellipse(POND.x - 58, POND.y + 20, 11, 4, '#357a32');
      circle(POND.x + 48, POND.y + 14, 3, '#ff9db1');
    }
    // Large soft grass patches with feathered edges — variation, not flat colour or hard stains.
    const patchColors = [PALETTE.grassLight, PALETTE.grassDeep, '#8fb45a', '#6aa355'];
    for (let index = 0; index < 16; index += 1) {
      const x = hash(index) * FIELD.width;
      const y = GROUND_TOP + hash(index + 500) * (FIELD.height - GROUND_TOP - 30);
      const radius = 60 + hash(index + 9) * 80;
      blob(x, y, radius, patchColors[index % patchColors.length], 0.16);
    }
    // Fine speckle: hundreds of tiny light and dark dots so the ground has grain.
    for (let index = 0; index < 260; index += 1) {
      const x = hash(index + 800) * FIELD.width;
      const y = GROUND_TOP + hash(index + 900) * (FIELD.height - GROUND_TOP - 10);
      context.fillStyle = hash(index + 950) < 0.5 ? 'rgba(255, 255, 255, 0.10)' : 'rgba(0, 0, 0, 0.10)';
      context.fillRect(x, y, 2, 2);
    }
    // Grass blades in small tufts, leaning slightly, a touch lighter than the ground.
    context.lineWidth = 2;
    for (let index = 0; index < 170; index += 1) {
      const x = hash(index + 1000) * FIELD.width;
      const y = GROUND_TOP + hash(index + 1400) * (FIELD.height - GROUND_TOP - 10);
      const lean = (hash(index + 1500) - 0.5) * 6;
      context.strokeStyle = hash(index + 1600) < 0.5 ? 'rgba(140, 190, 100, 0.55)' : 'rgba(90, 140, 70, 0.55)';
      context.beginPath();
      context.moveTo(x, y);
      context.lineTo(x + lean, y - 8);
      context.moveTo(x + 5, y);
      context.lineTo(x + 5 + lean, y - 7);
      context.moveTo(x + 10, y);
      context.lineTo(x + 10 + lean, y - 8);
      context.stroke();
    }
    // Tall grass patches: taller blades in clusters, so the ground has height in places.
    for (let index = 0; index < 26; index += 1) {
      const x = hash(index + 4000) * FIELD.width;
      const y = GROUND_TOP + hash(index + 4100) * (FIELD.height - GROUND_TOP - 10);
      const tall = dark < 0.45 ? 'rgba(150, 200, 105, 0.6)' : 'rgba(70, 110, 70, 0.5)';
      context.strokeStyle = tall;
      context.lineWidth = 2;
      const blades = 5 + Math.floor(hash(index + 4200) * 3);
      for (let blade = 0; blade < blades; blade += 1) {
        const bx = x + blade * 4 - blades * 2;
        const height = 13 + hash(index * 7 + blade + 4300) * 8;
        const lean = (hash(index + blade + 4400) - 0.5) * 8;
        context.beginPath();
        context.moveTo(bx, y);
        context.quadraticCurveTo(bx + lean * 0.4, y - height * 0.6, bx + lean, y - height);
        context.stroke();
      }
    }
    // Fallen leaves under the trees: small autumn ovals, never in a grid.
    const leafColors = ['#c98a3a', '#a8642e', '#d9b45a', '#8a6a3e'];
    for (let index = 0; index < 42; index += 1) {
      const x = hash(index + 4500) * FIELD.width;
      const y = GROUND_TOP + hash(index + 4600) * (FIELD.height - GROUND_TOP - 10);
      context.fillStyle = leafColors[index % leafColors.length];
      context.beginPath();
      context.ellipse(x, y, 4 + hash(index + 4700) * 3, 2.5, hash(index + 4800) * Math.PI, 0, Math.PI * 2);
      context.fill();
    }
    // Mushrooms in damp shade: a pale stem, a red cap with pale dots.
    for (let index = 0; index < 8; index += 1) {
      const x = hash(index + 4900) * FIELD.width;
      const y = GROUND_TOP + 20 + hash(index + 4950) * (FIELD.height - GROUND_TOP - 50);
      const s = 0.8 + hash(index + 4980) * 0.5;
      context.fillStyle = PALETTE.mushroomStem;
      context.fillRect(x - 2 * s, y - 8 * s, 4 * s, 8 * s);
      context.fillStyle = PALETTE.mushroomCap;
      context.beginPath();
      context.arc(x, y - 8 * s, 7 * s, Math.PI, 0);
      context.closePath();
      context.fill();
      context.fillStyle = 'rgba(255, 255, 255, 0.8)';
      circle(x - 3 * s, y - 11 * s, 1.2 * s, 'rgba(255, 255, 255, 0.8)');
      circle(x + 2.5 * s, y - 13 * s, 1 * s, 'rgba(255, 255, 255, 0.8)');
    }
    // Old stumps: a sawn trunk with growth rings, moss on one side.
    for (let index = 0; index < 5; index += 1) {
      const x = hash(index + 5000) * FIELD.width;
      const y = GROUND_TOP + 30 + hash(index + 5050) * (FIELD.height - GROUND_TOP - 60);
      shadow(x, y + 8, 16, 4);
      context.fillStyle = '#6b4a2f';
      context.fillRect(x - 12, y - 10, 24, 12);
      ellipse(x, y - 10, 12, 4, '#c9a06a');
      context.strokeStyle = '#8a6a3e';
      context.lineWidth = 1;
      context.beginPath();
      context.ellipse(x, y - 10, 8, 2.6, 0, 0, Math.PI * 2);
      context.stroke();
      context.beginPath();
      context.ellipse(x, y - 10, 4, 1.4, 0, 0, Math.PI * 2);
      context.stroke();
      ellipse(x - 8, y - 2, 5, 3, 'rgba(90, 160, 80, 0.5)');
    }
    // Wildflowers in daylight: five small petals around a gold centre.
    if (dark < 0.45) {
      const petalColors = ['#ffffff', '#ffd23f', '#ff9db1', '#c9b8ff'];
      for (let index = 0; index < 36; index += 1) {
        const x = hash(index + 2000) * FIELD.width;
        const y = GROUND_TOP + 10 + hash(index + 2400) * (FIELD.height - GROUND_TOP - 40);
        const color = petalColors[index % petalColors.length];
        for (let petal = 0; petal < 5; petal += 1) {
          const angle = (petal / 5) * Math.PI * 2;
          circle(x + Math.cos(angle) * 3.5, y + Math.sin(angle) * 3.5, 2.4, color);
        }
        circle(x, y, 2, '#f5a623');
      }
    }
    // Dappled sunlight through the canopy in daylight: soft pale pools, never near the HUD.
    if (dark < 0.2) {
      for (let index = 0; index < 10; index += 1) {
        const x = hash(index + 2600) * FIELD.width;
        const y = GROUND_TOP + 40 + hash(index + 2700) * (FIELD.height - GROUND_TOP - 80);
        blob(x, y, 50 + hash(index + 2800) * 50, '#fff6c8', 0.07);
      }
      // Slanting sun rays from the top-left, drifting almost imperceptibly with time.
      context.save();
      context.globalAlpha = 0.05;
      context.fillStyle = '#fff2b0';
      for (let index = 0; index < 4; index += 1) {
        const rx = 120 + index * 300 + Math.sin(state.elapsed * 0.12 + index * 2) * 12;
        context.beginPath();
        context.moveTo(rx, 0);
        context.lineTo(rx + 90, 0);
        context.lineTo(rx + 260, FIELD.height);
        context.lineTo(rx + 130, FIELD.height);
        context.closePath();
        context.fill();
      }
      context.restore();
    }
    // A worn dirt path winding from the bottom-left up to the camp clearing: a stroked
    // curve with soft edges, plus pebbles — a path, not one big oval.
    const pathPoints = [[40, 700], [180, 650], [300, 580], [420, 530], [520, 470], [640, 410]];
    context.strokeStyle = 'rgba(138, 107, 70, 0.5)';
    context.lineWidth = 44;
    context.lineCap = 'round';
    context.lineJoin = 'round';
    context.beginPath();
    context.moveTo(pathPoints[0][0], pathPoints[0][1]);
    for (let index = 1; index < pathPoints.length - 1; index += 1) {
      const xc = (pathPoints[index][0] + pathPoints[index + 1][0]) / 2;
      const yc = (pathPoints[index][1] + pathPoints[index + 1][1]) / 2;
      context.quadraticCurveTo(pathPoints[index][0], pathPoints[index][1], xc, yc);
    }
    context.stroke();
    context.strokeStyle = 'rgba(160, 128, 85, 0.35)';
    context.lineWidth = 24;
    context.stroke();
    for (let index = 0; index < 9; index += 1) {
      const point = pathPoints[1 + (index % (pathPoints.length - 2))];
      circle(point[0] + (hash(index + 2900) - 0.5) * 30, point[1] + (hash(index + 2950) - 0.5) * 24, 2.5, '#9a938a');
    }
    // The camp clearing: a few overlapping soft dirt pools around the start, with
    // scattered logs and stones — worn ground, not a flat brown ellipse.
    const clearing = [[640, 405, 95], [580, 440, 55], [700, 430, 60]];
    for (const [cx, cy, radius] of clearing) blob(cx, cy, radius, '#a08055', 0.32);
    const logs = [[560, 448, 0.5], [722, 378, -0.4], [598, 336, 1.1]];
    for (const [lx, ly, angle] of logs) {
      shadow(lx, ly + 6, 22, 5);
      context.save();
      context.translate(lx, ly);
      context.rotate(angle);
      context.strokeStyle = '#5a3d22';
      context.lineWidth = 11;
      context.lineCap = 'round';
      context.beginPath();
      context.moveTo(-20, 0);
      context.lineTo(20, 0);
      context.stroke();
      context.strokeStyle = '#8a6a3e';
      context.lineWidth = 4;
      context.beginPath();
      context.moveTo(-18, -2);
      context.lineTo(18, -2);
      context.stroke();
      context.restore();
      circle(lx + Math.cos(angle) * 20, ly + Math.sin(angle) * 20, 5, '#c9a06a');
      circle(lx - Math.cos(angle) * 20, ly - Math.sin(angle) * 20, 5, '#8a6a3e');
    }
    for (let index = 0; index < 5; index += 1) {
      circle(560 + hash(index + 3000) * 160, 340 + hash(index + 3100) * 110, 3 + hash(index + 3200) * 2, '#8d9299');
    }
  }

  function drawResource(resource, state) {
    const dark = darkness(state);
    const leaf = dark >= 0.45 ? PALETTE.nightTreeLeaf : PALETTE.treeLeaf;
    const size = 0.85 + hash(Math.round(resource.x) + Math.round(resource.y)) * 0.45;
    if (resource.kind === KIND_TREE) {
      const sway = Math.sin(state.elapsed * 1.2 + resource.sway) * 2;
      shadow(resource.x, resource.y + 18 * size, 26 * size, 7 * size);
      const canopy = 0.55 + 0.45 * (resource.hits / resource.maxHits);
      const cx = resource.x + sway;
      // Tapered trunk with bark lines and a root flare — shared by both species.
      context.fillStyle = PALETTE.treeTrunk;
      context.beginPath();
      context.moveTo(resource.x - 7 * size, resource.y + 16 * size);
      context.lineTo(resource.x - 4 * size, resource.y - 14 * size);
      context.lineTo(resource.x + 4 * size, resource.y - 14 * size);
      context.lineTo(resource.x + 7 * size, resource.y + 16 * size);
      context.closePath();
      context.fill();
      context.strokeStyle = PALETTE.trunkDark;
      context.lineWidth = 1.5;
      context.beginPath();
      context.moveTo(resource.x - 2 * size, resource.y + 14 * size);
      context.lineTo(resource.x - 2 * size, resource.y - 10 * size);
      context.moveTo(resource.x + 2 * size, resource.y + 14 * size);
      context.lineTo(resource.x + 2 * size, resource.y - 10 * size);
      context.stroke();
      const asymX = (hash(Math.round(resource.x) + 7) - 0.5) * 14;
      const asymY = (hash(Math.round(resource.y) + 13) - 0.5) * 8;
      if (resource.species === 'pine') {
        // Pine: three stacked, slightly jagged triangles — a tall pointed silhouette,
        // darker at the base, sunlit at the tip. No circles anywhere in it.
        const layers = [
          { top: -72, half: 30, color: PALETTE.pineDark },
          { top: -56, half: 25, color: PALETTE.pineLeaf },
          { top: -40, half: 19, color: PALETTE.pineLeaf },
        ];
        for (const layer of layers) {
          const width = layer.half * size * canopy;
          const topY = resource.y + layer.top * size * canopy;
          const baseY = resource.y + (layer.top + 30) * size * canopy;
          context.fillStyle = layer.color;
          context.beginPath();
          context.moveTo(cx + asymX * 0.4, topY);
          context.lineTo(cx + width * 0.55, topY + (baseY - topY) * 0.5);
          context.lineTo(cx + width * 0.8, topY + (baseY - topY) * 0.62);
          context.lineTo(cx + width, baseY);
          context.lineTo(cx - width, baseY);
          context.lineTo(cx - width * 0.8, topY + (baseY - topY) * 0.62);
          context.lineTo(cx - width * 0.55, topY + (baseY - topY) * 0.5);
          context.closePath();
          context.fill();
        }
        // A sunlit edge on the tip and a few needle strokes.
        context.fillStyle = PALETTE.pineLight;
        context.beginPath();
        context.moveTo(cx + asymX * 0.4 - 5 * size, resource.y - 52 * size * canopy);
        context.lineTo(cx + asymX * 0.4, resource.y - 72 * size * canopy);
        context.lineTo(cx + asymX * 0.4 + 5 * size, resource.y - 52 * size * canopy);
        context.closePath();
        context.fill();
        context.strokeStyle = 'rgba(0, 0, 0, 0.25)';
        context.lineWidth = 1.5;
        for (let branch = 0; branch < 3; branch += 1) {
          const by = resource.y - (30 + branch * 14) * size * canopy;
          context.beginPath();
          context.moveTo(cx - 14 * size * canopy, by);
          context.lineTo(cx + 14 * size * canopy, by);
          context.stroke();
        }
      } else {
        // Oak: a broad, scalloped canopy — a cluster of overlapping blobs in three greens,
        // offset differently per tree so no two match, with acorns and a sunlit crown.
        const blobs = [
          [0, -26, 24, PALETTE.oakDark], [-20, -14, 18, leaf], [20, -14, 18, leaf],
          [-10, -36, 18, leaf], [12, -34, 16, leaf], [0, -18, 20, PALETTE.oakLeaf],
          [-24, -26, 12, PALETTE.oakLeaf], [24, -28, 12, PALETTE.oakLight],
          [-8, -44, 10, PALETTE.oakLight], [6, -42, 8, PALETTE.treeLeafLight],
        ];
        for (const [dx, dy, radius, color] of blobs) {
          circle(cx + (dx + asymX * 0.5) * size * canopy, resource.y + (dy + asymY * 0.4) * size, Math.max(4, radius * size * canopy), color);
        }
        // Acorns hanging under the canopy.
        context.fillStyle = '#8a6a3e';
        circle(cx - 12 * size, resource.y - 6 * size, 2.5 * size, '#8a6a3e');
        circle(cx + 14 * size, resource.y - 4 * size, 2.5 * size, '#8a6a3e');
        circle(cx + 2 * size, resource.y - 2 * size, 2.5 * size, '#8a6a3e');
      }
      // Axe marks on the trunk once it has been worked.
      if (resource.hits < resource.maxHits) {
        context.strokeStyle = '#f5e6c8';
        context.lineWidth = 2;
        context.beginPath();
        context.moveTo(resource.x - 5 * size, resource.y + 2 * size);
        context.lineTo(resource.x + 5 * size, resource.y + 8 * size);
        context.moveTo(resource.x + 5 * size, resource.y + 2 * size);
        context.lineTo(resource.x - 5 * size, resource.y + 8 * size);
        context.stroke();
      }
    } else if (resource.kind === KIND_ROCK) {
      shadow(resource.x, resource.y + 13 * size, 25 * size, 7 * size);
      // A faceted boulder: light top facet, mid face, dark side — stone, not a grey triangle.
      const x = resource.x;
      const y = resource.y;
      context.fillStyle = PALETTE.rockDark;
      context.beginPath();
      context.moveTo(x - 25 * size, y + 13 * size);
      context.lineTo(x - 15 * size, y - 19 * size);
      context.lineTo(x + 3 * size, y - 25 * size);
      context.lineTo(x + 19 * size, y - 13 * size);
      context.lineTo(x + 25 * size, y + 13 * size);
      context.closePath();
      context.fill();
      context.fillStyle = PALETTE.rockLight;
      context.beginPath();
      context.moveTo(x - 15 * size, y - 19 * size);
      context.lineTo(x + 3 * size, y - 25 * size);
      context.lineTo(x + 11 * size, y - 8 * size);
      context.lineTo(x - 6 * size, y - 5 * size);
      context.closePath();
      context.fill();
      context.fillStyle = PALETTE.rock;
      context.beginPath();
      context.moveTo(x - 6 * size, y - 5 * size);
      context.lineTo(x + 11 * size, y - 8 * size);
      context.lineTo(x + 19 * size, y - 13 * size);
      context.lineTo(x + 25 * size, y + 13 * size);
      context.lineTo(x - 25 * size, y + 13 * size);
      context.closePath();
      context.fill();
      // A crack and a sunlit top edge.
      context.strokeStyle = 'rgba(0, 0, 0, 0.3)';
      context.lineWidth = 1.5;
      context.beginPath();
      context.moveTo(x + 2 * size, y - 6 * size);
      context.lineTo(x - 2 * size, y + 6 * size);
      context.stroke();
      context.strokeStyle = 'rgba(255, 255, 255, 0.4)';
      context.beginPath();
      context.moveTo(x - 15 * size, y - 19 * size);
      context.lineTo(x + 3 * size, y - 25 * size);
      context.stroke();
      circle(x - 28 * size, y + 12 * size, 4 * size, PALETTE.rock);
      circle(x + 28 * size, y + 12 * size, 3 * size, PALETTE.rockDark);
    } else {
      shadow(resource.x, resource.y + 13 * size, 23 * size, 6 * size);
      // A berry bush: three leaf clusters in varied greens, berries with glints, fallen berries.
      circle(resource.x - 12 * size, resource.y - 8 * size, 14 * size, PALETTE.berryLeaf);
      circle(resource.x + 11 * size, resource.y - 6 * size, 13 * size, PALETTE.berryBush);
      circle(resource.x, resource.y - 18 * size, 15 * size, PALETTE.berryLeaf);
      circle(resource.x - 6 * size, resource.y - 24 * size, 6 * size, PALETTE.treeLeafLight);
      const berries = [[-11, -14], [8, -20], [12, -4], [-2, -26], [3, -8], [-15, -4]];
      for (const [dx, dy] of berries) {
        circle(resource.x + dx * size, resource.y + dy * size, 4.5 * size, PALETTE.berry);
        circle(resource.x + dx * size - 1.5, resource.y + dy * size - 1.5, 1.6 * size, '#ff8a8a');
      }
      circle(resource.x - 20 * size, resource.y + 14 * size, 3 * size, PALETTE.berry);
      circle(resource.x + 19 * size, resource.y + 15 * size, 3 * size, PALETTE.berry);
    }
  }

  function drawWall(wall) {
    shadow(wall.x + wall.width / 2, wall.y + wall.height + 4, wall.width / 2, 5);
    context.fillStyle = PALETTE.wallDark;
    rr(wall.x - 2, wall.y - 2, wall.width + 4, wall.height + 6, 4);
    context.fill();
    context.fillStyle = PALETTE.wall;
    rr(wall.x, wall.y, wall.width, wall.height, 3);
    context.fill();
    context.fillStyle = 'rgba(255, 255, 255, 0.22)';
    context.fillRect(wall.x, wall.y, wall.width, 4);
    context.strokeStyle = PALETTE.wallDark;
    context.lineWidth = 2;
    for (let x = wall.x + 13; x < wall.x + wall.width; x += 13) {
      context.beginPath();
      context.moveTo(x, wall.y);
      context.lineTo(x, wall.y + wall.height);
      context.stroke();
    }
    context.strokeStyle = 'rgba(0, 0, 0, 0.18)';
    context.beginPath();
    context.moveTo(wall.x + 6, wall.y + 7);
    context.lineTo(wall.x + wall.width - 6, wall.y + 7);
    context.stroke();
  }

  /** The campfire's solid parts (stones, logs, ash) — drawn with the world, before the night wash. */
  function drawCampfireBase(fire) {
    shadow(fire.x, fire.y + 13, 38, 10);
    ellipse(fire.x, fire.y + 6, 34, 12, 'rgba(0, 0, 0, 0.3)');
    context.fillStyle = PALETTE.rockDark;
    for (let index = 0; index < 8; index += 1) {
      const angle = (index / 8) * Math.PI * 2;
      const sx = fire.x + Math.cos(angle) * 30;
      const sy = fire.y + Math.sin(angle) * 17;
      circle(sx, sy, 7.5, PALETTE.rock);
      circle(sx - 2, sy - 2, 2.5, PALETTE.rockLight);
    }
    context.strokeStyle = '#5a3d22';
    context.lineWidth = 7;
    context.lineCap = 'round';
    context.beginPath();
    context.moveTo(fire.x - 17, fire.y - 5);
    context.lineTo(fire.x + 17, fire.y + 5);
    context.moveTo(fire.x + 17, fire.y - 5);
    context.lineTo(fire.x - 17, fire.y + 5);
    context.stroke();
    circle(fire.x - 17, fire.y - 5, 3.5, '#c9a06a');
    circle(fire.x + 17, fire.y + 5, 3.5, '#c9a06a');
  }

  /** The campfire's flame and embers — drawn after the night wash, so the fire stays bright. */
  function drawCampfireFlame(fire, time) {
    drawFlame(fire.x, fire.y - 4, 2.0, time, fire.x);
    for (let index = 0; index < 10; index += 1) {
      const cycle = (time * 0.5 + hash(index + 7000 + Math.round(fire.x))) % 1;
      const ex = fire.x + (hash(index + 7100) - 0.5) * 26;
      const ey = fire.y - 18 - cycle * 46;
      context.globalAlpha = 0.9 * (1 - cycle);
      circle(ex, ey, 2.2, cycle < 0.5 ? '#ffb43c' : '#ff7b24');
    }
    context.globalAlpha = 1;
  }

  function drawWolf(wolf, state) {
    const dark = darkness(state);
    // At night the wolf is a dark silhouette, not a mid-grey blob: the moonlight rim
    // and the red eye carry the read, so the body goes darker than by day.
    const body = dark >= 0.45 ? '#4a4f5c' : PALETTE.wolf;
    const angle = Math.atan2(state.player.y - wolf.y, state.player.x - wolf.x);
    const legSwing = Math.sin(wolf.howl * 6) * 5;
    // At dusk, a wolf far from the survivor stops to howl: head thrown back, mouth open.
    const toPlayer = Math.hypot(state.player.x - wolf.x, state.player.y - wolf.y);
    const howling = dark > 0.03 && dark < 0.5 && toPlayer > 220 && Math.sin(wolf.howl * 1.3) > 0.55;
    shadow(wolf.x, wolf.y + 16, 36, 8);
    context.save();
    context.translate(wolf.x, wolf.y);
    context.rotate(angle);
    // At night the wolf draws 1.3x bigger: the threat must read at a glance in the dark.
    if (dark >= 0.45) context.scale(1.3, 1.3);
    // A lunging wolf stretches out: longer body, lower head, motion lines behind it.
    if (wolf.lunge > 0) context.scale(1 + wolf.lunge * 0.45, 1 - wolf.lunge * 0.12);
    // Legs in running pose, two pairs alternating.
    context.strokeStyle = PALETTE.wolfDark;
    context.lineWidth = 6;
    context.lineCap = 'round';
    const legs = [[-22, legSwing], [-9, -legSwing], [9, -legSwing], [22, legSwing]];
    for (const [dx, dy] of legs) {
      context.beginPath();
      context.moveTo(dx, 8);
      context.lineTo(dx + dy * 0.6, 20);
      context.stroke();
      circle(dx + dy * 0.6, 20, 3, '#3a3d44');
    }
    // Tail, bushy and wagging.
    const wag = Math.sin(wolf.howl * 3) * 5;
    context.strokeStyle = body;
    context.lineWidth = 9;
    context.beginPath();
    context.moveTo(-30, -4);
    context.quadraticCurveTo(-42, -12 + wag, -50, -20 + wag);
    context.stroke();
    context.strokeStyle = PALETTE.wolfDark;
    context.lineWidth = 4;
    context.beginPath();
    context.moveTo(-30, -4);
    context.quadraticCurveTo(-42, -12 + wag, -50, -20 + wag);
    context.stroke();
    // Body: haunch, long back, chest, with a darker ridge and a pale belly.
    context.fillStyle = body;
    context.beginPath();
    context.ellipse(0, 0, 36, 17, 0, 0, Math.PI * 2);
    context.fill();
    circle(-20, -3, 14, body);
    circle(16, -1, 13, body);
    ellipse(0, 7, 24, 7, 'rgba(255, 255, 255, 0.16)');
    context.fillStyle = PALETTE.wolfBack;
    context.beginPath();
    context.ellipse(-2, -9, 28, 8, 0, Math.PI, Math.PI * 2);
    context.fill();
    if (wolf.lunge > 0) {
      // Motion lines trailing the lunge, fading with the lunge itself.
      context.strokeStyle = `rgba(255, 255, 255, ${0.35 * wolf.lunge})`;
      context.lineWidth = 2;
      for (let line = 0; line < 3; line += 1) {
        const ly = -12 + line * 10;
        context.beginPath();
        context.moveTo(-38, ly);
        context.lineTo(-58 - wolf.lunge * 20, ly);
        context.stroke();
      }
    }
    if (howling) {
      // Howl pose: head raised, snout to the sky, mouth open, sound ripples above.
      circle(30, -16, 12, body);
      context.fillStyle = body;
      context.beginPath();
      context.ellipse(34, -30, 6, 11, -0.3, 0, Math.PI * 2);
      context.fill();
      circle(36, -40, 2.6, '#2c2f36');
      context.fillStyle = '#3a1214';
      context.beginPath();
      context.ellipse(30, -34, 3.5, 5, -0.3, 0, Math.PI * 2);
      context.fill();
      context.beginPath();
      context.moveTo(22, -26);
      context.lineTo(26, -38);
      context.lineTo(31, -27);
      context.moveTo(32, -28);
      context.lineTo(37, -39);
      context.lineTo(41, -27);
      context.fill();
      circle(33, -20, 3, PALETTE.wolfEye);
      context.strokeStyle = 'rgba(255, 255, 255, 0.55)';
      context.lineWidth = 2;
      for (let ripple = 0; ripple < 2; ripple += 1) {
        context.beginPath();
        context.arc(38, -46, 8 + ripple * 7, -Math.PI * 0.9, -Math.PI * 0.1);
        context.stroke();
      }
    } else {
      // Head: skull, tapered snout, nose, ears, one glowing eye in profile.
      circle(34, -3, 13, body);
      context.fillStyle = body;
      context.beginPath();
      context.ellipse(45, 1, 10, 6, 0, 0, Math.PI * 2);
      context.fill();
      circle(53, 0, 2.6, '#2c2f36');
      context.beginPath();
      context.moveTo(26, -12);
      context.lineTo(30, -25);
      context.lineTo(36, -13);
      context.moveTo(36, -14);
      context.lineTo(41, -26);
      context.lineTo(45, -12);
      context.fill();
      context.fillStyle = PALETTE.wolfDark;
      context.beginPath();
      context.moveTo(30, -14);
      context.lineTo(31, -21);
      context.lineTo(34, -14);
      context.closePath();
      context.fill();
      // Glowing red eye with a halo: the threat reads even in the dark.
      circle(38, -7, 5.5, 'rgba(255, 77, 77, 0.35)');
      circle(38, -7, 3, PALETTE.wolfEye);
      circle(38, -7, 1.2, '#ffffff');
    }
    // Hit flash: a white blink on the body the moment the axe lands.
    if (wolf.flash > 0) {
      context.globalAlpha = Math.min(1, wolf.flash * 2.4);
      context.fillStyle = '#ffffff';
      context.beginPath();
      context.ellipse(0, 0, 36, 17, 0, 0, Math.PI * 2);
      context.fill();
      context.globalAlpha = 1;
    }
    context.restore();
    // At night the eyes glow beyond the body: a red pool of light around each eye.
    // The eye sits 1.3x out in the night-scale body, so the glow is placed there too.
    if (dark >= 0.45) {
      const eyeLocalX = 38 * 1.3;
      const eyeLocalY = -7 * 1.3;
      const eyeX = wolf.x + Math.cos(angle) * eyeLocalX - Math.sin(angle) * eyeLocalY;
      const eyeY = wolf.y + Math.sin(angle) * eyeLocalX + Math.cos(angle) * eyeLocalY;
      blob(eyeX, eyeY, 24, 'rgba(255, 60, 60, 0.75)', 0.8);
      circle(eyeX, eyeY, 2.5, '#ff6b6b');
      // A cool moonlight rim on the wolf's back so its silhouette reads in the dark —
      // thick and bright now, sized to the night-scale body.
      context.strokeStyle = 'rgba(200, 212, 255, 0.8)';
      context.lineWidth = 5;
      context.beginPath();
      context.arc(wolf.x, wolf.y, 50, -Math.PI * 0.85, -Math.PI * 0.15);
      context.stroke();
    }
    if (wolf.health < 24) {
      // The health bar sits above the night-scale head, not the day-scale one.
      const barY = wolf.y - (dark >= 0.45 ? 56 : 44);
      context.fillStyle = PALETTE.barBack;
      rr(wolf.x - 26, barY, 52, 8, 4);
      context.fill();
      context.fillStyle = PALETTE.healthBar;
      rr(wolf.x - 26, barY, 52 * (wolf.health / 24), 8, 4);
      context.fill();
    }
  }

  function drawPlayer(state) {
    const player = state.player;
    // Blink while invulnerable after a bite.
    if (player.invulnerable > 0 && Math.floor(player.invulnerable * 10) % 2 === 0) return;
    const moving = player.moving;
    const bob = moving ? Math.abs(Math.sin(state.elapsed * 12)) * 2.5 : Math.sin(state.elapsed * 2) * 1;
    const stepPhase = Math.sin(state.elapsed * 12);
    const fx = Math.cos(player.facing);
    const fy = Math.sin(player.facing);
    const px = player.x;
    const py = player.y - bob;
    shadow(player.x, player.y + 26, 26, 7);
    // Boots and legs, alternating with the walk cycle — a wider step reads at a glance.
    const step = moving ? stepPhase * 5 : 0;
    context.fillStyle = PALETTE.playerBoots;
    ellipse(px - 8 + step, player.y + 23, 6.5, 4.5, PALETTE.playerBoots);
    ellipse(px + 8 - step, player.y + 23, 6.5, 4.5, PALETTE.playerBoots);
    context.strokeStyle = '#5a3d22';
    context.lineWidth = 7;
    context.lineCap = 'round';
    context.beginPath();
    context.moveTo(px - 8 + step, py + 12);
    context.lineTo(px - 8 + step, player.y + 21);
    context.moveTo(px + 8 - step, py + 12);
    context.lineTo(px + 8 - step, player.y + 21);
    context.stroke();
    // Backpack on the side away from where the survivor faces, with a bedroll on top.
    const bx = px - fx * 19;
    const by = py - fy * 8 - 8;
    context.fillStyle = '#7a5a34';
    rr(bx - 10, by - 12, 20, 24, 7);
    context.fill();
    context.fillStyle = '#a9804e';
    context.fillRect(bx - 10, by - 4, 20, 4);
    ellipse(bx, by - 13, 10, 5, '#8a6a3e');
    context.fillStyle = '#c9a06a';
    ellipse(bx, by - 13, 10, 2.5, '#c9a06a');
    // Axe held at the facing side, visible at rest: handle along the body, steel head out.
    const swingProgress = player.swing > 0 ? 1 - player.swing / 0.28 : 0;
    const axeAngle = player.swing > 0 ? player.facing - 1.4 + swingProgress * 2.8 : player.facing + 0.55;
    const handX = px + fx * 21;
    const handY = py + fy * 10 + 2;
    const axeTipX = handX + Math.cos(axeAngle) * 32;
    const axeTipY = handY + Math.sin(axeAngle) * 32;
    // Arm from the shoulder to the hand.
    context.strokeStyle = PALETTE.playerCloakDark;
    context.lineWidth = 8;
    context.beginPath();
    context.moveTo(px + fx * 12, py - 6);
    context.lineTo(handX, handY);
    context.stroke();
    context.strokeStyle = '#8a6a3e';
    context.lineWidth = 5;
    context.beginPath();
    context.moveTo(handX, handY);
    context.lineTo(axeTipX, axeTipY);
    context.stroke();
    context.fillStyle = '#c8ccd2';
    context.beginPath();
    context.moveTo(axeTipX, axeTipY);
    context.lineTo(axeTipX + Math.cos(axeAngle + 1.2) * 14, axeTipY + Math.sin(axeAngle + 1.2) * 14);
    context.lineTo(axeTipX + Math.cos(axeAngle - 0.4) * 14, axeTipY + Math.sin(axeAngle - 0.4) * 14);
    context.closePath();
    context.fill();
    context.fillStyle = 'rgba(255, 255, 255, 0.5)';
    context.beginPath();
    context.moveTo(axeTipX, axeTipY);
    context.lineTo(axeTipX + Math.cos(axeAngle + 1.2) * 8, axeTipY + Math.sin(axeAngle + 1.2) * 8);
    context.lineTo(axeTipX + Math.cos(axeAngle - 0.4) * 8, axeTipY + Math.sin(axeAngle - 0.4) * 8);
    context.closePath();
    context.fill();
    // Swing arc with a motion trail: three fading arcs behind the bright leading edge,
    // so the attack reads in a still frame as well as in motion.
    if (player.swing > 0) {
      for (let trail = 2; trail >= 0; trail -= 1) {
        const trailAlpha = (0.9 - trail * 0.28) * (player.swing / 0.28);
        context.strokeStyle = `rgba(255, 210, 63, ${Math.max(0, trailAlpha)})`;
        context.lineWidth = 5 - trail;
        context.beginPath();
        context.arc(px, py, 58 - trail * 7, player.facing - 1.4 + swingProgress * 2.8 - 0.55 - trail * 0.22, player.facing - 1.4 + swingProgress * 2.8 + 0.35);
        context.stroke();
      }
      context.strokeStyle = 'rgba(255, 210, 63, 0.9)';
      context.lineWidth = 5;
      context.beginPath();
      context.arc(px, py, 58, player.facing - 1.1, player.facing + 1.1);
      context.stroke();
    }
    // Cloak: tapered, wider at the hem, with fold lines and a sunlit shoulder.
    // The hem sways with the walk cycle and breathes gently at rest.
    const cloakSway = moving ? stepPhase * 3 : Math.sin(state.elapsed * 2) * 1.5;
    context.fillStyle = PALETTE.playerCloak;
    context.beginPath();
    context.moveTo(px - 15, py - 16);
    context.quadraticCurveTo(px - 24, py + 2, px - 22 + cloakSway, py + 16);
    context.quadraticCurveTo(px + cloakSway * 0.5, py + 21, px + 22 + cloakSway, py + 16);
    context.quadraticCurveTo(px + 24, py + 2, px + 15, py - 16);
    context.quadraticCurveTo(px, py - 21, px - 15, py - 16);
    context.fill();
    context.fillStyle = PALETTE.playerCloakDark;
    context.beginPath();
    context.moveTo(px + 6, py - 18);
    context.quadraticCurveTo(px + 22, py + 2, px + 20, py + 16);
    context.quadraticCurveTo(px + 8, py + 19, px + 4, py + 16);
    context.quadraticCurveTo(px + 12, py + 0, px + 6, py - 18);
    context.fill();
    context.strokeStyle = 'rgba(0, 0, 0, 0.18)';
    context.lineWidth = 2;
    context.beginPath();
    context.moveTo(px - 8, py - 12);
    context.quadraticCurveTo(px - 11, py + 2, px - 9, py + 15);
    context.moveTo(px + 1, py - 12);
    context.quadraticCurveTo(px + 1, py + 2, px + 2, py + 16);
    context.stroke();
    context.fillStyle = 'rgba(255, 255, 255, 0.16)';
    context.beginPath();
    context.ellipse(px - 9, py - 11, 8, 10, 0, 0, Math.PI * 2);
    context.fill();
    // Belt and brass buckle.
    context.fillStyle = '#5a3d22';
    context.fillRect(px - 22, py + 1, 44, 6);
    circle(px, py + 4, 3.5, '#ffd23f');
    // Hood with a face in shadow: skin, eyes with a glint, turned toward the facing direction.
    const hx = px + fx * 4;
    const hy = py - 26;
    context.fillStyle = PALETTE.playerHood;
    context.beginPath();
    context.moveTo(hx - 15, hy - 2);
    context.quadraticCurveTo(hx - 17, hy - 20, hx, hy - 22);
    context.quadraticCurveTo(hx + 17, hy - 20, hx + 15, hy - 2);
    context.quadraticCurveTo(hx, hy + 6, hx - 15, hy - 2);
    context.fill();
    context.fillStyle = PALETTE.playerHood;
    context.beginPath();
    context.moveTo(hx - 14, hy - 6);
    context.lineTo(hx + fx * 2, hy - 40);
    context.lineTo(hx + 14, hy - 6);
    context.closePath();
    context.fill();
    context.fillStyle = '#8a5a20';
    context.beginPath();
    context.ellipse(hx + fx * 5, hy - 8, 10, 9, 0, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = PALETTE.playerSkin;
    context.beginPath();
    context.ellipse(hx + fx * 5, hy - 8, 8, 7.5, 0, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = '#2c2f36';
    circle(hx + fx * 6 - 3.5, hy - 9, 1.9, '#2c2f36');
    circle(hx + fx * 6 + 3.5, hy - 9, 1.9, '#2c2f36');
    context.fillStyle = '#ffffff';
    circle(hx + fx * 6 - 3, hy - 9.8, 0.7, '#ffffff');
    circle(hx + fx * 6 + 4, hy - 9.8, 0.7, '#ffffff');
    context.fillStyle = 'rgba(255, 255, 255, 0.35)';
    context.beginPath();
    context.ellipse(hx - 8, hy - 16, 5, 7, -0.4, 0, Math.PI * 2);
    context.fill();
    // A warm lantern glow dot at the belt, so the survivor reads at night too.
    circle(px + 14, py + 12, 4, '#ffd23f');
    circle(px + 14, py + 12, 7, 'rgba(255, 210, 63, 0.3)');
    // Hurt flash: a red ring and a white blink in the first moments after a bite.
    if (player.invulnerable > 0.55) {
      const hurtAlpha = Math.min(1, (player.invulnerable - 0.55) * 2.5);
      context.strokeStyle = `rgba(255, 60, 60, ${0.8 * hurtAlpha})`;
      context.lineWidth = 4;
      context.beginPath();
      context.arc(px, py - 6, 38, 0, Math.PI * 2);
      context.stroke();
      context.globalAlpha = 0.28 * hurtAlpha;
      context.fillStyle = '#ffffff';
      context.beginPath();
      context.ellipse(px, py, 24, 26, 0, 0, Math.PI * 2);
      context.fill();
      context.globalAlpha = 1;
    }
    // Gather progress ring around the resource being worked, clear of the floater above it.
    if (player.gatherTarget !== null) {
      const target = player.gatherTarget;
      const progress = player.gatherTime / PLAYER.gatherSeconds;
      context.strokeStyle = 'rgba(16, 20, 28, 0.6)';
      context.lineWidth = 7;
      context.beginPath();
      context.arc(target.x, target.y - 4, 30, 0, Math.PI * 2);
      context.stroke();
      context.strokeStyle = '#ffd23f';
      context.lineWidth = 5;
      context.beginPath();
      context.arc(target.x, target.y - 4, 30, -Math.PI / 2, -Math.PI / 2 + progress * Math.PI * 2);
      context.stroke();
    }
  }

  function drawParticles(state) {
    for (const particle of state.particles) {
      context.globalAlpha = Math.max(0, particle.life / particle.maxLife);
      circle(particle.x, particle.y, particle.size, particle.color);
    }
    context.globalAlpha = 1;
  }

  function drawNight(state) {
    const dark = darkness(state);
    if (dark <= 0) return;
    // Dusk: a warm orange band low in the frame while the light goes — the day's last colour.
    if (dark < 0.6) {
      const band = context.createLinearGradient(0, 0, 0, 260);
      band.addColorStop(0, `rgba(255, 140, 50, ${0.3 * (1 - dark / 0.6)})`);
      band.addColorStop(1, 'rgba(255, 140, 50, 0)');
      context.fillStyle = band;
      context.fillRect(0, 0, FIELD.width, 260);
    }
    // Twinkling stars first, kept clear of the moon, then the dark wash.
    if (dark > 0.3) {
      for (let index = 0; index < 110; index += 1) {
        const x = hash(index + 3000) * FIELD.width;
        const y = GROUND_TOP + hash(index + 3400) * (FIELD.height - GROUND_TOP);
        if (Math.hypot(x - MOON.x, y - MOON.y) < 100) continue;
        const size = 1 + hash(index + 3800) * 1.8;
        const twinkle = 0.45 + 0.55 * Math.abs(Math.sin(state.elapsed * 2 + index * 1.7));
        context.fillStyle = `rgba(244, 241, 222, ${0.9 * twinkle})`;
        context.fillRect(x, y, size, size);
      }
    }
    context.fillStyle = `rgba(7, 10, 34, ${dark})`;
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    // The moon, high top-right in clear sky, with a soft halo and craters.
    if (dark > 0.3) {
      const halo = context.createRadialGradient(MOON.x, MOON.y, 10, MOON.x, MOON.y, 80);
      halo.addColorStop(0, 'rgba(244, 241, 222, 0.35)');
      halo.addColorStop(1, 'rgba(244, 241, 222, 0)');
      context.fillStyle = halo;
      context.fillRect(MOON.x - 80, MOON.y - 80, 160, 160);
      circle(MOON.x, MOON.y, MOON.radius, PALETTE.moon);
      circle(MOON.x - 9, MOON.y - 7, 5, 'rgba(7, 10, 34, 0.28)');
      circle(MOON.x + 8, MOON.y + 8, 4, 'rgba(7, 10, 34, 0.28)');
      circle(MOON.x + 10, MOON.y - 10, 3, 'rgba(7, 10, 34, 0.22)');
    }
    // Warm light pooled around fires and the lantern — softer now, so it no longer washes the player out.
    // The fire's glow breathes with the flame, wider on the flicker's bright beats.
    context.globalCompositeOperation = 'lighter';
    for (const fire of state.campfires) {
      const glowRadius = 210 + Math.sin(state.elapsed * 7 + fire.x) * 18;
      const glow = context.createRadialGradient(fire.x, fire.y, 10, fire.x, fire.y, glowRadius);
      glow.addColorStop(0, 'rgba(255, 180, 60, 0.36)');
      glow.addColorStop(0.5, 'rgba(255, 123, 36, 0.15)');
      glow.addColorStop(1, 'rgba(255, 123, 36, 0)');
      context.fillStyle = glow;
      context.fillRect(fire.x - glowRadius, fire.y - glowRadius, glowRadius * 2, glowRadius * 2);
    }
    const lantern = context.createRadialGradient(state.player.x, state.player.y, 8, state.player.x, state.player.y, 100);
    lantern.addColorStop(0, 'rgba(255, 210, 63, 0.25)');
    lantern.addColorStop(1, 'rgba(255, 210, 63, 0)');
    context.fillStyle = lantern;
    context.fillRect(state.player.x - 100, state.player.y - 100, 200, 200);
    context.globalCompositeOperation = 'source-over';
    // Fire rim-light on the survivor: a warm arc on the side facing the nearest fire.
    // Thick and bright now, so the survivor separates from the fire's wash instead of
    // melting into it — plus a cool moonlight rim on the opposite side, toward the moon.
    if (state.campfires.length > 0) {
      let nearest = null;
      let nearestDistance = Infinity;
      for (const fire of state.campfires) {
        const d = Math.hypot(state.player.x - fire.x, state.player.y - fire.y);
        if (d < nearestDistance) { nearestDistance = d; nearest = fire; }
      }
      if (nearest !== null) {
        const rimAngle = Math.atan2(nearest.y - state.player.y, nearest.x - state.player.x);
        context.strokeStyle = 'rgba(255, 190, 80, 0.85)';
        context.lineWidth = 6;
        context.beginPath();
        context.arc(state.player.x, state.player.y - 6, 32, rimAngle - 0.7, rimAngle + 0.7);
        context.stroke();
        const moonAngle = Math.atan2(MOON.y - state.player.y, MOON.x - state.player.x);
        context.strokeStyle = 'rgba(200, 212, 255, 0.7)';
        context.lineWidth = 3;
        context.beginPath();
        context.arc(state.player.x, state.player.y - 6, 32, moonAngle - 0.6, moonAngle + 0.6);
        context.stroke();
      }
    }
    // Fireflies drift over the dark grass, pulsing green-gold — the night's small lights.
    if (dark > 0.3) {
      context.globalCompositeOperation = 'lighter';
      for (let index = 0; index < 26; index += 1) {
        const fx = hash(index + 6000) * FIELD.width + Math.sin(state.elapsed * 0.7 + index * 1.9) * 16;
        const fy = 150 + hash(index + 6100) * (FIELD.height - 180) + Math.cos(state.elapsed * 0.9 + index * 2.3) * 10;
        const pulse = 0.4 + 0.6 * Math.abs(Math.sin(state.elapsed * 2 + index * 2.3));
        context.globalAlpha = 0.85 * pulse;
        circle(fx, fy, 2.2, PALETTE.firefly);
        context.globalAlpha = 0.25 * pulse;
        circle(fx, fy, 6, PALETTE.firefly);
      }
      context.globalAlpha = 1;
      context.globalCompositeOperation = 'source-over';
      // Fog at the edges: slow, pale, low-contrast drifts that never cover the action.
      for (let index = 0; index < 5; index += 1) {
        const fogX = (index % 2 === 0 ? 120 : FIELD.width - 120) + Math.sin(state.elapsed * 0.06 + index * 2.4) * 40;
        const fogY = 200 + index * 110;
        blob(fogX, fogY, 150, '#b8c8e0', 0.07);
      }
    }
  }

  /** A soft dark edge so the field feels like a lit scene, not a flat rectangle. */
  function drawVignette() {
    const gradient = context.createRadialGradient(
      FIELD.width / 2, FIELD.height / 2, FIELD.height * 0.42,
      FIELD.width / 2, FIELD.height / 2, FIELD.height * 0.78,
    );
    gradient.addColorStop(0, 'rgba(0, 0, 0, 0)');
    gradient.addColorStop(1, 'rgba(0, 0, 0, 0.22)');
    context.fillStyle = gradient;
    context.fillRect(0, 0, FIELD.width, FIELD.height);
  }

  function drawHeart(x, y, size, color) {
    context.fillStyle = color;
    circle(x - size * 0.35, y - size * 0.15, size * 0.38, color);
    circle(x + size * 0.35, y - size * 0.15, size * 0.38, color);
    context.beginPath();
    context.moveTo(x - size * 0.7, y);
    context.lineTo(x + size * 0.7, y);
    context.lineTo(x, y + size * 0.75);
    context.closePath();
    context.fill();
  }

  function drawBar(x, y, width, value, max, color, label, icon, labelValue) {
    context.fillStyle = PALETTE.barBack;
    rr(x, y, width, BAR.height, 9);
    context.fill();
    context.fillStyle = color;
    if (value > 0) {
      rr(x, y, width * Math.max(0, Math.min(1, value / max)), BAR.height, 9);
      context.fill();
    }
    context.fillStyle = 'rgba(255, 255, 255, 0.28)';
    context.fillRect(x + 3, y + 2, Math.max(0, width * Math.max(0, Math.min(1, value / max)) - 6), 5);
    context.strokeStyle = 'rgba(242, 237, 224, 0.5)';
    context.lineWidth = 1;
    rr(x, y, width, BAR.height, 9);
    context.stroke();
    if (icon === 'heart') drawHeart(x - 16, y + BAR.height / 2, 11, color);
    else {
      circle(x - 16, y + BAR.height / 2 - 2, 7, '#3c7a3a');
      circle(x - 19, y + BAR.height / 2 - 4, 3, PALETTE.berry);
      circle(x - 13, y + BAR.height / 2 - 4, 3, PALETTE.berry);
    }
    text(`${label} ${Math.ceil(labelValue ?? value)}`, x + width + 8, y + 14, 14, PALETTE.hudText, 'left');
  }

  function drawHud(state, best) {
    // The HUD is a floating rounded panel with a drop shadow, not a flat bar.
    context.fillStyle = 'rgba(0, 0, 0, 0.35)';
    rr(4, 5, FIELD.width - 8, 84, 12);
    context.fill();
    context.fillStyle = PALETTE.hudPanel;
    rr(0, 0, FIELD.width, 84, 12);
    context.fill();
    context.fillStyle = 'rgba(255, 255, 255, 0.06)';
    context.fillRect(12, 2, FIELD.width - 24, 2);
    context.fillStyle = 'rgba(245, 166, 35, 0.9)';
    context.fillRect(0, 84, FIELD.width, 2);
    // Animated bars: the fill eases toward the real value; the number stays exact.
    shownHealth += (state.player.health - shownHealth) * 0.35;
    shownHunger += (state.player.hunger - shownHunger) * 0.35;
    if (Math.abs(state.player.health - shownHealth) < 0.6) shownHealth = state.player.health;
    if (Math.abs(state.player.hunger - shownHunger) < 0.6) shownHunger = state.player.hunger;
    // Wave and time: the wave number is the day — each night is one wave. A thin
    // progress bar under it shows where the day stands, gold by day, moon blue at night.
    const night = isNight(state);
    text(`WAVE ${state.day}`, 24, 38, 28, PALETTE.hudText, 'left', true);
    context.fillStyle = PALETTE.barBack;
    rr(24, 52, 150, 6, 3);
    context.fill();
    context.fillStyle = night ? '#7fb8d4' : PALETTE.scoreGold;
    if (state.timeOfDay > 0) {
      rr(24, 52, 150 * Math.max(0, Math.min(1, state.timeOfDay)), 6, 3);
      context.fill();
    }
    text(night ? 'Night — wolves hunt' : 'Daylight — gather!', 24, 74, 15, night ? '#ff9d9d' : PALETTE.hudMuted, 'left');
    // Health and hunger bars, with icons — the fill animates, the number is exact.
    drawBar(268, 18, BAR.width, shownHealth, PLAYER.maxHealth, PALETTE.healthBar, 'Health', 'heart', state.player.health);
    drawBar(268, 48, BAR.width, shownHunger, PLAYER.maxHunger, PALETTE.hungerBar, 'Hunger', 'berry', state.player.hunger);
    // Score, dead centre at the top in arcade gold, with the best below it.
    text('SCORE', 640, 26, 14, PALETTE.scoreGold, 'center', true);
    text(String(state.score), 640, 60, 34, PALETTE.scoreGold, 'center', true);
    text(`BEST ${best}`, 640, 78, 13, PALETTE.hudMuted, 'center');
    // Inventory slots: wood, stone, food — an icon, the name and the count.
    const slots = [
      { label: 'Wood', value: state.inventory.wood, icon: 'wood' },
      { label: 'Stone', value: state.inventory.stone, icon: 'stone' },
      { label: 'Food', value: state.inventory.food, icon: 'food' },
    ];
    let slotX = 912;
    for (const slot of slots) {
      context.fillStyle = 'rgba(0, 0, 0, 0.35)';
      rr(slotX + 2, 18, 84, 52, 8);
      context.fill();
      context.fillStyle = PALETTE.barBack;
      rr(slotX, 16, 84, 52, 8);
      context.fill();
      context.strokeStyle = 'rgba(242, 237, 224, 0.45)';
      context.lineWidth = 1;
      rr(slotX, 16, 84, 52, 8);
      context.stroke();
      if (slot.icon === 'wood') {
        context.fillStyle = '#8a6a3e';
        context.fillRect(slotX + 10, 30, 18, 9);
        circle(slotX + 28, 34.5, 4.5, '#c9a06a');
      } else if (slot.icon === 'stone') {
        context.fillStyle = PALETTE.rock;
        context.beginPath();
        context.moveTo(slotX + 10, 40);
        context.lineTo(slotX + 16, 28);
        context.lineTo(slotX + 26, 28);
        context.lineTo(slotX + 30, 40);
        context.closePath();
        context.fill();
      } else {
        circle(slotX + 18, 34, 8, '#3c7a3a');
        circle(slotX + 15, 31, 3, PALETTE.berry);
        circle(slotX + 21, 31, 3, PALETTE.berry);
      }
      text(slot.label, slotX + 36, 40, 14, PALETTE.hudMuted, 'left');
      text(String(slot.value), slotX + 42, 62, 22, PALETTE.hudText, 'center', true);
      slotX += 92;
    }
    // Lives, counted in the top-right corner: three hearts, red while the life lasts,
    // dark once it is spent.
    text('LIVES', 1256, 26, 14, PALETTE.hudMuted, 'right', true);
    for (let index = 0; index < ARCADE.lives; index += 1) {
      const heartX = 1206 + index * 26;
      drawHeart(heartX, 50, 11, index < state.lives ? PALETTE.livesRed : PALETTE.livesEmpty);
    }
    // Survival tally and build costs on one dark pill below the bar, so no world
    // art — cloud, tree or floater — can ever sit on top of the text again.
    const status = `Gathered ${state.gathered}   •   Built ${state.built}   •   Wolves driven off ${state.kills}   •   1 Campfire 3 wood + 2 stone   •   2 Wall 4 wood`;
    context.font = `16px ${FONT}`;
    const statusWidth = context.measureText(status).width;
    context.fillStyle = 'rgba(16, 20, 28, 0.85)';
    rr(16, 92, statusWidth + 28, 26, 13);
    context.fill();
    context.strokeStyle = 'rgba(245, 166, 35, 0.35)';
    context.lineWidth = 1;
    rr(16, 92, statusWidth + 28, 26, 13);
    context.stroke();
    text(status, 30, 110, 16, PALETTE.hudText, 'left');
    // Controls on a pill too, centred at the bottom of the screen.
    const controls = 'WASD / arrows move  •  click to walk  •  E gather  •  F swing axe  •  1 campfire  •  2 wall  •  3 eat berries  •  P pause  •  M sound';
    context.font = `16px ${FONT}`;
    const controlsWidth = context.measureText(controls).width;
    context.fillStyle = 'rgba(16, 20, 28, 0.7)';
    rr((FIELD.width - controlsWidth - 28) / 2, FIELD.height - 36, controlsWidth + 28, 26, 13);
    context.fill();
    text(controls, FIELD.width / 2, FIELD.height - 17, 16, PALETTE.hudText, 'center');
  }

  function drawFloaters(state) {
    for (const floater of state.floaters) {
      // Fully opaque until the last third of a second, then a quick clean fade — no ghosts.
      // Clamped below the HUD and inside the field, so a pill can never cover bar text.
      // Toasts (long-life build messages) render a touch larger; damage numbers are red.
      const isToast = (floater.maxLife ?? 1.4) > 2;
      const fontSize = isToast ? 20 : 18;
      const color = floater.color ?? '#ffd23f';
      const isDamage = color === '#ff7a7a' || color === '#ff8a8a';
      context.font = `700 ${fontSize}px ${FONT}`;
      const width = context.measureText(floater.text).width;
      const fx = Math.min(Math.max(floater.x, width / 2 + 16), FIELD.width - width / 2 - 16);
      const fy = Math.max(floater.y, 134);
      context.globalAlpha = floater.life <= 0.35 ? Math.max(0, floater.life / 0.35) : 1;
      context.fillStyle = 'rgba(16, 20, 28, 0.9)';
      rr(fx - width / 2 - 10, fy - 22, width + 20, 28, 14);
      context.fill();
      context.strokeStyle = isDamage ? 'rgba(255, 110, 110, 0.8)' : 'rgba(255, 210, 63, 0.7)';
      context.lineWidth = 1;
      rr(fx - width / 2 - 10, fy - 22, width + 20, 28, 14);
      context.stroke();
      text(floater.text, fx, fy, fontSize, color, 'center', true);
      context.globalAlpha = 1;
    }
  }

  /** A centred moment banner ("Day 2", "Night falls — wolves hunt") with a drop shadow. */
  function drawBanner(banner, alpha) {
    context.save();
    context.globalAlpha = alpha;
    context.font = `700 30px ${FONT}`;
    const width = context.measureText(banner).width;
    const x = (FIELD.width - width - 56) / 2;
    context.fillStyle = 'rgba(0, 0, 0, 0.4)';
    rr(x + 4, 148, width + 56, 52, 14);
    context.fill();
    context.fillStyle = 'rgba(16, 20, 28, 0.92)';
    rr(x, 144, width + 56, 52, 14);
    context.fill();
    context.strokeStyle = 'rgba(245, 166, 35, 0.8)';
    context.lineWidth = 2;
    rr(x, 144, width + 56, 52, 14);
    context.stroke();
    text(banner, FIELD.width / 2, 179, 30, '#ffd23f', 'center', true);
    context.restore();
  }

  function drawPanel(title, lines, prompt, titleColor, titleSize) {
    const height = PANEL.top + lines.length * PANEL.line + PANEL.bottom;
    const x = (FIELD.width - PANEL.width) / 2;
    const y = (FIELD.height - height) / 2;
    context.fillStyle = 'rgba(10, 10, 10, 0.35)';
    rr(x + 6, y + 8, PANEL.width, height, 16);
    context.fill();
    context.fillStyle = 'rgba(16, 20, 28, 0.92)';
    rr(x, y, PANEL.width, height, 16);
    context.fill();
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 3;
    rr(x, y, PANEL.width, height, 16);
    context.stroke();
    text(title, FIELD.width / 2, y + 84, titleSize ?? 52, titleColor || PALETTE.hudText, 'center', true);
    for (let index = 0; index < lines.length; index += 1) {
      const line = lines[index];
      const isSubtitle = index === 0 && line.startsWith('Gather by day');
      const isFinalScore = line.startsWith('FINAL SCORE');
      // The final score is the hero number on the game-over panel: bigger than the
      // panel title itself, so it is the biggest text on screen.
      const size = isFinalScore ? 46 : isSubtitle ? 22 : 21;
      text(line, FIELD.width / 2, y + PANEL.top + index * PANEL.line, size, (isSubtitle || isFinalScore) ? '#ffd23f' : PALETTE.hudMuted, 'center', isSubtitle || isFinalScore);
    }
    text(prompt, FIELD.width / 2, y + height - 38, 22, '#ffd23f', 'center', true);
  }

  const TITLE_LINES = [
    'Gather by day. Survive the night.',
    '3 lives — each night is a wave. Clear it to score.',
    'Gather wood, stone and berries. Build a campfire before dark.',
    'Wolves fear its light. Swing your axe, eat berries, survive.',
    '',
  ];
  const PAUSED_LINES = ['The wolves will wait for you.'];
  const OVER_LINES = ['', '', '', ''];

  /** Paint one frame: the field, then the HUD or a panel for the screen the game is on. */
  function draw(state, screen, best) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    // The world pass shakes subtly when the survivor is bitten; the HUD stays steady.
    // The camera eases a little toward the survivor as they move (see the top of the file).
    const shakeX = state.shake > 0 ? Math.sin(state.elapsed * 97) * state.shake : 0;
    const shakeY = state.shake > 0 ? Math.cos(state.elapsed * 83) * state.shake : 0;
    const targetCamX = Math.max(-48, Math.min(48, (state.player.x - FIELD.width / 2) * 0.18));
    const targetCamY = Math.max(-48, Math.min(48, (state.player.y - FIELD.height / 2) * 0.18));
    camX += (targetCamX - camX) * 0.08;
    camY += (targetCamY - camY) * 0.08;
    context.setTransform(view.scale, 0, 0, view.scale, view.x + (shakeX - camX) * view.scale, view.y + (shakeY - camY) * view.scale);
    drawGround(state);
    // Depth sort: everything standing on the ground is drawn by its feet, nearer last.
    const drawables = [];
    for (const wall of state.walls) drawables.push({ y: wall.y + wall.height, fn: () => drawWall(wall) });
    for (const resource of state.resources) drawables.push({ y: resource.y + 14, fn: () => drawResource(resource, state) });
    for (const fire of state.campfires) drawables.push({ y: fire.y + 12, fn: () => drawCampfireBase(fire) });
    for (const wolf of state.wolves) drawables.push({ y: wolf.y + 18, fn: () => drawWolf(wolf, state) });
    drawables.push({ y: state.player.y + 26, fn: () => drawPlayer(state) });
    drawables.sort((a, b) => a.y - b.y);
    for (const item of drawables) item.fn();
    drawParticles(state);
    drawNight(state);
    // Flames after the night wash, so the fire stays bright in the dark.
    for (const fire of state.campfires) drawCampfireFlame(fire, state.elapsed);
    // Floaters only over live play: on title / pause / game-over the panel covers the
    // field, and a half-hidden pill would read as a glitch.
    if (screen === SCREEN_PLAY) drawFloaters(state);
    drawVignette();
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    if (screen === SCREEN_TITLE) {
      TITLE_LINES[4] = `Best score ${best}`;
      // A flame above the title, so the panel reads as a campfire game at a glance.
      const panelHeight = PANEL.top + TITLE_LINES.length * PANEL.line + PANEL.bottom;
      const panelY = (FIELD.height - panelHeight) / 2;
      drawPanel('Embervale Arcade', TITLE_LINES, 'Press Space or click to start');
      drawFlame(FIELD.width / 2 - 288, panelY + 62, 0.9, state.elapsed, 3);
      return;
    }
    // Static screens show exact bars: the ease is a live-play animation, not a still-frame lie.
    if (screen !== SCREEN_PLAY) {
      shownHealth = state.player.health;
      shownHunger = state.player.hunger;
    }
    drawHud(state, best);
    if (screen === SCREEN_PAUSED) drawPanel('Paused', PAUSED_LINES, 'Press P to resume');
    else if (screen === SCREEN_OVER) {
      OVER_LINES[0] = `FINAL SCORE ${state.score}`;
      OVER_LINES[1] = `You cleared ${state.day - 1} wave${state.day - 1 === 1 ? '' : 's'}  •  Gathered ${state.gathered}  •  Built ${state.built}  •  Wolves driven off ${state.kills}`;
      OVER_LINES[2] = `Best score ${best}`;
      OVER_LINES[3] = '';
      drawPanel('GAME OVER', OVER_LINES, 'Press Space or click to try again', '#ff9d9d', 40);
    } else if (screen === SCREEN_PLAY) {
      // Wave / dusk banners, live play only: a new wave, and the moment night falls.
      // A lost life outranks both: the player must see why the wave restarted.
      const dark = darkness(state);
      if (state.lifeBannerUntil > state.elapsed) {
        drawBanner(`LIFE LOST — ${state.lives} ${state.lives === 1 ? 'LIFE' : 'LIVES'} LEFT`, 1);
        prevDark = dark;
      } else {
        if (state.day !== prevDay) {
          prevDay = state.day;
          if (state.day > 1) {
            bannerText = `Wave ${state.day}`;
            bannerUntil = state.elapsed + 2.6;
          }
        }
        if (prevDark < 0.05 && dark >= 0.05) {
          bannerText = 'Night falls — wolves hunt';
          bannerUntil = state.elapsed + 2.6;
        }
        prevDark = dark;
        if (bannerText !== null && state.elapsed < bannerUntil) {
          const remaining = bannerUntil - state.elapsed;
          drawBanner(bannerText, remaining < 0.5 ? Math.max(0, remaining / 0.5) : 1);
        }
      }
    }
  }

  resize();
  window.addEventListener('resize', resize);

  /** Map a pointer position on the page to a point on the playfield, or null outside it. */
  function toField(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const x = (clientX - rect.left) / rect.width * canvas.width;
    const y = (clientY - rect.top) / rect.height * canvas.height;
    // The inverse of the world transform, including the camera's follow offset.
    const fieldX = (x - view.x) / view.scale + camX;
    const fieldY = (y - view.y) / view.scale + camY;
    if (fieldX < 0 || fieldX > FIELD.width || fieldY < 0 || fieldY > FIELD.height) return null;
    return { x: fieldX, y: fieldY };
  }

  return { draw, toField };
}
