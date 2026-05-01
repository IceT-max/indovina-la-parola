// ZzFXM — Zuper Zmall Zmuzic
// Player semplificato per musica di sottofondo procedurale
// Usa ZzFX internamente per la sintesi audio
'use strict';

let _mTimer = null;
let _mStep  = 0;

// ── Melodia principale in Re minore (Hz, 0 = pausa) ──
// Pattern di 32 sedicesimi a 120 BPM (ogni step = 125 ms)
const _MEL = [
  147, 0,   0,   0,    175, 0,   0,   0,
  196, 0,   220, 0,    196, 0,   0,   0,
  175, 0,   0,   0,    147, 0,   0,   0,
  131, 0,   0,   0,    147, 0,   0,   0,
];

// ── Linea di basso ──
const _BAS = [
  73,  0,   0,   0,    73,  0,   0,   0,
  87,  0,   0,   0,    87,  0,   0,   0,
  87,  0,   0,   0,    73,  0,   0,   0,
  65,  0,   0,   0,    73,  0,   0,   0,
];

// ── Preset strumenti (parametri zzfx dalla posizione 0) ──
// [volume, randomness, freq, attack, sustain, release, shape, shapeCurve, ...]
const _INST_MEL = [
  0.18, 0.02, 220,  0.01, 0,    0.38, 0, 2.2,
  0, 0, 0, 0, 0, 0, 0, 0, 0, 0.65, 0.05, 0
];

const _INST_BAS = [
  0.13, 0.02, 110,  0.02, 0,    0.55, 0, 1.2,
  0, 0, 0, 0, 0, 0, 0, 0, 0, 0.55, 0.08, 0
];

/**
 * Avvia la musica di sottofondo.
 * @param {number} bpm - Battiti per minuto (default 120)
 */
function zzfxmStart(bpm = 120) {
  zzfxmStop();
  if (typeof zzfx !== 'function') return;

  const stepMs = 60000 / bpm / 4;   // durata di un sedicesimo in ms
  _mStep = 0;

  _mTimer = setInterval(() => {
    const idx = _mStep % _MEL.length;

    const mf = _MEL[idx];
    if (mf > 0) {
      try {
        zzfx(
          _INST_MEL[0], _INST_MEL[1], mf,
          ..._INST_MEL.slice(3)
        );
      } catch (_) { /* audio non disponibile */ }
    }

    const bf = _BAS[idx];
    if (bf > 0) {
      try {
        zzfx(
          _INST_BAS[0], _INST_BAS[1], bf,
          ..._INST_BAS.slice(3)
        );
      } catch (_) { /* audio non disponibile */ }
    }

    _mStep++;
  }, stepMs);
}

/**
 * Ferma la musica di sottofondo.
 */
function zzfxmStop() {
  if (_mTimer) {
    clearInterval(_mTimer);
    _mTimer = null;
  }
  _mStep = 0;
}
