// ai.js — the rival skip. It reads the house the way a skip does (who is
// shot, what is guarded, where the hammer sits), calls a shot, then solves
// angle and weight against the same physics the player slides on, with an
// error sized by the team's skill. No cheating: same ice, same stones.

import { SHEET, simulateShot, gaussian } from './physics.js';
import { distToTee, inHouse, isGuard, shotStone } from './rules.js';

// Solve angle+speed so an unswept stone finishes near (tx, ty) with the
// given curl and arrival speed. Iterates the real simulation.
export function solveShot(stones, team, tx, ty, curl, ice, patches, arrivalSpeed = 0) {
  const dist = Math.hypot(tx - SHEET.hackX, ty);
  let speed = Math.sqrt(2 * ice.friction * dist + arrivalSpeed * arrivalSpeed);
  let angle = Math.atan2(ty, tx - SHEET.hackX) - curl * 0.018;
  for (let i = 0; i < 7; i++) {
    const sim = simulateShot([], team, { angle, speed, curl }, ice, patches);
    const end = sim.stone;
    const along = end.x - tx;
    const across = end.y - ty;
    if (Math.abs(along) < 0.02 && Math.abs(across) < 0.02) break;
    speed *= Math.sqrt(Math.max(0.2, (dist - along) / dist)) ** 0.7 + 0.0;
    if (along > 0) speed -= Math.min(0.25, along * 0.09);
    else speed += Math.min(0.25, -along * 0.09);
    angle -= across / Math.max(10, dist);
  }
  return { angle, speed };
}

// Choose and throw one AI shot. ctx: {stones, team, ice, patches, rng,
// shotIndex, stonesLeft, hammerTeam, scoreDiff}. Returns {shot, call, target}
// where call names the shot for the on-screen banner.
export function chooseAiShot(ctx) {
  const { stones, team, ice, patches, rng } = ctx;
  const foe = team === 0 ? 1 : 0;
  const theirShot = shotStone(stones, foe);
  const myShot = shotStone(stones, team);
  const guards = stones.filter((s) => s.team === foe && isGuard(s));
  const myGuards = stones.filter((s) => s.team === team && isGuard(s));
  const lastStone = ctx.stonesLeft === 1;
  const aggression = ctx.teamDef.aggression;
  const roll = rng();

  let call = 'draw';
  let tx = SHEET.teeX, ty = 0, arrival = 0;
  const curl = rng() < 0.5 ? -1 : 1;

  const iAmShot = myShot && (!theirShot || distToTee(myShot) < distToTee(theirShot));
  if (theirShot && !iAmShot) {
    const guarded = guards.some((g) => Math.abs(g.y - theirShot.y) < 0.55 && g.x < theirShot.x);
    if (!guarded && roll < 0.35 + aggression * 0.55) {
      call = 'takeout';
      tx = theirShot.x; ty = theirShot.y; arrival = 2.6 + aggression * 1.6;
    } else if (guarded && roll < aggression * 0.6 && ctx.shotIndex >= 5) {
      call = 'takeout'; // peel the guard itself
      const g = guards[0];
      tx = g.x; ty = g.y; arrival = 3.4;
    } else if (roll < 0.55) {
      call = 'freeze';
      tx = theirShot.x - SHEET.stoneR * 2 - 0.01; ty = theirShot.y; arrival = 0.15;
    } else {
      call = 'draw';
      tx = SHEET.teeX - 0.4; ty = theirShot.y > 0 ? -0.7 : 0.7;
    }
  } else if (iAmShot) {
    if (myGuards.length === 0 && !lastStone && roll < 0.62) {
      call = 'guard';
      tx = SHEET.teeX - 3.4; ty = myShot.y * 0.85;
    } else if (roll < 0.4) {
      call = 'draw';
      tx = SHEET.teeX + 0.5; ty = myShot.y > 0 ? -0.8 : 0.8;
    } else {
      call = 'guard';
      tx = SHEET.teeX - 2.6; ty = (rng() * 2 - 1) * 0.8;
    }
  } else {
    // Empty house: with hammer, draw and build; without, guard the centre.
    if (ctx.hammerTeam === team || lastStone) {
      call = 'draw';
      tx = SHEET.teeX - 0.3; ty = (rng() * 2 - 1) * 0.5;
    } else if (roll < 0.6) {
      call = 'guard';
      tx = SHEET.teeX - 3.6; ty = (rng() * 2 - 1) * 0.35;
    } else {
      call = 'draw';
      tx = SHEET.teeX + 0.6; ty = (rng() * 2 - 1) * 0.9;
    }
  }

  const solved = solveShot(stones, team, tx, ty, curl, ice, patches, arrival);
  // Skill error: a village skip sprays, the Crown barely breathes.
  const sigma = 0.16 - ctx.teamDef.skill * 0.135;
  const shot = {
    angle: solved.angle + gaussian(rng) * sigma * 0.028,
    speed: Math.max(3, solved.speed + gaussian(rng) * sigma * 1.5),
    curl,
  };
  return { shot, call, target: { x: tx, y: ty } };
}

// Would the AI sweep this stone? Strong teams brush draws home.
export function aiSweeps(ctx, stone) {
  return ctx.teamDef.sweep > 0.35 && stone.x > SHEET.hogFarX - 6;
}
