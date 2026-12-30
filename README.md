# HOUSE OF STONES — Curling on the Long Ice

A complete original curling game for keyboard and mouse: **12 campaign
matches against 8 rival rinks, 3 modes, 7 ice conditions, 4 called shots
and 24 feats** — with real curling rules throughout: hammer and last-stone
advantage, the free guard zone, hog-line and back-line removals, blank
ends, steals and an extra end when a match is tied.

You are Frosthaven's skip. Slide the sheet from above, call draws, guards,
freezes and take-outs, and hold the brush down to sweep: brushing warms
the ice, straightens the curl and carries the stone farther — watch the
brush trail bend the line home.

## Modes

- **Campaign** — 12 matches over 8 named rival rinks (Pond Beginners to
  The Crown Rink), each with its own skip, skill, aggression and dialogue.
  Matches grow from 4 ends to a 10-end final on Crown Ice. Progress,
  feats and stats persist between visits.
- **Quick Match** — pick any rival, 2/4/6/8/10 ends and the ice.
- **Endless Ends** — end after end against ever-sharper skips on rotating
  ice. Lose three ends and the night is over.

## The curling

- 8 stones per team per end, alternating; the hammer team throws last.
- Stones slide, curl (most as they slow), collide with momentum, and come
  to rest where the physics says. The aim preview simulates the same
  physics the stone will slide on.
- Scoring: closest stone's team counts every stone nearer than the
  opponents' best. Blank ends keep the hammer; the team that did not
  score takes it. Tied after the scheduled ends: extra end.
- Free guard zone: the first five stones cannot be knocked out from in
  front of the house — break it and the guard is restored, your stone
  removed.
- 7 ice conditions change friction, curl and frost patches (Club, Heavy,
  Keen, Frosty Patches, Swingy, Glass, Crown).
- Rival skips read the house — shot stone, guards, hammer — call a shot,
  solve it against the real physics, and miss by an amount set by their
  skill. Their sweepers work, too.
- Synthesised WebAudio throughout: stone rumble, granite clack, brush
  swish, crowd swells, jingles. No audio files, no network requests.

## Controls

| Input | Action |
|---|---|
| ← → | Aim the line |
| ↑ ↓ / mouse wheel | Weight (delivery speed) |
| A / S / D | Curl left / straight / curl right |
| 1 2 3 4 | Called shots: draw, guard, freeze, take-out |
| SPACE or click THROW | Throw the stone |
| Hold SPACE / mouse | Sweep (straightens curl, adds carry) |
| Drag on the ice | Aim at the house |
| Click weight meter | Set weight |
| F | Fast-forward the slide |
| P / Esc | Pause |
| M | Mute |

## Run it

Static files, no build step, no network:

```sh
node serve.ts        # then open the printed localhost address
```

## Layout

- `game/index.html`, `game/style.css` — the page and stage.
- `game/src/data.js` — teams, campaign, ice, shots, feats, dialogue.
- `game/src/physics.js` — sheet geometry, sliding/curling/colliding stones.
- `game/src/rules.js` — scoring, hammer, free guards, hog line, extra end.
- `game/src/ai.js` — the rival skip: shot choice and physics solver.
- `game/src/render.js` — sheet, house, stones, sweepers, scoreboard, screens.
- `game/src/game.js` — match state machine, input, campaign, feats, stats.
- `game/src/audio.js` — synthesised sound.
- `game/src/main.js` — boot, input wiring, frame loop.
- `game/src/selftest.js` — 38 headless checks (`node game/src/selftest.js`),
  covering the advertised counts (12/8/3/7/4/24), draw weight, curl,
  sweeping, take-outs, scoring, hammer, free guards, hog line, extra end,
  AI solver accuracy and skill ordering.
- `main.ts`, `vendor/makefun-game.ts` — make.fun hand-in (kit library).
- `screenshots/` — four real renders; the first is the cover.
- `tools/shoot.mjs` — headless play-test and screenshot driver.

Original idea, art, names and sounds. MIT licensed (see `LICENSE`).
