// game.js — the match state machine and everything the player does: calling
// shots, throwing, sweeping, ends, hammer, campaign progress, feats and
// stats. Physics lives in physics.js, rules in rules.js, the rival skip in
// ai.js, drawing in render.js, sound in audio.js.

import { CAMPAIGN, FEATS, ICE_CONDITIONS, PLAYER_TEAM, RIVAL_TEAMS, SHOT_TYPES, SKIP_CALLS, CROWD_LINES } from './data.js';
import { SHEET, anyMoving, cloneStones, frostPatches, makeRng, makeStone, simulateShot, stepStones } from './physics.js';
import { distToTee, freeGuardViolation, hogLineRemoval, inHouse, isGuard, matchOutcome, nextHammer, scoreEnd, shotStone } from './rules.js';
import { aiSweeps, chooseAiShot } from './ai.js';
import { getButtons, SCALE, THROW_BUTTON } from './render.js';
import { initAudio, isMuted, setMuted, sfx, updateSlideAudio } from './audio.js';

const SAVE_KEY = 'house-of-stones-save-v1';

function freshSave() {
  return {
    campaignUnlocked: 0,
    campaignWins: Array(CAMPAIGN.length).fill(false),
    feats: {},
    stats: { stones: 0, houseStones: 0, takeouts: 0, draws: 0, guards: 0, freezes: 0,
      points: 0, steals: 0, wins: 0, losses: 0, bestEndless: 0, icePlayed: [] },
  };
}

function loadSave() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return freshSave();
    const parsed = JSON.parse(raw);
    const base = freshSave();
    return { ...base, ...parsed, stats: { ...base.stats, ...(parsed.stats || {}) } };
  } catch { return freshSave(); }
}

export function createGame() {
  const G = {
    screen: 'title',
    t: 0,
    mouse: { x: 0, y: 0, down: false },
    keys: {},
    save: loadSave(),
    quick: { rivalIdx: 2, ends: 6, iceIdx: 0 },
    match: null,
    trail: [],
    lastTrail: [],
    particles: [],
    confetti: [],
    banner: null,
    featToast: null,
    paused: false,
    muted: false,
    frozen: false, // screenshot states hold still
    rng: makeRng(20261230),
  };
  return G;
}

function persist(G) {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(G.save)); } catch { /* private mode */ }
}

function banner(G, text, seconds = 2.6) {
  G.banner = { text, until: G.t + seconds };
}

function unlockFeat(G, check) {
  const feat = FEATS.find((f) => f.check === check);
  if (!feat || G.save.feats[feat.id]) return;
  G.save.feats[feat.id] = true;
  G.featToast = { name: feat.name, until: G.t + 3.2 };
  if (G.match) G.match.result.newFeats.push(feat.name);
  sfx.feat();
  persist(G);
}

// ------------------------------------------------------------------- match
export function startMatch(G, opts) {
  const rival = opts.rival;
  const ice = ICE_CONDITIONS[opts.iceIdx ?? 0];
  G.match = {
    mode: opts.mode,
    campaignIndex: opts.campaignIndex ?? -1,
    rival,
    ice,
    iceIdx: opts.iceIdx ?? 0,
    patches: frostPatches(ice, 1000 + (opts.campaignIndex ?? 0) * 37 + (opts.iceIdx ?? 0)),
    venue: opts.venue || 'Frosthaven Village Rink',
    endsTotal: opts.ends,
    end: 1,
    extraEnd: false,
    score: [0, 0],
    endScores: [[], []],
    hammer: G.rng() < 0.5 ? 0 : 1,
    stones: [],
    stonesThrown: [0, 0],
    shotIndex: 0,
    turnTeam: 0,
    phase: 'aim',
    aim: { angle: 0, speed: 5.4, curl: 1, shotId: 'draw', preview: null },
    delivered: null,
    sweeping: false,
    sweptThisShot: false,
    camX: 20.1,
    camTarget: 20.1,
    message: '',
    callBanner: '',
    aiTimer: 0,
    beforeShot: null,
    touched: new Set(),
    curlTravel: 0,
    lastTrailY: 0,
    unsweptEndX: 0,
    trailedBack: 0,
    result: { winner: null, newFeats: [] },
    endless: { lives: 3, endsSurvived: 0, rivalIdx: 0 },
    maxDeficit: 0,
    settleTimer: 0,
  };
  const stats = G.save.stats;
  if (!stats.icePlayed.includes(ice.id)) {
    stats.icePlayed.push(ice.id);
    if (stats.icePlayed.length >= ICE_CONDITIONS.length) unlockFeat(G, 'all-ice');
    persist(G);
  }
  G.screen = 'match';
  G.paused = false;
  G.trail = [];
  G.lastTrail = [];
  newEnd(G, true);
  banner(G, `${rival.name} · ${G.match.venue}`, 3);
  G.match.message = `${rival.skip}: “${rival.hello}”`;
}

function newEnd(G, first = false) {
  const m = G.match;
  m.stones = [];
  m.stonesThrown = [0, 0];
  m.shotIndex = 0;
  m.delivered = null;
  m.sweeping = false;
  m.turnTeam = m.hammer === 0 ? 1 : 0; // non-hammer throws first
  m.phase = 'aim';
  m.aiTimer = 1.1;
  G.lastTrail = [];
  G.trail = [];
  applyShotPreset(G, 'draw');
  if (!first) {
    m.message = m.hammer === 0
      ? `End ${m.end}: you hold the hammer — last stone is yours.`
      : `End ${m.end}: ${m.rival.skip} holds the hammer. Steal it if you can.`;
  }
  updatePreview(G);
}

function shotTarget(G, shotId) {
  const m = G.match;
  const theirShot = shotStone(m.stones, 1);
  if (shotId === 'takeout' && theirShot) return { x: theirShot.x, y: theirShot.y };
  if (shotId === 'freeze' && theirShot) return { x: theirShot.x - SHEET.stoneR * 2, y: theirShot.y };
  if (shotId === 'guard') {
    const mine = shotStone(m.stones, 0);
    return { x: SHEET.teeX - 3.4, y: mine ? mine.y * 0.85 : 0 };
  }
  return { x: SHEET.teeX - 0.2, y: 0 };
}

export function applyShotPreset(G, shotId) {
  const m = G.match;
  const def = SHOT_TYPES.find((s) => s.id === shotId);
  m.aim.shotId = shotId;
  m.aim.speed = def.speed * Math.sqrt(m.ice.friction / 0.5);
  const target = shotTarget(G, shotId);
  const curlComp = m.aim.curl * 0.030 * (5.4 / m.aim.speed);
  m.aim.angle = Math.atan2(target.y, target.x - SHEET.hackX) - curlComp;
  updatePreview(G);
}

function updatePreview(G) {
  const m = G.match;
  if (!m || m.phase !== 'aim' || m.turnTeam !== 0) return;
  m.aim.preview = simulateShot(m.stones, 0, m.aim, m.ice, m.patches);
}

function throwStone(G, team, shot, callName) {
  const m = G.match;
  m.beforeShot = cloneStones(m.stones);
  const stone = makeStone(team, SHEET.hackX, 0);
  stone.vx = Math.cos(shot.angle) * shot.speed;
  stone.vy = Math.sin(shot.angle) * shot.speed;
  stone.rot = shot.curl;
  stone.delivered = true;
  m.stones.push(stone);
  m.delivered = stone;
  m.phase = 'slide';
  m.sweeping = false;
  m.sweptThisShot = false;
  m.touched = new Set();
  m.curlTravel = 0;
  m.lastTrailY = 0;
  m.unsweptEndX = simulateShot(m.beforeShot, team, shot, m.ice, m.patches).stone.x;
  G.lastTrail = G.trail;
  G.trail = [{ x: stone.x, y: stone.y, swept: false }];
  m.callBanner = callName;
  sfx.release();
  if (team === 0) {
    const stats = G.save.stats;
    stats.stones++;
    if (m.aim.shotId === 'draw') stats.draws++;
    if (m.aim.shotId === 'guard') stats.guards++;
    if (m.aim.shotId === 'freeze') stats.freezes++;
    unlockFeat(G, 'deliver');
    if (stats.stones >= 100) unlockFeat(G, 'stones-100');
    persist(G);
  }
}

function resolveShot(G) {
  const m = G.match;
  const stone = m.delivered;
  const team = stone.team;
  const foe = team === 0 ? 1 : 0;
  let note = '';

  // Free guard zone: restore the guard, remove the shooter.
  const violation = freeGuardViolation(m.beforeShot, m.stones, m.shotIndex, team);
  if (violation) {
    const guard = m.stones.find((s) => s.id === violation.id);
    if (guard) { guard.x = violation.x; guard.y = violation.y; guard.out = false; guard.vx = 0; guard.vy = 0; }
    stone.out = true;
    note = 'Free guard violated! The guard is restored and the thrown stone is removed.';
    sfx.hog();
  } else if (hogLineRemoval(stone, m.touched.size > 0)) {
    stone.out = true;
    note = team === 0 ? 'Short of the hog line — stone removed. More weight!' : `${m.rival.skip} leaves it short of the hog line. Removed.`;
    sfx.hog();
  }

  if (team === 0 && !violation) {
    const stats = G.save.stats;
    const foeBefore = m.beforeShot.filter((s) => s.team === foe && !s.out);
    const removed = foeBefore.filter((before) => {
      const after = m.stones.find((s) => s.id === before.id);
      return after && after.out;
    }).length;
    if (removed > 0) {
      stats.takeouts += removed;
      unlockFeat(G, 'takeout');
      if (removed >= 2) unlockFeat(G, 'double');
      if (stats.takeouts >= 25) unlockFeat(G, 'takeouts-25');
      note = removed >= 2 ? 'DOUBLE take-out! The crowd is on its feet.' : 'Clean take-out!';
      sfx.crowd(removed >= 2);
    }
    if (!stone.out && inHouse(stone)) {
      stats.houseStones++;
      if (stats.houseStones >= 25) unlockFeat(G, 'house-25');
      if (distToTee(stone) <= 0.3) unlockFeat(G, 'button');
      if (m.curlTravel > 1) unlockFeat(G, 'curl-metre');
      if (!note) note = SKIP_CALLS.draw[Math.floor(G.rng() * SKIP_CALLS.draw.length)];
    }
    if (!stone.out && isGuard(stone) && m.shotIndex < 5) unlockFeat(G, 'guard');
    const theirShotBefore = shotStone(m.beforeShot, foe);
    if (theirShotBefore && !stone.out) {
      const target = m.stones.find((s) => s.id === theirShotBefore.id);
      if (target && !target.out && Math.hypot(stone.x - target.x, stone.y - target.y) < SHEET.stoneR * 2 + 0.07) {
        unlockFeat(G, 'freeze');
        note = 'Frozen right onto their shot stone.';
      }
    }
    if (m.sweptThisShot && m.unsweptEndX + SHEET.stoneR < SHEET.hogFarX && stone.x >= SHEET.hogFarX && !stone.out) {
      unlockFeat(G, 'sweep-save');
      note = 'The sweepers dragged it over the hog line!';
    }
    persist(G);
  }
  if (note) m.message = note;
  else if (G.rng() < 0.3) m.message = CROWD_LINES[Math.floor(G.rng() * CROWD_LINES.length)];

  m.stonesThrown[team]++;
  m.shotIndex++;
  m.delivered = null;
  m.sweeping = false;
  updateSlideAudio(0, 0);

  if (m.shotIndex >= SHEET.stonesPerTeam * 2) {
    endEnd(G);
    return;
  }
  m.turnTeam = m.shotIndex % 2 === 0 ? (m.hammer === 0 ? 1 : 0) : m.hammer;
  m.phase = 'aim';
  m.aiTimer = 0.85;
  applyShotPreset(G, m.aim.shotId);
  updatePreview(G);
}

function endEnd(G) {
  const m = G.match;
  const result = scoreEnd(m.stones);
  m.lastEndResult = result;
  m.endScores[0].push(result.team === 0 ? result.points : 0);
  m.endScores[1].push(result.team === 1 ? result.points : 0);
  if (result.team !== null) m.score[result.team] += result.points;
  m.maxDeficit = Math.max(m.maxDeficit, m.score[1] - m.score[0]);
  if (result.team === 0) {
    G.save.stats.points += result.points;
    if (result.points >= 3) unlockFeat(G, 'big-end');
    if (m.hammer === 1) { unlockFeat(G, 'steal'); G.save.stats.steals++; }
    if (m.hammer === 0) unlockFeat(G, 'hammer-score');
    sfx.score();
    sfx.crowd(result.points >= 3);
  } else if (result.team === 1) {
    sfx.concede();
  } else {
    unlockFeat(G, 'blank');
  }
  if (m.mode === 'endless') {
    if (result.team === 1) m.endless.lives--;
    else m.endless.endsSurvived++;
    if (m.endless.endsSurvived >= 5) unlockFeat(G, 'endless-5');
    if (m.endless.endsSurvived >= 10) unlockFeat(G, 'endless-10');
    G.save.stats.bestEndless = Math.max(G.save.stats.bestEndless, m.endless.endsSurvived);
  }
  persist(G);
  m.hammer = nextHammer(result, m.hammer);
  m.phase = 'endSummary';
  m.camTarget = 20.1;
}

function continueAfterEnd(G) {
  const m = G.match;
  if (m.mode === 'endless') {
    if (m.endless.lives <= 0) { finishMatch(G, 1); return; }
    m.end++;
    // The night shift sharpens: a stronger skip every three ends, new ice.
    const tier = Math.min(RIVAL_TEAMS.length - 1, Math.floor((m.end - 1) / 3));
    if (tier !== m.endless.rivalIdx) {
      m.endless.rivalIdx = tier;
      m.rival = RIVAL_TEAMS[tier];
      banner(G, `${m.rival.name} take the sheet!`, 2.6);
    }
    m.iceIdx = (m.end - 1) % ICE_CONDITIONS.length;
    m.ice = ICE_CONDITIONS[m.iceIdx];
    m.patches = frostPatches(m.ice, 5000 + m.end * 61);
    newEnd(G);
    return;
  }
  const outcome = matchOutcome(m.score, m.end, m.endsTotal);
  if (outcome === 'extra') {
    m.extraEnd = true;
    m.endsTotal++;
    m.end++;
    banner(G, 'TIED — EXTRA END!', 3);
    newEnd(G);
    return;
  }
  if (outcome !== null) { finishMatch(G, outcome); return; }
  m.end++;
  newEnd(G);
}

function finishMatch(G, winner) {
  const m = G.match;
  m.result.winner = winner;
  m.phase = 'over';
  if (winner === 0) {
    G.save.stats.wins++;
    if (m.maxDeficit >= 3) unlockFeat(G, 'comeback');
    if (m.score[1] === 0 && m.mode !== 'endless') unlockFeat(G, 'shutout');
    if (m.extraEnd) unlockFeat(G, 'extra-end-win');
    if (m.mode === 'campaign') {
      G.save.campaignWins[m.campaignIndex] = true;
      G.save.campaignUnlocked = Math.max(G.save.campaignUnlocked,
        Math.min(CAMPAIGN.length - 1, m.campaignIndex + 1));
      if (m.campaignIndex === 0) unlockFeat(G, 'campaign-win-1');
      if (m.campaignIndex === 5) unlockFeat(G, 'campaign-win-6');
      if (m.campaignIndex === CAMPAIGN.length - 1) unlockFeat(G, 'campaign-win-12');
    }
    sfx.win();
    sfx.crowd(true);
    G.confetti = Array.from({ length: 130 }, () => ({
      x: G.rng() * 1280, y: -30 - G.rng() * 420,
      vx: (G.rng() - 0.5) * 60, vy: 90 + G.rng() * 130,
      rot: G.rng() * Math.PI, vr: (G.rng() - 0.5) * 6,
      colour: ['#f4c542', '#e63b2e', '#1d6fb8', '#57b06e', '#ffffff'][Math.floor(G.rng() * 5)],
    }));
  } else {
    G.save.stats.losses++;
    sfx.lose();
    G.confetti = [];
  }
  persist(G);
  G.screen = 'matchEnd';
}

// ------------------------------------------------------------------- update
export function update(G, dt) {
  if (!G.frozen) G.t += dt;
  for (const c of G.confetti) {
    c.x += c.vx * dt; c.y += c.vy * dt; c.rot += c.vr * dt;
    if (c.y > 750) { c.y = -20; c.x = G.rng() * 1280; }
  }
  const m = G.match;
  if (!m || G.screen !== 'match' || G.paused || G.frozen) return;

  // Camera: house while aiming, chase the stone while it slides.
  if (m.phase === 'slide' && m.delivered) {
    m.camTarget = Math.max(-0.7, Math.min(20.1, m.delivered.x - 3.6));
  } else {
    m.camTarget = 20.1;
  }
  m.camX += (m.camTarget - m.camX) * Math.min(1, dt * 3.2);

  if (m.phase === 'aim' && m.turnTeam === 1) {
    m.aiTimer -= dt;
    if (m.aiTimer <= 0) {
      const stonesLeft = SHEET.stonesPerTeam - m.stonesThrown[1];
      const { shot, call } = chooseAiShot({
        stones: m.stones, team: 1, ice: m.ice, patches: m.patches, rng: G.rng,
        shotIndex: m.shotIndex, stonesLeft, hammerTeam: m.hammer, teamDef: m.rival,
      });
      const callNames = { draw: 'calls the draw', guard: 'calls a guard', freeze: 'calls the freeze', takeout: 'calls the TAKE-OUT' };
      throwStone(G, 1, shot, `${m.rival.skip} ${callNames[call]}`);
    }
    return;
  }

  if (m.phase === 'slide' && m.delivered) {
    const stone = m.delivered;
    const fast = G.keys.KeyF ? 4.2 : 1;
    const timeScale = (stone.team === 1 ? 2.5 : 1.55) * fast;
    const wantSweep = stone.team === 0
      ? (G.keys.Space || G.mouse.down) && stone.x > 1.5
      : aiSweeps({ teamDef: m.rival }, stone) && stone.x > 15;
    m.sweeping = Boolean(wantSweep && !stone.out && (stone.vx !== 0 || stone.vy !== 0));
    if (m.sweeping) m.sweptThisShot = true;
    let simDt = dt * timeScale;
    const step = 1 / 240;
    while (simDt > 0 && anyMoving(m.stones)) {
      const h = Math.min(step, simDt);
      const events = stepStones(m.stones, h, m.ice, m.patches, m.sweeping ? stone.id : null);
      for (const e of events) {
        if (e.type === 'hit') {
          m.touched.add(e.a.id); m.touched.add(e.b.id);
          sfx.clack(Math.min(1.6, e.speed / 3));
          spray(G, (e.a.x + e.b.x) / 2, (e.a.y + e.b.y) / 2, 10);
          if (e.speed > 1.2) m.callBanner = SKIP_CALLS.takeout[Math.floor(G.rng() * SKIP_CALLS.takeout.length)];
        }
      }
      simDt -= h;
    }
    m.curlTravel += Math.abs(stone.y - m.lastTrailY);
    m.lastTrailY = stone.y;
    const last = G.trail[G.trail.length - 1];
    if (!last || Math.hypot(stone.x - last.x, stone.y - last.y) > 0.14) {
      G.trail.push({ x: stone.x, y: stone.y, swept: m.sweeping });
    }
    if (m.sweeping && G.rng() < 0.7) spray(G, stone.x + 0.3, stone.y, 2);
    updateSlideAudio(Math.hypot(stone.vx, stone.vy), m.sweeping ? 1 : 0);
    if (!anyMoving(m.stones)) {
      m.settleTimer += dt;
      if (m.settleTimer > 0.45) { m.settleTimer = 0; resolveShot(G); }
    } else m.settleTimer = 0;
  }

  // Particles drift and fade.
  G.particles = G.particles.filter((p) => (p.life -= dt * 1.4) > 0);
  for (const p of G.particles) { p.x += p.vx * dt; p.y += p.vy * dt; }
}

function spray(G, x, y, count) {
  for (let i = 0; i < count; i++) {
    G.particles.push({
      x, y,
      vx: (G.rng() - 0.5) * 1.6, vy: (G.rng() - 0.5) * 1.6,
      life: 0.5 + G.rng() * 0.6, size: 1.6 + G.rng() * 2.6,
      colour: '#ffffff',
    });
  }
}

// -------------------------------------------------------------------- input
export function handleAction(G, id) {
  initAudio();
  sfx.click();
  const m = G.match;
  if (id === 'mode-campaign') G.screen = 'campaign';
  else if (id === 'mode-quick') G.screen = 'quick';
  else if (id === 'mode-endless') {
    startMatch(G, { mode: 'endless', rival: RIVAL_TEAMS[0], ends: 99, iceIdx: 0, venue: 'The Night Shift Rink' });
  } else if (id === 'howto') G.screen = 'howto';
  else if (id === 'feats') G.screen = 'feats';
  else if (id === 'stats') G.screen = 'stats';
  else if (id === 'back' || id === 'menu') { G.screen = 'title'; G.match = null; }
  else if (id.startsWith('campaign-')) {
    const i = Number(id.slice('campaign-'.length));
    const def = CAMPAIGN[i];
    startMatch(G, {
      mode: 'campaign', campaignIndex: i,
      rival: RIVAL_TEAMS.find((r) => r.id === def.rival),
      ends: def.ends, iceIdx: def.ice, venue: def.venue,
    });
  } else if (id.startsWith('quick-rival-')) G.quick.rivalIdx = Number(id.slice('quick-rival-'.length));
  else if (id.startsWith('quick-ends-')) G.quick.ends = Number(id.slice('quick-ends-'.length));
  else if (id === 'quick-ice') G.quick.iceIdx = (G.quick.iceIdx + 1) % ICE_CONDITIONS.length;
  else if (id === 'quick-start') {
    startMatch(G, { mode: 'quick', rival: RIVAL_TEAMS[G.quick.rivalIdx], ends: G.quick.ends, iceIdx: G.quick.iceIdx, venue: 'Frosthaven Village Rink' });
  } else if (id === 'pause') G.paused = true;
  else if (id === 'resume') G.paused = false;
  else if (id === 'mute') { G.muted = setMuted(!isMuted()); }
  else if (id === 'restart-match' && m) {
    G.paused = false;
    startMatch(G, { mode: m.mode, campaignIndex: m.campaignIndex, rival: m.rival, ends: m.mode === 'endless' ? 99 : m.endsTotal, iceIdx: m.iceIdx, venue: m.venue });
  } else if (id === 'quit-match') { G.paused = false; G.screen = 'title'; G.match = null; }
  else if (id.startsWith('shot-')) applyShotPreset(G, id.slice('shot-'.length));
  else if (id === 'curl-left') { m.aim.curl = -1; applyShotPreset(G, m.aim.shotId); }
  else if (id === 'curl-straight') { m.aim.curl = 0; applyShotPreset(G, m.aim.shotId); }
  else if (id === 'curl-right') { m.aim.curl = 1; applyShotPreset(G, m.aim.shotId); }
  else if (id === 'continue-end') continueAfterEnd(G);
  else if (id === 'next-match' && m) {
    const i = m.campaignIndex + 1;
    const def = CAMPAIGN[i];
    startMatch(G, { mode: 'campaign', campaignIndex: i, rival: RIVAL_TEAMS.find((r) => r.id === def.rival), ends: def.ends, iceIdx: def.ice, venue: def.venue });
  } else if (id === 'rematch' && m) {
    startMatch(G, { mode: m.mode, campaignIndex: m.campaignIndex, rival: m.mode === 'endless' ? RIVAL_TEAMS[0] : m.rival, ends: m.mode === 'endless' ? 99 : (m.mode === 'campaign' ? CAMPAIGN[m.campaignIndex].ends : m.endsTotal), iceIdx: m.mode === 'campaign' ? CAMPAIGN[m.campaignIndex].ice : m.iceIdx, venue: m.venue });
  }
}

export function handleClick(G, x, y) {
  initAudio();
  const m = G.match;
  if (G.screen === 'match' && m && !G.paused && m.phase === 'aim' && m.turnTeam === 0) {
    const b = THROW_BUTTON;
    if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) {
      throwStone(G, 0, m.aim, 'Your stone is away!');
      return;
    }
    // Power meter drag/click.
    if (x >= 928 && x <= 1240 && y >= 456 && y <= 496) {
      m.aim.speed = 3.4 + ((x - 928) / 312) * 6.4;
      updatePreview(G);
      return;
    }
  }
  for (const btn of getButtons(G)) {
    if (btn.disabled) continue;
    if (x >= btn.x && x <= btn.x + btn.w && y >= btn.y && y <= btn.y + btn.h) {
      handleAction(G, btn.id);
      return;
    }
  }
}

export function handleKey(G, code, down) {
  G.keys[code] = down;
  if (!down) return;
  initAudio();
  const m = G.match;
  if (code === 'KeyM') { G.muted = setMuted(!isMuted()); return; }
  if (G.screen !== 'match' || !m) {
    if (code === 'Escape') G.screen = 'title';
    return;
  }
  if (code === 'KeyP' || code === 'Escape') { G.paused = !G.paused; return; }
  if (G.paused) return;
  if (m.phase === 'endSummary' && (code === 'Space' || code === 'Enter')) { continueAfterEnd(G); return; }
  if (m.phase !== 'aim' || m.turnTeam !== 0) return;
  const aim = m.aim;
  if (code === 'ArrowLeft') aim.angle -= 0.0016;
  else if (code === 'ArrowRight') aim.angle += 0.0016;
  else if (code === 'ArrowUp') aim.speed = Math.min(9.8, aim.speed + 0.06);
  else if (code === 'ArrowDown') aim.speed = Math.max(3.4, aim.speed - 0.06);
  else if (code === 'KeyA') { aim.curl = -1; applyShotPreset(G, aim.shotId); return; }
  else if (code === 'KeyS') { aim.curl = 0; applyShotPreset(G, aim.shotId); return; }
  else if (code === 'KeyD') { aim.curl = 1; applyShotPreset(G, aim.shotId); return; }
  else if (code === 'Digit1') { applyShotPreset(G, 'draw'); return; }
  else if (code === 'Digit2') { applyShotPreset(G, 'guard'); return; }
  else if (code === 'Digit3') { applyShotPreset(G, 'freeze'); return; }
  else if (code === 'Digit4') { applyShotPreset(G, 'takeout'); return; }
  else if (code === 'Space' || code === 'Enter') {
    throwStone(G, 0, aim, 'Your stone is away!');
    return;
  } else return;
  aim.angle = Math.max(-0.09, Math.min(0.09, aim.angle));
  updatePreview(G);
}

export function handleWheel(G, deltaY) {
  const m = G.match;
  if (!m || G.screen !== 'match' || m.phase !== 'aim' || m.turnTeam !== 0 || G.paused) return;
  m.aim.speed = Math.max(3.4, Math.min(9.8, m.aim.speed - Math.sign(deltaY) * 0.07));
  updatePreview(G);
}

// Drag on the ice to aim: the pointer's height picks the line at the house.
export function handleDragAim(G, x, y) {
  const m = G.match;
  if (!m || G.screen !== 'match' || m.phase !== 'aim' || m.turnTeam !== 0 || G.paused) return;
  if (x < 24 || x > 896 || y < 74 || y > 548) return;
  const targetY = (y - (74 + 474 / 2)) / SCALE;
  const curlComp = m.aim.curl * 0.030 * (5.4 / m.aim.speed);
  m.aim.angle = Math.max(-0.09, Math.min(0.09, Math.atan2(targetY, SHEET.teeX) - curlComp));
  updatePreview(G);
}

// ------------------------------------------------------- screenshot states
// Deterministic, reachable match states for the entry screenshots (?shot=).
// The cover is a real mid-slide moment: house, both teams' stones, the brush
// trail, sweepers working, end/hammer/score on the board.
export function setupShotState(G, shot) {
  G.frozen = true;
  G.t = 12.4;
  if (shot === 'title') { G.screen = 'title'; return; }
  const crown = RIVAL_TEAMS[RIVAL_TEAMS.length - 1];
  startMatch(G, { mode: 'campaign', campaignIndex: 11, rival: crown, ends: 10, iceIdx: 6, venue: 'The Crown Rink' });
  const m = G.match;
  G.banner = null;
  const place = (team, x, y, angle) => {
    const s = makeStone(team, x, y);
    s.angle = angle;
    s.delivered = true;
    m.stones.push(s);
    return s;
  };
  if (shot === 'cover' || shot === 'play') {
    m.end = shot === 'cover' ? 7 : 3;
    m.score = shot === 'cover' ? [5, 4] : [2, 1];
    m.endScores = shot === 'cover' ? [[2, 0, 1, 0, 0, 2], [0, 1, 0, 2, 1, 0]] : [[2, 0], [0, 1]];
    m.hammer = 0;
    // Stones in and around the house, both teams.
    place(1, 29.28, -0.34, 0.7);   // Crown shot stone
    place(0, 28.62, 0.52, 2.1);
    place(1, 29.85, 0.78, 1.2);
    place(0, 30.25, -0.95, 4.0);
    place(1, 28.15, -1.25, 5.1);
    place(0, 25.55, shot === 'play' ? 0.85 : -0.42, 1.9);   // free guard
    place(1, 26.35, 0.95, 3.3);    // their guard
    m.stonesThrown = [3, 4];
    m.shotIndex = 7;
    m.turnTeam = 0;
    if (shot === 'cover') {
      const stone = place(0, 26.95, 0.62, 0.9);
      stone.vx = 2.1; stone.vy = -0.12; stone.rot = 1;
      m.delivered = stone;
      m.phase = 'slide';
      m.sweeping = true;
      m.sweptThisShot = true;
      m.callBanner = 'Draw for shot — brush it home!';
      m.message = 'Queen Asta: “Sweep all you like. The house is mine.”';
      m.camX = 20.1;
      // The brush trail behind the stone, curving in from the hog line.
      G.trail = [];
      for (let i = 0; i <= 34; i++) {
        const f = i / 34;
        G.trail.push({
          x: 17.5 + f * 9.45,
          y: 1.55 - f * f * 0.93 + Math.sin(f * 5) * 0.02,
          swept: f > 0.32,
        });
      }
    } else {
      m.phase = 'aim';
      m.aim.curl = 1;
      applyShotPreset(G, 'freeze');
      m.message = 'Freeze onto the Crown shot stone — or take it out. Your call.';
      m.camX = 20.1;
    }
  } else if (shot === 'win') {
    m.end = 10;
    m.score = [7, 5];
    m.endScores = [[2, 0, 1, 0, 0, 2, 0, 1, 0, 1], [0, 1, 0, 2, 1, 0, 1, 0, 0, 0]];
    place(0, 29.1, 0.18, 1.1);
    place(1, 29.55, -0.6, 2.6);
    place(0, 28.5, -0.8, 4.4);
    place(1, 30.1, 0.9, 0.4);
    m.result = { winner: 0, newFeats: ['Keeper of the House', 'Hammer Time'] };
    m.phase = 'over';
    G.screen = 'matchEnd';
    const rng = makeRng(99);
    G.confetti = Array.from({ length: 110 }, () => ({
      x: rng() * 1280, y: rng() * 620, vx: 0, vy: 0,
      rot: rng() * Math.PI, vr: 0,
      colour: ['#f4c542', '#e63b2e', '#1d6fb8', '#57b06e', '#ffffff'][Math.floor(rng() * 5)],
    }));
  }
}
