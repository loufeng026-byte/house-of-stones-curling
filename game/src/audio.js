// audio.js — every sound is synthesised with WebAudio: stone rumble, the
// clack of granite, brush swishes, crowd swells and little jingles. No audio
// files, nothing loaded. Starts on the first user gesture, M mutes.

let ctx = null;
let master = null;
let rumbleGain = null;
let sweepGain = null;
let muted = false;

function noiseBuffer(seconds) {
  const buffer = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return buffer;
}

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.8;
  master.connect(ctx.destination);
  // Looping rumble: low-passed noise, gain follows the sliding stone.
  const rumble = ctx.createBufferSource();
  rumble.buffer = noiseBuffer(2);
  rumble.loop = true;
  const rumbleFilter = ctx.createBiquadFilter();
  rumbleFilter.type = 'lowpass';
  rumbleFilter.frequency.value = 240;
  rumbleGain = ctx.createGain();
  rumbleGain.gain.value = 0;
  rumble.connect(rumbleFilter).connect(rumbleGain).connect(master);
  rumble.start();
  // Looping brush: band-passed noise, gain follows sweeping.
  const brush = ctx.createBufferSource();
  brush.buffer = noiseBuffer(2);
  brush.loop = true;
  const brushFilter = ctx.createBiquadFilter();
  brushFilter.type = 'bandpass';
  brushFilter.frequency.value = 2600;
  brushFilter.Q.value = 0.7;
  sweepGain = ctx.createGain();
  sweepGain.gain.value = 0;
  brush.connect(brushFilter).connect(sweepGain).connect(master);
  brush.start();
}

export function setMuted(value) {
  muted = value;
  if (master) master.gain.value = muted ? 0 : 0.8;
  return muted;
}
export function isMuted() { return muted; }

// speed in m/s of the fastest stone; sweeping 0..1 brush intensity.
export function updateSlideAudio(speed, sweeping) {
  if (!ctx) return;
  const t = ctx.currentTime;
  rumbleGain.gain.setTargetAtTime(Math.min(0.34, speed * 0.045), t, 0.08);
  sweepGain.gain.setTargetAtTime(sweeping * 0.16, t, 0.05);
}

function tone(freq, dur, type = 'sine', gain = 0.18, when = 0, slideTo = null) {
  if (!ctx) return;
  const t = ctx.currentTime + when;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  osc.connect(g).connect(master);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

function burst(dur, freq, gain, type = 'bandpass') {
  if (!ctx) return;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(dur + 0.05);
  const filter = ctx.createBiquadFilter();
  filter.type = type;
  filter.frequency.value = freq;
  const g = ctx.createGain();
  g.gain.setValueAtTime(gain, ctx.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
  src.connect(filter).connect(g).connect(master);
  src.start();
  src.stop(ctx.currentTime + dur + 0.05);
}

export const sfx = {
  click() { tone(660, 0.07, 'triangle', 0.1); },
  release() { burst(0.35, 900, 0.12); tone(180, 0.3, 'sine', 0.06, 0, 90); },
  clack(strength = 1) {
    burst(0.09, 3400, Math.min(0.5, 0.14 + strength * 0.16));
    tone(2100 + strength * 500, 0.12, 'sine', 0.1);
    tone(340, 0.1, 'triangle', 0.12);
  },
  hog() { tone(220, 0.25, 'square', 0.05); tone(220, 0.25, 'square', 0.05, 0.3); },
  score() { [523, 659, 784].forEach((f, i) => tone(f, 0.28, 'triangle', 0.16, i * 0.11)); },
  concede() { [392, 330, 262].forEach((f, i) => tone(f, 0.3, 'triangle', 0.14, i * 0.13)); },
  win() { [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, 0.4, 'triangle', 0.18, i * 0.16)); },
  lose() { [440, 415, 392, 330].forEach((f, i) => tone(f, 0.45, 'sine', 0.16, i * 0.22)); },
  feat() { tone(988, 0.2, 'sine', 0.14); tone(1319, 0.35, 'sine', 0.14, 0.12); },
  crowd(big = false) {
    burst(big ? 1.6 : 0.8, 1100, big ? 0.2 : 0.1);
    if (big) for (let i = 0; i < 5; i++) tone(1500 + Math.random() * 900, 0.3, 'sine', 0.03, Math.random() * 0.7);
  },
};
