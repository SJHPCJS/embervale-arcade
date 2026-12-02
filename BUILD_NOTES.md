# Embervale Arcade — build notes

Entry for the make.fun bounty **"Make the best arcade game"**
(`best-arcade-game-20261201-2000`, $100 total, 50 places, 1st $20, 15th–50th $1),
**ends 2026-12-03 04:00 SGT (2026-12-02 20:00 UTC)**.
Entry fee verified free: `GET /api/competitions/best-arcade-game-20261201-2000/requirements`
returned `"entry_fee": null`, escrow funded, payout $100 USDC on Solana.

Port of **Embervale Survival** (the finished, user-approved survival entry that missed
its 2026-12-02 06:00 SGT deadline because it was never uploaded to GitHub). The survival
source in `~/workspace/makefun-survival/work/` was copied untouched and is kept as the
fallback; all arcade changes live only here, in `~/workspace/makefun-arcade/work/`.

## What changed vs the survival version

**Arcade rules — lives and waves** (`game/src/config.js`, `game/src/world.js`)
- `ARCADE.lives = 3`: losing all health costs one life and restarts the current wave at
  dawn — full health and hunger, player back at the centre, wolves cleared, 2.5 s
  invulnerability, inventory and score kept. Only when lives reach 0 is the run over
  (`loseLife()` in `world.js`, new `EVENT_LIFE = 128`).
- Each day is one **wave**: surviving the night clears the wave (`+50` wave-clear bonus,
  floater `Wave N cleared! +50`). Wave number is the day count, shown in the HUD.
- Wolf count still scales with the wave (`min(1 + day, 5)`), so later waves are harder.

**HUD rework** (`game/src/render.js`) — the arcade brief requires score, lives, wave and a
game-over final score to be visible in the screenshots:
- **SCORE top-centre** in arcade gold (`#ffd23f`), with BEST below it.
- **WAVE N top-left** with a thin day-progress bar under it (gold by day, moon-blue at
  night) and the day/night status line. The old sun/moon dial is gone.
- **LIVES top-right corner**: three hearts, red while the life lasts, dark once spent.
- Health/hunger bars stay left-centre; inventory slots moved right (912–1164 px) and
  narrowed; build costs moved into the status pill below the bar.
- Title panel renamed **"Embervale Arcade"**, with a `3 lives — each night is a wave.
  Clear it to score.` line. Game-over panel retitled **"GAME OVER"** with `FINAL SCORE`
  as a highlighted gold line. New `LIFE LOST — N LIVES LEFT` banner (outranks the
  wave/dusk banners); wave banners now read `Wave N`.
- `drawHud(state, best)` now takes the best score; `drawPanel` highlights `FINAL SCORE`
  lines in gold at 30 px.

**Sound** (`game/src/sound.js`): new `life()` — three descending notes on losing a life.
`main.js` handles `EVENT_LIFE` (sound + live-region announcement) and rewords the start
and game-over announcements (`Final score …`).

**Staged screenshots** (`game/src/shots.js`): cover-first order kept
(`shots.json`: 1-play, 2-start, 3-night, 4-end).
- **Night** plays ~62 s into **wave 2** first, so the frame shows the escalation
  (WAVE 2, 3 wolves, night banner). Lives/health are restored for the frame — a state
  any run that cleared wave 1 cleanly reaches.
- **End** plays a real run (~65 s, into wave 2) so the final score is a real score and
  the panel can honestly say one wave was cleared, then a 1-life, 6-HP, 0-hunger,
  0-berry survivor is caught in the dark away from the fire. Starvation alone ends the
  run in ~2 s — the loop must always reach `EVENT_OVER`, never stage a game-over panel
  over a living player (the first end staging failed exactly that way: the survivor ate
  berries, survived the 25 s loop, and the panel was drawn over a healthy player in
  daylight; fixed by emptying the berry inventory and cutting health to 6).
- Pushed wolves in both staged shots now carry `lunge: 0` (renderer field, was unset).

**Names**: mechanical rename on the arcade copy only — `createArcadeWorld`,
`createArcadeRenderer`, `createArcadeInput`, `createArcadeSound`, `stageArcadeShot`,
best-score key `embervale-arcade.best`. No `Survival` / `embervale-survival` string
remains in `game/`. Title/aria-label updated in `game/index.html`.

**Unchanged**: day/night cycle, gathering (hold E), campfire/wall building (1/2), eating
(3), axe (F), controls (WASD/arrows, click-to-walk, P pause, M sound), round-3 polished
art and synthesized WebAudio SFX, zero dependencies, offline static files only.
Kit starter files (`main.ts`, `vendor/makefun-game.ts`, `serve.ts`, `LICENSE`) are
byte-identical to the survival kit's.

## Screenshots (all 1280×720, JPEG, ≤256 KiB)

| File | Size | What it shows |
| --- | --- | --- |
| `screenshots/1-play.jpg` | 117,428 B | Daytime play, WAVE 1, SCORE 91 top-centre, 3 red hearts top-right, player gathering a tree with `+1 Wood` floater, campfire + wall built, pond |
| `screenshots/2-start.jpg` | 95,766 B | Title panel "Embervale Arcade", 3-lives/wave rules, `Best score 0` |
| `screenshots/3-night.jpg` | 101,530 B | WAVE 2 night, SCORE 155, "Night falls — wolves hunt" banner, player swinging the axe at a lunging wolf beside the campfire, moon, fireflies |
| `screenshots/4-end.jpg` | 110,953 B | GAME OVER, FINAL SCORE 203 in gold, "You cleared 1 wave • Gathered 49 • Built 1 • Wolves driven off 2", Health 0 / Hunger 0, 0 lives (3 dark hearts), wolf in the dark top-right |

## Tests (2026-12-02, Node v24.22.1, headless Chromium shell)

- `node --check` on all 8 `game/src/*.js` — OK.
- Plain load + all 4 shots at 1280×720 — **0 console errors** on every load.
- `grep -r "https?://" game/` — no external URLs.
- `MAKEFUN_OUTPUT_DIR=out node main.ts` — exit 0, `out/dossier.json` 671K (< 1.5 MiB cap).
- Kit `makefun check --kit <arcade kit> --repo . --worktree` — **4 passed, 1 failed,
  15 skipped, 5 at submission** (same shape as the survival entry):
  - pass: `competition_open` (open until 2026-12-02 20:00 UTC), `snapshot`
    (19 files, 611,248 bytes), `license_osi` (MIT), `entrypoint` (main.ts, node22).
  - FAIL (expected, until submit time): `transcripts_present` — no transcript bundle yet;
    bundle the agent sessions at submit time.
  - at submission (need the GitHub repo + submit step): `repo_public`, `repo_owner`,
    `repo_created_after_open` (repo must be created after 2026-12-01 20:00 UTC),
    `commit_in_repo`, `duplicate_snapshot`.
- Nothing registered, paid, submitted, or uploaded. No `~/.makefun` credentials created.

## Final optimization pass (2026-12-02, user-approved, "仔细优化一下，我要钱")

A careful, judge-facing pass on the already-good entry. All changes on this VM
only; mechanics and controls unchanged; `main.ts`, `vendor/makefun-game.ts`,
`LICENSE` untouched.

**Night shot — the wolf and the survivor now read** (`game/src/render.js`)
- Wolves draw 1.3x bigger at night, with a darker silhouette body (`#4a4f5c`),
  a thicker brighter moonlight rim (5 px, 0.8 alpha, radius 50) and a larger
  red eye-glow (radius 24) placed at the scaled eye position. Health bar offset
  adjusted for the bigger body.
- Fire glow centre alpha 0.5 → 0.36 so the survivor is no longer washed out;
  fire rim-light thickened (6 px, 0.85 alpha) and a cool moonlight rim added on
  the side away from the fire.
- Staging (`game/src/shots.js`): a second wolf closes in from the dark
  lower-left (205, 565), mid-lunge, so no corner of the frame is quiet.

**Day shot — threat always present** (`game/src/shots.js`)
- One wolf scouting the frame's right edge in daylight (1215, 380), mid-lunge
  toward the survivor; the survivor's axe is mid-swing (`swing = 0.14`), so the
  gold swing arc reads in the still frame. Campfire + wall still in shot.

**Game over — the score is the hero number** (`game/src/render.js`)
- `drawPanel` takes a title size; GAME OVER title is 40 px and the
  `FINAL SCORE` line is 46 px bold gold — the biggest text on screen.
  "You cleared 1 wave" is still stated on the line below.

**Arcade juice** (`game/src/world.js`)
- Combo tracking: wolves driven off within 3 s of the last one stack a combo;
  the popup reads `Wolf driven off! +20  •  COMBO x2` (text only, scoring
  unchanged). Damage numbers (`-12` / `-12 HP!`) and the wave-clear popup
  (`Wave N cleared! +50`) already existed and are unchanged.

**Source outline / repo** — names were already clear (`createArcadeWorld`,
`drawWolf`, `drawCampfire`, `stageArcadeShot`); added `README.md` at the
work/ root (what it is, how to play, controls, scoring/lives/waves, how to run).

## Screenshots (re-shot 2026-12-02, all 1280×720, JPEG, ≤256 KiB)

| File | Size | What it shows |
| --- | --- | --- |
| `screenshots/1-play.jpg` | 106,274 B | Daytime play, WAVE 1, SCORE 91 top-centre, 3 red hearts top-right, player centre-frame mid-swing at a tree with `+1 Wood`, wolf at the right edge, campfire + wall, pond |
| `screenshots/2-start.jpg` | 85,263 B | Title panel "Embervale Arcade", 3-lives/wave rules, `Best score 0` |
| `screenshots/3-night.jpg` | 92,568 B | WAVE 2 night, SCORE 155, "Night falls — wolves hunt" banner, big dark wolf with red eye and moonlight rim lunging beside the fire, player rim-lit and separated from the glow, second wolf lower-left, moon, fireflies |
| `screenshots/4-end.jpg` | 102,734 B | GAME OVER, FINAL SCORE 203 in gold (biggest text), "You cleared 1 wave • Gathered 49 • Built 1 • Wolves driven off 2", Health 0 / Hunger 0, 0 lives, wolf in the dark top-right |

Thumbnail check: all 4 shots downscaled to 320 px wide — WAVE, SCORE, lives
hearts and the final score all stay readable; no text overlaps, no ghost floaters.

## Tests (2026-12-02, Node v24.22.1, headless Chromium shell)

- `node --check` on all 8 `game/src/*.js` — OK.
- `grep -r "https?://" game/` — no external URLs.
- Plain load + all 4 shots at 1280×720 — **0 console errors** on every load.
- Node sim: combo verified (`Wolf driven off! +20  •  COMBO x2` on a second
  kill within 3 s); 150 s autopilot-style sim runs clean (day 3, score 112).
- `MAKEFUN_OUTPUT_DIR=out node main.ts` — exit 0, `out/dossier.json` 623K (< 1.5 MiB cap).
- Kit `makefun check --kit <arcade kit> --repo . --worktree` — **4 passed, 1 failed,
  15 skipped, 5 at submission** (same shape as before):
  - pass: `competition_open` (open until 2026-12-02 20:00 UTC), `snapshot`
    (21 files, 583,545 bytes), `license_osi` (MIT), `entrypoint` (main.ts, node22).
  - FAIL (expected, until submit time): `transcripts_present` — no transcript bundle yet;
    bundle the agent sessions at submit time.
  - at submission (need the GitHub repo + submit step): `repo_public`, `repo_owner`,
    `repo_created_after_open` (repo must be created after 2026-12-01 20:00 UTC),
    `commit_in_repo`, `duplicate_snapshot`.
- Nothing registered, paid, submitted, or uploaded. No `~/.makefun` credentials created.

## Submission (not done — needs Jiashuo)

1. Create a **new empty public GitHub repo** (e.g. `embervale-arcade`, no README/license
   init) — must be created after 2026-12-01 20:00 UTC.
2. Upload the contents of this directory (zip: `~/workspace/makefun-arcade/embervale-arcade.zip`)
   and commit.
3. Sign in to make.fun with GitHub and submit before **2026-12-03 04:00 SGT**; bundle the
   agent transcripts at that step; wallet only if it places.

## What still looks weak (honest)

- The end shot's final score (203) comes from a 65 s autopilot run, not a human run —
  the autopilot is competent but not flashy; a human player would score differently.
- Wolves are still flat-shaded profile sprites and oaks still circle-built canopies;
  no music bed, no minimap, fixed 1280×720 field, player ~90 px tall — the same gaps
  the survival round-3 notes listed. The night shot's wolf is partly behind the
  campfire glow and the player, so the "wolves hunt" moment reads a little crowded.
- The 3-lives restart keeps inventory and score, so a run can feel forgiving — dying
  costs time, not progress, which softens the arcade tension.
