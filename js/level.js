// Baut aus den Streckendaten (js/tracks/*.js) die komplette 3D-Welt auf und räumt sie wieder ab.
import * as THREE from 'three';
import { CONFIG, STYLE, WORLDS } from './config.js';
import { mulberry32 } from './util.js';
import { TrackPath, LinePath, makeFrame, frameQuaternion } from './path.js';
import { buildTerrain } from './terrain.js';

const DEFAULT_CORRIDOR = { x: 16, up: 12, down: 12 };

export function buildLevel(track, scene, camera) {
  const world = { ...WORLDS[track.world], ...(track.palette || {}) };
  const rand = mulberry32((track.seed || 7) * 7919);
  const group = new THREE.Group();
  const sky = new THREE.Group();      // folgt der Kamera (Sterne, Himmelskörper, Nebel)
  scene.add(group, sky);

  scene.background = new THREE.Color(world.background);
  scene.fog = new THREE.Fog(world.background, world.fogNear, world.fogFar);
  camera.far = world.fogFar + STYLE.cameraFarMargin;
  camera.updateProjectionMatrix();

  group.add(new THREE.AmbientLight(0xffffff, world.ambient));
  const sun = new THREE.DirectionalLight(world.sunColor, world.sunIntensity);
  sun.position.set(...world.sunDirection).multiplyScalar(100);
  group.add(sun);

  const main = new TrackPath(track.path);
  const corridor = { ...DEFAULT_CORRIDOR, ...(track.corridor || {}) };
  const frame = makeFrame();
  const tmp = new THREE.Vector3();
  const quat = new THREE.Quaternion();

  // Ein Objekt an Bahnposition (s, x, y) platzieren und entlang der Bahn ausrichten
  function placeOnPath(obj, s, x = 0, y = 0) {
    main.toWorld(s, x, y, frame, obj.position);
    obj.quaternion.copy(frameQuaternion(frame, quat));
    return obj;
  }
  function freeze(obj) {
    obj.updateMatrix();
    obj.matrixAutoUpdate = false;
    obj.traverse(c => { if (c !== obj) { c.updateMatrix(); c.matrixAutoUpdate = false; } });
    return obj;
  }

  // ---------- Tunnel (gerade Abkürzungen) ----------
  const tunnels = (track.tunnels || []).map(def => {
    const a = main.toWorld(def.from, def.x, def.y || 0, frame, new THREE.Vector3());
    const b = main.toWorld(def.to, def.x, def.y || 0, frame, new THREE.Vector3());
    const path = new LinePath(a, b);
    const t = { def, path, length: path.length };
    group.add(buildTunnelMesh(path, def.radius));
    return t;
  });

  // ---------- Landschaft ----------
  let terrain = null;
  if (track.world === 'planet') {
    terrain = buildTerrain(track, main, tunnels, world);
    group.add(terrain.mesh);
  }

  // ---------- Himmel ----------
  buildSky(sky, world, track.world, rand);
  group.add(buildDust(main, track.world, rand));
  if (track.world === 'galaxy') group.add(buildAsteroidField(main, world, corridor, rand, track.asteroids || 220));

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

  // ---------- Hindernisse ----------
  const obstacles = (track.obstacles || []).map(def => {
    const geo = new THREE.BoxGeometry(def.w, def.h, def.d);
    const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
      color: STYLE.obstacle, emissive: STYLE.obstacle, emissiveIntensity: STYLE.obstacleGlow }));
    mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color: STYLE.obstacleEdge })));
    placeOnPath(mesh, def.s, def.x || 0, def.y || 0);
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
  const meteorGeoCache = new Map();
  const meteors = (track.meteors || []).map((def, i) => {
    const mesh = new THREE.Mesh(rockGeometry(1, 1, (track.seed || 1) * 100 + i, meteorGeoCache),
      new THREE.MeshStandardMaterial({ color: world.meteorColor || 0x8a7f78, flatShading: true, roughness: 0.9,
        emissive: 0x2a1408, emissiveIntensity: 0.4 }));
    mesh.scale.setScalar(def.radius);
    placeOnPath(mesh, def.s, def.x || 0, def.y || 0);
    const f = makeFrame();
    main.frameAt(def.s, f);
    group.add(mesh);
    const spin = new THREE.Vector3(rand() - 0.5, rand() - 0.5, rand() - 0.5).normalize();
    return { def, mesh, frame: f, spin, spinSpeed: 0.3 + rand() * 0.8, ox: def.x || 0, oy: def.y || 0 };
  });

  // ---------- Ziel ----------
  {
    const w = 30, h = 20, t = STYLE.finishBar;
    const mat = new THREE.MeshBasicMaterial({ color: STYLE.finish });
    const finish = new THREE.Group();
    for (const [bw, bh, x, y] of [[w, t, 0, h / 2], [w, t, 0, -h / 2], [t, h, w / 2, 0], [t, h, -w / 2, 0]]) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, t), mat);
      bar.position.set(x, y, 0);
      finish.add(bar);
    }
    finish.add(new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({
      color: STYLE.finish, transparent: true, opacity: STYLE.finishOpacity, side: THREE.DoubleSide, depthWrite: false })));
    placeOnPath(finish, main.length);
    group.add(freeze(finish));
  }

  // Bewegliche Teile: Gates mit Bewegung, Meteoriten mit Drift und Drehung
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
    track, world, main, corridor, tunnels, terrain, gates, checkpoints, obstacles, boosts, meteors,
    sky, updateDynamic, dispose
  };
}

// ---------- Bausteine ----------

function buildTunnelMesh(path, radius) {
  const g = new THREE.Group();
  const up = new THREE.Vector3(0, 1, 0);
  const q = new THREE.Quaternion().setFromUnitVectors(up, path.dir);
  const mid = path.a.clone().addScaledVector(path.dir, path.length / 2);

  const tube = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, path.length, 28, 1, true),
    new THREE.MeshStandardMaterial({ color: STYLE.tunnelWall, side: THREE.DoubleSide, roughness: 0.7,
      emissive: STYLE.tunnelWall, emissiveIntensity: 0.6 }));
  tube.position.copy(mid);
  tube.quaternion.copy(q);
  g.add(tube);

  // leuchtende Ringe innen – sorgen für Geschwindigkeitsgefühl
  const ribCount = Math.max(2, Math.floor(path.length / STYLE.tunnelRibSpacing));
  const ribs = new THREE.InstancedMesh(
    new THREE.TorusGeometry(radius * 0.97, 0.1, 6, 32),
    new THREE.MeshBasicMaterial({ color: STYLE.tunnelRib, transparent: true, opacity: 0.55 }), ribCount);
  const dummy = new THREE.Object3D();
  const ringQ = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), path.dir);
  for (let i = 0; i < ribCount; i++) {
    dummy.position.copy(path.a).addScaledVector(path.dir, (i + 0.5) * path.length / ribCount);
    dummy.quaternion.copy(ringQ);
    dummy.updateMatrix();
    ribs.setMatrixAt(i, dummy.matrix);
  }
  g.add(ribs);

  // helle Öffnungen
  for (const p of [path.a, path.b]) {
    const mouth = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.35, 8, 40),
      new THREE.MeshBasicMaterial({ color: STYLE.tunnelRib }));
    mouth.position.copy(p);
    mouth.quaternion.copy(ringQ);
    g.add(mouth);
  }
  g.traverse(o => { o.updateMatrix(); o.matrixAutoUpdate = false; });
  return g;
}

// Unregelmäßiger Felsbrocken (verformter Ikosaeder), gecacht pro Variante
function rockGeometry(radius, detail, seed, cache) {
  const key = seed % 6;
  if (cache.has(key)) return cache.get(key);
  const geo = new THREE.IcosahedronGeometry(radius, detail);
  const r = mulberry32(key * 977 + 13);
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  // gleiche Eckpunkte gleich verformen (Ikosaeder-Geometrie ist nicht indiziert)
  const offsets = new Map();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const k = `${v.x.toFixed(3)},${v.y.toFixed(3)},${v.z.toFixed(3)}`;
    if (!offsets.has(k)) offsets.set(k, 0.75 + r() * 0.45);
    v.multiplyScalar(offsets.get(k));
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  cache.set(key, geo);
  return geo;
}

function buildSky(sky, world, kind, rand) {
  const R = world.fogFar * 0.92;
  // Sterne: unendlich weit weg (folgen der Kamera), ohne Nebel
  const count = world.stars;
  const pos = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    let x, y, z;
    do {
      x = rand() * 2 - 1; y = rand() * 2 - 1; z = rand() * 2 - 1;
    } while (x * x + y * y + z * z > 1 || x * x + y * y + z * z < 0.01);
    const l = Math.hypot(x, y, z);
    y = kind === 'planet' ? Math.abs(y) * 0.9 + 0.08 : y;   // Planet: nur über dem Horizont
    pos.set([x / l * R, y / l * R, z / l * R], i * 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  sky.add(new THREE.Points(geo, new THREE.PointsMaterial({
    color: 0xdfefff, size: 1.6, sizeAttenuation: false, fog: false, depthWrite: false })));

  // Großer Himmelskörper
  const b = world.skyBody;
  if (b) {
    const dir = new THREE.Vector3(...b.direction).normalize();
    const body = new THREE.Mesh(new THREE.SphereGeometry(b.radius, 32, 16),
      new THREE.MeshBasicMaterial({ color: b.color, fog: false }));
    body.position.copy(dir).multiplyScalar(R * 0.9);
    sky.add(body);
    const ring = new THREE.Mesh(new THREE.RingGeometry(b.radius * 1.35, b.radius * 1.9, 48),
      new THREE.MeshBasicMaterial({ color: b.color, fog: false, transparent: true, opacity: 0.35, side: THREE.DoubleSide }));
    ring.position.copy(body.position);
    ring.rotation.set(1.2, 0.3, 0.2);
    sky.add(ring);
  }

  // Nebelschleier (Galaxie): weiche, farbige Scheiben am Himmel
  if (world.nebula) {
    world.nebula.forEach((color, i) => {
      for (let k = 0; k < 2; k++) {
        const disc = new THREE.CircleGeometry(R * (0.35 + rand() * 0.25), 32);
        const c = new THREE.Color(color);
        const colors = new Float32Array(disc.attributes.position.count * 4);
        for (let v = 0; v < disc.attributes.position.count; v++) {
          const center = v === 0;
          colors.set([c.r, c.g, c.b, center ? 0.45 : 0], v * 4);
        }
        disc.setAttribute('color', new THREE.BufferAttribute(colors, 4));
        const m = new THREE.Mesh(disc, new THREE.MeshBasicMaterial({
          vertexColors: true, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide }));
        const dir = new THREE.Vector3(rand() * 2 - 1, (rand() * 2 - 1) * 0.5, rand() * 2 - 1).normalize();
        m.position.copy(dir).multiplyScalar(R * 0.95);
        m.lookAt(0, 0, 0);
        m.renderOrder = -1;
        sky.add(m);
      }
    });
  }
  sky.traverse(o => { if (o !== sky) { o.updateMatrix(); o.matrixAutoUpdate = false; } });
}

// Schwebende Staubteilchen entlang der Bahn (Geschwindigkeitsgefühl)
function buildDust(main, kind, rand) {
  const count = kind === 'galaxy' ? 1400 : 700;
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
  const pts = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0x9fdcff, size: 0.3 }));
  pts.matrixAutoUpdate = false;
  return pts;
}

// Viele Felsbrocken abseits der Bahn (nur Kulisse, keine Kollision)
function buildAsteroidField(main, world, corridor, rand, count) {
  const geo = new THREE.IcosahedronGeometry(1, 0);
  const mesh = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({
    color: world.meteorColor || 0x8a7f78, flatShading: true, roughness: 0.95 }), count);
  const f = makeFrame();
  const dummy = new THREE.Object3D();
  const minDist = Math.max(corridor.x, corridor.up) + 18;
  for (let i = 0; i < count; i++) {
    const s = rand() * main.length;
    const ang = rand() * Math.PI * 2;
    const dist = minDist + rand() * 150;
    main.toWorld(s, Math.cos(ang) * dist, Math.sin(ang) * dist, f, dummy.position);
    dummy.rotation.set(rand() * 6, rand() * 6, rand() * 6);
    dummy.scale.set(1.5 + rand() * 9, 1.5 + rand() * 7, 1.5 + rand() * 9);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  }
  mesh.matrixAutoUpdate = false;
  return mesh;
}
