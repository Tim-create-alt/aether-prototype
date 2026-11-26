// Oberfläche: HUD, Overlays (Start/Streckenwahl, Pause, Ziel), Debug-Panel
import { CONFIG, CONFIG_RANGES, STYLE, WORLDS } from './config.js';
import { clamp, formatTime } from './util.js';
import { TRACKS } from './tracks/index.js';
import { trackProgress, isUnlocked, UNLOCK_STARS } from './progress.js';
import {
  CONTROL_MODES, getControlMode, setControlMode, sensor, screenAngle, relativePitch, relativeRoll,
  requestSensorPermission, calibrate, input, isTouchDevice
} from './input.js';
import { isMuted } from './audio.js';

const $ = id => document.getElementById(id);
const el = {
  time: $('hud-time'), combo: $('hud-combo'), gates: $('hud-gates'), errors: $('hud-errors'),
  feedback: $('hud-feedback'), progress: $('hud-progress-fill'), notice: $('hud-notice'),
  flash: $('flash'), overlay: $('overlay'), ovTitle: $('ov-title'), ovSub: $('ov-sub'),
  ovBody: $('ov-body'), ovButtons: $('ov-buttons'), ovHint: $('ov-hint'),
  gear: $('gear'), mute: $('mute-btn'), pause: $('pause-btn'), debug: $('debug'),
  rotate: $('rotate'), boostBtn: $('boost-btn'), pips: $('boost-pips')
};

// Rückrufe aus main.js
let api = {};
export function initHud(callbacks) {
  api = callbacks;
  el.gear.addEventListener('click', e => { e.currentTarget.blur(); toggleDebug(); });
  el.mute.addEventListener('click', e => { e.currentTarget.blur(); api.onToggleMute(); updateMuteButton(); });
  el.pause.addEventListener('click', e => { e.currentTarget.blur(); api.onPause(); });
  el.overlay.addEventListener('click', () => { if (overlayTapAction) overlayTapAction(); });
  updateMuteButton();
  buildBoostPips();
  buildDebugPanel();
}

const cache = {};
function setText(key, node, text) {
  if (cache[key] !== text) { cache[key] = text; node.textContent = text; }
}

// ---------- HUD ----------
let feedbackTimer = 0, noticeTimer = 0;

export function showFeedback(text, kind) {
  el.feedback.textContent = text;
  el.feedback.className = kind;
  feedbackTimer = CONFIG.feedbackDuration;
  el.feedback.style.opacity = 1;
}

export function showNotice(text, duration = CONFIG.noticeDuration) {
  el.notice.textContent = text;
  el.notice.style.opacity = 1;
  noticeTimer = duration;
}

export function flash() {
  el.flash.style.transition = 'none';
  el.flash.style.opacity = STYLE.flashOpacity;
  void el.flash.offsetWidth;
  el.flash.style.transition = 'opacity 0.5s ease-out';
  el.flash.style.opacity = 0;
}

export function resetHud() {
  feedbackTimer = 0;
  el.feedback.style.opacity = 0;
}

const pipFills = [];
function buildBoostPips() {
  for (let i = 0; i < CONFIG.boostMaxCharges; i++) {
    const pip = document.createElement('div');
    pip.className = 'pip';
    const fill = document.createElement('div');
    fill.className = 'fill';
    pip.appendChild(fill);
    el.pips.appendChild(pip);
    pipFills.push(fill);
  }
}

export function updateHud(dt, d) {
  setText('time', el.time, formatTime(d.time));
  setText('gates', el.gates, `Gates ${d.passed} / ${d.gates}`);
  setText('errors', el.errors, `Fehler ${d.errors}`);
  el.errors.classList.toggle('has-errors', d.errors > 0);
  setText('combo', el.combo, d.combo >= 2 ? `${d.combo}× COMBO` : '');

  const width = `${(d.progress * 100).toFixed(1)}%`;
  if (cache.progress !== width) { cache.progress = width; el.progress.style.width = width; }

  if (feedbackTimer > 0 && !d.paused) {
    feedbackTimer = Math.max(0, feedbackTimer - dt);
    el.feedback.style.opacity = Math.min(1, (feedbackTimer / CONFIG.feedbackDuration) * 2);
  }
  if (noticeTimer > 0) {
    noticeTimer = Math.max(0, noticeTimer - dt);
    el.notice.style.opacity = Math.min(1, noticeTimer);
  }

  const key = d.boostCharges.toFixed(3);
  if (cache.charges !== key) {
    cache.charges = key;
    pipFills.forEach((fill, i) => { fill.style.width = `${clamp(d.boostCharges - i, 0, 1) * 100}%`; });
  }
  const look = d.boosting ? 'active' : d.boostCharges > 0 ? 'ready' : 'empty';
  if (cache.boostLook !== look) { cache.boostLook = look; el.boostBtn.className = look; }

  updateSensorDisplay();
}

function updateMuteButton() {
  el.mute.textContent = isMuted() ? '🔇' : '🔊';
  el.mute.title = isMuted() ? 'Ton an' : 'Ton aus';
}

// ---------- Overlays ----------
let overlayTapAction = null;

function showOverlay({ title, titleClass = '', sub = '', body = '', buttons = [], hint = '', tap = null, wide = false }) {
  el.ovTitle.textContent = title;
  el.ovTitle.className = titleClass;
  el.ovSub.textContent = sub;
  el.ovSub.hidden = !sub;
  el.ovBody.innerHTML = body;
  el.ovButtons.innerHTML = '';
  for (const b of buttons) {
    const btn = document.createElement('button');
    btn.className = b.primary ? 'ov-btn primary' : 'ov-btn';
    btn.textContent = b.label;
    btn.addEventListener('click', e => { e.stopPropagation(); e.currentTarget.blur(); b.action(); });
    el.ovButtons.appendChild(btn);
  }
  el.ovButtons.hidden = buttons.length === 0;
  el.ovHint.textContent = hint;
  overlayTapAction = tap;
  el.overlay.classList.toggle('tappable', !!tap);
  el.overlay.classList.toggle('wide', wide);
  el.overlay.hidden = false;
  document.body.classList.add('overlay-open');
}

export function hideOverlay() {
  el.overlay.hidden = true;
  overlayTapAction = null;
  document.body.classList.remove('overlay-open');
}

function starsHtml(n, max = 3) {
  let s = '';
  for (let i = 0; i < max; i++) s += `<span class="${i < n ? 'star on' : 'star'}">★</span>`;
  return s;
}

// Startbildschirm mit Steuerungswahl und Streckenauswahl
export function showMenu(selectedIndex) {
  const modes = Object.entries(CONTROL_MODES)
    .map(([m, def]) => `<button class="mode-btn" data-mode="${m}">${def.label}</button>`).join('');
  const cards = TRACKS.map((t, i) => {
    const p = trackProgress(t.id);
    const unlocked = isUnlocked(TRACKS, i);
    const world = WORLDS[t.world].label;
    const info = unlocked
      ? `<div class="tc-stars">${starsHtml(p.stars)}</div><div class="tc-best">${p.bestTime != null ? formatTime(p.bestTime) : '–'}</div>`
      : `<div class="tc-lock">🔒 ${UNLOCK_STARS}★ auf Strecke ${i}</div>`;
    return `<button class="track-card ${unlocked ? '' : 'locked'} ${t.world} ${i === selectedIndex ? 'selected' : ''}"
      data-index="${i}" ${unlocked ? '' : 'disabled'}>
      <div class="tc-head"><span class="tc-num">${i + 1}</span><span class="tc-world">${world}</span></div>
      <div class="tc-name">${t.name}</div>${info}</button>`;
  }).join('');
  showOverlay({
    title: 'AETHER', sub: 'v0.2 · Strecke wählen',
    body: `<div class="modes">${modes}</div><div id="ov-mode-desc"></div><div class="tracks">${cards}</div>`,
    hint: isTouchDevice ? 'Halte das iPhone beim Start so, wie du fliegen willst.'
                        : 'Leertaste startet · Pfeiltasten/WASD · B halten = Boost · P Pause · Tab Debug',
    wide: true
  });
  for (const b of el.ovBody.querySelectorAll('.mode-btn')) {
    b.addEventListener('click', e => { e.stopPropagation(); setControlMode(b.dataset.mode); });
  }
  for (const c of el.ovBody.querySelectorAll('.track-card:not(.locked)')) {
    // Der Tap startet die Strecke – auf iOS wird hier auch die Sensor-Berechtigung angefragt
    c.addEventListener('click', e => { e.stopPropagation(); api.onStartTrack(Number(c.dataset.index)); });
  }
  syncModeUi();
}

export function showPause() {
  showOverlay({
    title: 'PAUSE', sub: TRACKS[api.currentIndex()].name,
    buttons: [
      { label: 'Weiter', primary: true, action: () => api.onResume() },
      { label: 'Neustart', action: () => api.onRestart() },
      { label: 'Strecken', action: () => api.onMenu() }
    ],
    hint: 'P / Esc zum Fortsetzen'
  });
}

export function showFinish(d) {
  const { track, stars, result } = d;
  const underTarget = result.totalTime <= track.targetTime;
  const body = `
    <div class="result-stars">${starsHtml(stars)}</div>
    <table>
      <tr><td>Zeit</td><td>${formatTime(result.totalTime)}</td></tr>
      <tr><td>Zielzeit</td><td class="${underTarget ? 'good' : 'bad'}">${formatTime(track.targetTime)}</td></tr>
      <tr><td>Fehler / Crashs</td><td class="${result.errors + result.crashes === 0 ? 'good' : ''}">${result.errors} / ${result.crashes}</td></tr>
      <tr><td>Perfekte Gates</td><td>${d.perfect} / ${d.gates}</td></tr>
      <tr><td>Beste Combo</td><td>${d.bestCombo}×</td></tr>
      <tr><td>Bestzeit</td><td>${formatTime(d.bestTime)}${d.isNewBest ? ' <span class="new-best">NEU!</span>' : ''}</td></tr>
    </table>
    <div class="star-rules">★ Ziel · ★★ unter Zielzeit · ★★★ zusätzlich ohne Fehler & Crash</div>
    ${d.justUnlocked ? `<div class="unlocked">Neue Strecke frei: ${d.nextName}</div>` : ''}
    ${d.hasNext && !d.nextUnlocked ? `<div class="locked-msg">Für die nächste Strecke brauchst du ${UNLOCK_STARS} Sterne.</div>` : ''}`;
  const buttons = [{ label: 'Nochmal', primary: !d.nextUnlocked || stars < 3, action: () => api.onRestart() }];
  if (d.nextUnlocked) buttons.push({ label: 'Nächste Strecke', primary: stars >= 2, action: () => api.onNext() });
  buttons.push({ label: 'Strecken', action: () => api.onMenu() });
  showOverlay({ title: 'ZIEL', titleClass: 'finish', sub: track.name, body, buttons, hint: 'Leertaste = Nochmal' });
}

// ---------- Steuerungsmodus-Anzeige synchron halten ----------
export function syncModeUi() {
  const mode = getControlMode();
  for (const b of el.ovBody.querySelectorAll('.mode-btn')) b.classList.toggle('active', b.dataset.mode === mode);
  const desc = $('ov-mode-desc');
  if (desc) desc.textContent = CONTROL_MODES[mode].desc;
  const select = $('dbg-mode');
  if (select) select.value = mode;
  const warn = $('dbg-mode-warn');
  if (warn) {
    warn.textContent = CONTROL_MODES[mode].tilt && sensor.permission === 'denied'
      ? 'Sensoren nicht freigegeben – Neigung wirkt nicht. Safari neu starten und erneut zustimmen.' : '';
  }
}

// ---------- Hochformat-Hinweis ----------
export function setRotateHint(visible) { el.rotate.hidden = !visible; }

// ---------- Debug-Panel ----------
export function toggleDebug() { el.debug.hidden = !el.debug.hidden; }

function decimalsOf(step) { const s = String(step); return s.includes('.') ? s.split('.')[1].length : 0; }

const sensorEls = {};
let fpsEl = null, resEl = null;

function buildDebugPanel() {
  const root = el.debug;
  root.innerHTML = '';
  const h = text => { const n = document.createElement('h3'); n.textContent = text; root.appendChild(n); return n; };
  const line = (label, id) => {
    const l = document.createElement('div');
    l.className = 'line';
    l.innerHTML = `<span>${label}</span><span id="${id}" class="dbg-val">–</span>`;
    root.appendChild(l);
  };

  h('Leistung');
  line('FPS', 'dbg-fps');
  line('Auflösung (Pixel Ratio)', 'dbg-res');
  fpsEl = $('dbg-fps'); resEl = $('dbg-res');

  let group = null;
  for (const [key, range] of Object.entries(CONFIG_RANGES)) {
    if (range.group !== group) { group = range.group; h(group); }
    const row = document.createElement('div');
    row.className = 'row';
    const id = `dbg-${key}`;
    const label = document.createElement('label');
    label.htmlFor = id; label.textContent = key;
    const slider = document.createElement('input');
    Object.assign(slider, { type: 'range', id, min: range.min, max: range.max, step: range.step, value: CONFIG[key] });
    const val = document.createElement('span');
    val.className = 'val';
    const fmt = v => Number(v).toFixed(decimalsOf(range.step));
    val.textContent = fmt(CONFIG[key]);
    slider.addEventListener('input', () => { CONFIG[key] = parseFloat(slider.value); val.textContent = fmt(CONFIG[key]); });
    row.append(label, slider, val);
    root.appendChild(row);
  }

  const invLine = document.createElement('label');
  invLine.className = 'line';
  invLine.innerHTML = '<span>invertPitch</span>';
  const inv = document.createElement('input');
  inv.type = 'checkbox';
  inv.checked = CONFIG.invertPitch;
  inv.addEventListener('change', () => { CONFIG.invertPitch = inv.checked; });
  invLine.appendChild(inv);
  root.appendChild(invLine);

  h('Steuerung');
  const modeLine = document.createElement('div');
  modeLine.className = 'line';
  modeLine.innerHTML = '<span>Modus</span>';
  const select = document.createElement('select');
  select.id = 'dbg-mode';
  for (const [v, def] of Object.entries(CONTROL_MODES)) {
    const o = document.createElement('option'); o.value = v; o.textContent = def.label; select.appendChild(o);
  }
  select.value = getControlMode();
  select.addEventListener('change', () => {
    setControlMode(select.value);
    if (CONTROL_MODES[getControlMode()].tilt && sensor.permission === 'unknown') requestSensorPermission().then(syncModeUi);
  });
  modeLine.appendChild(select);
  root.appendChild(modeLine);
  const warn = document.createElement('div');
  warn.id = 'dbg-mode-warn';
  warn.className = 'warn';
  root.appendChild(warn);

  h('Sensorwerte');
  const box = document.createElement('div');
  box.className = 'sensor';
  for (const [id, label] of [
    ['alpha', 'alpha'], ['beta', 'beta'], ['gamma', 'gamma'], ['angle', 'Bildschirmwinkel'],
    ['pitch', 'Kippen (relativ)'], ['roll', 'Rollen (relativ)'], ['input', 'Eingabe x / y'], ['perm', 'Berechtigung']
  ]) {
    const l = document.createElement('span'); l.textContent = label;
    const v = document.createElement('span'); v.textContent = '–';
    sensorEls[id] = v;
    box.append(l, v);
  }
  root.appendChild(box);

  const buttons = document.createElement('div');
  buttons.className = 'buttons';
  const calib = document.createElement('button');
  calib.textContent = 'Kalibrieren';
  calib.addEventListener('click', e => {
    e.currentTarget.blur();
    calibrate();
    calib.textContent = sensor.hasReading ? 'Kalibriert ✓' : 'Keine Sensordaten';
    setTimeout(() => { calib.textContent = 'Kalibrieren'; }, 1500);
  });
  const copy = document.createElement('button');
  copy.textContent = 'Werte kopieren';
  copy.addEventListener('click', async e => {
    e.currentTarget.blur();
    const json = JSON.stringify(CONFIG, null, 2);
    let ok = false;
    try { await navigator.clipboard.writeText(json); ok = true; } catch (_) {
      const ta = document.createElement('textarea');
      ta.value = json; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      try { ok = document.execCommand('copy'); } catch (_) { ok = false; }
      ta.remove();
    }
    copy.textContent = ok ? 'Kopiert ✓' : 'Fehler – siehe Konsole';
    if (!ok) console.log(json);
    setTimeout(() => { copy.textContent = 'Werte kopieren'; }, 1500);
  });
  buttons.append(calib, copy);
  root.appendChild(buttons);
}

const PERMISSION_LABELS = { unknown: 'noch nicht gefragt', granted: 'erteilt', denied: 'abgelehnt', 'not-needed': 'nicht nötig' };
const fmtDeg = v => (v == null ? '–' : `${v.toFixed(1)}°`);
function updateSensorDisplay() {
  if (el.debug.hidden) return;
  setText('s-alpha', sensorEls.alpha, fmtDeg(sensor.raw.alpha));
  setText('s-beta', sensorEls.beta, fmtDeg(sensor.raw.beta));
  setText('s-gamma', sensorEls.gamma, fmtDeg(sensor.raw.gamma));
  setText('s-angle', sensorEls.angle, `${screenAngle()}°`);
  setText('s-pitch', sensorEls.pitch, sensor.hasReading ? fmtDeg(relativePitch()) : '–');
  setText('s-roll', sensorEls.roll, sensor.hasReading ? fmtDeg(relativeRoll()) : '–');
  setText('s-input', sensorEls.input, `${input.x.toFixed(2)} / ${input.y.toFixed(2)}`);
  setText('s-perm', sensorEls.perm, PERMISSION_LABELS[sensor.permission]);
}

export function showPerformance(fps, ratio, maxRatio) {
  if (el.debug.hidden) return;
  fpsEl.textContent = Math.round(fps);
  resEl.textContent = `${ratio.toFixed(2)} / ${maxRatio.toFixed(2)}`;
}
