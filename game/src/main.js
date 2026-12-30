// main.js — boots House of Stones: canvas, input wiring, the frame loop and
// the deterministic screenshot states (?shot=cover|title|play|win).

import { createGame, handleClick, handleDragAim, handleKey, handleWheel, setupShotState, update } from './game.js';
import { draw, W, H } from './render.js';
import { initAudio } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
canvas.width = W;
canvas.height = H;

const G = createGame();
window.__game = G; // handy for debugging and automated play-tests
const params = new URLSearchParams(location.search);
const shot = params.get('shot');
if (shot) setupShotState(G, shot);
if (params.has('selftest')) {
  import('./selftest.js').then(({ runSelftest }) => {
    const result = runSelftest();
    console.log(`selftest: ${result.pass} passed, ${result.fail} failed`, result.failures);
    document.getElementById('status').textContent =
      `Self-test: ${result.pass} passed, ${result.fail} failed.`;
  });
}

function toGameCoords(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((event.clientX - rect.left) / rect.width) * W,
    y: ((event.clientY - rect.top) / rect.height) * H,
  };
}

canvas.addEventListener('pointermove', (event) => {
  const p = toGameCoords(event);
  G.mouse.x = p.x;
  G.mouse.y = p.y;
  if (G.mouse.down) handleDragAim(G, p.x, p.y);
});
canvas.addEventListener('pointerdown', (event) => {
  initAudio();
  const p = toGameCoords(event);
  G.mouse.x = p.x;
  G.mouse.y = p.y;
  G.mouse.down = true;
  canvas.setPointerCapture(event.pointerId);
  handleClick(G, p.x, p.y);
});
canvas.addEventListener('pointerup', () => { G.mouse.down = false; });
canvas.addEventListener('pointercancel', () => { G.mouse.down = false; });
canvas.addEventListener('wheel', (event) => {
  event.preventDefault();
  handleWheel(G, event.deltaY);
}, { passive: false });
canvas.addEventListener('contextmenu', (event) => event.preventDefault());

window.addEventListener('keydown', (event) => {
  if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(event.code)) {
    event.preventDefault();
  }
  if (!event.repeat) handleKey(G, event.code, true);
  else G.keys[event.code] = true;
});
window.addEventListener('keyup', (event) => handleKey(G, event.code, false));

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  update(G, dt);
  draw(ctx, G);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
