// Baut aus den Streckendaten (js/tracks/*.js) die komplette 3D-Welt auf und räumt sie wieder ab.
import * as THREE from 'three';
import { CONFIG, STYLE, WORLDS } from './config.js';
import { mulberry32 } from './util.js';
import { TrackPath, makeFrame, frameQuaternion } from './path.js';
import { buildTerrain } from './terrain.js';
import { createTunnel, buildCave } from './cave.js';
import { rockGeometry, rockVariants, scatterRocks } from './rocks.js';
import { buildVeins, buildRiver, buildLightBeams, buildBeacons, buildStreaks, buildFinishPortal } from './decor.js';
import { buildStation } from './station.js';

const DEFAULT_CORRIDOR = { x: 16, up: 12, down: 12 };

// Weicher, runder Leuchtpunkt für Partikel (im Code erzeugt, keine Bilddatei)
let softDot = null;
function getSoftDot() {
  if (softDot) return softDot;
  const size = 32, data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const d = Math.hypot(x - size / 2 + 0.5, y - size / 2 + 0.5) / (size / 2);
      const a = Math.max(0, 1 - d) ** 2;
      data.set([255, 255, 255, Math.round(a * 255)], (y * size + x) * 4);
    }
  }
  softDot = new THREE.DataTexture(data, size, size);
  softDot.needsUpdate = true;
  return softDot;
}

export function buildLevel(track, scene, camera) {
  const world = { ...WORLDS[track.world], ...(track.palette || {}) };
  const seed = track.seed || 7;
  const rand = mulberry32(seed * 7919);
  const group = new THREE.Group();
  const sky = new THREE.Group();      // folgt der Kamera (Himmel, Sterne, Himmelskörper, Nebel)
  scene.add(group, sky);

  scene.background = new THREE.Color(world.background);
  scene.fog = new THREE.Fog(world.background, world.fogNear, world.fogFar);
  camera.far = world.fogFar + STYLE.cameraFarMargin;
  camera.updateProjectionMatrix();

  group.add(new THREE.AmbientLight(0xffffff, world.ambient * 0.6));
  group.add(new THREE.HemisphereLight(world.hemiSky, world.hemiGround, world.ambient));
  const sun = new THREE.DirectionalLight(world.sunColor, world.sunIntensity);
  sun.position.set(...world.sunDirection).multiplyScalar(100);
  group.add(sun);

  const main = new TrackPath(track.path);
  const corridor = { ...DEFAULT_CORRIDOR, ...(track.corridor || {}) };
  const frame = makeFrame();
  const quat = new THREE.Quaternion();

  function placeOnPath(obj, s, x = 0, y = 0) {
    main.toWorld(s, x, y, frame, obj.position);
    obj.quaternion.copy(frameQuaternion(frame, quat));
    return obj;
  }
  function freeze(obj) {
    obj.traverse(c => { c.updateMatrix(); c.matrixAutoUpdate = false; });
    return obj;
  }

  // ---------- Höhlen (kurvige Abkürzungen) ----------
  const tunnels = (track.tunnels || []).map((def, i) => {
    const t = createTunnel(def, main);
    group.add(buildCave(t, world, world, seed * 10 + i));
    return t;
  });

  // ---------- Raumstation (Galaxie) ----------
  const stations = (track.stations || []).map((def, i) => {
    group.add(buildStation(def, main, world, seed * 20 + i));
    return { def };
  });

  // ---------- Landschaft & Deko ----------
  let terrain = null;
  if (track.world === 'planet') {
    terrain = buildTerrain(track, main, tunnels, world);
    group.add(terrain.mesh);
    addPlanetDecor(group, world, main, corridor, terrain, tunnels, rand, seed);
  } else {
    addGalaxyDecor(group, world, main, corridor, rand, seed, track.asteroids || 240);
    if (world.beacons) group.add(buildBeacons(main, corridor, world.beacons, getSoftDot()));
    if (world.streaks) group.add(buildStreaks(main, corridor, world.streaks, rand));
  }
  buildSky(sky, world, track.world, rand);
  group.add(buildDust(main, track.world, world, rand));

  // ---------- Gates ----------
  const gates = (track.gates || []).map(def => {
    const mat = new THREE.MeshBasicMaterial({ color: STYLE.gate, transparent: true, opacity: STYLE.gateOpacity });
    const mesh = new THREE.Mesh(
      new THREE.TorusGeometry(def.radius, CONFIG.gateTube, STYLE.gateRadialSegments, STYLE.gateTubularSegments), mat);
    placeOnPath(mesh, def.s, def.x || 0, def.y || 0);
    group.add(mesh);
    const f = makeFrame();
    main.frameAt(def.s, f);
    return { def, mesh, mat, frame: f, state: 'pending', fade: 0, look: '', ox: def.x || 0, oy: def.y || 0 };
  }).sort((a, b) => a.def.s - b.def.s);

  // ---------- Checkpoints ----------
  const checkpoints = (track.checkpoints || []).map(def => {
    const mesh = new THREE.Mesh(
      new THREE.TorusGeometry(STYLE.checkpointRadius, 0.18, 6, 6),
      new THREE.MeshBasicMaterial({ color: STYLE.checkpoint, transparent: true, opacity: STYLE.checkpointOpacity, depthWrite: false }));
    placeOnPath(mesh, def.s, def.x || 0, def.y || 0);
    mesh.rotateZ(Math.PI / 6);
    group.add(freeze(mesh));
    return { def, mesh, reached: false };
  }).sort((a, b) => a.def.s - b.def.s);

  // ---------- Hindernisse: Felsbrocken / Felsnadeln ----------
  const rockMat = new THREE.MeshStandardMaterial({ vertexColors: false, flatShading: true, roughness: 0.95,
    color: track.world === 'planet' ? world.terrainRock : world.meteorColor });
  const obstacles = (track.obstacles || []).map((def, i) => {
    const mesh = new THREE.Mesh(rockGeometry(seed * 50 + i, 2, 0.16), rockMat);
    mesh.scale.set(def.w / 2, def.h / 2, def.d / 2);
    placeOnPath(mesh, def.s, def.x || 0, def.y || 0);
    mesh.rotateY(rand() * Math.PI);
    group.add(freeze(mesh));
    return { def };
  });

  // ---------- Boost-Zonen ----------
  const boosts = (track.boosts || []).map(def => {
    const geo = new THREE.BoxGeometry(def.w, def.h, def.d);
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
      color: STYLE.boost, transparent: true, opacity: STYLE.boostOpacity, side: THREE.DoubleSide, depthWrite: false }));
    mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color: STYLE.boost })));
    placeOnPath(mesh, def.s, def.x || 0, def.y || 0);
    group.add(freeze(mesh));
    return { def };
  });

  // ---------- Meteoriten (Hindernisse in der Galaxie) ----------
  const meteorGeos = rockVariants(seed * 100, 4, 2, 0.28);
  const meteorMat = new THREE.MeshStandardMaterial({ color: world.meteorColor || 0x8a7f78, flatShading: true,
    roughness: 0.9, emissive: 0x2a1408, emissiveIntensity: 0.35 });
  const meteors = (track.meteors || []).map((def, i) => {
    const mesh = new THREE.Mesh(meteorGeos[i % meteorGeos.length], meteorMat);
    mesh.scale.setScalar(def.radius);
    placeOnPath(mesh, def.s, def.x || 0, def.y || 0);
    const f = makeFrame();
    main.frameAt(def.s, f);
    group.add(mesh);
    const spin = new THREE.Vector3(rand() - 0.5, rand() - 0.5, rand() - 0.5).normalize();
    return { def, mesh, frame: f, spin, spinSpeed: 0.3 + rand() * 0.8, ox: def.x || 0, oy: def.y || 0 };
  });

  // ---------- Ziel: leuchtender Monolith ----------
  {
    const portal = buildFinishPortal(world.finish || 0xff4fa0);
    placeOnPath(portal, main.length + 2);
    group.add(freeze(portal));
  }

  function moveOffset(def, t) {
    if (!def.amplitude) return 0;
    return Math.sin(t * 2 * Math.PI * (def.frequency || 0.5) + (def.phase || 0)) * def.amplitude;
  }
  function updateDynamic(t, dt) {
    for (const g of gates) {
      if (g.def.type !== 'moving') continue;
      const off = moveOffset(g.def, t);
      g.ox = (g.def.x || 0) + (g.def.axis === 'x' ? off : 0);
      g.oy = (g.def.y || 0) + (g.def.axis === 'y' ? off : 0);
      g.mesh.position.copy(g.frame.pos).addScaledVector(g.frame.right, g.ox).addScaledVector(g.frame.up, g.oy);
    }
    for (const m of meteors) {
      if (m.def.amplitude) {
        const off = moveOffset(m.def, t);
        m.ox = (m.def.x || 0) + (m.def.axis === 'x' ? off : 0);
        m.oy = (m.def.y || 0) + (m.def.axis === 'y' ? off : 0);
        m.mesh.position.copy(m.frame.pos).addScaledVector(m.frame.right, m.ox).addScaledVector(m.frame.up, m.oy);
      }
      m.mesh.rotateOnAxis(m.spin, m.spinSpeed * dt);
    }
  }

  function dispose() {
    for (const root of [group, sky]) {
      root.traverse(obj => {
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) (Array.isArray(obj.material) ? obj.material : [obj.material]).forEach(m => m.dispose());
      });
      scene.remove(root);
    }
  }

  return {
    track, world, main, corridor, tunnels, stations, terrain, gates, checkpoints, obstacles, boosts, meteors,
    sky, updateDynamic, dispose
  };
}

// ---------- Planeten-Deko: Felsbrocken, Eiskristalle, Glut ----------
function addPlanetDecor(group, world, main, corridor, terrain, tunnels, rand, seed) {
  const f = makeFrame();
  const p = new THREE.Vector3();
  const nearTunnel = pos => tunnels.some(t => {
    const c = t.closest(pos);
    return c && c.along > -12 && c.along < t.length + 12 && c.radial < t.outer + 4;
  });

  if (world.veins) group.add(buildVeins(main, terrain, world.veins, rand));
  if (world.river) group.add(buildRiver(main, terrain, world.river, seed + 5));
  if (world.beams) group.add(buildLightBeams(main, terrain, world.beams, rand));

  // Felsbrocken: weit draußen beliebig groß, nahe der Bahn nur unterhalb der Flughöhe
  const placements = [];
  for (let i = 0; i < world.boulders * 3 && placements.length < world.boulders; i++) {
    const s = rand() * main.length;
    const far = rand() < 0.6;
    const lateral = (rand() < 0.5 ? -1 : 1) * (far ? corridor.x + 8 + rand() * 180 : rand() * (corridor.x + 8));
    main.toWorld(s, lateral, 0, f, p);
    const size = far ? 2 + rand() * 7 : 0.8 + rand() * 2.2;
    const ground = terrain.heightAt(p.x, p.z);
    if (!far && ground + size > f.pos.y - 4) continue;     // nichts in die Flugzone stellen
    const pos = new THREE.Vector3(p.x, ground + size * 0.25, p.z);
    if (nearTunnel(pos)) continue;
    placements.push({ position: pos, scale: new THREE.Vector3(size, size * (0.6 + rand() * 0.6), size) });
  }
  const mat = new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.95 });
  scatterRocks(group, rockVariants(seed * 7, 4, 1, 0.32), mat, placements, world.terrainRock, 0.25, rand);

  // Eiswelt: leuchtende Eiskristalle in der Landschaft
  if (world.scatter === 'crystals') {
    const count = 160;
    const mesh = new THREE.InstancedMesh(new THREE.ConeGeometry(0.6, 4, 5),
      new THREE.MeshStandardMaterial({ color: 0xbfeaff, emissive: 0x3a8cbf, emissiveIntensity: 0.5,
        flatShading: true, roughness: 0.3, transparent: true, opacity: 0.9 }), count);
    const dummy = new THREE.Object3D();
    let n = 0;
    for (let i = 0; i < count * 3 && n < count; i++) {
      const s = rand() * main.length;
      const lateral = (rand() < 0.5 ? -1 : 1) * (corridor.x + 6 + rand() * 120);
      main.toWorld(s, lateral, 0, f, p);
      const ground = terrain.heightAt(p.x, p.z);
      dummy.position.set(p.x, ground, p.z);
      if (nearTunnel(dummy.position)) continue;
      dummy.rotation.set((rand() - 0.5) * 0.6, rand() * 6, (rand() - 0.5) * 0.6);
      const sc = 0.8 + rand() * 2.2;
      dummy.scale.set(sc, sc * (0.8 + rand()), sc);
      dummy.updateMatrix();
      mesh.setMatrixAt(n++, dummy.matrix);
    }
    mesh.count = n;
    mesh.matrixAutoUpdate = false;
    group.add(mesh);
  }

  // Hohe Felsnadeln abseits der Bahn (Mondschlucht)
  if (world.scatter === 'spires') {
    const spirePlaces = [];
    for (let i = 0; i < 400 && spirePlaces.length < 70; i++) {
      const s = rand() * main.length;
      const lateral = (rand() < 0.5 ? -1 : 1) * (corridor.x + 30 + rand() * 160);
      main.toWorld(s, lateral, 0, f, p);
      const ground = terrain.heightAt(p.x, p.z);
      const pos = new THREE.Vector3(p.x, ground, p.z);
      if (nearTunnel(pos)) continue;
      const w = 4 + rand() * 7;
      spirePlaces.push({ position: pos, scale: new THREE.Vector3(w, 18 + rand() * 45, w * (0.7 + rand() * 0.5)) });
    }
    scatterRocks(group, rockVariants(seed * 11, 3, 1, 0.22), new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.9 }),
      spirePlaces, world.terrainMid, 0.2, rand);
  }

  // Vulkanwelt: glühende Teilchen über den Tälern
  if (world.scatter === 'embers') {
    const count = 900;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      main.toWorld(rand() * main.length, (rand() * 2 - 1) * 60, -terrain.floorDepth + rand() * 30, f, p);
      pos.set([p.x, p.y, p.z], i * 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const pts = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xff7a2a, size: 0.7, map: getSoftDot(),
      transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false }));
    pts.matrixAutoUpdate = false;
    group.add(pts);
  }
}

// ---------- Galaxie-Deko: Asteroidenfeld abseits der Bahn ----------
function addGalaxyDecor(group, world, main, corridor, rand, seed, count) {
  const f = makeFrame();
  const placements = [];
  const minDist = Math.max(corridor.x, corridor.up) + 18;
  const tints = [new THREE.Color(0x9a6a4a), new THREE.Color(0x6a7a9a), new THREE.Color(0x8a5a7a)];
  for (let i = 0; i < count; i++) {
    const s = rand() * main.length;
    const ang = rand() * Math.PI * 2;
    const dist = minDist + Math.pow(rand(), 1.6) * 170;
    const pos = new THREE.Vector3();
    main.toWorld(s, Math.cos(ang) * dist, Math.sin(ang) * dist, f, pos);
    const big = rand() < 0.08;
    const size = big ? 10 + rand() * 14 : 1.2 + rand() * 6;
    placements.push({
      position: pos,
      scale: new THREE.Vector3(size * (0.8 + rand() * 0.5), size * (0.6 + rand() * 0.5), size * (0.8 + rand() * 0.5)),
      tint: rand() < 0.4 ? tints[Math.floor(rand() * tints.length)] : null
    });
  }
  const mat = new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.9 });
  scatterRocks(group, rockVariants(seed * 3, 5, 1, 0.34), mat, placements, world.meteorColor || 0x8a7f78, 0.3, rand);
}

// ---------- Himmel ----------
function buildSky(sky, world, kind, rand) {
  const R = world.fogFar * 0.92;

  // Himmelskuppel mit Farbverlauf (Horizont = Nebelfarbe → Zenit)
  {
    const geo = new THREE.SphereGeometry(R * 0.97, 32, 16);
    const horizon = new THREE.Color(world.background), top = new THREE.Color(world.skyTop ?? world.background);
    const colors = new Float32Array(geo.attributes.position.count * 3);
    const c = new THREE.Color();
    for (let i = 0; i < geo.attributes.position.count; i++) {
      const y = geo.attributes.position.getY(i) / (R * 0.97);
      c.lerpColors(horizon, top, Math.pow(Math.max(0, y), 0.6));
      colors.set([c.r, c.g, c.b], i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const dome = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
      vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
    dome.renderOrder = -3;
    sky.add(dome);
  }

  // Sterne
  const count = world.stars;
  const pos = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    let x, y, z, l;
    do { x = rand() * 2 - 1; y = rand() * 2 - 1; z = rand() * 2 - 1; l = Math.hypot(x, y, z); } while (l > 1 || l < 0.1);
    if (kind === 'planet') y = Math.abs(y) * 0.9 + 0.12 * l;
    l = Math.hypot(x, y, z);
    pos.set([x / l * R, y / l * R, z / l * R], i * 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  sky.add(new THREE.Points(geo, new THREE.PointsMaterial({
    color: 0xdfefff, size: 1.6, sizeAttenuation: false, fog: false, depthWrite: false,
    transparent: kind === 'planet', opacity: kind === 'planet' ? 0.7 : 1 })));

  // Milchstraße: dichtes, farbiges Sternenband
  if (world.milkyWay) {
    const n = 2600;
    const axis = new THREE.Vector3(rand() - 0.5, 1.2, rand() - 0.5).normalize();
    const u = new THREE.Vector3(1, 0, 0).cross(axis).normalize();
    const v = axis.clone().cross(u);
    const mp = new Float32Array(n * 3), mc = new Float32Array(n * 3);
    const palette = [new THREE.Color(0xffffff), new THREE.Color(0xa8c8ff), new THREE.Color(0xffb8e8), new THREE.Color(0xffe0b0)];
    const d = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      const a = rand() * Math.PI * 2;
      const spread = (rand() + rand() + rand() - 1.5) * 0.22;
      d.copy(u).multiplyScalar(Math.cos(a)).addScaledVector(v, Math.sin(a)).addScaledVector(axis, spread).normalize();
      mp.set([d.x * R, d.y * R, d.z * R], i * 3);
      const col = palette[Math.floor(rand() * palette.length)];
      const k = 0.4 + rand() * 0.6;
      mc.set([col.r * k, col.g * k, col.b * k], i * 3);
    }
    const g2 = new THREE.BufferGeometry();
    g2.setAttribute('position', new THREE.BufferAttribute(mp, 3));
    g2.setAttribute('color', new THREE.BufferAttribute(mc, 3));
    sky.add(new THREE.Points(g2, new THREE.PointsMaterial({ vertexColors: true, size: 1.3, sizeAttenuation: false,
      fog: false, depthWrite: false, transparent: true, blending: THREE.AdditiveBlending })));
  }

  // Großer Himmelskörper mit Ring
  const b = world.skyBody;
  if (b) {
    const dir = new THREE.Vector3(...b.direction).normalize();
    const body = new THREE.Mesh(new THREE.SphereGeometry(b.radius, 32, 16),
      new THREE.MeshLambertMaterial({ color: b.color, emissive: b.color, emissiveIntensity: 0.35, fog: false }));
    body.position.copy(dir).multiplyScalar(R * 0.9);
    sky.add(body);
    if (b.ring !== false) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(b.radius * 1.35, b.radius * 1.9, 64),
        new THREE.MeshBasicMaterial({ color: b.color, fog: false, transparent: true, opacity: 0.3, side: THREE.DoubleSide }));
      ring.position.copy(body.position);
      ring.rotation.set(1.2, 0.3, 0.2);
      sky.add(ring);
    }
    // weicher Schein um den Himmelskörper
    const glowGeo = new THREE.CircleGeometry(b.radius * 2.4, 40);
    {
      const gc = new THREE.Color(b.color), alpha = b.glow ?? 0.18;
      const cols = new Float32Array(glowGeo.attributes.position.count * 4);
      for (let i = 0; i < glowGeo.attributes.position.count; i++) cols.set([gc.r, gc.g, gc.b, i === 0 ? alpha : 0], i * 4);
      glowGeo.setAttribute('color', new THREE.BufferAttribute(cols, 4));
    }
    const glow = new THREE.Mesh(glowGeo, new THREE.MeshBasicMaterial({
      vertexColors: true, fog: false, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    glow.position.copy(body.position).multiplyScalar(1.01);
    glow.lookAt(0, 0, 0);
    sky.add(glow);
  }

  // Nebelschleier (Galaxie)
  if (world.nebula) {
    world.nebula.forEach(color => {
      for (let k = 0; k < 3; k++) {
        const disc = new THREE.CircleGeometry(R * (0.3 + rand() * 0.3), 32);
        const c = new THREE.Color(color);
        const colors = new Float32Array(disc.attributes.position.count * 4);
        for (let vi = 0; vi < disc.attributes.position.count; vi++) {
          colors.set([c.r, c.g, c.b, vi === 0 ? 0.4 : 0], vi * 4);
        }
        disc.setAttribute('color', new THREE.BufferAttribute(colors, 4));
        const m = new THREE.Mesh(disc, new THREE.MeshBasicMaterial({
          vertexColors: true, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide }));
        const dir = new THREE.Vector3(rand() * 2 - 1, (rand() * 2 - 1) * 0.5, rand() * 2 - 1).normalize();
        m.position.copy(dir).multiplyScalar(R * 0.95);
        m.lookAt(0, 0, 0);
        m.renderOrder = -2;
        sky.add(m);
      }
    });
  }
  sky.traverse(o => { if (o !== sky) { o.updateMatrix(); o.matrixAutoUpdate = false; } });
}

// Schwebende Teilchen entlang der Bahn (Geschwindigkeitsgefühl)
function buildDust(main, kind, world, rand) {
  const count = kind === 'galaxy' ? 1400 : 800;
  const pos = new Float32Array(count * 3);
  const f = makeFrame();
  const p = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    const s = rand() * main.length;
    const x = (rand() * 2 - 1) * 45;
    const y = (rand() * 2 - 1) * (kind === 'galaxy' ? 35 : 14) + (kind === 'galaxy' ? 0 : 6);
    main.toWorld(s, x, y, f, p);
    pos.set([p.x, p.y, p.z], i * 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const pts = new THREE.Points(geo, new THREE.PointsMaterial({ color: world.dustColor || 0x9fdcff, size: 0.45,
    map: getSoftDot(), transparent: true, opacity: 0.85, depthWrite: false }));
  pts.matrixAutoUpdate = false;
  return pts;
}
