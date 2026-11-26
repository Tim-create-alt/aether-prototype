// Third-Person-Verfolgerkamera, die der kurvigen Bahn folgt
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { DEG, clamp, smoothFactor, smoothstep } from './util.js';
import { makeFrame } from './path.js';

export function createCameraRig(camera) {
  const frame = makeFrame();
  const look = new THREE.Vector3();
  const lateral = { x: 0, y: 0 };   // weich nachgezogener Versatz in Bahnkoordinaten
  let shakeTimer = 0;

  // Höhlen: Kamera darf nie in den Fels geraten – sonst schaut sie „hinter die Kulisse“.
  // Ist das Schiff in (oder an) der Höhle, bleibt die Kamera nahe der Höhlenachse;
  // fliegt es außen vorbei, wird die Kamera aus dem Fels herausgeschoben.
  function keepOutOfRock(ctx) {
    if (!ctx.tunnels) return;
    for (const t of ctx.tunnels) {
      const sc = t.closest(ctx.shipPos);
      const shipInside = !!sc && sc.radial < t.def.radius &&
        sc.along > -CONFIG.cameraOffset.z - 2 && sc.along < t.length + CONFIG.cameraOffset.z + 2;
      const c = t.closest(camera.position);
      if (!c || c.along < -8 || c.along > t.length + 8) continue;
      const ramp = smoothstep(-8, 0, c.along) * (1 - smoothstep(t.length, t.length + 8, c.along));
      const dist = c.radial;
      if (dist < 1e-4) continue;
      if (shipInside) {
        const limit = t.def.radius * 0.62;
        if (dist > limit) {
          const target = dist + (limit - dist) * ramp;
          const k = target / dist - 1;
          camera.position.x += c.rx * k; camera.position.y += c.ry * k; camera.position.z += c.rz * k;
        }
      } else if (c.along >= 0 && c.along <= t.length) {
        const target = t.outerAt(c) + 1.2;
        if (dist < target) {
          const k = target / dist - 1;
          camera.position.x += c.rx * k; camera.position.y += c.ry * k; camera.position.z += c.rz * k;
        }
      }
    }
  }

  // Raumstation: Kamera bleibt innerhalb der Röhre (Versatz in Bahnkoordinaten begrenzen)
  function stationLimit(ctx, camS, ox, oy) {
    if (!ctx.stations || ctx.onTunnel) return 1;
    for (const st of ctx.stations) {
      const shipIn = ctx.s > st.def.from - 2 && ctx.s < st.def.to + CONFIG.cameraOffset.z + 2;
      if (!shipIn) continue;
      const ramp = smoothstep(st.def.from - 8, st.def.from, camS) * (1 - smoothstep(st.def.to, st.def.to + 8, camS));
      const len = Math.hypot(ox, oy), limit = st.def.radius * 0.62;
      if (len > limit && ramp > 0) return 1 + (limit / len - 1) * ramp;
    }
    return 1;
  }

  function place(ctx) {
    const { path, s, x, y } = ctx;
    // Kameraposition: hinter dem Schiff auf der Bahn, Versatz weich nachgezogen
    const camS = s - CONFIG.cameraOffset.z;
    path.frameAt(camS, frame);
    let ox = lateral.x + CONFIG.cameraOffset.x, oy = lateral.y + CONFIG.cameraOffset.y;
    const k = stationLimit(ctx, camS, ox, oy);
    ox *= k; oy *= k;
    camera.position.copy(frame.pos).addScaledVector(frame.right, ox).addScaledVector(frame.up, oy);
    keepOutOfRock(ctx);
    // Blickziel: vor dem Schiff
    path.frameAt(s + CONFIG.cameraLookAhead, frame);
    look.copy(frame.pos).addScaledVector(frame.right, x).addScaledVector(frame.up, y);
    path.frameAt(s, frame);
    camera.up.copy(frame.up);
    camera.lookAt(look);
  }

  return {
    snap(ctx) {
      lateral.x = ctx.x; lateral.y = ctx.y;
      shakeTimer = 0;
      place(ctx);
    },
    // Beim Wechsel zwischen Hauptbahn und Tunnel ändert sich das Bezugssystem
    shift(dx, dy) { lateral.x += dx; lateral.y += dy; },
    shake() { shakeTimer = CONFIG.shakeDuration; },
    update(dt, ctx) {
      const k = smoothFactor(CONFIG.cameraSmoothing, dt);
      lateral.x += (ctx.x - lateral.x) * k;
      lateral.y += (ctx.y - lateral.y) * k;
      place(ctx);
      camera.rotateZ(ctx.bank * CONFIG.cameraRoll);

      if (shakeTimer > 0) {
        shakeTimer = Math.max(0, shakeTimer - dt);
        const amount = (shakeTimer / CONFIG.shakeDuration) * CONFIG.shakeAngle * DEG;
        camera.rotateX((Math.random() * 2 - 1) * amount);
        camera.rotateY((Math.random() * 2 - 1) * amount);
      }

      const boostRange = CONFIG.boostMultiplier - 1;
      const boostAmount = boostRange > 0 ? clamp((ctx.speedMult - 1) / boostRange, 0, 1) : 0;
      const fov = CONFIG.baseFov + boostAmount * CONFIG.boostFovAdd;
      if (Math.abs(camera.fov - fov) > 0.01) {
        camera.fov = fov;
        camera.updateProjectionMatrix();
      }
    }
  };
}
