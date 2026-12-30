// physics.js — the sheet, the stones and how they slide, curl, collide and
// stop. Pure maths in metres: no DOM, no rendering, fully deterministic for a
// given seed, so the AI, the aim preview and the self-test all share it.

export const SHEET = {
  hackX: 0,            // delivery hack
  hogNearX: 4.5,       // hog line at the delivery end
  hogFarX: 22.5,       // hog line the stone must cross to stay in play
  teeX: 29,            // centre of the house
  backX: 30.83,        // back line: fully past it and the stone is gone
  boardX: 32.9,        // back boards
  halfWidth: 2.4,      // sidelines at y = ±halfWidth
  houseR: 1.83,        // 12-foot ring radius
  stoneR: 0.145,
  stonesPerTeam: 8,
};

export const FREE_GUARD_STONES = 5; // first five stones of an end are protected

// Deterministic seeded RNG (mulberry32) so frost patches and AI error repeat.
export function makeRng(seed) {
  let a = (seed >>> 0) || 1;
  return function rng() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function gaussian(rng) {
  let u = 0, v = 0;
  while (u === 0) u = rng();
  while (v === 0) v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

let nextStoneId = 1;
export function makeStone(team, x, y) {
  return { id: nextStoneId++, team, x, y, vx: 0, vy: 0, rot: 0, angle: 0, moving: false, out: false, delivered: false };
}

export function cloneStones(stones) {
  return stones.map((s) => ({ ...s }));
}

// Frost patches for an ice condition: seeded pale ellipses that grab stones.
export function frostPatches(ice, seed) {
  if (!ice.frost) return [];
  const rng = makeRng(seed * 7919 + 13);
  const patches = [];
  const count = Math.round(3 + ice.frost * 6);
  for (let i = 0; i < count; i++) {
    patches.push({ x: 8 + rng() * 22, y: (rng() * 2 - 1) * 1.9, rx: 0.9 + rng() * 1.6, ry: 0.4 + rng() * 0.6 });
  }
  return patches;
}

function inFrost(patches, x, y) {
  for (const p of patches) {
    const dx = (x - p.x) / p.rx, dy = (y - p.y) / p.ry;
    if (dx * dx + dy * dy < 1) return true;
  }
  return false;
}

// One physics step for every stone. sweeping is true while the delivered
// stone's team brushes: friction drops and the curl straightens, so the line
// visibly bends away from where an unswept stone would have gone.
// Returns collision events [{a, b, speed}] for sound and feats.
export function stepStones(stones, dt, ice, patches, sweepingId) {
  const events = [];
  for (const s of stones) {
    if (s.out) continue;
    const speed = Math.hypot(s.vx, s.vy);
    if (speed <= 0) { s.moving = false; continue; }
    s.moving = true;
    const swept = sweepingId === s.id;
    let friction = ice.friction * (swept ? 0.88 : 1);
    if (inFrost(patches, s.x, s.y)) friction *= 1.3;
    // Curl: lateral acceleration grows as the stone slows, the way real
    // stones bend most in the last metres. Sweeping straightens the bend.
    const curlGain = 0.052 * ice.curl * (swept ? 0.55 : 1);
    const slowBoost = Math.min(2.4, Math.max(0.35, 3.1 - speed));
    const px = -s.vy / speed, py = s.vx / speed; // left of travel
    const lat = s.rot * curlGain * slowBoost;
    s.vx += px * lat * dt;
    s.vy += py * lat * dt;
    const newSpeed = Math.max(0, speed - friction * dt);
    if (newSpeed === 0) { s.vx = 0; s.vy = 0; s.moving = false; }
    else { const k = newSpeed / speed; s.vx *= k; s.vy *= k; }
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    s.angle += s.rot * dt * 1.6;
    // Out of play: sidelines, back line, back boards.
    if (Math.abs(s.y) > SHEET.halfWidth - 0.02 || s.x - SHEET.stoneR > SHEET.backX || s.x > SHEET.boardX) {
      s.out = true; s.moving = false; s.vx = 0; s.vy = 0;
      events.push({ type: 'out', stone: s });
    }
  }
  // Stone-on-stone: equal masses, near-elastic, momentum along the line of
  // centres — a hit stone takes the shooter's line, the shooter deflects.
  for (let i = 0; i < stones.length; i++) {
    const a = stones[i];
    if (a.out) continue;
    for (let j = i + 1; j < stones.length; j++) {
      const b = stones[j];
      if (b.out) continue;
      const dx = b.x - a.x, dy = b.y - a.y;
      const minDist = SHEET.stoneR * 2;
      const d2 = dx * dx + dy * dy;
      if (d2 >= minDist * minDist || d2 === 0) continue;
      const d = Math.sqrt(d2);
      const nx = dx / d, ny = dy / d;
      const overlap = (minDist - d) / 2;
      a.x -= nx * overlap; a.y -= ny * overlap;
      b.x += nx * overlap; b.y += ny * overlap;
      const rvx = b.vx - a.vx, rvy = b.vy - a.vy;
      const closing = rvx * nx + rvy * ny;
      if (closing < 0) {
        const restitution = 0.94;
        const impulse = -(1 + restitution) * closing / 2;
        a.vx -= impulse * nx; a.vy -= impulse * ny;
        b.vx += impulse * nx; b.vy += impulse * ny;
        a.moving = b.moving = true;
        events.push({ type: 'hit', a, b, speed: -closing });
      }
    }
  }
  return events;
}

export function anyMoving(stones) {
  return stones.some((s) => !s.out && (s.vx !== 0 || s.vy !== 0));
}

// Simulate a delivery to rest without touching the real stones. shot is
// {angle, speed, curl}; sweepFrom/sweepTo optionally brush between two x
// positions. Returns final cloned stones, the delivered stone's path points
// and what it touched. Used by the aim preview, the AI and the self-test.
export function simulateShot(stones, team, shot, ice, patches, opts = {}) {
  const sim = cloneStones(stones);
  const stone = makeStone(team, SHEET.hackX, 0);
  stone.vx = Math.cos(shot.angle) * shot.speed;
  stone.vy = Math.sin(shot.angle) * shot.speed;
  stone.rot = shot.curl;
  stone.delivered = true;
  sim.push(stone);
  const path = [{ x: stone.x, y: stone.y }];
  const touched = new Set();
  const dt = 1 / 240;
  let steps = 0;
  let curlTravel = 0;
  let lastY = stone.y;
  while (anyMoving(sim) && steps < 240 * 40) {
    const sweeping = opts.sweep && stone.x >= (opts.sweepFrom ?? 0) && stone.x <= (opts.sweepTo ?? 99)
      && !stone.out && (stone.vx !== 0 || stone.vy !== 0) ? stone.id : null;
    const events = stepStones(sim, dt, ice, patches, sweeping);
    for (const e of events) {
      if (e.type === 'hit') { touched.add(e.a.id); touched.add(e.b.id); }
    }
    steps++;
    if (steps % 12 === 0 && !stone.out) path.push({ x: stone.x, y: stone.y });
    curlTravel += Math.abs(stone.y - lastY);
    lastY = stone.y;
  }
  path.push({ x: stone.x, y: stone.y });
  return { stones: sim, stone, path, touched, curlTravel };
}

// Speed that stops a stone at distance d on this ice (club-ice helper).
export function drawSpeed(distance, ice) {
  return Math.sqrt(2 * ice.friction * distance);
}
