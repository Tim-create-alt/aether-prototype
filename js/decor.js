// Leucht- und Landschaftseffekte: Neon-Bänder, Lichtadern, Fluss, Lichtfälle, Leuchtbojen,
// Lichtstreifen im All und das Monolith-Portal im Ziel. Alles aus einfacher Geometrie,
// mit unbeleuchteten (selbstleuchtenden) Materialien und weichem Schein – ohne Texturdateien.
import * as THREE from 'three';
import { makeFrame, frameQuaternion } from './path.js';
import { makeNoise2D } from './util.js';

// ---------- Grundbaustein: Band entlang einer Punktfolge ----------
// strips: [{ points: Vector3[], sides: Vector3[] (Einheitsvektoren quer zum Band), width }]
export function ribbonGeometry(strips) {
  const pos = [], index = [];
  for (const st of strips) {
    if (st.points.length < 2) continue;
    const base = pos.length / 3;
    st.points.forEach((p, i) => {
      const w = (st.widths ? st.widths[i] : st.width) / 2;
      const sd = st.sides[i];
      pos.push(p.x - sd.x * w, p.y - sd.y * w, p.z - sd.z * w, p.x + sd.x * w, p.y + sd.y * w, p.z + sd.z * w);
    });
    for (let i = 0; i < st.points.length - 1; i++) {
      const a = base + i * 2;
      index.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(index);
  return geo;
}

// Neonlinie = heller Kern + breiter, weicher Schein
export function neonRibbons(strips, color, { core = 0.45, halo = 2.4, haloOpacity = 0.22 } = {}) {
  const g = new THREE.Group();
  if (!strips.length) return g;
  const c = new THREE.Color(color);
  g.add(new THREE.Mesh(ribbonGeometry(strips.map(s => ({ ...s, width: core }))),
    new THREE.MeshBasicMaterial({ color: c.clone().lerp(new THREE.Color(0xffffff), 0.35), side: THREE.DoubleSide })));
  g.add(new THREE.Mesh(ribbonGeometry(strips.map(s => ({ ...s, width: halo }))),
    new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: haloOpacity, side: THREE.DoubleSide,
      depthWrite: false, blending: THREE.AdditiveBlending })));
  return g;
}

// ---------- Planeten ----------

// Leuchtende Linien an den Canyonwänden: waagerecht in fester Höhe (relativ zur Flugbahn),
// genau dort, wo die Wand diese Höhe erreicht – wie leuchtende Gesteinsschichten. Mit Lücken.
export function buildVeins(main, terrain, rows, rand) {
  const group = new THREE.Group();
  const f = makeFrame();
  const p = new THREE.Vector3();
  for (const row of rows) {
    const strips = [];
    for (const side of [-1, 1]) {
      let on = rand() < 0.7, left = 30 + rand() * 120;
      let pts = [], sides = [], lats = [];
      const flush = () => {
        if (pts.length > 4) {
          // seitliche Lage glätten (gleitender Mittelwert) und neu setzen
          const sm = lats.map((_, i) => {
            let sum = 0, n = 0;
            for (let k = Math.max(0, i - 3); k <= Math.min(lats.length - 1, i + 3); k++) { sum += lats[k].lat; n++; }
            return sum / n;
          });
          const smoothed = lats.map((l, i) => {
            main.toWorld(l.s, sm[i], 0, f, p);
            return new THREE.Vector3(p.x, l.y, p.z);
          });
          strips.push({ points: smoothed, sides });
        }
        pts = []; sides = []; lats = [];
      };
      for (let s = 0; s <= main.length; s += 4) {
        left -= 4;
        if (left <= 0) { flush(); on = !on; left = on ? 60 + rand() * 200 : 15 + rand() * 50; }
        if (!on || terrain.canyonAt(s) < 0.6) { flush(); continue; }
        main.frameAt(s, f);
        const y = f.pos.y + row.height;
        // von der Canyonmitte nach außen, bis die Wand die Höhe erreicht
        let found = null;
        for (let d = terrain.widthAt(s) * 0.6; d < terrain.widthAt(s) + 70; d += 0.75) {
          p.copy(f.pos).addScaledVector(f.right, side * d);
          if (terrain.heightAt(p.x, p.z) >= y) { found = d - 0.5; break; }
        }
        if (found === null || (lats.length && Math.abs(found * side - lats[lats.length - 1].lat) > 6)) { flush(); if (found === null) continue; }
        lats.push({ s, lat: side * found, y: y + 0.15 });
        pts.push(null);
        sides.push(f.right.clone());
      }
      flush();
    }
    group.add(neonRibbons(strips, row.color, { core: row.core || 0.35, halo: row.halo || 2.2, haloOpacity: 0.28 }));
  }
  return group;
}

// Fluss im Talboden (nur in Canyon-Abschnitten); Farbverlauf: Mitte hell, Ränder dunkel
export function buildRiver(main, terrain, river, seed) {
  const noise = makeNoise2D(seed);
  const f = makeFrame();
  const across = [-1, -0.7, -0.35, 0, 0.35, 0.7, 1];
  const shade = [0.35, 0.65, 0.9, 1.05, 0.9, 0.65, 0.35];
  const crustColor = river.crust ? new THREE.Color(river.crust) : null;
  const pos = [], col = [], index = [];
  const base = new THREE.Color(river.color);
  const c = new THREE.Color();
  let rowCount = 0, prevOk = false;
  for (let s = 0; s <= main.length; s += 4) {
    const ok = terrain.canyonAt(s) > 0.35;
    if (!ok) { prevOk = false; continue; }
    main.frameAt(s, f);
    const w = terrain.widthAt(s) * (river.width || 0.7) * (0.8 + 0.4 * noise(s * 0.02, 1.7));
    const y = f.pos.y - terrain.floorDepth + (river.lift || 1.4);
    const meander = (noise(s * 0.01, 4.2) - 0.5) * 6;
    const first = pos.length / 3;
    across.forEach((a, k) => {
      pos.push(f.pos.x + f.right.x * (a * w + meander), y, f.pos.z + f.right.z * (a * w + meander));
      // Strömungslinien: längliche, helle Streifen entlang der Fließrichtung
      const flow = noise(s * 0.035, a * 3.1 + 10);
      c.copy(base).multiplyScalar(shade[k] * (0.75 + flow * 0.6));
      if (flow > 0.72) c.lerp(new THREE.Color(0xffffff), (flow - 0.72) * (river.foam ?? 1.2));
      // Lava: dunkle, erstarrte Krusten
      if (crustColor) {
        const crust = noise(s * 0.05 + 30, a * 1.7);
        if (crust > 0.55) c.lerp(crustColor, Math.min(1, (crust - 0.55) * 4));
      }
      col.push(c.r, c.g, c.b);
    });
    if (prevOk) {
      const prev = first - across.length;
      for (let k = 0; k < across.length - 1; k++) {
        const a = prev + k, b = prev + k + 1, d = first + k, e = first + k + 1;
        index.push(a, d, b, b, d, e);
      }
    }
    prevOk = true;
    rowCount++;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(index);
  geo.computeVertexNormals();
  // Lava leuchtet selbst (Farben direkt, Krusten sichtbar); Wasser spiegelt das Licht
  const mat = river.unlit
    ? new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })
    : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: river.roughness ?? 0.15, metalness: 0.3,
        emissive: base, emissiveIntensity: river.glow ?? 0.3, transparent: true, opacity: 0.92, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.matrixAutoUpdate = false;
  return mesh;
}

// Senkrechte Lichtfälle an den Canyonwänden (heller Fuß, nach oben verblassend)
export function buildLightBeams(main, terrain, beams, rand) {
  const group = new THREE.Group();
  const f = makeFrame();
  const p = new THREE.Vector3();
  let placed = 0;
  for (let tries = 0; tries < beams.count * 8 && placed < beams.count; tries++) {
    const s = 40 + rand() * (main.length - 80);
    if (terrain.canyonAt(s) < 0.6) continue;
    const side = rand() < 0.5 ? -1 : 1;
    const lateral = side * (terrain.widthAt(s) + 18 + rand() * 14);
    main.toWorld(s, lateral, 0, f, p);
    const ground = terrain.heightAt(p.x, p.z);
    const h = 45 + rand() * 70, w = 2 + rand() * 5;
    const geo = new THREE.PlaneGeometry(w, h, 1, 4);
    const color = new THREE.Color(beams.colors[Math.floor(rand() * beams.colors.length)]);
    const cols = new Float32Array(geo.attributes.position.count * 4);
    for (let i = 0; i < geo.attributes.position.count; i++) {
      const t = geo.attributes.position.getY(i) / h + 0.5;            // 0 unten … 1 oben
      const edge = Math.abs(geo.attributes.position.getX(i)) > 0 ? 0.55 : 1;
      cols.set([color.r, color.g, color.b, Math.pow(1 - t, 1.6) * 0.85 * edge], i * 4);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(cols, 4));
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
      vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    m.position.set(p.x, ground + h / 2 - 2, p.z);
    m.lookAt(f.pos.x, ground + h / 2 - 2, f.pos.z);    // zur Bahn hin ausgerichtet
    m.updateMatrix();
    m.matrixAutoUpdate = false;
    group.add(m);
    placed++;
  }
  return group;
}

// ---------- Galaxie ----------

// Leuchtbojen in den vier Ecken des Flugkorridors – wie eine Landebahn, die die Kurven zeigt
export function buildBeacons(main, corridor, beacons, softDot) {
  const group = new THREE.Group();
  const f = makeFrame();
  const p = new THREE.Vector3();
  const spacing = beacons.spacing || 14;
  const corners = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
  const positions = [];
  for (let s = 10, k = 0; s < main.length - 5; s += spacing, k++) {
    for (const [cx, cy] of corners) {
      if (cy > 0 && k % 2) continue;      // oben nur jede zweite – unten die „Landebahn“
      main.toWorld(s, cx * (corridor.x + 1), cy > 0 ? corridor.up + 1 : -(corridor.down + 1), f, p);
      positions.push(p.clone());
    }
  }
  const color = new THREE.Color(beacons.color);
  const core = new THREE.InstancedMesh(new THREE.SphereGeometry(0.28, 8, 6),
    new THREE.MeshBasicMaterial({ color: color.clone().lerp(new THREE.Color(0xffffff), 0.5) }), positions.length);
  const dummy = new THREE.Object3D();
  positions.forEach((pos, i) => { dummy.position.copy(pos); dummy.updateMatrix(); core.setMatrixAt(i, dummy.matrix); });
  core.matrixAutoUpdate = false;
  group.add(core);
  const geo = new THREE.BufferGeometry().setFromPoints(positions);
  group.add(new THREE.Points(geo, new THREE.PointsMaterial({ color, size: 5, map: softDot, transparent: true,
    opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending })));

  // durchgehende Leuchtlinien unten links/rechts – zeigen den Kurvenverlauf weit voraus
  const strips = [];
  for (const cx of [-1, 1]) {
    const pts = [], sides = [];
    for (let s = 0; s <= main.length; s += 3) {
      main.toWorld(s, cx * (corridor.x + 1), -(corridor.down + 1), f, p);
      pts.push(p.clone());
      sides.push(f.up.clone().multiplyScalar(0).add(f.right));
    }
    strips.push({ points: pts, sides });
  }
  group.add(neonRibbons(strips, color, { core: 0.12, halo: 1.1, haloOpacity: 0.3 }));
  return group;
}

// Lichtstreifen vorbeiziehender Sterne: dünne, leuchtende Striche parallel zur Flugbahn
export function buildStreaks(main, corridor, streaks, rand) {
  const count = streaks.count || 700;
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.07, 0.07, 1),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.75, depthWrite: false,
      blending: THREE.AdditiveBlending }), count);
  const f = makeFrame();
  const dummy = new THREE.Object3D();
  const q = new THREE.Quaternion();
  const colors = streaks.colors.map(c => new THREE.Color(c));
  const minDist = Math.hypot(corridor.x, corridor.up) + 4;
  for (let i = 0; i < count; i++) {
    const s = rand() * main.length;
    const a = rand() * Math.PI * 2;
    const d = minDist + Math.pow(rand(), 1.5) * 60;
    main.toWorld(s, Math.cos(a) * d, Math.sin(a) * d, f, dummy.position);
    dummy.quaternion.copy(frameQuaternion(f, q));
    dummy.scale.set(1, 1, 4 + rand() * 12);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    mesh.setColorAt(i, colors[Math.floor(rand() * colors.length)]);
  }
  mesh.matrixAutoUpdate = false;
  return mesh;
}

// ---------- Ziel: leuchtender Monolith ----------
export function buildFinishPortal(color) {
  const g = new THREE.Group();
  const c = new THREE.Color(color);
  const w = 16, h = 26;
  const light = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({
    color: c.clone().lerp(new THREE.Color(0xffffff), 0.25), transparent: true, opacity: 0.82, side: THREE.DoubleSide,
    depthWrite: false }));
  g.add(light);
  for (const [sw, sh, o] of [[w + 8, h + 8, 0.3], [w + 22, h + 20, 0.14]]) {
    g.add(new THREE.Mesh(new THREE.PlaneGeometry(sw, sh), new THREE.MeshBasicMaterial({
      color: c, transparent: true, opacity: o, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending })));
  }
  g.position.y = h / 2 - 9;   // unten knapp unter der Flugbahn, oben weit darüber
  const wrap = new THREE.Group();
  wrap.add(g);
  return wrap;
}
