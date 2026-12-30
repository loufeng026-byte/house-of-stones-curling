// rules.js — how an end is scored and who holds the hammer. Pure functions
// over stone positions, shared by the game, the AI's judgement and the tests.

import { SHEET, FREE_GUARD_STONES } from './physics.js';

export function distToTee(s) {
  return Math.hypot(s.x - SHEET.teeX, s.y);
}

export function inHouse(s) {
  return !s.out && distToTee(s) <= SHEET.houseR + SHEET.stoneR;
}

// A guard: in play, between the far hog line and the tee, outside the house.
export function isGuard(s) {
  return !s.out && s.x > SHEET.hogFarX && s.x < SHEET.teeX && !inHouse(s)
    && Math.abs(s.y) < SHEET.houseR + 0.4;
}

// Score an end: the team with the closest stone counts every one of theirs
// nearer the tee than the opponents' best. Returns {team, points, counting}
// with team null for a blank end.
export function scoreEnd(stones) {
  const inPlay = stones.filter(inHouse).sort((a, b) => distToTee(a) - distToTee(b));
  if (inPlay.length === 0) return { team: null, points: 0, counting: [] };
  const winner = inPlay[0].team;
  const counting = [];
  for (const s of inPlay) {
    if (s.team !== winner) break;
    counting.push(s);
  }
  return { team: winner, points: counting.length, counting };
}

// The shot stone: closest to the tee among stones in the house.
export function shotStone(stones, team = null) {
  let best = null;
  for (const s of stones) {
    if (!inHouse(s)) continue;
    if (team !== null && s.team !== team) continue;
    if (!best || distToTee(s) < distToTee(best)) best = s;
  }
  return best;
}

// Next end's hammer: the team that did not score; a blank end keeps it.
export function nextHammer(result, hammerTeam) {
  if (result.team === null) return hammerTeam;
  return result.team === 0 ? 1 : 0;
}

// Was a protected free guard removed by this shot? stonesBefore is the
// snapshot before delivery, stonesAfter the settled position, shotIndex the
// 0-based number of the stone just delivered in this end. Only the first
// FREE_GUARD_STONES stones are protected, and only against removal.
export function freeGuardViolation(stonesBefore, stonesAfter, shotIndex, shooterTeam) {
  if (shotIndex >= FREE_GUARD_STONES) return null;
  for (const before of stonesBefore) {
    if (before.team === shooterTeam || !isGuard(before)) continue;
    const after = stonesAfter.find((s) => s.id === before.id);
    if (!after || after.out) return before;
  }
  return null;
}

// A delivered stone that stops short of the far hog line without touching
// another stone is removed.
export function hogLineRemoval(stone, touchedAny) {
  return !stone.out && !touchedAny && stone.x + SHEET.stoneR < SHEET.hogFarX;
}

// Match outcome after the scheduled ends: winner, or 'extra' when tied.
export function matchOutcome(score, endsPlayed, endsScheduled) {
  if (endsPlayed < endsScheduled) return null;
  if (score[0] === score[1]) return 'extra';
  return score[0] > score[1] ? 0 : 1;
}
