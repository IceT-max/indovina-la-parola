'use strict';

// ─── Costanti ──────────────────────────────────────────────────────
const MAX_ERR = 7;
const ROUNDS  = 5;

const RANGES = {
  facile:    [6,  6],
  medio:     [8,  8],
  difficile: [10, 99],
};

const PARTS = [
  'hm-head', 'hm-body', 'hm-left-arm', 'hm-right-arm',
  'hm-left-leg', 'hm-right-leg', 'hm-face',
];

const QWERTY = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];

// ─── Stato globale ─────────────────────────────────────────────────
const G = {
  difficolta:    'facile',
  sessionWords:  [],
  round:         0,
  results:       [],      // [{parola, won, errors, pts}]
  sessionScore:  0,
  sessionErrors: 0,

  word:    '',
  guessed: new Set(),
  wrong:   0,
  over:    false,

  sfx:   true,
  music: false,
};

// ══════════════════════════════════════════════════════════════════
//  PIXI.JS — effetti particelle
// ══════════════════════════════════════════════════════════════════
let pixi = null;
const pts = [];

function initPixi() {
  const canvas = document.getElementById('pixi-canvas');
  pixi = new PIXI.Application({
    width:           window.innerWidth,
    height:          window.innerHeight,
    backgroundAlpha: 0,
    view:            canvas,
    antialias:       true,
    resolution:      window.devicePixelRatio || 1,
    autoDensity:     true,
    resizeTo:        window,
  });
  pixi.ticker.add(tickParts);
}

function spawnPart(x, y, color, vx, vy, r = 5, decay = 0.017) {
  const g = new PIXI.Graphics();
  g.beginFill(color);
  g.drawCircle(0, 0, r);
  g.endFill();
  g.x = x; g.y = y;
  pixi.stage.addChild(g);
  pts.push({ g, x, y, vx, vy, r, decay, alpha: 1, grav: 0.14 });
}

function tickParts() {
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    p.x += p.vx; p.y += p.vy;
    p.vy += p.grav; p.vx *= 0.98;
    p.alpha -= p.decay;
    p.g.x = p.x; p.g.y = p.y;
    p.g.alpha = Math.max(0, p.alpha);
    if (p.alpha <= 0) {
      pixi.stage.removeChild(p.g);
      p.g.destroy();
      pts.splice(i, 1);
    }
  }
}

function burstCorrect() {
  const r = document.getElementById('word-display').getBoundingClientRect();
  const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  for (let i = 0; i < 20; i++)
    spawnPart(cx+(Math.random()-.5)*130, cy+(Math.random()-.5)*40,
              0x2ecc71, (Math.random()-.5)*8, -(Math.random()*8+2), 3+Math.random()*4);
}

function burstWrong() {
  const r = document.getElementById('hangman-svg').getBoundingClientRect();
  const cx = r.left + r.width*.8, cy = r.top + r.height*.3;
  for (let i = 0; i < 13; i++)
    spawnPart(cx+(Math.random()-.5)*55, cy+(Math.random()-.5)*55,
              0xe74c3c, (Math.random()-.5)*10, -(Math.random()*5+1), 2+Math.random()*3);
}

function burstWin() {
  const PAL = [0xFFD700,0xFF6B6B,0x2ecc71,0x3498db,0x9b59b6,0xe67e22];
  const shoot = () => {
    for (let i = 0; i < 35; i++)
      spawnPart(Math.random()*window.innerWidth, -12,
                PAL[Math.floor(Math.random()*PAL.length)],
                (Math.random()-.5)*5, Math.random()*7+2, 5+Math.random()*8, 0.009);
  };
  shoot(); setTimeout(shoot, 380); setTimeout(shoot, 760);
}

function burstLose() {
  for (let i = 0; i < 28; i++)
    spawnPart(Math.random()*window.innerWidth, Math.random()*window.innerHeight*.45,
              0x1a0000, (Math.random()-.5)*3, Math.random()*4+.5, 4+Math.random()*6, 0.007);
}

// ══════════════════════════════════════════════════════════════════
//  SCREEN MANAGER
// ══════════════════════════════════════════════════════════════════
function showScreen(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  const el = document.getElementById('screen-' + id);
  if (el) el.classList.add('active');
  // Chiudi overlay se ancora aperto
  if (id !== 'game') hideRoundOverlay();
}

// ══════════════════════════════════════════════════════════════════
//  API
// ══════════════════════════════════════════════════════════════════
// ══════════════════════════════════════════════════════════════════
//  PAROLE (da parole.txt, con cache)
// ══════════════════════════════════════════════════════════════════
let wordCache = null;

async function loadWords() {
  if (wordCache) return wordCache;
  const res = await fetch('parole.txt');
  if (!res.ok) throw new Error('Impossibile caricare parole.txt');
  const text = await res.text();
  wordCache = text.split('\n').map(w => w.trim().toLowerCase()).filter(Boolean);
  return wordCache;
}

async function fetchSessionWords(diff) {
  const words      = await loadWords();
  const [min, max] = RANGES[diff];
  const pool       = words.filter(w => w.length >= min && w.length <= max);
  if (pool.length < ROUNDS) throw new Error('Parole insufficienti per questa difficoltà');
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, ROUNDS);
}

// ══════════════════════════════════════════════════════════════════
//  HIGHSCORES (localStorage)
// ══════════════════════════════════════════════════════════════════
function fetchHighscores(diff) {
  const data = JSON.parse(localStorage.getItem('hs_' + diff) || '[]');
  return Promise.resolve(data);
}

function postHighscore(nome, diff, punteggio, errori) {
  const key  = 'hs_' + diff;
  const data = JSON.parse(localStorage.getItem(key) || '[]');
  const oggi = new Date();
  const dataStr =
    String(oggi.getDate()).padStart(2, '0') + '/' +
    String(oggi.getMonth() + 1).padStart(2, '0') + '/' +
    oggi.getFullYear();
  data.push({ nome, punteggio, errori_totali: errori, data: dataStr });
  data.sort((a, b) => b.punteggio - a.punteggio || a.errori_totali - b.errori_totali);
  localStorage.setItem(key, JSON.stringify(data.slice(0, 5)));
  return Promise.resolve({ ok: true });
}

// ══════════════════════════════════════════════════════════════════
//  LOADING OVERLAY
// ══════════════════════════════════════════════════════════════════
function showLoading(msg = 'Caricamento...') {
  document.getElementById('loading-text').textContent = msg;
  document.getElementById('loading').classList.add('visible');
}

function hideLoading() {
  document.getElementById('loading').classList.remove('visible');
}

// ══════════════════════════════════════════════════════════════════
//  SESSIONE
// ══════════════════════════════════════════════════════════════════
async function startSession(diff) {
  G.difficolta    = diff;
  G.round         = 0;
  G.results       = [];
  G.sessionScore  = 0;
  G.sessionErrors = 0;

  showLoading('Caricamento parole...');

  try {
    G.sessionWords = await fetchSessionWords(diff);
  } catch (e) {
    hideLoading();
    document.getElementById('loading-text').textContent =
      '⚠ Impossibile caricare le parole.\n' + e.message;
    document.getElementById('loading').classList.add('visible');
    return;
  }

  hideLoading();
  startRound();
}

function startRound() {
  G.word    = G.sessionWords[G.round];
  G.guessed = new Set();
  G.wrong   = 0;
  G.over    = false;

  document.getElementById('wrong-letters').innerHTML = '';
  resetKeyboard();
  resetHangman();
  renderWord();
  renderHangman();
  updateSessionBar();
  showScreen('game');
}

// ══════════════════════════════════════════════════════════════════
//  BARRA SESSIONE
// ══════════════════════════════════════════════════════════════════
function updateSessionBar() {
  document.getElementById('round-num').textContent  = G.round + 1;
  document.getElementById('score-val').textContent  = G.sessionScore;

  for (let i = 0; i < ROUNDS; i++) {
    const dot = document.getElementById('rd' + i);
    if (!dot) continue;
    dot.className = 'round-dot';
    if (i < G.round)        dot.classList.add(G.results[i]?.won ? 'won' : 'lost');
    else if (i === G.round) dot.classList.add('current');
  }
}

// ══════════════════════════════════════════════════════════════════
//  TASTIERA QWERTY
// ══════════════════════════════════════════════════════════════════
function buildKeyboard() {
  const kb = document.getElementById('keyboard');
  kb.innerHTML = '';
  for (const row of QWERTY) {
    const rowDiv = document.createElement('div');
    rowDiv.className = 'key-row';
    for (const ch of row) {
      const btn = document.createElement('button');
      btn.className   = 'key-btn';
      btn.id          = 'k-' + ch;
      btn.textContent = ch.toUpperCase();
      btn.addEventListener('click', () => guess(ch));
      rowDiv.appendChild(btn);
    }
    kb.appendChild(rowDiv);
  }
}

function resetKeyboard() {
  document.querySelectorAll('.key-btn').forEach(b => {
    b.className = 'key-btn';
    b.disabled  = false;
  });
}

// ══════════════════════════════════════════════════════════════════
//  DISPLAY PAROLA
// ══════════════════════════════════════════════════════════════════
function renderWord() {
  const el = document.getElementById('word-display');
  el.innerHTML = '';
  el.classList.toggle('word-long', G.word.length > 8);

  for (const ch of G.word) {
    const box = document.createElement('span');
    box.className = 'letter-box';
    if (G.guessed.has(ch)) {
      box.classList.add('revealed');
      box.textContent = ch.toUpperCase();
    }
    el.appendChild(box);
  }
}

function revealRemaining(wrong) {
  const boxes = document.querySelectorAll('.letter-box');
  let delay = 0;
  [...G.word].forEach((ch, i) => {
    if (!G.guessed.has(ch)) {
      setTimeout(() => {
        boxes[i].classList.add(wrong ? 'wrong-reveal' : 'revealed');
        boxes[i].textContent = ch.toUpperCase();
      }, delay);
      delay += 90;
    }
  });
}

// ══════════════════════════════════════════════════════════════════
//  IMPICCATO SVG
// ══════════════════════════════════════════════════════════════════
function renderHangman() {
  PARTS.forEach((id, i) => {
    const el = document.getElementById(id);
    if (el) el.style.opacity = i < G.wrong ? '1' : '0';
  });
  const fn = document.getElementById('hm-face-normal');
  if (fn) fn.style.opacity = (G.wrong >= 1 && G.wrong < MAX_ERR) ? '1' : '0';

  for (let i = 1; i <= MAX_ERR; i++) {
    const d = document.getElementById('d' + i);
    if (d) d.classList.toggle('active', i <= G.wrong);
  }
  document.getElementById('error-text').textContent = `${G.wrong} / ${MAX_ERR} errori`;
}

function resetHangman() {
  PARTS.forEach(id => {
    const el = document.getElementById(id);
    if (el) el.style.opacity = '0';
  });
  const fn = document.getElementById('hm-face-normal');
  if (fn) fn.style.opacity = '0';
  for (let i = 1; i <= MAX_ERR; i++) {
    const d = document.getElementById('d' + i);
    if (d) d.classList.remove('active');
  }
  document.getElementById('error-text').textContent = `0 / ${MAX_ERR} errori`;
}

// ══════════════════════════════════════════════════════════════════
//  LOGICA DI GIOCO
// ══════════════════════════════════════════════════════════════════
function guess(letter) {
  if (G.over || G.guessed.has(letter)) return;

  G.guessed.add(letter);
  const btn = document.getElementById('k-' + letter);
  if (btn) btn.disabled = true;

  if (G.word.includes(letter)) {
    if (btn) btn.classList.add('correct');
    playFx('correct');
    burstCorrect();
    renderWord();
    if (isComplete()) endRound(true);
  } else {
    G.wrong++;
    if (btn) btn.classList.add('wrong');
    playFx('wrong');
    burstWrong();
    addWrongLetter(letter);
    renderHangman();
    if (G.wrong >= MAX_ERR) endRound(false);
  }
}

function isComplete() {
  return [...G.word].every(ch => G.guessed.has(ch));
}

function addWrongLetter(letter) {
  const span = document.createElement('span');
  span.className   = 'wrong-letter';
  span.textContent = letter.toUpperCase();
  document.getElementById('wrong-letters').appendChild(span);
}

// ══════════════════════════════════════════════════════════════════
//  FINE ROUND
// ══════════════════════════════════════════════════════════════════
function endRound(won) {
  G.over = true;
  document.querySelectorAll('.key-btn').forEach(b => b.disabled = true);

  const roundPts = won ? Math.max(0, 20 - G.wrong * 3) : 0;
  G.sessionScore  += roundPts;
  G.sessionErrors += G.wrong;
  G.results.push({ parola: G.word, won, errors: G.wrong, pts: roundPts });

  if (won) {
    playFx('win');
    setTimeout(burstWin, 180);
    setTimeout(() => showRoundOverlay(won, roundPts), 1400);
  } else {
    G.wrong = MAX_ERR;
    renderHangman();
    revealRemaining(true);
    playFx('lose');
    setTimeout(burstLose, 280);
    setTimeout(() => showRoundOverlay(won, roundPts), 1900);
  }
}

function showRoundOverlay(won, roundPts) {
  const isLast = G.round >= ROUNDS - 1;

  document.getElementById('result-icon').textContent  = won ? '🏆' : '💀';
  document.getElementById('result-title').textContent = won ? 'Indovinata!' : 'Impiccato!';
  document.getElementById('result-word').innerHTML    =
    `La parola era: <strong>${G.word.toUpperCase()}</strong>`;
  document.getElementById('result-pts-earned').textContent = `+${roundPts} punti`;
  document.getElementById('result-pts-total').textContent  = `Totale: ${G.sessionScore} pt`;
  document.getElementById('play-again-btn').textContent    =
    isLast ? '🏁 Vedi risultati →' : 'Prossima parola →';

  document.getElementById('result-overlay').className = 'show ' + (won ? 'win' : 'lose');
}

function hideRoundOverlay() {
  document.getElementById('result-overlay').className = '';
}

// Bottone "Prossima parola" / "Vedi risultati"
document.getElementById('play-again-btn').addEventListener('click', () => {
  hideRoundOverlay();
  if (G.round >= ROUNDS - 1) {
    showResults();
  } else {
    G.round++;
    startRound();
  }
});

// ══════════════════════════════════════════════════════════════════
//  SCHERMATA RISULTATI
// ══════════════════════════════════════════════════════════════════
async function showResults() {
  document.getElementById('res-score-num').textContent = G.sessionScore;

  // Riepilogo round
  const breakdown = document.getElementById('res-breakdown');
  breakdown.innerHTML = '';
  G.results.forEach((r, i) => {
    const div = document.createElement('div');
    div.className = 'res-round ' + (r.won ? 'won' : 'lost');
    div.innerHTML =
      `<span class="res-round-num">${i + 1}</span>` +
      `<span class="res-round-icon">${r.won ? '✅' : '❌'}</span>` +
      `<span class="res-round-word">${r.parola.toUpperCase()}</span>` +
      `<span class="res-round-pts">${r.won ? '+' + r.pts : '0'} pt</span>` +
      `<span class="res-round-err">${r.errors} err.</span>`;
    breakdown.appendChild(div);
  });

  // Titolo basato sul punteggio
  const pct = G.sessionScore / 100;
  let icon, title;
  if      (pct >= 0.9) { icon = '🏆'; title = 'Eccellente!'; }
  else if (pct >= 0.6) { icon = '⭐'; title = 'Ottimo lavoro!'; }
  else if (pct >= 0.3) { icon = '👍'; title = 'Partita Completata!'; }
  else                  { icon = '💀'; title = 'Devi allenarti...'; }
  document.getElementById('res-icon').textContent  = icon;
  document.getElementById('res-title').textContent = title;

  // Controlla classifica
  const msg     = document.getElementById('res-hs-msg');
  const nameRow = document.getElementById('res-name-row');
  nameRow.style.display = 'none';
  msg.textContent = '';

  try {
    const hs = await fetchHighscores(G.difficolta);
    const minScore = hs.length > 0 ? hs[hs.length - 1].punteggio : -1;
    const qualifies = hs.length < 5 || G.sessionScore > minScore;

    if (qualifies) {
      msg.textContent = '🌟 Sei in classifica! Inserisci il tuo nome:';
      nameRow.style.display = 'flex';
      document.getElementById('input-nome').value = '';
      setTimeout(() => document.getElementById('input-nome').focus(), 300);
    } else {
      msg.textContent = 'Non sei ancora in classifica. Riprova!';
    }
  } catch {
    // Server non raggiungibile, nascondi form silenziosamente
  }

  showScreen('results');
}

// ══════════════════════════════════════════════════════════════════
//  SALVA HIGHSCORE
// ══════════════════════════════════════════════════════════════════
document.getElementById('btn-salva-hs').addEventListener('click', async () => {
  const nome = document.getElementById('input-nome').value.trim();
  if (!nome) { document.getElementById('input-nome').focus(); return; }

  const btn = document.getElementById('btn-salva-hs');
  btn.disabled = true;

  try {
    await postHighscore(nome, G.difficolta, G.sessionScore, G.sessionErrors);
    document.getElementById('res-name-row').style.display = 'none';
    document.getElementById('res-hs-msg').textContent = '✅ Punteggio salvato nella classifica!';
  } catch {
    document.getElementById('res-hs-msg').textContent = '⚠ Errore nel salvataggio.';
    btn.disabled = false;
  }
});

// Invio con Enter nel campo nome
document.getElementById('input-nome').addEventListener('keydown', e => {
  if (e.key === 'Enter') document.getElementById('btn-salva-hs').click();
});

// ══════════════════════════════════════════════════════════════════
//  SCHERMATA CLASSIFICA
// ══════════════════════════════════════════════════════════════════
async function loadHighscores(diff) {
  document.querySelectorAll('.hs-tab').forEach(t =>
    t.classList.toggle('active', t.dataset.diff === diff)
  );

  const tbody = document.getElementById('hs-body');
  tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;padding:20px">Caricamento...</td></tr>';

  try {
    const rows = await fetchHighscores(diff);
    if (rows.length === 0) {
      tbody.innerHTML =
        '<tr><td colspan="5" style="text-align:center;padding:20px;color:var(--muted)">Nessun punteggio ancora</td></tr>';
      return;
    }
    const medals = ['🥇', '🥈', '🥉'];
    tbody.innerHTML = rows.map((r, i) =>
      `<tr class="${i === 0 ? 'hs-gold' : ''}">
         <td>${medals[i] ?? i + 1}</td>
         <td>${escHtml(r.nome)}</td>
         <td><strong>${r.punteggio}</strong></td>
         <td>${r.errori_totali}</td>
         <td>${r.data}</td>
       </tr>`
    ).join('');
  } catch {
    tbody.innerHTML =
      '<tr><td colspan="5" style="text-align:center;padding:20px;color:var(--red)">Errore caricamento</td></tr>';
  }
}

function escHtml(str) {
  return String(str)
    .replace(/&/g,'&amp;').replace(/</g,'&lt;')
    .replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

// ══════════════════════════════════════════════════════════════════
//  EFFETTI SONORI
// ══════════════════════════════════════════════════════════════════
function playFx(type) {
  if (!G.sfx) return;
  try {
    switch (type) {
      case 'correct':
        zzfx(.6,.03,880,.01,0,.18,0,4,0,0,10,.08,0,0,0,0,0,.9,.04,0);
        break;
      case 'wrong':
        zzfx(.55,.1,110,0,.06,.32,1,1.2,-2,0,0,0,0,.4,0,0,0,.55,.05,0);
        break;
      case 'win':
        [[523,0],[659,180],[784,360],[1047,560]].forEach(([f,d]) =>
          setTimeout(() => zzfx(.8,.03,f,0,.05,.45,0,4,0,0,0,0,0,0,0,0,0,1,.04,0), d));
        break;
      case 'lose':
        [[380,0],[270,210],[190,420],[130,640]].forEach(([f,d]) =>
          setTimeout(() => zzfx(.7,.06,f,0,.08,.55,1,1.5,-1.5,0,0,0,0,0,0,0,0,.7,.08,0), d));
        break;
    }
  } catch (_) { /* audio non disponibile */ }
}

// ══════════════════════════════════════════════════════════════════
//  EVENT LISTENERS
// ══════════════════════════════════════════════════════════════════

// Selezione difficoltà
document.querySelectorAll('.diff-btn').forEach(btn =>
  btn.addEventListener('click', () => startSession(btn.dataset.diff))
);

// Classifica dal menu
document.getElementById('btn-hs-menu').addEventListener('click', async () => {
  await loadHighscores('facile');
  showScreen('highscores');
});

// Tab classifica
document.querySelectorAll('.hs-tab').forEach(tab =>
  tab.addEventListener('click', () => loadHighscores(tab.dataset.diff))
);

// Back buttons
document.getElementById('btn-back-menu').addEventListener('click', () => showScreen('menu'));
document.getElementById('btn-reset-hs').addEventListener('click', () => {
  if (!confirm('Sei sicuro di voler azzerare tutta la classifica?')) return;
  ['facile', 'medio', 'difficile'].forEach(d => localStorage.removeItem('hs_' + d));
  loadHighscores(document.querySelector('.hs-tab.active').dataset.diff);
});
document.getElementById('btn-back-game').addEventListener('click', () => {
  hideRoundOverlay();
  showScreen('menu');
});

// Azioni schermata risultati
document.getElementById('btn-rigioca').addEventListener('click', () =>
  startSession(G.difficolta)
);
document.getElementById('btn-cambia-diff').addEventListener('click', () =>
  showScreen('menu')
);
document.getElementById('btn-vedi-hs').addEventListener('click', async () => {
  await loadHighscores(G.difficolta);
  showScreen('highscores');
});

// Tastiera fisica
document.addEventListener('keydown', e => {
  const k = e.key.toLowerCase();
  if (/^[a-z]$/.test(k)) { guess(k); return; }
});

// Audio
document.getElementById('sound-btn').addEventListener('click', () => {
  G.sfx = !G.sfx;
  document.getElementById('sound-btn').textContent = G.sfx ? '🔊' : '🔇';
});
document.getElementById('music-btn').addEventListener('click', () => {
  G.music = !G.music;
  document.getElementById('music-btn').textContent = G.music ? '🎵' : '🔕';
  if (G.music) { if (typeof zzfxmStart === 'function') zzfxmStart(120); }
  else          { if (typeof zzfxmStop  === 'function') zzfxmStop(); }
});

// ══════════════════════════════════════════════════════════════════
//  AVVIO
// ══════════════════════════════════════════════════════════════════
function init() {
  initPixi();
  buildKeyboard();
  showScreen('menu');
}

init();

// Sblocca AudioContext al primo click (richiesto da Chrome/Safari)
document.addEventListener('click', function primeAudio() {
  try { zzfx(0, 0, 1, 0, 0, 0.01); } catch (_) {}
  document.removeEventListener('click', primeAudio);
});
