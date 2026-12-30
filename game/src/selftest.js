// selftest.js — headless checks of the physics, rules, AI and content counts
// the game advertises. Run with `node game/src/selftest.js`, or open the game
// with ?selftest. Exits non-zero on the first failed batch.

import { CAMPAIGN, FEATS, ICE_CONDITIONS, MODES, RIVAL_TEAMS, SHOT_TYPES } from './data.js';
import { SHEET, makeRng, makeStone, simulateShot } from './physics.js';
import { freeGuardViolation, hogLineRemoval, matchOutcome, nextHammer, scoreEnd } from './rules.js';
import { chooseAiShot, solveShot } from './ai.js';

export function runSelftest() {
  let pass = 0, fail = 0;
  const failures = [];
  const check = (name, cond) => {
    if (cond) pass++;
    else { fail++; failures.push(name); }
  };
  const near = (a, b, tol) => Math.abs(a - b) <= tol;
  const club = ICE_CONDITIONS[0];

  // --- content counts the title and README claim
  check('12 campaign matches', CAMPAIGN.length === 12);
  check('8 rival teams', RIVAL_TEAMS.length === 8);
  check('campaign uses every rival', new Set(CAMPAIGN.map((c) => c.rival)).size === 8);
  check('3 modes', MODES.length === 3);
  check('7 ice conditions', ICE_CONDITIONS.length === 7);
  check('4 shot types', SHOT_TYPES.length === 4);
  check('24 feats', FEATS.length === 24);
  check('feat checks unique', new Set(FEATS.map((f) => f.check)).size === 24);
  check('campaign ends 4..10', CAMPAIGN.every((c) => c.ends >= 4 && c.ends <= 10));
  check('final match is 10 ends vs Crown',
    CAMPAIGN[11].ends === 10 && CAMPAIGN[11].rival === 'crown');

  // --- physics: draw weight, curl, sweeping, collisions
  const draw = simulateShot([], 0, { angle: 0, speed: 5.39, curl: 0 }, club, []);
  check('straight draw stops at the tee', near(draw.stone.x, SHEET.teeX, 0.35) && near(draw.stone.y, 0, 0.05));
  const curled = simulateShot([], 0, { angle: 0, speed: 5.39, curl: 1 }, club, []);
  check('curl bends the stone 0.5-1.4 m', curled.stone.y > 0.5 && curled.stone.y < 1.4);
  const curledLeft = simulateShot([], 0, { angle: 0, speed: 5.39, curl: -1 }, club, []);
  check('reverse curl bends the other way', curledLeft.stone.y < -0.5);
  const plain = simulateShot([], 0, { angle: 0, speed: 5.2, curl: 1 }, club, []);
  const swept = simulateShot([], 0, { angle: 0, speed: 5.2, curl: 1 }, club, [],
    { sweep: true, sweepFrom: 10, sweepTo: 99 });
  check('sweeping carries the stone farther', swept.stone.x > plain.stone.x + 0.8);
  check('sweeping straightens the curl', Math.abs(swept.stone.y) < Math.abs(plain.stone.y));
  const guard = simulateShot([], 0, { angle: 0, speed: 5.05, curl: 0 }, club, []);
  check('guard weight stops short of the house, past the hog',
    guard.stone.x > SHEET.hogFarX && guard.stone.x < SHEET.teeX - SHEET.houseR);
  const peel = simulateShot([], 0, { angle: 0, speed: 9.5, curl: 0 }, club, []);
  check('peel weight leaves through the back', peel.stone.out === true);
  // Head-on take-out: target stone must move, shooter deflects/stays.
  const target = makeStone(1, SHEET.teeX, 0);
  const hit = simulateShot([target], 0, { angle: 0, speed: 7.6, curl: 0 }, club, []);
  const targetAfter = hit.stones.find((s) => s.id === target.id);
  check('take-out removes the target from the house', targetAfter.out || Math.abs(targetAfter.x - SHEET.teeX) > 1.2);
  check('take-out touched the target', hit.touched.has(target.id));
  // Determinism: same shot, same resting place.
  const again = simulateShot([], 0, { angle: 0.01, speed: 5.6, curl: -1 }, ICE_CONDITIONS[6], []);
  const again2 = simulateShot([], 0, { angle: 0.01, speed: 5.6, curl: -1 }, ICE_CONDITIONS[6], []);
  check('simulation is deterministic', again.stone.x === again2.stone.x && again.stone.y === again2.stone.y);
  // Ice matters: glass runs farther than heavy.
  const onGlass = simulateShot([], 0, { angle: 0, speed: 5.39, curl: 0 }, ICE_CONDITIONS[5], []);
  const onHeavy = simulateShot([], 0, { angle: 0, speed: 5.39, curl: 0 }, ICE_CONDITIONS[1], []);
  check('glass ice runs farther than heavy ice', onGlass.stone.x > onHeavy.stone.x + 3);

  // --- rules: scoring, hammer, free guards, hog line, extra end
  const mk = (team, x, y) => { const s = makeStone(team, x, y); return s; };
  let r = scoreEnd([mk(0, 29.1, 0), mk(0, 29.5, 0.4), mk(1, 30.2, 0)]);
  check('closest team scores its nearer stones', r.team === 0 && r.points === 2);
  r = scoreEnd([mk(1, 29.05, 0), mk(0, 29.4, 0), mk(0, 29.6, 0)]);
  check('one shot stone beats two behind it', r.team === 1 && r.points === 1);
  r = scoreEnd([mk(0, 25, 0), mk(1, 26, 1)]);
  check('no stones in the house is a blank end', r.team === null && r.points === 0);
  r = scoreEnd([mk(0, 29 + SHEET.houseR + 0.1, 0)]);
  check('stone touching the 12-foot counts', r.team === 0 && r.points === 1);
  check('scoring team loses the hammer', nextHammer({ team: 0, points: 2 }, 0) === 1);
  check('blank end keeps the hammer', nextHammer({ team: null, points: 0 }, 1) === 1);
  const guardStone = mk(1, 25.5, 0);
  const afterOut = { ...guardStone, out: true };
  check('free guard removal is a violation early',
    freeGuardViolation([guardStone], [afterOut], 3, 0)?.id === guardStone.id);
  check('same removal is legal after five stones',
    freeGuardViolation([guardStone], [afterOut], 5, 0) === null);
  check('own guard removal is never a violation',
    freeGuardViolation([guardStone], [afterOut], 2, 1) === null);
  check('short stone without contact is hogged',
    hogLineRemoval(mk(0, 21, 0), false) === true);
  check('short stone that touched another stays',
    hogLineRemoval(mk(0, 21, 0), true) === false);
  check('tied match goes to an extra end', matchOutcome([5, 5], 10, 10) === 'extra');
  check('leader after scheduled ends wins', matchOutcome([7, 5], 10, 10) === 0);
  check('no outcome mid-match', matchOutcome([7, 5], 8, 10) === null);

  // --- AI: solver accuracy and skill ordering
  const solved = solveShot([], 1, SHEET.teeX, 0, 1, club, []);
  const landed = simulateShot([], 1, { ...solved, curl: 1 }, club, []);
  check('AI solver lands a draw on the tee',
    Math.hypot(landed.stone.x - SHEET.teeX, landed.stone.y) < 0.25);
  const errorOf = (teamDef) => {
    const rng = makeRng(4242);
    let total = 0;
    const trials = 24;
    for (let i = 0; i < trials; i++) {
      const { shot } = chooseAiShot({
        stones: [], team: 1, ice: club, patches: [], rng,
        shotIndex: 15, stonesLeft: 1, hammerTeam: 1, teamDef,
      });
      const sim = simulateShot([], 1, shot, club, []);
      total += Math.hypot(sim.stone.x - SHEET.teeX, sim.stone.y);
    }
    return total / trials;
  };
  check('Crown skip out-draws the Pond beginners',
    errorOf(RIVAL_TEAMS[7]) < errorOf(RIVAL_TEAMS[0]));
  // AI answers a shot stone with something sensible (never a hogged stone
  // in most trials) and every AI shot is a legal delivery speed.
  const rng = makeRng(777);
  let legal = 0;
  for (let i = 0; i < 40; i++) {
    const stones = [mk(0, 29.2, 0.2), mk(1, 28.4, -0.9), mk(0, 25.6, 0.1)];
    const { shot, call } = chooseAiShot({
      stones, team: 1, ice: club, patches: [], rng,
      shotIndex: 9, stonesLeft: 3, hammerTeam: 0, teamDef: RIVAL_TEAMS[4],
    });
    if (shot.speed >= 3 && shot.speed <= 10.5 && ['draw', 'guard', 'freeze', 'takeout'].includes(call)) legal++;
  }
  check('AI always calls a legal shot', legal === 40);

  return { pass, fail, failures };
}

const isNodeMain = typeof process !== 'undefined' && process.argv && process.argv[1]
  && process.argv[1].endsWith('selftest.js');
if (isNodeMain) {
  const { pass, fail, failures } = runSelftest();
  for (const f of failures) console.error(`FAIL: ${f}`);
  console.log(`selftest: ${pass} passed, ${fail} failed`);
  process.exit(fail === 0 ? 0 : 1);
}
