// render.js — everything the player sees: the sheet from above with its
// house, hog lines and boards, stones, sweepers, brush trails, the
// scoreboard, and every screen around the match. Pure drawing from state;
// game.js owns the state and the input. All art is drawn in code.

import { SHEET } from './physics.js';
import { CAMPAIGN, FEATS, ICE_CONDITIONS, MODES, PLAYER_TEAM, RIVAL_TEAMS, SHOT_TYPES } from './data.js';
import { distToTee, inHouse, shotStone } from './rules.js';

export const W = 1280;
export const H = 720;
const FONT = "'Segoe UI','Trebuchet MS',Verdana,sans-serif";
const SHEET_VIEW = { x: 24, y: 74, w: 872, h: 474 };
const PANEL = { x: 912, y: 74, w: 344, h: 474 };
export const SCALE = 68; // pixels per metre in the main sheet view

export function viewTransform(G) {
  const m = G.match;
  return {
    scale: SCALE,
    camX: m ? m.camX : 20.1,
    originX: SHEET_VIEW.x,
    centreY: SHEET_VIEW.y + SHEET_VIEW.h / 2,
  };
}
export function worldToScreen(G, x, y) {
  const v = viewTransform(G);
  return { x: v.originX + (x - v.camX) * v.scale, y: v.centreY + y * v.scale };
}

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function text(ctx, str, x, y, size, colour = '#eef4fb', align = 'left', weight = 700) {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.fillStyle = colour;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}

function panel(ctx, x, y, w, h, fill = 'rgba(13,26,43,0.92)', stroke = 'rgba(140,190,235,0.35)') {
  rr(ctx, x, y, w, h, 14);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

// Clickable regions per screen. game.js hit-tests these; drawButtons paints
// them, so what you see is exactly what you can click.
export function getButtons(G) {
  const b = [];
  const add = (id, x, y, w, h, label, sub = '', opts = {}) => b.push({ id, x, y, w, h, label, sub, ...opts });
  if (G.screen === 'title') {
    add('mode-campaign', 90, 392, 330, 62, 'CAMPAIGN', '12 matches · 8 rival rinks', { accent: true });
    add('mode-quick', 90, 466, 330, 62, 'QUICK MATCH', 'Pick a rival and the ends');
    add('mode-endless', 90, 540, 330, 62, 'ENDLESS ENDS', 'Survive the night shift');
    add('howto', 90, 622, 158, 46, 'HOW TO PLAY');
    add('feats', 262, 622, 158, 46, 'FEATS');
    add('stats', 434, 622, 158, 46, 'STATS');
  } else if (G.screen === 'campaign') {
    CAMPAIGN.forEach((match, i) => {
      const col = i % 2, row = Math.floor(i / 2);
      const locked = i > G.save.campaignUnlocked;
      add(`campaign-${i}`, 60 + col * 590, 128 + row * 88, 570, 76, '', '', { disabled: locked });
    });
    add('back', 60, 656, 180, 44, '← BACK');
  } else if (G.screen === 'quick') {
    RIVAL_TEAMS.forEach((team, i) => {
      add(`quick-rival-${i}`, 60, 150 + i * 56, 520, 48, '', '', { selected: G.quick.rivalIdx === i });
    });
    [2, 4, 6, 8, 10].forEach((ends, i) => {
      add(`quick-ends-${ends}`, 640 + i * 118, 190, 104, 52, `${ends}`, 'ends', { selected: G.quick.ends === ends });
    });
    add('quick-ice', 640, 290, 580, 56, `ICE: ${ICE_CONDITIONS[G.quick.iceIdx].name}`, ICE_CONDITIONS[G.quick.iceIdx].blurb);
    add('quick-start', 640, 380, 580, 72, 'SLIDE!', '', { accent: true });
    add('back', 60, 656, 180, 44, '← BACK');
  } else if (G.screen === 'match') {
    const m = G.match;
    add('pause', 1158, 10, 52, 40, '❚❚');
    add('mute', 1218, 10, 52, 40, G.muted ? '✕♪' : '♪');
    if (m.phase === 'aim' && !G.paused) {
      SHOT_TYPES.forEach((shot, i) => {
        add(`shot-${shot.id}`, PANEL.x + 14 + i * 80, 402, 74, 40, shot.name.toUpperCase(), `key ${shot.key}`,
          { selected: m.aim.shotId === shot.id, small: true });
      });
      add('curl-left', PANEL.x + 14, 496, 100, 40, '↩ CURL', 'key A', { small: true, selected: m.aim.curl < 0 });
      add('curl-straight', PANEL.x + 122, 496, 100, 40, 'STRAIGHT', 'key S', { small: true, selected: m.aim.curl === 0 });
      add('curl-right', PANEL.x + 230, 496, 100, 40, 'CURL ↪', 'key D', { small: true, selected: m.aim.curl > 0 });
      add('throw', PANEL.x + 14, 548, 316, 0, ''); // placeholder removed below
      b.pop();
    }
    if (m.phase === 'endSummary') add('continue-end', 490, 470, 300, 56, 'NEXT END →', '', { accent: true });
    if (G.paused) {
      add('resume', 490, 300, 300, 56, 'RESUME', '', { accent: true });
      add('restart-match', 490, 368, 300, 56, 'RESTART MATCH');
      add('quit-match', 490, 436, 300, 56, 'QUIT TO MENU');
    }
  } else if (G.screen === 'matchEnd') {
    const m = G.match;
    if (m.mode === 'campaign' && m.result.winner === 0 && m.campaignIndex < CAMPAIGN.length - 1) {
      add('next-match', 490, 560, 300, 56, 'NEXT MATCH →', '', { accent: true });
      add('rematch', 330, 628, 300, 50, 'REMATCH');
      add('menu', 650, 628, 300, 50, 'MENU');
    } else {
      add('rematch', 330, 600, 300, 56, m.mode === 'endless' ? 'PLAY AGAIN' : 'REMATCH', '', { accent: true });
      add('menu', 650, 600, 300, 56, 'MENU');
    }
  } else if (['howto', 'feats', 'stats'].includes(G.screen)) {
    add('back', 60, 656, 180, 44, '← BACK');
  }
  return b;
}

// The big THROW button lives under the panel; exported for hit-testing.
export const THROW_BUTTON = { x: 926, y: 562, w: 330, h: 64 };

function drawButtons(ctx, G) {
  for (const btn of getButtons(G)) {
    if (btn.id.startsWith('campaign-') || btn.id.startsWith('quick-rival-')) continue; // painted by their screens
    const hover = G.mouse.x >= btn.x && G.mouse.x <= btn.x + btn.w && G.mouse.y >= btn.y && G.mouse.y <= btn.y + btn.h;
    rr(ctx, btn.x, btn.y, btn.w, btn.h, 12);
    ctx.fillStyle = btn.disabled ? 'rgba(40,55,75,0.7)'
      : btn.selected ? '#1d6fb8'
      : btn.accent ? (hover ? '#e8452f' : '#c93322')
      : hover ? 'rgba(46,90,140,0.95)' : 'rgba(22,44,70,0.92)';
    ctx.fill();
    ctx.strokeStyle = btn.selected ? '#bfe3ff' : 'rgba(150,200,240,0.45)';
    ctx.lineWidth = btn.selected ? 2.5 : 1.5;
    ctx.stroke();
    const labelSize = btn.small ? 13 : btn.h > 54 ? 24 : 17;
    const subDy = btn.small ? 11 : 15;
    text(ctx, btn.label, btn.x + btn.w / 2, btn.y + btn.h / 2 - (btn.sub ? subDy - 4 : 0), labelSize,
      btn.disabled ? '#7d93ab' : '#ffffff', 'center', 800);
    if (btn.sub) text(ctx, btn.sub, btn.x + btn.w / 2, btn.y + btn.h / 2 + subDy, 13, '#bcd6ee', 'center', 600);
  }
}

// ---------------------------------------------------------------- arena art
let icePattern = null;
function makeIcePattern(ctx) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#dceef8';
  g.fillRect(0, 0, 256, 256);
  let seed = 1234567;
  const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  for (let i = 0; i < 2600; i++) {
    const x = rnd() * 256, y = rnd() * 256, r = 0.6 + rnd() * 1.7;
    g.fillStyle = rnd() < 0.5 ? 'rgba(255,255,255,0.55)' : 'rgba(150,190,220,0.35)';
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  }
  for (let i = 0; i < 26; i++) { // faint skate scratches
    g.strokeStyle = 'rgba(255,255,255,0.28)';
    g.lineWidth = 1;
    g.beginPath();
    const x = rnd() * 256, y = rnd() * 256;
    g.moveTo(x, y);
    g.lineTo(x + 30 + rnd() * 70, y + (rnd() - 0.5) * 14);
    g.stroke();
  }
  icePattern = ctx.createPattern(c, 'repeat');
}

function drawArenaBackdrop(ctx, G, t) {
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, '#0a1626');
  grad.addColorStop(0.55, '#10253f');
  grad.addColorStop(1, '#081120');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);
  // Crowd: rows of little heads along the top, gently bobbing.
  for (let row = 0; row < 2; row++) {
    for (let i = 0; i < 64; i++) {
      const x = 10 + i * 20 + (row ? 10 : 0);
      const y = 14 + row * 17 + Math.sin(t * 1.7 + i * 1.3) * 1.6;
      const hues = ['#274b73', '#31597f', '#1e3a5c', '#3a618c', '#54406e'];
      ctx.fillStyle = hues[(i * 7 + row * 3) % hues.length];
      ctx.beginPath(); ctx.arc(x, y, 6.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(240,205,170,0.9)';
      ctx.beginPath(); ctx.arc(x, y - 4, 3.6, 0, Math.PI * 2); ctx.fill();
    }
  }
}

function drawHouseRings(ctx, cx, cy, scale) {
  const rings = [
    [SHEET.houseR, '#1d6fb8'],
    [1.22, '#f4f9fd'],
    [0.61, '#c93322'],
    [0.15, '#f4f9fd'],
  ];
  for (const [r, colour] of rings) {
    ctx.beginPath();
    ctx.arc(cx, cy, r * scale, 0, Math.PI * 2);
    ctx.fillStyle = colour;
    ctx.fill();
    ctx.strokeStyle = 'rgba(20,50,80,0.25)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }
}

function drawStone(ctx, x, y, r, teamDef, angle = 0, alpha = 1) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.beginPath(); // soft shadow
  ctx.ellipse(x + r * 0.14, y + r * 0.2, r * 1.02, r * 0.92, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(30,60,90,0.30)';
  ctx.fill();
  const body = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.15, x, y, r);
  body.addColorStop(0, '#9fb4c4');
  body.addColorStop(0.55, '#5d7284');
  body.addColorStop(1, '#33424f');
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = body; ctx.fill();
  ctx.strokeStyle = 'rgba(15,30,45,0.65)'; ctx.lineWidth = Math.max(1, r * 0.07); ctx.stroke();
  // Coloured handle, rotated by the stone's curl.
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.beginPath(); ctx.arc(0, 0, r * 0.62, 0, Math.PI * 2);
  ctx.fillStyle = teamDef.colour; ctx.fill();
  ctx.strokeStyle = teamDef.dark; ctx.lineWidth = Math.max(1, r * 0.06); ctx.stroke();
  rr(ctx, -r * 0.52, -r * 0.16, r * 1.04, r * 0.32, r * 0.16);
  ctx.fillStyle = teamDef.dark; ctx.fill();
  ctx.beginPath(); ctx.arc(0, 0, r * 0.17, 0, Math.PI * 2);
  ctx.fillStyle = '#f2f7fb'; ctx.fill();
  ctx.restore();
}

// A little curler: head, jacket, legs and a broom. pose: 'sweep' | 'skip' |
// 'throw' | 'watch'. Drawn standing on the ice, readable from the side-top.
function drawPerson(ctx, x, y, s, colour, dark, pose, t, flip = 1) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(flip * s, s);
  ctx.beginPath(); // shadow
  ctx.ellipse(0, 26, 15, 4.5, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(30,60,90,0.30)';
  ctx.fill();
  const bob = pose === 'sweep' ? Math.abs(Math.sin(t * 11)) * 2.2 : Math.sin(t * 2.2) * 0.8;
  ctx.translate(0, -bob);
  // legs
  ctx.strokeStyle = '#22303f';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  const stride = pose === 'sweep' ? Math.sin(t * 11) * 6 : pose === 'throw' ? 12 : 4;
  ctx.beginPath(); ctx.moveTo(0, 8); ctx.lineTo(-6 - stride * 0.4, 25); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(0, 8); ctx.lineTo(7 + stride * 0.4, 25); ctx.stroke();
  // jacket
  const lean = pose === 'sweep' ? 0.32 : pose === 'throw' ? 0.55 : 0.06;
  ctx.save();
  ctx.rotate(lean);
  rr(ctx, -8, -14, 16, 24, 6);
  ctx.fillStyle = colour; ctx.fill();
  ctx.strokeStyle = dark; ctx.lineWidth = 1.6; ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillRect(-8, -2, 16, 3.4);
  // head + cap
  ctx.beginPath(); ctx.arc(1, -21, 7.4, 0, Math.PI * 2);
  ctx.fillStyle = '#f0cdaa'; ctx.fill();
  ctx.beginPath(); ctx.arc(1, -23.4, 7.4, Math.PI, Math.PI * 2);
  ctx.fillStyle = dark; ctx.fill();
  ctx.fillRect(4, -24.5, 8, 2.6);
  ctx.restore();
  // arms + broom
  ctx.strokeStyle = colour;
  ctx.lineWidth = 4.6;
  if (pose === 'sweep') {
    const scrub = Math.sin(t * 13) * 9;
    ctx.beginPath(); ctx.moveTo(4, -8); ctx.lineTo(17, 4 + scrub * 0.3); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(2, -6); ctx.lineTo(13, 9 + scrub * 0.3); ctx.stroke();
    ctx.strokeStyle = '#7a5a34'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(12, -2 + scrub * 0.3); ctx.lineTo(30, 24); ctx.stroke();
    ctx.fillStyle = '#e8b13c';
    rr(ctx, 22 + scrub * 0.55, 21, 17, 6, 3); ctx.fill();
  } else if (pose === 'skip') {
    ctx.beginPath(); ctx.moveTo(5, -9); ctx.lineTo(19, -15); ctx.stroke(); // pointing at the target
    ctx.beginPath(); ctx.moveTo(3, -6); ctx.lineTo(9, 6); ctx.stroke();
    ctx.strokeStyle = '#7a5a34'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(9, -12); ctx.lineTo(11, 25); ctx.stroke();
    ctx.fillStyle = '#e8b13c';
    rr(ctx, 3, 22, 16, 6, 3); ctx.fill();
  } else if (pose === 'throw') {
    ctx.beginPath(); ctx.moveTo(5, -6); ctx.lineTo(20, 12); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(2, -8); ctx.lineTo(-13, -16); ctx.stroke();
  } else {
    ctx.beginPath(); ctx.moveTo(5, -8); ctx.lineTo(11, 5); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-4, -8); ctx.lineTo(-10, 5); ctx.stroke();
    ctx.strokeStyle = '#7a5a34'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(11, -4); ctx.lineTo(13, 25); ctx.stroke();
    ctx.fillStyle = '#e8b13c';
    rr(ctx, 5, 22, 16, 6, 3); ctx.fill();
  }
  ctx.restore();
}

function drawHammerIcon(ctx, x, y, s, colour = '#f4c542') {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-0.6);
  ctx.fillStyle = '#8a5a2b';
  rr(ctx, -2.2 * s, -2 * s, 4.4 * s, 15 * s, 2 * s); ctx.fill();
  ctx.fillStyle = colour;
  rr(ctx, -9 * s, -10 * s, 18 * s, 9 * s, 2.5 * s); ctx.fill();
  ctx.strokeStyle = 'rgba(90,60,0,0.6)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();
}

// ------------------------------------------------------------------- match
function drawSheet(ctx, G, t) {
  const m = G.match;
  const v = viewTransform(G);
  const { x: vx, y: vy, w: vw, h: vh } = SHEET_VIEW;
  ctx.save();
  rr(ctx, vx, vy, vw, vh, 16);
  ctx.clip();
  // Arena floor around the sheet.
  ctx.fillStyle = '#16304d';
  ctx.fillRect(vx, vy, vw, vh);
  const sheetTop = v.centreY - (SHEET.halfWidth + 0.55) * v.scale;
  const sheetH = (SHEET.halfWidth + 0.55) * 2 * v.scale;
  // Side boards with original rink banners.
  const banners = ['FROSTHAVEN', 'LONG ICE', 'HOUSE OF STONES', 'EST. 1962', 'SWEEP HARD'];
  for (const side of [0, 1]) {
    const by = side === 0 ? sheetTop - 34 : sheetTop + sheetH + 4;
    ctx.fillStyle = '#0d2138';
    ctx.fillRect(vx, by, vw, 30);
    for (let i = 0; i < 6; i++) {
      const bx = vx + ((i * 260 - (v.camX * v.scale) % 1560) + 1560) % 1560 - 180;
      ctx.fillStyle = i % 2 ? '#1d6fb8' : '#c93322';
      rr(ctx, bx, by + 4, 190, 22, 5); ctx.fill();
      text(ctx, banners[i % banners.length], bx + 95, by + 15.5, 13, '#ffffff', 'center', 800);
    }
  }
  // Ice.
  if (!icePattern) makeIcePattern(ctx);
  ctx.save();
  ctx.translate(-(v.camX * v.scale) % 256, 0);
  ctx.fillStyle = icePattern;
  ctx.fillRect(vx - 256, sheetTop, vw + 512, sheetH);
  ctx.restore();
  const iceGrad = ctx.createLinearGradient(0, sheetTop, 0, sheetTop + sheetH);
  iceGrad.addColorStop(0, 'rgba(90,150,205,0.20)');
  iceGrad.addColorStop(0.5, 'rgba(255,255,255,0.05)');
  iceGrad.addColorStop(1, 'rgba(90,150,205,0.20)');
  ctx.fillStyle = iceGrad;
  ctx.fillRect(vx, sheetTop, vw, sheetH);
  // Frost patches.
  for (const p of m.patches) {
    const s = worldToScreen(G, p.x, p.y);
    ctx.beginPath();
    ctx.ellipse(s.x, s.y, p.rx * v.scale, p.ry * v.scale, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.fill();
  }
  const line = (wx, colour, width, dash = []) => {
    const s = worldToScreen(G, wx, 0);
    ctx.strokeStyle = colour;
    ctx.lineWidth = width;
    ctx.setLineDash(dash);
    ctx.beginPath();
    ctx.moveTo(s.x, sheetTop + 6);
    ctx.lineTo(s.x, sheetTop + sheetH - 6);
    ctx.stroke();
    ctx.setLineDash([]);
  };
  // Centre line and tee line.
  ctx.strokeStyle = 'rgba(29,111,184,0.5)';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(vx, v.centreY); ctx.lineTo(vx + vw, v.centreY); ctx.stroke();
  // House.
  const tee = worldToScreen(G, SHEET.teeX, 0);
  drawHouseRings(ctx, tee.x, tee.y, v.scale);
  line(SHEET.teeX, 'rgba(29,111,184,0.55)', 2);
  // Hog lines (red), back line, hack.
  line(SHEET.hogNearX, '#c93322', 7);
  line(SHEET.hogFarX, '#c93322', 7);
  line(SHEET.backX, 'rgba(29,111,184,0.8)', 3);
  const hogLabel = worldToScreen(G, SHEET.hogFarX, -SHEET.halfWidth - 0.32);
  text(ctx, 'HOG LINE', hogLabel.x, hogLabel.y, 12, '#2e6fb7', 'center', 800);
  const hack = worldToScreen(G, SHEET.hackX, 0);
  ctx.fillStyle = '#33424f';
  rr(ctx, hack.x - 16, hack.y - 26, 12, 52, 4); ctx.fill();
  text(ctx, 'HACK', hack.x - 10, hack.y - 40, 12, '#9fc6e8', 'center', 800);
  // Sidelines.
  for (const sideY of [-SHEET.halfWidth, SHEET.halfWidth]) {
    const a = worldToScreen(G, v.camX, sideY);
    ctx.strokeStyle = '#1d6fb8';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(vx, a.y); ctx.lineTo(vx + vw, a.y); ctx.stroke();
  }
  // Free guard zone tint.
  const fgA = worldToScreen(G, SHEET.hogFarX, -SHEET.halfWidth);
  const fgB = worldToScreen(G, SHEET.teeX, SHEET.halfWidth);
  ctx.fillStyle = 'rgba(244,197,66,0.07)';
  ctx.fillRect(fgA.x, fgA.y, fgB.x - fgA.x, fgB.y - fgA.y);
  if (m.shotIndex < 5 && (m.phase === 'aim')) {
    text(ctx, 'FREE GUARD ZONE', (fgA.x + fgB.x) / 2, fgA.y + 16, 12, 'rgba(140,100,10,0.85)', 'center', 800);
  }

  drawTrail(ctx, G, G.lastTrail, 0.16);
  drawTrail(ctx, G, G.trail, 0.8);
  if (m.phase === 'aim' && m.turnTeam === 0 && m.aim.preview) drawPreview(ctx, G, t);

  // Stones (out stones fade at the boards).
  const teamDefs = [PLAYER_TEAM, m.rival];
  for (const s of m.stones) {
    const p = worldToScreen(G, s.x, s.y);
    if (p.x < vx - 40 || p.x > vx + vw + 40) continue;
    drawStone(ctx, p.x, p.y, SHEET.stoneR * v.scale, teamDefs[s.team], s.angle, s.out ? 0.35 : 1);
  }
  // Counting-stone pulse during the end summary.
  if (m.phase === 'endSummary' && m.lastEndResult) {
    for (const s of m.lastEndResult.counting) {
      const p = worldToScreen(G, s.x, s.y);
      ctx.beginPath();
      ctx.arc(p.x, p.y, SHEET.stoneR * v.scale + 6 + Math.sin(t * 5) * 2.5, 0, Math.PI * 2);
      ctx.strokeStyle = '#f4c542';
      ctx.lineWidth = 3;
      ctx.stroke();
    }
  }
  drawCharacters(ctx, G, t);
  // Ice spray particles (world space).
  for (const p of G.particles) {
    const s = worldToScreen(G, p.x, p.y);
    ctx.globalAlpha = Math.max(0, p.life);
    ctx.fillStyle = p.colour;
    ctx.beginPath(); ctx.arc(s.x, s.y, p.size, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.restore();
  rr(ctx, vx, vy, vw, vh, 16);
  ctx.strokeStyle = 'rgba(140,190,235,0.4)';
  ctx.lineWidth = 2;
  ctx.stroke();
}

function drawTrail(ctx, G, trail, alpha) {
  if (!trail || trail.length < 2) return;
  const v = viewTransform(G);
  // The stone's frosty track.
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const pass of [[SHEET.stoneR * 2 * v.scale * 0.92, `rgba(255,255,255,${alpha * 0.5})`],
                      [SHEET.stoneR * 2 * v.scale * 0.55, `rgba(190,225,250,${alpha})`]]) {
    ctx.strokeStyle = pass[1];
    ctx.lineWidth = pass[0];
    ctx.beginPath();
    trail.forEach((p, i) => {
      const s = worldToScreen(G, p.x, p.y);
      if (i === 0) ctx.moveTo(s.x, s.y); else ctx.lineTo(s.x, s.y);
    });
    ctx.stroke();
  }
  // Brush marks where the sweepers worked: short cross-strokes either side.
  ctx.strokeStyle = `rgba(255,255,255,${Math.min(1, alpha + 0.35)})`;
  ctx.lineWidth = 4;
  trail.forEach((p, i) => {
    if (!p.swept || i % 2 !== 0) return;
    const s = worldToScreen(G, p.x, p.y);
    const wobble = (i % 4 === 0 ? 1 : -1) * 7;
    ctx.beginPath();
    ctx.moveTo(s.x - 14, s.y - 20 + wobble);
    ctx.lineTo(s.x + 16, s.y - 12 - wobble);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(s.x - 14, s.y + 20 - wobble);
    ctx.lineTo(s.x + 16, s.y + 12 + wobble);
    ctx.stroke();
  });
  ctx.restore();
}

function drawPreview(ctx, G, t) {
  const m = G.match;
  const path = m.aim.preview.path;
  ctx.save();
  path.forEach((p, i) => {
    if (i % 2 !== 0) return;
    const s = worldToScreen(G, p.x, p.y);
    if (s.x < SHEET_VIEW.x || s.x > SHEET_VIEW.x + SHEET_VIEW.w) return;
    const fade = 0.85 - (i / path.length) * 0.45;
    ctx.beginPath();
    ctx.arc(s.x, s.y, 4.2, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(201,51,34,${fade})`;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
  });
  // Ghost of where the stone would stop (or first contact).
  const end = m.aim.preview.stone;
  const s = worldToScreen(G, end.x, end.y);
  if (s.x > SHEET_VIEW.x && s.x < SHEET_VIEW.x + SHEET_VIEW.w) {
    const pulse = 1 + Math.sin(t * 4) * 0.08;
    ctx.beginPath();
    ctx.arc(s.x, s.y, SHEET.stoneR * SCALE * pulse, 0, Math.PI * 2);
    ctx.strokeStyle = end.out ? '#e8452f' : '#f4c542';
    ctx.lineWidth = 3;
    ctx.setLineDash([7, 5]);
    ctx.stroke();
    ctx.setLineDash([]);
    text(ctx, end.out ? 'OUT!' : 'STOP', s.x, s.y - SHEET.stoneR * SCALE - 14, 13,
      end.out ? '#ff8a76' : '#8a6408', 'center', 800);
  }
  ctx.restore();
}

function drawCharacters(ctx, G, t) {
  const m = G.match;
  const teamDefs = [PLAYER_TEAM, m.rival];
  const delivered = m.delivered;
  // Skips stand by the house, one each side; the throwing team's skip points.
  const skipY = [-SHEET.halfWidth - 0.18, SHEET.halfWidth + 0.18];
  for (const team of [0, 1]) {
    const p = worldToScreen(G, SHEET.teeX + 1.15, skipY[team]);
    if (p.x < SHEET_VIEW.x - 30 || p.x > SHEET_VIEW.x + SHEET_VIEW.w + 30) continue;
    const pointing = m.turnTeam === team && (m.phase === 'aim' || m.phase === 'slide');
    drawPerson(ctx, p.x, p.y, 1.05, teamDefs[team].colour, teamDefs[team].dark,
      pointing ? 'skip' : 'watch', t + team * 2, team === 0 ? -1 : -1);
    text(ctx, team === 0 ? 'YOUR SKIP' : m.rival.skip.toUpperCase(), p.x, p.y + (team === 0 ? 42 : -44), 11, '#cfe6f8', 'center', 800);
  }
  // Thrower at the hack while aiming / just released.
  if ((m.phase === 'aim' || (m.phase === 'slide' && delivered && delivered.x < 3.2))) {
    const team = m.turnTeam;
    const baseX = m.phase === 'aim' ? SHEET.hackX - 0.35 : Math.max(SHEET.hackX - 0.35, delivered.x - 0.75);
    const p = worldToScreen(G, baseX, m.phase === 'aim' ? 0 : delivered.y);
    if (p.x > SHEET_VIEW.x - 40) {
      drawPerson(ctx, p.x, p.y, 1.15, teamDefs[team].colour, teamDefs[team].dark, 'throw', t);
    }
  }
  // Sweepers flank the sliding stone; brushes fly while sweeping.
  if (m.phase === 'slide' && delivered && !delivered.out && delivered.x > 1.2) {
    const team = delivered.team;
    const sweeping = m.sweeping;
    for (const side of [-1, 1]) {
      const p = worldToScreen(G, delivered.x + 0.42, delivered.y + side * 0.62);
      drawPerson(ctx, p.x, p.y, 1.12, teamDefs[team].colour, teamDefs[team].dark,
        sweeping ? 'sweep' : 'watch', t + side, 1);
    }
    if (sweeping) {
      const p = worldToScreen(G, delivered.x, delivered.y);
      const bounce = Math.abs(Math.sin(t * 9)) * 5;
      rr(ctx, p.x + 8, p.y - 96 - bounce, 150, 36, 9);
      ctx.fillStyle = '#c93322'; ctx.fill();
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2; ctx.stroke();
      text(ctx, 'SWEEP! SWEEP!', p.x + 83, p.y - 77 - bounce, 18, '#ffffff', 'center', 800);
    }
  }
}

function drawScoreboard(ctx, G) {
  const m = G.match;
  panel(ctx, PANEL.x, PANEL.y, PANEL.w, 316);
  const teamDefs = [PLAYER_TEAM, m.rival];
  text(ctx, m.mode === 'endless' ? 'ENDLESS ENDS' : 'SCOREBOARD', PANEL.x + 18, PANEL.y + 26, 15, '#9fc6e8', 'left', 800);
  text(ctx, m.ice.name.toUpperCase(), PANEL.x + PANEL.w - 18, PANEL.y + 26, 13, '#7fa8c9', 'right', 700);
  // End-by-end grid.
  const cols = m.mode === 'endless' ? Math.max(6, m.endScores[0].length) : Math.max(m.endsTotal, m.endScores[0].length);
  const gridX = PANEL.x + 18, gridY = PANEL.y + 46;
  const cellW = Math.min(30, (PANEL.w - 36 - 44) / cols);
  for (let e = 0; e < cols; e++) {
    const x = gridX + 44 + e * cellW;
    const isCurrent = e === m.end - 1;
    if (isCurrent) { ctx.fillStyle = 'rgba(244,197,66,0.18)'; ctx.fillRect(x, gridY, cellW - 2, 76); }
    text(ctx, `${e + 1}`, x + cellW / 2 - 1, gridY + 10, 12, isCurrent ? '#f4c542' : '#7fa8c9', 'center', 800);
    for (const team of [0, 1]) {
      const val = m.endScores[team][e];
      text(ctx, val === undefined ? '·' : `${val}`, x + cellW / 2 - 1, gridY + 34 + team * 26, 16,
        val ? '#ffffff' : '#5d7d9c', 'center', 800);
    }
  }
  for (const team of [0, 1]) {
    text(ctx, teamDefs[team].short, gridX + 20, gridY + 34 + team * 26, 13, teamDefs[team].colour, 'center', 800);
  }
  // Team rows with totals, hammer and stones left.
  for (const team of [0, 1]) {
    const y = PANEL.y + 150 + team * 74;
    const isTurn = m.turnTeam === team && (m.phase === 'aim' || m.phase === 'slide');
    rr(ctx, PANEL.x + 14, y - 30, PANEL.w - 28, 64, 10);
    ctx.fillStyle = isTurn ? 'rgba(244,197,66,0.16)' : 'rgba(255,255,255,0.05)';
    ctx.fill();
    if (isTurn) { ctx.strokeStyle = '#f4c542'; ctx.lineWidth = 2; ctx.stroke(); }
    ctx.fillStyle = teamDefs[team].colour;
    rr(ctx, PANEL.x + 26, y - 18, 14, 36, 4); ctx.fill();
    text(ctx, teamDefs[team].name, PANEL.x + 52, y - 12, 17, '#ffffff', 'left', 800);
    text(ctx, team === 0 ? 'throwing red' : `skip ${m.rival.skip}`, PANEL.x + 52, y + 10, 12.5, '#9fc6e8', 'left', 600);
    text(ctx, `${m.score[team]}`, PANEL.x + PANEL.w - 34, y - 2, 40, '#ffffff', 'right', 800);
    if (m.hammer === team) {
      drawHammerIcon(ctx, PANEL.x + PANEL.w - 92, y - 12, 1.05);
      text(ctx, 'HAMMER', PANEL.x + PANEL.w - 92, y + 14, 10.5, '#f4c542', 'center', 800);
    }
    // Stones remaining this end.
    const left = SHEET.stonesPerTeam - m.stonesThrown[team];
    for (let i = 0; i < SHEET.stonesPerTeam; i++) {
      const sx = PANEL.x + 58 + i * 17;
      ctx.beginPath(); ctx.arc(sx, y + 24, 6, 0, Math.PI * 2);
      ctx.fillStyle = i < left ? teamDefs[team].colour : 'rgba(120,150,180,0.25)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 1; ctx.stroke();
    }
  }
  // Whose stone / shot call.
  const callY = PANEL.y + 292;
  if (m.phase === 'aim') {
    text(ctx, m.turnTeam === 0 ? 'YOUR STONE — call the shot' : `${m.rival.skip} is reading the ice…`,
      PANEL.x + PANEL.w / 2, callY, 16, m.turnTeam === 0 ? '#f4c542' : '#bcd6ee', 'center', 800);
  } else if (m.phase === 'slide') {
    text(ctx, m.callBanner || 'Stone away!', PANEL.x + PANEL.w / 2, callY, 16, '#ffffff', 'center', 800);
  } else if (m.phase === 'endSummary') {
    text(ctx, 'End complete', PANEL.x + PANEL.w / 2, callY, 16, '#bcd6ee', 'center', 800);
  }
}

function drawAimPanel(ctx, G, t) {
  const m = G.match;
  panel(ctx, PANEL.x, 398, PANEL.w, 150);
  if (m.phase !== 'aim' || m.turnTeam !== 0) {
    const lines = m.phase === 'slide'
      ? (m.delivered && m.delivered.team === 0
        ? ['HOLD SPACE / MOUSE to sweep:', 'brushing straightens the curl', 'and carries the stone farther.', '', 'F = fast-forward']
        : ['Their stone is sliding…', 'Watch the line. Plan the answer.', '', 'F = fast-forward'])
      : ['The skip is thinking…'];
    lines.forEach((line, i) => text(ctx, line, PANEL.x + 20, 428 + i * 24, 15.5, i === 0 ? '#f4c542' : '#bcd6ee', 'left', i === 0 ? 800 : 600));
    return;
  }
  text(ctx, 'SHOT', PANEL.x + 16, 416, 12, '#7fa8c9', 'left', 800);
  // Power meter with weight zones (drawn under the shot buttons row).
  const mx = PANEL.x + 16, mw = PANEL.w - 32, my = 468;
  const minS = 3.4, maxS = 9.8;
  const zones = [[3.4, 4.85, '#2e6fb7', 'SHORT'], [4.85, 5.2, '#3f8f5f', 'GUARD'], [5.2, 5.75, '#57b06e', 'DRAW'],
    [5.75, 6.6, '#d9a416', 'CONTROL'], [6.6, 9.8, '#c93322', 'TAKE-OUT']];
  // Rescale zone edges for the ice so labels stay honest.
  const iceK = Math.sqrt(m.ice.friction / 0.5);
  for (const [a, b, colour, label] of zones) {
    const x1 = mx + ((a * iceK - minS) / (maxS - minS)) * mw;
    const x2 = mx + ((Math.min(b * iceK, maxS) - minS) / (maxS - minS)) * mw;
    if (x2 <= mx || x1 >= mx + mw) continue;
    ctx.fillStyle = colour;
    ctx.fillRect(Math.max(mx, x1), my, Math.min(mx + mw, x2) - Math.max(mx, x1), 20);
    if (x2 - x1 > 52) text(ctx, label, (Math.max(mx, x1) + Math.min(mx + mw, x2)) / 2, my + 10.5, 10.5, '#ffffff', 'center', 800);
  }
  const px = mx + ((m.aim.speed - minS) / (maxS - minS)) * mw;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(px, my - 8); ctx.lineTo(px - 7, my - 18); ctx.lineTo(px + 7, my - 18);
  ctx.closePath(); ctx.fill();
  ctx.fillRect(px - 1.6, my - 4, 3.2, 28);
  text(ctx, `WEIGHT ${m.aim.speed.toFixed(2)} m/s  ·  ↑ ↓ or wheel`, mx, my - 14, 12.5, '#bcd6ee', 'left', 700);
  text(ctx, `AIM ${(m.aim.angle * 57.3).toFixed(1)}°  ·  ← →`, mx + mw, my - 14, 12.5, '#bcd6ee', 'right', 700);
}

function drawThrowButton(ctx, G) {
  const m = G.match;
  const active = m.phase === 'aim' && m.turnTeam === 0 && !G.paused;
  const b = THROW_BUTTON;
  rr(ctx, b.x, b.y, b.w, b.h, 14);
  ctx.fillStyle = active ? '#c93322' : 'rgba(40,55,75,0.85)';
  ctx.fill();
  ctx.strokeStyle = active ? '#ffb3a3' : 'rgba(140,190,235,0.3)';
  ctx.lineWidth = 2;
  ctx.stroke();
  text(ctx, active ? 'THROW THE STONE' : m.phase === 'slide' && m.delivered && m.delivered.team === 0 ? 'HOLD TO SWEEP!' : '…',
    b.x + b.w / 2, b.y + 24, 22, active ? '#ffffff' : '#8fb0cc', 'center', 800);
  text(ctx, active ? 'SPACE or click' : 'sweeping bends the line', b.x + b.w / 2, b.y + 47, 13, '#ffd9d2', 'center', 600);
}

function drawMinimap(ctx, G) {
  const m = G.match;
  const x = 24, y = 562, w = 872, h = 92;
  panel(ctx, x, y, w, h, 'rgba(10,22,38,0.94)');
  const sx = (wx) => x + 26 + ((wx + 1.5) / 35.5) * (w - 52);
  const sy = (wy) => y + h / 2 + wy * 13;
  ctx.fillStyle = '#dceef8';
  rr(ctx, sx(-1.2), sy(-SHEET.halfWidth), sx(33.4) - sx(-1.2), SHEET.halfWidth * 2 * 13, 6);
  ctx.fill();
  drawHouseRings(ctx, sx(SHEET.teeX), sy(0), 13);
  ctx.strokeStyle = '#c93322'; ctx.lineWidth = 2.5;
  for (const hx of [SHEET.hogNearX, SHEET.hogFarX]) {
    ctx.beginPath(); ctx.moveTo(sx(hx), sy(-SHEET.halfWidth)); ctx.lineTo(sx(hx), sy(SHEET.halfWidth)); ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(29,111,184,0.6)'; ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.moveTo(sx(-1), sy(0)); ctx.lineTo(sx(33.2), sy(0)); ctx.stroke();
  // Preview / trail on the minimap.
  const path = m.phase === 'aim' && m.turnTeam === 0 && m.aim.preview ? m.aim.preview.path
    : G.trail && G.trail.length > 1 ? G.trail : null;
  if (path) {
    ctx.strokeStyle = 'rgba(201,51,34,0.85)';
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    path.forEach((p, i) => { if (i === 0) ctx.moveTo(sx(p.x), sy(p.y)); else ctx.lineTo(sx(p.x), sy(p.y)); });
    ctx.stroke();
    ctx.setLineDash([]);
  }
  const teamDefs = [PLAYER_TEAM, m.rival];
  for (const s of m.stones) {
    if (s.out) continue;
    drawStone(ctx, sx(s.x), sy(s.y), 6.5, teamDefs[s.team], s.angle);
  }
  // Camera window outline.
  const v = viewTransform(G);
  ctx.strokeStyle = '#f4c542';
  ctx.lineWidth = 2;
  rr(ctx, sx(v.camX), y + 7, (SHEET_VIEW.w / SCALE) * ((w - 52) / 35.5), h - 14, 6);
  ctx.stroke();
  text(ctx, 'HACK', sx(0), y + 11, 10.5, '#7fa8c9', 'center', 800);
  text(ctx, 'HOUSE', sx(SHEET.teeX), y + 11, 10.5, '#7fa8c9', 'center', 800);
  // Dialogue / message line under the minimap.
  text(ctx, m.message || '', 24, 678, 16.5, '#e8f2fb', 'left', 600);
  text(ctx, '←→ aim · ↑↓ weight · A/S/D curl · 1–4 shot · SPACE throw/sweep · F fast · P pause · M mute',
    24, 704, 13, '#7fa8c9', 'left', 600);
}

function drawTopBar(ctx, G) {
  const m = G.match;
  ctx.fillStyle = 'rgba(8,18,32,0.92)';
  ctx.fillRect(0, 0, W, 60);
  ctx.fillStyle = '#c93322';
  ctx.fillRect(0, 58, W, 3);
  text(ctx, 'HOUSE OF STONES', 24, 30, 21, '#ffffff', 'left', 800);
  const endLabel = m.mode === 'endless'
    ? `END ${m.end} · lives ${'●'.repeat(Math.max(0, m.endless.lives))}${'○'.repeat(Math.max(0, 3 - m.endless.lives))}`
    : `END ${Math.min(m.end, m.endsTotal)} OF ${m.endsTotal}${m.extraEnd ? ' · EXTRA END' : ''}`;
  text(ctx, endLabel, 330, 30, 20, '#f4c542', 'left', 800);
  text(ctx, `${PLAYER_TEAM.short} ${m.score[0]} — ${m.score[1]} ${m.rival.short}`, 640, 30, 24, '#ffffff', 'center', 800);
  const hammerDef = m.hammer === 0 ? PLAYER_TEAM : m.rival;
  drawHammerIcon(ctx, 812, 28, 1.1);
  text(ctx, `HAMMER: ${hammerDef.short}`, 830, 30, 16, '#f4c542', 'left', 800);
  text(ctx, m.venue || '', 330, 50, 0, '#000'); // venue lives in message line instead
}

function drawEndSummary(ctx, G, t) {
  const m = G.match;
  const r = m.lastEndResult;
  ctx.fillStyle = 'rgba(5,12,22,0.45)';
  ctx.fillRect(0, 0, W, H);
  panel(ctx, 390, 196, 500, 252, 'rgba(11,24,42,0.97)');
  text(ctx, `END ${m.end} COMPLETE`, 640, 238, 17, '#9fc6e8', 'center', 800);
  if (r.team === null) {
    text(ctx, 'BLANK END', 640, 282, 40, '#ffffff', 'center', 800);
    text(ctx, 'No stones count. The hammer stays put.', 640, 322, 16, '#bcd6ee', 'center', 600);
  } else {
    const def = r.team === 0 ? PLAYER_TEAM : m.rival;
    text(ctx, `${def.short} SCORE ${r.points}`, 640, 282, 40, r.team === 0 ? '#7ee2a0' : '#ff9d8a', 'center', 800);
    text(ctx, r.team === 0 ? 'Your counting stones are ringed in gold.' : `${m.rival.skip} takes the end.`,
      640, 322, 16, '#bcd6ee', 'center', 600);
  }
  text(ctx, `${PLAYER_TEAM.short} ${m.score[0]} — ${m.score[1]} ${m.rival.short}`, 640, 360, 26, '#ffffff', 'center', 800);
  const nextHammer = m.hammer === 0 ? PLAYER_TEAM.short : m.rival.short;
  drawHammerIcon(ctx, 548, 398, 1.0);
  text(ctx, `Hammer next end: ${nextHammer}`, 640, 400, 16, '#f4c542', 'center', 700);
}

function drawMatch(ctx, G, t) {
  drawArenaBackdrop(ctx, G, t);
  drawTopBar(ctx, G);
  drawSheet(ctx, G, t);
  drawScoreboard(ctx, G);
  drawAimPanel(ctx, G, t);
  drawThrowButton(ctx, G);
  drawMinimap(ctx, G);
  drawButtons(ctx, G);
  if (G.match.phase === 'endSummary') { drawEndSummary(ctx, G, t); drawButtons(ctx, G); }
  if (G.banner && G.banner.until > t) {
    const a = Math.min(1, (G.banner.until - t) / 0.4);
    ctx.save();
    ctx.globalAlpha = a;
    panel(ctx, 340, 96, 600, 58, 'rgba(11,24,42,0.95)');
    text(ctx, G.banner.text, 640, 125, 21, '#ffffff', 'center', 800);
    ctx.restore();
  }
  if (G.featToast && G.featToast.until > t) {
    panel(ctx, 24, 96, 380, 58, 'rgba(60,44,4,0.95)', '#f4c542');
    text(ctx, '★ FEAT UNLOCKED', 44, 114, 13, '#f4c542', 'left', 800);
    text(ctx, G.featToast.name, 44, 138, 19, '#ffffff', 'left', 800);
  }
  if (G.paused) {
    ctx.fillStyle = 'rgba(5,12,22,0.72)';
    ctx.fillRect(0, 0, W, H);
    panel(ctx, 440, 210, 400, 300);
    text(ctx, 'PAUSED', 640, 256, 36, '#ffffff', 'center', 800);
    drawButtons(ctx, G);
  }
}

// ------------------------------------------------------------------ screens
function drawTitle(ctx, G, t) {
  drawArenaBackdrop(ctx, G, t);
  // A grand top-down sheet sweeping across the right of the title.
  ctx.save();
  ctx.translate(700, 330);
  ctx.rotate(-0.045);
  ctx.fillStyle = '#dceef8';
  rr(ctx, -40, -215, 760, 430, 26); ctx.fill();
  if (!icePattern) makeIcePattern(ctx);
  ctx.save();
  rr(ctx, -40, -215, 760, 430, 26); ctx.clip();
  ctx.fillStyle = icePattern;
  ctx.fillRect(-40, -215, 760, 430);
  ctx.strokeStyle = 'rgba(29,111,184,0.55)'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(-40, 0); ctx.lineTo(720, 0); ctx.stroke();
  ctx.strokeStyle = '#c93322'; ctx.lineWidth = 9;
  ctx.beginPath(); ctx.moveTo(120, -215); ctx.lineTo(120, 215); ctx.stroke();
  drawHouseRings(ctx, 470, 0, 104);
  // A brush trail curling into the house, sweepers alongside.
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineCap = 'round';
  ctx.lineWidth = 30;
  ctx.beginPath();
  ctx.moveTo(-30, 130);
  ctx.quadraticCurveTo(240, 150, 428, 34);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.95)';
  ctx.lineWidth = 4;
  for (let i = 0; i < 12; i++) {
    const px = 30 + i * 34, py = 138 - i * i * 0.62;
    ctx.beginPath(); ctx.moveTo(px - 16, py - 26); ctx.lineTo(px + 18, py - 16); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(px - 16, py + 26); ctx.lineTo(px + 18, py + 16); ctx.stroke();
  }
  const stones = [
    [452, 26, PLAYER_TEAM], [505, -38, RIVAL_TEAMS[7]], [430, -72, PLAYER_TEAM],
    [548, 58, RIVAL_TEAMS[3]], [392, 96, RIVAL_TEAMS[4]], [486, 96, PLAYER_TEAM],
    [250, -60, RIVAL_TEAMS[1]], [180, 40, PLAYER_TEAM],
  ];
  for (const [x, y, def] of stones) drawStone(ctx, x, y, 21, def, t * 0.4 + x);
  drawPerson(ctx, 402, -52, 1.5, PLAYER_TEAM.colour, PLAYER_TEAM.dark, 'sweep', t);
  drawPerson(ctx, 398, 104, 1.5, PLAYER_TEAM.colour, PLAYER_TEAM.dark, 'sweep', t + 1);
  drawPerson(ctx, 545, -158, 1.5, RIVAL_TEAMS[7].colour, RIVAL_TEAMS[7].dark, 'skip', t, -1);
  ctx.restore();
  ctx.restore();

  // Title block.
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.55)';
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 4;
  text(ctx, 'HOUSE OF', 90, 128, 76, '#ffffff', 'left', 800);
  text(ctx, 'STONES', 90, 202, 96, '#f4c542', 'left', 800);
  ctx.restore();
  text(ctx, 'Curling on the Long Ice — draws, guards,', 92, 262, 19, '#cfe6f8', 'left', 600);
  text(ctx, 'freezes and take-outs vs 8 rival rinks.', 92, 290, 19, '#cfe6f8', 'left', 600);
  const done = G.save.campaignWins.filter(Boolean).length;
  text(ctx, done > 0 ? `Campaign: ${done} of 12 matches won · ${Object.keys(G.save.feats).length} of 24 feats`
    : 'Keyboard + mouse · real hammer, free guards and sweeping',
    92, 332, 16, '#8fb8dd', 'left', 700);
  drawButtons(ctx, G);
  text(ctx, 'SPACE throw / hold to sweep · ←→ aim · ↑↓ weight · A/S/D curl · 1–4 called shots',
    90, 700, 14.5, '#7fa8c9', 'left', 600);
}

function screenHeader(ctx, title, sub) {
  text(ctx, title, 60, 62, 40, '#ffffff', 'left', 800);
  if (sub) text(ctx, sub, 62, 98, 17, '#9fc6e8', 'left', 600);
  ctx.fillStyle = '#c93322';
  ctx.fillRect(60, 76, 120, 4);
}

function drawCampaign(ctx, G, t) {
  drawArenaBackdrop(ctx, G, t);
  screenHeader(ctx, 'CAMPAIGN', 'Twelve matches. Win one to unlock the next. The Crown waits at the end.');
  CAMPAIGN.forEach((match, i) => {
    const rival = RIVAL_TEAMS.find((r) => r.id === match.rival);
    const col = i % 2, row = Math.floor(i / 2);
    const x = 60 + col * 590, y = 128 + row * 88, w = 570, h = 76;
    const locked = i > G.save.campaignUnlocked;
    const won = G.save.campaignWins[i];
    const hover = !locked && G.mouse.x >= x && G.mouse.x <= x + w && G.mouse.y >= y && G.mouse.y <= y + h;
    panel(ctx, x, y, w, h, locked ? 'rgba(16,28,44,0.75)' : hover ? 'rgba(30,62,98,0.96)' : 'rgba(13,26,43,0.92)',
      won ? '#f4c542' : 'rgba(140,190,235,0.35)');
    ctx.fillStyle = locked ? '#3a4c61' : rival.colour;
    rr(ctx, x + 14, y + 12, 52, 52, 10); ctx.fill();
    text(ctx, locked ? '🔒' : `${i + 1}`, x + 40, y + 39, 24, '#ffffff', 'center', 800);
    text(ctx, locked ? '???' : `${rival.name} · skip ${rival.skip}`, x + 82, y + 24, 19,
      locked ? '#63798f' : '#ffffff', 'left', 800);
    text(ctx, locked ? 'Win the previous match to reveal this rink.'
      : `${match.venue} · ${match.ends} ends · ${ICE_CONDITIONS[match.ice].name}`,
      x + 82, y + 48, 14.5, '#9fc6e8', 'left', 600);
    if (won) text(ctx, '★ WON', x + w - 20, y + 24, 16, '#f4c542', 'right', 800);
    else if (!locked) text(ctx, 'PLAY →', x + w - 20, y + 24, 16, '#7ee2a0', 'right', 800);
  });
  drawButtons(ctx, G);
}

function drawQuick(ctx, G, t) {
  drawArenaBackdrop(ctx, G, t);
  screenHeader(ctx, 'QUICK MATCH', 'Choose your opponent, the length and the ice.');
  RIVAL_TEAMS.forEach((team, i) => {
    const x = 60, y = 150 + i * 56, w = 520, h = 48;
    const selected = G.quick.rivalIdx === i;
    panel(ctx, x, y, w, h, selected ? 'rgba(29,111,184,0.5)' : 'rgba(13,26,43,0.92)',
      selected ? '#bfe3ff' : 'rgba(140,190,235,0.3)');
    ctx.fillStyle = team.colour;
    rr(ctx, x + 10, y + 9, 30, 30, 7); ctx.fill();
    text(ctx, `${team.name}`, x + 54, y + 17, 16.5, '#ffffff', 'left', 800);
    text(ctx, `skip ${team.skip} · “${team.motto}”`, x + 54, y + 35, 13, '#9fc6e8', 'left', 600);
    // Skill pips.
    for (let p = 0; p < 8; p++) {
      ctx.beginPath(); ctx.arc(x + w - 118 + p * 14, y + 24, 4.6, 0, Math.PI * 2);
      ctx.fillStyle = p < Math.round(team.skill * 8) ? '#f4c542' : 'rgba(120,150,180,0.3)';
      ctx.fill();
    }
  });
  text(ctx, 'ENDS', 640, 162, 15, '#9fc6e8', 'left', 800);
  text(ctx, 'ICE (click to change)', 640, 266, 15, '#9fc6e8', 'left', 800);
  drawButtons(ctx, G);
}

function drawHowto(ctx, G, t) {
  drawArenaBackdrop(ctx, G, t);
  screenHeader(ctx, 'HOW TO PLAY', 'Curling, the whole sport: hammer, free guards, sweeping and all.');
  const left = [
    ['THE END', 'You and the rival alternate 8 stones each. The team whose stone'],
    ['', 'finishes closest to the tee scores one point per stone nearer'],
    ['', 'than the opponents’ best. No counting stones = a blank end.'],
    ['HAMMER', 'The team that did not score throws last next end — the hammer.'],
    ['', 'Blank an end and the hammer stays with you. Tied match? Extra end.'],
    ['FREE GUARDS', 'The first five stones of an end cannot be knocked out if they'],
    ['', 'guard the house. Break the rule and the guard is restored,'],
    ['', 'your stone is removed.'],
    ['HOG LINE', 'A stone that stops short of the far hog line without touching'],
    ['', 'another stone is removed. Past the back line or the sidelines: gone.'],
  ];
  const right = [
    ['CONTROLS', ''],
    ['← →', 'Aim the line'],
    ['↑ ↓ / wheel', 'Weight (delivery speed)'],
    ['A / S / D', 'Curl left / straight / curl right'],
    ['1 2 3 4', 'Called shots: draw, guard, freeze, take-out'],
    ['SPACE / click', 'Throw — then HOLD to sweep'],
    ['Mouse', 'Buttons, sliders, hold to sweep'],
    ['F', 'Fast-forward the slide'],
    ['P / M', 'Pause / mute'],
    ['', ''],
    ['SWEEPING', 'Brushing warms the ice: the stone curls less and runs'],
    ['', 'farther. Watch the brush trail bend the line home.'],
  ];
  panel(ctx, 60, 128, 560, 500);
  left.forEach(([head, body], i) => {
    if (head) text(ctx, head, 88, 162 + i * 44, 16, '#f4c542', 'left', 800);
    text(ctx, body, 88, 184 + i * 44, 15.5, '#dcebf8', 'left', 600);
  });
  panel(ctx, 650, 128, 570, 500);
  right.forEach(([key, body], i) => {
    if (key && !body) text(ctx, key, 678, 162 + i * 38, 16, '#f4c542', 'left', 800);
    else {
      if (key) text(ctx, key, 678, 162 + i * 38, 15.5, '#ffffff', 'left', 800);
      text(ctx, body, 850, 162 + i * 38, 15.5, '#dcebf8', 'left', 600);
    }
  });
  drawButtons(ctx, G);
}

function drawFeats(ctx, G, t) {
  drawArenaBackdrop(ctx, G, t);
  const got = Object.keys(G.save.feats).length;
  screenHeader(ctx, 'FEATS', `${got} of ${FEATS.length} unlocked. The house remembers.`);
  FEATS.forEach((feat, i) => {
    const col = i % 3, row = Math.floor(i / 3);
    const x = 60 + col * 400, y = 128 + row * 64, w = 380, h = 54;
    const unlocked = G.save.feats[feat.id];
    panel(ctx, x, y, w, h, unlocked ? 'rgba(60,44,4,0.55)' : 'rgba(13,26,43,0.8)',
      unlocked ? '#f4c542' : 'rgba(140,190,235,0.25)');
    text(ctx, unlocked ? '★' : '☆', x + 26, y + 27, 24, unlocked ? '#f4c542' : '#54708c', 'center', 800);
    text(ctx, feat.name, x + 52, y + 18, 16, unlocked ? '#ffffff' : '#8fb0cc', 'left', 800);
    text(ctx, feat.blurb, x + 52, y + 38, 12.5, '#9fc6e8', 'left', 600);
  });
  drawButtons(ctx, G);
}

function drawStats(ctx, G, t) {
  drawArenaBackdrop(ctx, G, t);
  screenHeader(ctx, 'STATS', 'Every stone you have ever slid on the Long Ice.');
  const s = G.save.stats;
  const rows = [
    ['Stones delivered', s.stones], ['Stones in the house', s.houseStones],
    ['Take-outs landed', s.takeouts], ['Draws called', s.draws],
    ['Guards called', s.guards], ['Freezes called', s.freezes],
    ['Points scored', s.points], ['Ends stolen', s.steals],
    ['Matches won', s.wins], ['Matches lost', s.losses],
    ['Best endless run (ends)', s.bestEndless], ['Ice conditions played', `${s.icePlayed.length} of 7`],
  ];
  panel(ctx, 340, 140, 600, 470);
  rows.forEach(([label, value], i) => {
    const y = 182 + i * 38;
    text(ctx, label, 380, y, 17, '#bcd6ee', 'left', 600);
    text(ctx, `${value}`, 900, y, 19, '#ffffff', 'right', 800);
    if (i < rows.length - 1) {
      ctx.strokeStyle = 'rgba(140,190,235,0.18)';
      ctx.beginPath(); ctx.moveTo(380, y + 19); ctx.lineTo(900, y + 19); ctx.stroke();
    }
  });
  drawButtons(ctx, G);
}

function drawMatchEnd(ctx, G, t) {
  const m = G.match;
  drawArenaBackdrop(ctx, G, t);
  const won = m.result.winner === 0;
  // Sheet strip behind the result.
  ctx.save();
  ctx.globalAlpha = 0.92;
  ctx.fillStyle = '#10253f';
  rr(ctx, 140, 300, 1000, 190, 22); ctx.fill();
  ctx.globalAlpha = 0.4;
  drawHouseRings(ctx, 880, 395, 52);
  ctx.globalAlpha = 0.92;
  for (const s of m.stones) {
    if (s.out) continue;
    const x = 180 + ((s.x + 1.5) / 35.5) * 920;
    const y = 395 + s.y * 34;
    drawStone(ctx, x, y, 11, s.team === 0 ? PLAYER_TEAM : m.rival, s.angle);
  }
  ctx.restore();
  if (won) {
    // Trophy.
    ctx.save();
    ctx.translate(640, 168);
    ctx.fillStyle = '#f4c542';
    ctx.beginPath();
    ctx.moveTo(-52, -58); ctx.lineTo(52, -58); ctx.lineTo(40, 6);
    ctx.quadraticCurveTo(0, 34, -40, 6);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#b8860b'; ctx.lineWidth = 3; ctx.stroke();
    ctx.beginPath(); ctx.arc(-62, -38, 22, Math.PI * 0.4, Math.PI * 1.5); ctx.stroke();
    ctx.beginPath(); ctx.arc(62, -38, 22, Math.PI * 1.5, Math.PI * 0.6); ctx.stroke();
    ctx.fillRect(-9, 26, 18, 26);
    rr(ctx, -36, 52, 72, 14, 4); ctx.fill();
    drawStone(ctx, 0, -28, 21, PLAYER_TEAM, t * 0.6);
    ctx.restore();
    text(ctx, m.mode === 'campaign' && m.campaignIndex === CAMPAIGN.length - 1
      ? 'KEEPER OF THE HOUSE!' : 'YOU WIN THE MATCH!', 640, 292, 44, '#f4c542', 'center', 800);
  } else {
    drawPerson(ctx, 640, 180, 2.1, m.rival.colour, m.rival.dark, 'skip', t, -1);
    text(ctx, m.mode === 'endless' ? 'THE NIGHT ENDS' : 'THE HOUSE FALLS', 640, 292, 44, '#ff9d8a', 'center', 800);
  }
  const headline = m.mode === 'endless'
    ? `You survived ${m.endless.endsSurvived} ends · scored ${m.score[0]} points`
    : `${PLAYER_TEAM.name} ${m.score[0]} — ${m.score[1]} ${m.rival.name}${m.extraEnd ? ' (extra end)' : ''}`;
  text(ctx, headline, 640, 338, 22, '#ffffff', 'center', 800);
  text(ctx, `“${won ? m.rival.lose : m.rival.win}” — ${m.rival.skip}`, 640, 372, 17, '#bcd6ee', 'center', 600);
  // End-by-end table.
  const cols = Math.max(m.endScores[0].length, 1);
  const cellW = Math.min(44, 760 / cols);
  const gx = 640 - (cols * cellW + 70) / 2;
  [PLAYER_TEAM, m.rival].forEach((def, team) => {
    text(ctx, def.short, gx + 30, 428 + team * 34, 15, def.colour, 'center', 800);
    for (let e = 0; e < cols; e++) {
      text(ctx, `${m.endScores[team][e] ?? '·'}`, gx + 70 + e * cellW + cellW / 2, 428 + team * 34, 17, '#ffffff', 'center', 800);
    }
  });
  if (m.result.newFeats.length) {
    text(ctx, `★ New feats: ${m.result.newFeats.join(' · ')}`, 640, 512, 16, '#f4c542', 'center', 700);
  }
  // Confetti on a win.
  for (const c of G.confetti) {
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.rotate(c.rot);
    ctx.fillStyle = c.colour;
    ctx.fillRect(-5, -3, 10, 6);
    ctx.restore();
  }
  drawButtons(ctx, G);
}

export function draw(ctx, G) {
  const t = G.t;
  if (G.screen === 'title') drawTitle(ctx, G, t);
  else if (G.screen === 'campaign') drawCampaign(ctx, G, t);
  else if (G.screen === 'quick') drawQuick(ctx, G, t);
  else if (G.screen === 'howto') drawHowto(ctx, G, t);
  else if (G.screen === 'feats') drawFeats(ctx, G, t);
  else if (G.screen === 'stats') drawStats(ctx, G, t);
  else if (G.screen === 'match') drawMatch(ctx, G, t);
  else if (G.screen === 'matchEnd') drawMatchEnd(ctx, G, t);
}
