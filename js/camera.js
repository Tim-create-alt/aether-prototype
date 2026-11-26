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
  const rel = new THREE.Vector3(), radialV = new THREE.Vector3();
  function keepOutOfRock(ctx) {
    if (!ctx.tunnels) return;
    for (const t of ctx.tunnels) {
      rel.copy(camera.position).sub(t.path.a);
      const along = rel.dot(t.path.dir);
      if (along < -8 || along > t.length + 8) continue;
      radialV.copy(rel).addScaledVector(t.path.dir, -along);
      const dist = radialV.length();
      const ramp = smoothstep(-8, 0, along) * (1 - smoothstep(t.length, t.length + 8, along));
      // liegt das Schiff selbst nahe der Achse (drinnen oder gerade an der Öffnung)?
      rel.copy(ctx.shipPos).sub(t.path.a);
      const shipAlong = rel.dot(t.path.dir);
      const shipRadial = rel.addScaledVector(t.path.dir, -shipAlong).length();
      const shipInside = shipRadial < t.def.radius && shipAlong > -CONFIG.cameraOffset.z - 2 && shipAlong < t.length + CONFIG.cameraOffset.z + 2;
      if (shipInside) {
        const limit = t.def.radius * 0.62;
        if (dist > limit) {
          const target = dist + (limit - dist) * ramp;
          camera.position.addScaledVector(radialV, target / dist - 1);
        }
      } else if (along >= 0 && along <= t.length && dist > 0.001 &&
                 dist < t.outerAt(radialV.x / dist, radialV.y / dist, radialV.z / dist) + 1.2) {
        const target = t.outerAt(radialV.x / dist, radialV.y / dist, radialV.z / dist) + 1.2;
        if (dist > 0.001) camera.position.addScaledVector(radialV, target / dist - 1);
      }
    }
  }

  function place(ctx) {
    const { path, s, x, y } = ctx;
    // Kameraposition: hinter dem Schiff auf der Bahn, Versatz weich nachgezogen
    path.frameAt(s - CONFIG.cameraOffset.z, frame);
    camera.position.copy(frame.pos)
      .addScaledVector(frame.right, lateral.x + CONFIG.cameraOffset.x)
      .addScaledVector(frame.up, lateral.y + CONFIG.cameraOffset.y);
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
