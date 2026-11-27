// Spiellogik: Zustände, Bewegung entlang der Bahn, Tunnel, Kollisionen, Checkpoints, Wertung
import { CONFIG, STYLE } from './config.js';
import { DEG, clamp, smoothFactor } from './util.js';
import { makeFrame, frameQuaternion } from './path.js';
import { buildLevel } from './level.js';
import { caveRockCenter } from './cave.js';
import { input, isBoostHeld, calibrate } from './input.js';
import { sfx, updateEngine } from './audio.js';
import { computeStars, recordResult, isUnlocked } from './progress.js';
import { TRACKS } from './tracks/index.js';
import * as hud from './hud.js';

export const game = {
  state: 'menu',           // menu | running | paused | crashed | finished
  trackIndex: 0,
  runTime: 0, penalty: 0,
  errors: 0, crashes: 0,
  passed: 0, perfect: 0, combo: 0, bestCombo: 0,
  boostTimer: 0, boostCharges: 0, boosting: false, speedMult: 1, inBoost: false,
  // Schiff in Bahnkoordinaten: Abstand s entlang der Bahn, Versatz x (rechts) / y (oben)
  tunnel: null, s: 0, x: 0, y: 0, vx: 0, vy: 0, mainS: 0, bank: 0, curveBank: 0,
  respawnTimer: 0, shield: 0,
  snapshot: null
};

let ctx = null;     // { scene, camera, ship, ghost, crashFx, rig }
let level = null;
const frame = makeFrame();

export function initGame(context) { ctx = context; }
export function getLevel() { return level; }
export function currentTrack() { return TRACKS[game.trackIndex]; }

// Haptik (auf iOS meist nicht verfügbar – dann wird sie einfach ignoriert)
function vibrate(ms) {
  if (!navigator.vibrate || (navigator.userActivation && !navigator.userActivation.hasBeenActive)) return;
  try { navigator.vibrate(ms); } catch (_) { /* ignorieren */ }
}

function path() { return game.tunnel ? game.tunnel.path : level.main; }

// ---------- Laden & Starten ----------
export function loadTrack(index) {
  if (level) level.dispose();
  game.trackIndex = index;
  level = buildLevel(TRACKS[index], ctx.scene, ctx.camera);
  ctx.ghost.load(TRACKS[index].id);
  resetRun();
}

function resetRun() {
  Object.assign(game, {
    runTime: 0, penalty: 0, errors: 0, crashes: 0, passed: 0, perfect: 0, combo: 0, bestCombo: 0,
    boostTimer: 0, boostCharges: 0, boosting: false, speedMult: 1, inBoost: false,
    tunnel: null, s: 0, x: 0, y: 0, vx: 0, vy: 0, mainS: 0, bank: 0, curveBank: 0, respawnTimer: 0, shield: 0
  });
  for (const g of level.gates) { g.state = 'pending'; g.fade = 0; g.look = ''; g.mesh.visible = true; g.mesh.scale.setScalar(1); }
  for (const c of level.checkpoints) c.reached = false;
  level.updateDynamic(0, 0);
  ctx.ship.body.visible = true;
  ctx.ship.body.rotation.set(0, 0, 0);
  ctx.ship.engineGlow.scale.setScalar(1);
  ctx.crashFx.clear();
  takeSnapshot(0, 0, 0);
  placeShip();
  ctx.rig.snap(cameraCtx());
  updateGateVisuals(0);
  hud.resetHud();
}

export function startRun(index) {
  if (!level || index !== game.trackIndex) loadTrack(index);
  else resetRun();
  calibrate();
  game.state = 'running';
  ctx.ghost.startRecording();
  hud.hideOverlay();
  hud.showNotice(`${TRACKS[index].name} · Zielzeit ${TRACKS[index].targetTime} s`, 2.5);
}

export function togglePause() {
  if (game.state === 'running') {
    game.state = 'paused';
    hud.showPause();
  } else if (game.state === 'paused') {
    game.state = 'running';
    hud.hideOverlay();
  }
}

export function backToMenu() {
  game.state = 'menu';
  resetRun();
  hud.showMenu(game.trackIndex);
}

// ---------- Schiff platzieren ----------
function placeShip() {
  const p = path();
  p.toWorld(game.s, game.x, game.y, frame, ctx.ship.root.position);
  frameQuaternion(frame, ctx.ship.root.quaternion);
}

function cameraCtx() {
  return { path: path(), s: game.s, x: game.x, y: game.y, bank: game.bank, speedMult: game.speedMult,
    tunnels: level.tunnels, stations: level.stations, shipPos: ctx.ship.root.position, onTunnel: !!game.tunnel };
}

// ---------- Checkpoints ----------
function takeSnapshot(s, x, y) {
  game.snapshot = {
    s, x, y,
    passed: game.passed, perfect: game.perfect, errors: game.errors,
    combo: game.combo, bestCombo: game.bestCombo, boostCharges: game.boostCharges,
    gateStates: level.gates.map(g => g.state)
  };
}

function respawn() {
  const snap = game.snapshot;
  Object.assign(game, {
    passed: snap.passed, perfect: snap.perfect, errors: snap.errors,
    combo: snap.combo, bestCombo: snap.bestCombo, boostCharges: snap.boostCharges,
    tunnel: null, s: snap.s, x: snap.x, y: snap.y, vx: 0, vy: 0, mainS: snap.s, bank: 0, curveBank: 0,
    boostTimer: 0, boosting: false, speedMult: 1, inBoost: false
  });
  level.gates.forEach((g, i) => {
    g.state = snap.gateStates[i];
    g.fade = 0; g.look = '';
    g.mesh.visible = g.state === 'pending' || g.state === 'missed';
    g.mesh.scale.setScalar(1);
  });
  ctx.ship.body.visible = true;
  ctx.ship.body.rotation.set(0, 0, 0);
  placeShip();
  ctx.rig.snap(cameraCtx());
  game.shield = CONFIG.respawnShield;
  game.state = 'running';
  sfx.respawn();
}

// ---------- Boost ----------
function updateBoost(dt) {
  game.boostTimer = Math.max(0, game.boostTimer - dt);
  const wantsBoost = isBoostHeld() && game.boostCharges > 0;
  if (wantsBoost && !game.boosting) {
    sfx.boostStart();
    vibrate(30);
  }
  game.boosting = wantsBoost;
  if (wantsBoost) game.boostCharges = Math.max(0, game.boostCharges - dt / CONFIG.boostDuration);
  const target = game.boostTimer > 0 || game.boosting ? CONFIG.boostMultiplier : 1;
  game.speedMult += (target - game.speedMult) * smoothFactor(CONFIG.boostSmoothing, dt);
}

// ---------- Hauptschleife der Logik ----------
export function update(dt) {
  if (!level) return;
  if (game.state === 'crashed') {
    game.respawnTimer -= dt;
    if (game.respawnTimer <= 0) respawn();
    return;
  }
  if (game.state !== 'running') return;

  game.runTime += dt;
  game.shield = Math.max(0, game.shield - dt);
  level.updateDynamic(game.runTime, dt);
  updateBoost(dt);

  // seitliche Bewegung mit Trägheit
  game.vx += (input.x * CONFIG.lateralSpeed - game.vx) * smoothFactor(input.x !== 0 ? CONFIG.acceleration : CONFIG.damping, dt);
  game.vy += (input.y * CONFIG.lateralSpeed - game.vy) * smoothFactor(input.y !== 0 ? CONFIG.acceleration : CONFIG.damping, dt);

  const prevS = game.s, prevX = game.x, prevY = game.y;
  const prevMainS = game.mainS;
  game.x += game.vx * dt;
  game.y += game.vy * dt;
  if (!game.tunnel) applyCorridor();
  game.s += CONFIG.forwardSpeed * game.speedMult * dt;

  // Wechsel zwischen Hauptbahn und Tunnel
  let exited = false;
  if (!game.tunnel) {
    for (const t of level.tunnels) {
      if (prevS < t.def.from && game.s >= t.def.from) {
        const dx = game.x - t.def.x, dy = game.y - (t.def.y || 0);
        if (Math.hypot(dx, dy) < t.def.radius - CONFIG.shipRadius) { enterTunnel(t, dx, dy); break; }
      }
    }
  } else if (game.s >= game.tunnel.length) {
    exitTunnel();
    exited = true;
  }
  if (!game.tunnel) game.mainS = game.s;

  placeShip();

  // Schräglage & Nase (nur Optik): Lenkung + automatische Neigung in Kurven der Bahn
  const bank = clamp(game.vx / CONFIG.lateralSpeed, -1, 1);
  const pitch = clamp(game.vy / CONFIG.lateralSpeed, -1, 1);
  const target = clamp(-curvature() * CONFIG.curveBank, -CONFIG.curveBankMax * DEG, CONFIG.curveBankMax * DEG);
  game.curveBank += (target - game.curveBank) * smoothFactor(3, dt);
  game.bank = -bank * CONFIG.maxBank * DEG + game.curveBank;
  ctx.ship.body.rotation.z = game.bank;
  ctx.ship.body.rotation.x = pitch * CONFIG.maxPitch * DEG;
  ctx.ship.engineGlow.scale.setScalar(1 + (game.speedMult - 1) * STYLE.engineBoostScale);

  // Kollisionen & Ereignisse
  if (game.tunnel) {
    if (Math.hypot(game.x, game.y) > game.tunnel.def.radius - CONFIG.shipRadius) crash('Höhlenwand berührt');
    else checkCaveRocks();
  } else {
    if (!exited) checkGates(prevMainS, prevX, prevY);
    checkCheckpoints(exited ? game.s : prevMainS);
    if (game.state === 'running') checkObstacles();
    if (game.state === 'running') checkMeteors();
    if (game.state === 'running') checkTerrain();
    if (game.state === 'running') checkTunnelWalls();
    if (game.state === 'running') checkStations();
    if (game.state === 'running') checkBoostZones();
    if (game.state === 'running' && game.s >= level.main.length) finishRun();
  }

  if (game.state === 'running' || game.state === 'finished') ctx.ghost.record(game.runTime, ctx.ship.body);
}

// Seitliche Krümmung der Bahn an der Schiffsposition (1/m, + = Rechtskurve)
const fA = makeFrame(), fB = makeFrame();
function curvature() {
  const p = path();
  p.frameAt(game.s - 6, fA);
  p.frameAt(game.s + 6, fB);
  return ((fB.tangent.x - fA.tangent.x) * fA.right.x + (fB.tangent.y - fA.tangent.y) * fA.right.y +
          (fB.tangent.z - fA.tangent.z) * fA.right.z) / 12;
}

function applyCorridor() {
  const c = level.corridor, sr = CONFIG.shipRadius;
  const maxX = c.x - sr, maxY = c.up - sr, minY = -(c.down - sr);
  if (game.x > maxX) { game.x = maxX; game.vx = Math.min(0, game.vx); }
  if (game.x < -maxX) { game.x = -maxX; game.vx = Math.max(0, game.vx); }
  if (game.y > maxY) { game.y = maxY; game.vy = Math.min(0, game.vy); }
  if (game.y < minY) { game.y = minY; game.vy = Math.max(0, game.vy); }
}

function enterTunnel(t, dx, dy) {
  game.tunnel = t;
  game.s -= t.def.from;
  game.x = dx; game.y = dy;
  ctx.rig.shift(-t.def.x, -(t.def.y || 0));
  hud.showFeedback('ABKÜRZUNG', 'boost');
  sfx.tunnel();
}

function exitTunnel() {
  const t = game.tunnel;
  game.s = t.def.to + (game.s - t.length);
  game.x += t.def.x; game.y += t.def.y || 0;
  game.tunnel = null;
  ctx.rig.shift(t.def.x, t.def.y || 0);
  // Gates auf der umflogenen Hauptstrecke zählen weder als geschafft noch als Fehler
  for (const g of level.gates) {
    if (g.state === 'pending' && g.def.s > t.def.from && g.def.s <= t.def.to) { g.state = 'skipped'; g.mesh.visible = false; }
  }
}

function checkGates(prevS, prevX, prevY) {
  const sr = CONFIG.shipRadius;
  for (const g of level.gates) {
    if (g.state !== 'pending') continue;
    if (!(prevS < g.def.s && game.s >= g.def.s)) continue;
    const t = (g.def.s - prevS) / (game.s - prevS);
    const px = prevX + (game.x - prevX) * t;
    const py = prevY + (game.y - prevY) * t;
    const dist = Math.hypot(px - g.ox, py - g.oy);
    const r = g.def.radius;
    // Mitte = perfekt (+Boost) · Rand innen bzw. Ring gestreift = geschafft (kein Boost, keine Strafe)
    // · außerhalb = verfehlt (+Strafzeit). Ringe zerstören das Schiff nicht.
    if (dist < r * CONFIG.perfectRatio) passGate(g, true);
    else if (dist <= r + sr) passGate(g, false);
    else missGate(g);
  }
}

function passGate(g, perfect) {
  g.state = 'passed';
  g.fade = CONFIG.gateFadeTime;
  game.passed++;
  if (perfect) {
    game.perfect++;
    game.combo++;
    game.bestCombo = Math.max(game.bestCombo, game.combo);
    if (game.boostCharges < CONFIG.boostMaxCharges) {
      game.boostCharges = Math.min(CONFIG.boostMaxCharges, game.boostCharges + 1);
      hud.showFeedback('PERFEKT +1 BOOST', 'perfect');
    } else {
      hud.showFeedback('PERFEKT', 'perfect');
    }
    sfx.perfect();
  } else {
    game.combo = 0;
    sfx.gate();
  }
}

function missGate(g) {
  g.state = 'missed';
  game.errors++;
  game.penalty += CONFIG.missPenalty;
  game.combo = 0;
  hud.showFeedback(`VERFEHLT +${CONFIG.missPenalty} s`, 'miss');
  sfx.miss();
}

function checkCheckpoints(prevS) {
  for (const c of level.checkpoints) {
    if (c.reached || !(prevS < c.def.s && game.s >= c.def.s)) continue;
    c.reached = true;
    takeSnapshot(c.def.s, c.def.x || 0, c.def.y || 0);
    hud.showFeedback('CHECKPOINT', 'checkpoint');
    sfx.checkpoint();
  }
}

// Kugel (Schiff) gegen Quader – in Bahnkoordinaten (s, x, y)
function sphereBoxHit(def, inflate = 0) {
  const ds = game.s - def.s, dx = game.x - (def.x || 0), dy = game.y - (def.y || 0);
  const cx = clamp(dx, -def.w / 2, def.w / 2);
  const cy = clamp(dy, -def.h / 2, def.h / 2);
  const cz = clamp(ds, -def.d / 2, def.d / 2);
  return Math.hypot(dx - cx, dy - cy, ds - cz) < CONFIG.shipRadius + inflate;
}

// Felsbrocken: Ellipsoid mit den Halbachsen w/2, h/2, d/2 (passt zur sichtbaren Felsform)
function checkObstacles() {
  const sr = CONFIG.shipRadius;
  for (const o of level.obstacles) {
    const d = o.def;
    const ex = (game.x - (d.x || 0)) / (d.w / 2 + sr);
    const ey = (game.y - (d.y || 0)) / (d.h / 2 + sr);
    const ez = (game.s - d.s) / (d.d / 2 + sr);
    if (ex * ex + ey * ey + ez * ez < 1) { crash('Felsen getroffen'); return; }
  }
}

function checkMeteors() {
  for (const m of level.meteors) {
    const ds = game.s - m.def.s;
    if (Math.abs(ds) > m.def.radius + 2) continue;
    if (Math.hypot(ds, game.x - m.ox, game.y - m.oy) < m.def.radius * 0.9 + CONFIG.shipRadius) {
      crash('Meteorit getroffen');
      return;
    }
  }
}

function checkTerrain() {
  if (!level.terrain) return;
  const p = ctx.ship.root.position;
  if (p.y - CONFIG.shipRadius < level.terrain.heightAt(p.x, p.z)) crash('Boden berührt');
}

// Außen an einer Höhle vorbei: der Fels reicht je nach Richtung unterschiedlich weit
function checkTunnelWalls() {
  const p = ctx.ship.root.position, sr = CONFIG.shipRadius;
  for (const t of level.tunnels) {
    const c = t.closest(p);
    if (!c || c.along < 0 || c.along > t.length) continue;
    // innerhalb der Öffnung (genau an der Grenze) ist kein Fels – nur der Mantel zählt
    if (c.radial >= t.def.radius - sr && c.radial < t.outerAt(c) + sr) { crash('Felswand berührt'); return; }
  }
}

// Felszapfen in der Höhle
function checkCaveRocks() {
  const t = game.tunnel;
  for (const rock of t.def.rocks || []) {
    const ds = game.s - rock.s;
    if (Math.abs(ds) > 3) continue;
    const c = caveRockCenter(t.def, rock);
    if (Math.hypot(ds * 0.8, game.x - c.x, game.y - c.y) < c.r + CONFIG.shipRadius) { crash('Felszapfen getroffen'); return; }
  }
}

// Raumstation: Wand bei Radius (in Bahnkoordinaten)
function checkStations() {
  for (const st of level.stations) {
    if (game.s < st.def.from || game.s > st.def.to) continue;
    if (Math.hypot(game.x, game.y) > st.def.radius - CONFIG.shipRadius) { crash('Stationswand berührt'); return; }
  }
}

function checkBoostZones() {
  let inside = false;
  for (const b of level.boosts) if (sphereBoxHit(b.def, -CONFIG.shipRadius)) inside = true;
  if (inside) {
    if (!game.inBoost) { hud.showFeedback('BOOST', 'boost'); sfx.boostStart(); }
    game.boostTimer = CONFIG.boostDuration;
  }
  game.inBoost = inside;
}

function crash(reason) {
  if (game.shield > 0) return;    // kurz nach dem Neustart unverwundbar
  game.state = 'crashed';
  game.crashes++;
  game.penalty += CONFIG.checkpointPenalty;
  game.boosting = false;
  game.combo = 0;
  game.respawnTimer = CONFIG.respawnDelay;
  ctx.ship.body.visible = false;
  ctx.crashFx.spawn(ctx.ship.root.position);
  ctx.rig.shake();
  hud.flash();
  hud.showFeedback(`CRASH +${CONFIG.checkpointPenalty} s`, 'miss');
  hud.showNotice(`${reason} – weiter am letzten Checkpoint`, 1.6);
  sfx.crash();
  vibrate(200);
}

function finishRun() {
  game.state = 'finished';
  game.boosting = false;
  const track = currentTrack();
  const result = { totalTime: game.runTime + game.penalty, errors: game.errors, crashes: game.crashes };
  const stars = computeStars(track, result);
  const wasNextUnlocked = game.trackIndex + 1 < TRACKS.length && isUnlocked(TRACKS, game.trackIndex + 1);
  const saved = recordResult(track, result, stars);
  if (saved.isNewBest) ctx.ghost.save(track.id);
  const hasNext = game.trackIndex + 1 < TRACKS.length;
  const nextUnlocked = hasNext && isUnlocked(TRACKS, game.trackIndex + 1);
  sfx.finish();
  hud.showFinish({
    track, stars, result,
    perfect: game.perfect, gates: level.gates.length, bestCombo: game.bestCombo,
    bestTime: saved.bestTime, isNewBest: saved.isNewBest,
    hasNext, nextUnlocked, justUnlocked: nextUnlocked && !wasNextUnlocked,
    nextName: hasNext ? TRACKS[game.trackIndex + 1].name : ''
  });
}

// ---------- Darstellung pro Frame ----------
function nextGate() {
  const cur = game.tunnel ? game.tunnel.def.to : game.s;
  for (const g of level.gates) if (g.state === 'pending' && g.def.s >= cur) return g;
  return null;
}

function setGateLook(g, look, color, opacity) {
  if (g.look === look) return;
  g.look = look;
  g.mat.color.setHex(color);
  g.mat.opacity = opacity;
  g.mesh.scale.setScalar(1);
}

let pulseTime = 0;
let pulseShield = 0;
function updateGateVisuals(dt) {
  pulseTime += dt;
  const next = nextGate();
  for (const g of level.gates) {
    if (g.state === 'pending') {
      if (g === next) {
        setGateLook(g, 'next', STYLE.gateNext, 1);
        const pulse = 0.5 + 0.5 * Math.sin(pulseTime * 2 * Math.PI * CONFIG.gatePulseFrequency);
        g.mat.opacity = CONFIG.gatePulseMinOpacity + (1 - CONFIG.gatePulseMinOpacity) * pulse;
        g.mesh.scale.setScalar(1 + CONFIG.gatePulseScale * pulse);
      } else {
        setGateLook(g, 'pending', STYLE.gate, STYLE.gateOpacity);
      }
    } else if (g.state === 'passed') {
      setGateLook(g, 'passed', STYLE.gatePassed, 1);
      g.fade = Math.max(0, g.fade - dt);
      g.mat.opacity = g.fade / CONFIG.gateFadeTime;
      g.mesh.visible = g.fade > 0;
    } else if (g.state === 'missed') {
      setGateLook(g, 'missed', STYLE.gateMissed, STYLE.gateMissedOpacity);
    }
  }
}

// Alles, was jeden Frame angezeigt/aktualisiert wird
export function render(dt) {
  if (!level) return;
  updateGateVisuals(game.state === 'paused' ? 0 : dt);
  ctx.crashFx.update(dt);
  // Schild-Leuchten: pulsiert, solange das Schiff unverwundbar ist
  const sh = ctx.ship.shield;
  sh.visible = game.shield > 0 && game.state === 'running';
  if (sh.visible) {
    pulseShield += dt;
    sh.material.opacity = (0.45 + 0.3 * Math.sin(pulseShield * 28)) * Math.min(1, game.shield / CONFIG.respawnShield * 2);
  }
  ctx.ghost.update(game.runTime, game.state === 'running' || game.state === 'paused');
  ctx.rig.update(dt, cameraCtx());
  level.sky.position.copy(ctx.camera.position);
  updateEngine(game.state === 'running', game.speedMult, Math.min(1, Math.hypot(game.vx, game.vy) / CONFIG.lateralSpeed));
  const progress = (game.tunnel
    ? game.tunnel.def.from + (game.s / game.tunnel.length) * (game.tunnel.def.to - game.tunnel.def.from)
    : game.s) / level.main.length;
  hud.updateHud(dt, {
    time: game.runTime + game.penalty,
    passed: game.passed, gates: level.gates.length,
    errors: game.errors + game.crashes, combo: game.combo,
    progress: clamp(progress, 0, 1),
    boostCharges: game.boostCharges, boosting: game.boosting,
    paused: game.state === 'paused'
  });
}
