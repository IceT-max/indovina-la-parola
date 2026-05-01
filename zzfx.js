// ZzFX — Zuper Zmall Zound Zynth
// MIT License — Based on work by Frank Force (KilledByAPixel)
// https://github.com/KilledByAPixel/ZzFX
'use strict';

let zzfxV = 0.3;   // volume globale
let zzfxX = null;  // AudioContext (lazy)

function _ctx() {
  if (!zzfxX) {
    try {
      zzfxX = new (window.AudioContext || window.webkitAudioContext)();
    } catch (e) { return null; }
  }
  if (zzfxX.state === 'suspended') zzfxX.resume();
  return zzfxX;
}

/**
 * Riproduce un effetto sonoro.
 *
 * Parametri (tutti opzionali):
 *   volume, randomness, frequency,
 *   attack, sustain, release,
 *   shape, shapeCurve, slide, deltaSlide,
 *   pitchJump, pitchJumpTime, repeatTime,
 *   noise, modulation, bitCrush,
 *   delay, sustainVolume, decay, tremolo
 *
 * Shape: 0=sine 1=square 2=sawtooth 3=triangle 4=tan 5=noise
 */
function zzfx(
  volume = 1, randomness = .05, frequency = 220,
  attack = 0, sustain = 0, release = .1,
  shape = 0, shapeCurve = 1, slide = 0, deltaSlide = 0,
  pitchJump = 0, pitchJumpTime = 0, repeatTime = 0,
  noise = 0, modulation = 0, bitCrush = 0,
  delay = 0, sustainVolume = 1, decay = 0, tremolo = 0
) {
  const ctx = _ctx();
  if (!ctx) return null;

  const TAU = Math.PI * 2;
  const SR  = ctx.sampleRate;

  // randomizza leggermente la frequenza
  frequency *= 1 + randomness * (Math.random() * 2 - 1);

  // conversione parametri
  let f         = frequency * TAU / SR;
  let fslide    = slide      * TAU * 500 / SR ** 2;
  const fdelta  = deltaSlide * TAU * 500 / SR ** 3;
  const pjump   = pitchJump  * TAU / SR;
  const mod     = modulation * TAU / SR;

  const sA  = Math.floor(attack       * SR) + 1;
  const sDe = Math.floor(decay        * SR);
  const sSu = Math.floor(sustain      * SR);
  const sRe = Math.floor(release      * SR) + 1;
  const sDl = Math.floor(delay        * SR);
  const sRP = Math.floor(repeatTime   * SR);
  const sPJ = Math.floor(pitchJumpTime * SR);
  const sTot = sA + sDe + sSu + sRe + sDl;

  const buf = new Float32Array(sTot);
  let phase = 0, rTimer = 0, noiseV = 0;
  let pjDone = false;
  const vol = volume * zzfxV;

  for (let i = 0; i < sTot; i++) {

    // — Inviluppo ADSR —
    let env;
    if      (i < sA)             env = i / sA;
    else if (i < sA + sDe)       env = 1 - (i - sA) / (sDe || 1) * (1 - sustainVolume);
    else if (i < sA + sDe + sSu) env = sustainVolume;
    else if (i < sTot - sDl)     env = sustainVolume * (1 - (i - sA - sDe - sSu) / (sRe || 1));
    else                          env = 0;

    // — Tremolo —
    if (tremolo) env *= 1 - tremolo * (.5 + .5 * Math.sin(i * TAU * 4 / SR));

    // — Forma d'onda —
    const p = phase % TAU;
    let w;
    switch (Math.round(shape)) {
      case 1: w = p < Math.PI ? 1 : -1;  break;  // quadra
      case 2: w = 1 - p / Math.PI;        break;  // dente di sega
      case 3: w = Math.abs(1 - p / (Math.PI * .5)) - 1; break; // triangolo
      case 4: w = Math.min(Math.max(Math.tan(p * .5), -1), 1);  break; // tan
      case 5: w = Math.random() * 2 - 1;  break;  // rumore
      default:w = Math.sin(p);                     // sinusoide
    }

    if (shapeCurve !== 1) w = Math.sign(w) * Math.abs(w) ** shapeCurve;

    // — Rumore blended —
    if (noise) {
      noiseV = Math.random() * 2 - 1;
      w = w * (1 - noise) + noiseV * noise;
    }

    // — Bit crush —
    if (bitCrush) {
      const bc = 2 ** (Math.round(bitCrush * 15) || 1);
      w = Math.round(w * bc) / bc;
    }

    buf[i] = w * env * vol;

    // — Aggiorna frequenza —
    fslide += fdelta;
    f      += fslide;
    if (mod) phase += Math.sin(i * mod) * mod * SR * .01;
    phase += f;

    // — Pitch jump —
    if (sPJ && !pjDone && i >= sPJ) { f += pjump; pjDone = true; }

    // — Ripetizione —
    if (sRP && ++rTimer >= sRP) {
      f = frequency * TAU / SR;
      fslide = slide * TAU * 500 / SR ** 2;
      pjDone = false;
      rTimer = 0;
    }
  }

  const ab  = ctx.createBuffer(1, sTot, SR);
  ab.copyToChannel(buf, 0);
  const src = ctx.createBufferSource();
  src.buffer = ab;
  src.connect(ctx.destination);
  src.start();
  return src;
}
