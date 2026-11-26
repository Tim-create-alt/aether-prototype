// Planetenoberfläche: prozedurale Berglandschaft, entlang der Flugbahn ausgeformt.
// - 'canyon': Tal mit hohen Bergwänden links und rechts
// - 'hills' : flache Hügel knapp unter der Flugbahn (darüber hinwegfliegen)
// Gipfel (peaks) stehen neben der Bahn – durch sie führen die Höhlen-Abkürzungen.
// Färbung: Höhenstufen, Gesteinsschichten, dunkle Steilwände, optional Schnee/Asche auf Gipfeln.
import * as THREE from 'three';
import { makeNoise2D, fbm, smoothstep, clamp, lerp } from './util.js';
import { makeFrame } from './path.js';
import { caveCutRadius } from './cave.js';

const DEFAULTS = {
  seed: 1,
  cell: 8,              // Rasterweite der Landschaft (Meter)
  margin: 320,          // so weit reicht die Landschaft über die Bahn hinaus
  sampleStep: 5,        // Abstand der Bahnpunkte für die Ausformung
  noiseScale: 0.0065,
  mountainBase: 18,     // Bergfuß über der Flughöhe
  mountainHeight: 75,   // zusätzliche Berghöhe
  floorDepth: 14,       // Talboden unter der Flugbahn (Canyon)
  wallRamp: 16,         // Breite des Hangs vom Talboden zur Bergwand
  hillClearance: 9,     // Hügel-Grundhöhe unter der Flugbahn
  hillBump: 4,          // Höhe der kleinen Hügel direkt unter der Bahn (±)
  hillHeight: 24,       // Höhe der Hügel weiter weg
  detail: 1.6,          // feine Unebenheiten (Meter)
  sectionBlend: 30,     // weicher Übergang zwischen Abschnitten (Meter)
  sections: [{ from: 0, to: Infinity, type: 'canyon', width: 18 }],
  peaks: []
};


function sectionAt(sections, s, blend) {
  let canyon = 0, width = 0, total = 0;
  for (const sec of sections) {
    const start = Number.isFinite(sec.from) ? smoothstep(sec.from - blend, sec.from + blend, s) : 1;
    const end = Number.isFinite(sec.to) ? 1 - smoothstep(sec.to - blend, sec.to + blend, s) : 1;
    const w = start * end;
    if (w <= 0) continue;
    canyon += (sec.type === 'canyon' ? 1 : 0) * w;
    width += (sec.width || 18) * w;
    total += w;
  }
  if (total === 0) return { canyon: 1, width: 18 };
  return { canyon: canyon / total, width: width / total };
}

// Schnelle, exakte Suche nach dem nächsten Bahnpunkt:
// Für jedes grobe Rasterfeld werden vorab nur die Bahnpunkte gemerkt, die überhaupt
// der nächste sein können (Abstand ≤ kleinster Abstand zur Feldmitte + Felddiagonale).
function makeNearest(samples, minX, minZ, maxX, maxZ) {
  const C = 32, half = C * Math.SQRT2;
  const gx = Math.ceil((maxX - minX) / C) + 1, gz = Math.ceil((maxZ - minZ) / C) + 1;
  const cand = new Array(gx * gz);
  const dist = new Float32Array(samples.length);
  for (let j = 0; j < gz; j++) {
    for (let i = 0; i < gx; i++) {
      const cx = minX + (i + 0.5) * C, cz = minZ + (j + 0.5) * C;
      let dmin = Infinity;
      for (let k = 0; k < samples.length; k++) {
        const d = Math.hypot(cx - samples[k].x, cz - samples[k].z);
        dist[k] = d;
        if (d < dmin) dmin = d;
      }
      const list = [];
      for (let k = 0; k < samples.length; k++) if (dist[k] <= dmin + half) list.push(k);
      cand[j * gx + i] = list;
    }
  }
  return function nearest(x, z) {
    const i = Math.min(gx - 1, Math.max(0, Math.floor((x - minX) / C)));
    const j = Math.min(gz - 1, Math.max(0, Math.floor((z - minZ) / C)));
    let best = Infinity, bi = 0;
    for (const k of cand[j * gx + i]) {
      const dx = x - samples[k].x, dz = z - samples[k].z;
      const d2 = dx * dx + dz * dz;
      if (d2 < best) { best = d2; bi = k; }
    }
    return { d: Math.sqrt(best), smp: samples[bi] };
  };
}

export function buildTerrain(track, mainPath, tunnels, palette) {
  const cfg = { ...DEFAULTS, ...(track.terrain || {}) };
  const samples = mainPath.samplePositions(cfg.sampleStep);
  const frame = makeFrame();
  const tmp = new THREE.Vector3();

  const peaks = cfg.peaks.map(p => {
    mainPath.toWorld(p.s, p.x, 0, frame, tmp);
    return { x: tmp.x, y: tmp.y, z: tmp.z, radius: p.radius, height: p.height };
  });

  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const p of samples) {
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
    minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z);
  }
  minX -= cfg.margin; maxX += cfg.margin; minZ -= cfg.margin; maxZ += cfg.margin;
  const nearest = makeNearest(samples, minX, minZ, maxX, maxZ);
  const cols = Math.ceil((maxX - minX) / cfg.cell) + 1;
  const rows = Math.ceil((maxZ - minZ) / cfg.cell) + 1;
  const count = cols * rows;
  const heights = new Float32Array(count);
  const baseY = new Float32Array(count);    // Flughöhe der nächsten Bahnstelle
  const noiseAt = new Float32Array(count);

  const noise = makeNoise2D(cfg.seed);
  const noise2 = makeNoise2D(cfg.seed + 101);
  const noise3 = makeNoise2D(cfg.seed + 202);
  const ns = cfg.noiseScale;

  for (let r = 0; r < rows; r++) {
    const z = minZ + r * cfg.cell;
    for (let c = 0; c < cols; c++) {
      const x = minX + c * cfg.cell;
      const { d, smp } = nearest(x, z);
      const sec = sectionAt(cfg.sections, smp.s, cfg.sectionBlend);

      const n = fbm(noise, x * ns, z * ns, 4);
      const ridge = 1 - Math.abs(2 * fbm(noise2, x * ns * 1.4, z * ns * 1.4, 3) - 1);
      const rough = 0.55 * n + 0.45 * ridge;
      const fine = (fbm(noise3, x * 0.06, z * 0.06, 2) - 0.5) * 2 * cfg.detail;
      const mountain = smp.y + cfg.mountainBase + rough * cfg.mountainHeight;

      const floor = smp.y - cfg.floorDepth + (n - 0.5) * 4;
      const wall = smoothstep(sec.width, sec.width + cfg.wallRamp, d);
      const canyonH = lerp(floor, mountain, wall);

      const bump = (noise2(x * 0.045, z * 0.045) - 0.5) * 2 * cfg.hillBump;
      const hillNear = smp.y - cfg.hillClearance + bump;
      const hillFar = smp.y - cfg.hillClearance * 0.4 + n * cfg.hillHeight + ridge * cfg.hillHeight * 0.6;
      const hillsH = lerp(hillNear, hillFar, smoothstep(sec.width, sec.width * 2.6, d));

      let h = lerp(hillsH, canyonH, sec.canyon);
      const keepClear = smoothstep(sec.width, sec.width + cfg.wallRamp, d);
      for (const p of peaks) {
        const dp = Math.hypot(x - p.x, z - p.z);
        const g = Math.exp(-(dp / p.radius) * (dp / p.radius) * 2.2);
        const peakH = p.y + cfg.mountainBase * 0.5 + p.height * g + rough * 12 * g;
        h = Math.max(h, lerp(h, peakH, keepClear));
      }
      // feine Unebenheit – nahe der Bahn nur nach unten, damit der Abstand zum Boden bleibt
      h += d < sec.width ? -Math.abs(fine) : fine;

      const idx = r * cols + c;
      heights[idx] = h;
      baseY[idx] = smp.y;
      noiseAt[idx] = n;
    }
  }

  // ---------- Felsrücken über den Höhlen (die Höhle liegt im Berg, nicht im Freien) ----------
  for (const t of tunnels) {
    const L = t.length, top = t.outer * 0.78 + 2;
    const c0 = Math.max(0, Math.floor((t.bbox.min.x - 20 - minX) / cfg.cell));
    const c1 = Math.min(cols - 1, Math.ceil((t.bbox.max.x + 20 - minX) / cfg.cell));
    const r0 = Math.max(0, Math.floor((t.bbox.min.z - 20 - minZ) / cfg.cell));
    const r1 = Math.min(rows - 1, Math.ceil((t.bbox.max.z + 20 - minZ) / cfg.cell));
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        const x = minX + c * cfg.cell, z = minZ + r * cfg.cell;
        let best = Infinity, bs = null;
        for (const smp of t.samples) {
          const dx = x - smp.pos.x, dz = z - smp.pos.z, d2 = dx * dx + dz * dz;
          if (d2 < best) { best = d2; bs = smp; }
        }
        const d = Math.sqrt(best);
        const along = smoothstep(45, 70, bs.s) * (1 - smoothstep(L - 70, L - 45, bs.s));
        const w = along * (1 - smoothstep(t.outer * 0.8, t.outer + 10, d));
        if (w <= 0) continue;
        const idx = r * cols + c;
        const coverH = bs.pos.y + top + noiseAt[idx] * 5;
        heights[idx] = Math.max(heights[idx], lerp(heights[idx], coverH, w));
      }
    }
  }

  // ---------- Färbung ----------
  const cLow = new THREE.Color(palette.terrainLow);
  const cMid = new THREE.Color(palette.terrainMid);
  const cHigh = new THREE.Color(palette.terrainHigh);
  const cRock = new THREE.Color(palette.terrainRock || palette.terrainLow);
  const cCap = palette.terrainCap != null ? new THREE.Color(palette.terrainCap) : null;
  const range = cfg.floorDepth + cfg.mountainBase + cfg.mountainHeight;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const col = new THREE.Color();
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const idx = r * cols + c;
      const h = heights[idx];
      const x = minX + c * cfg.cell, z = minZ + r * cfg.cell;
      positions[idx * 3] = x; positions[idx * 3 + 1] = h; positions[idx * 3 + 2] = z;

      const hl = heights[r * cols + Math.max(0, c - 1)], hr = heights[r * cols + Math.min(cols - 1, c + 1)];
      const hd = heights[Math.max(0, r - 1) * cols + c], hu = heights[Math.min(rows - 1, r + 1) * cols + c];
      const slope = Math.hypot(hr - hl, hu - hd) / (2 * cfg.cell);
      const steep = smoothstep(0.55, 1.3, slope);
      const t = clamp((h - (baseY[idx] - cfg.floorDepth)) / range, 0, 1) * 0.85 + noiseAt[idx] * 0.15;

      if (t < 0.5) col.lerpColors(cLow, cMid, t / 0.5);
      else col.lerpColors(cMid, cHigh, (t - 0.5) / 0.5);
      col.lerp(cRock, steep * 0.7);
      // Gesteinsschichten in den Wänden
      const strata = 1 + (palette.strata || 0) * Math.sin(h * 0.55 + noiseAt[idx] * 6) * (0.4 + steep);
      col.multiplyScalar(strata * (0.94 + noise3(x * 0.2, z * 0.2) * 0.12));
      if (cCap) col.lerp(cCap, smoothstep(0.62, 0.78, t) * (1 - steep * 0.85));
      colors[idx * 3] = col.r; colors[idx * 3 + 1] = col.g; colors[idx * 3 + 2] = col.b;
    }
  }

  const index = new Uint32Array((cols - 1) * (rows - 1) * 6);
  let k = 0;
  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < cols - 1; c++) {
      const a = r * cols + c, b = a + 1, d = a + cols, e = d + 1;
      index[k++] = a; index[k++] = d; index[k++] = b;
      index[k++] = b; index[k++] = d; index[k++] = e;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setIndex(new THREE.BufferAttribute(index, 1));
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95, metalness: 0 });
  applyTunnelCutout(mat, tunnels);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.matrixAutoUpdate = false;

  function heightAt(x, z) {
    const fc = clamp((x - minX) / cfg.cell, 0, cols - 1.001);
    const fr = clamp((z - minZ) / cfg.cell, 0, rows - 1.001);
    const c = Math.floor(fc), r = Math.floor(fr);
    const u = fc - c, v = fr - r;
    const i = r * cols + c;
    const ha = heights[i], hb = heights[i + 1], hd = heights[i + cols], he = heights[i + cols + 1];
    if (u + v <= 1) return ha + (hb - ha) * u + (hd - ha) * v;
    return he + (hd - he) * (1 - u) + (hb - he) * (1 - v);
  }

  return {
    mesh, heightAt, floorDepth: cfg.floorDepth,
    widthAt: s => sectionAt(cfg.sections, s, cfg.sectionBlend).width,
    canyonAt: s => sectionAt(cfg.sections, s, cfg.sectionBlend).canyon
  };
}

// Schneidet die Höhlenöffnungen aus der Landschaft heraus: je Öffnung drei kurze,
// gerade Zylinder entlang der (gekrümmten) Höhle. Weiter innen liegt die Höhle unter dem Felsrücken.
const CUT_PIECES = 3, CUT_LEN = 22;
function applyTunnelCutout(material, tunnels) {
  if (!tunnels.length) return;
  const cyl = [];
  for (const t of tunnels) {
    const f0 = makeFrame(), f1 = makeFrame();
    for (const fromEnd of [false, true]) {
      for (let k = 0; k < CUT_PIECES; k++) {
        const a = fromEnd ? t.length - k * CUT_LEN : k * CUT_LEN;
        const b = fromEnd ? Math.max(0, a - CUT_LEN) : Math.min(t.length, a + CUT_LEN);
        t.path.frameAt(a, f0); t.path.frameAt(b, f1);
        const start = f0.pos.clone();
        const dir = f1.pos.clone().sub(f0.pos);
        const len = dir.length();
        dir.normalize();
        // etwas über die Öffnung hinaus nach außen verlängern
        if (k === 0) start.addScaledVector(dir, -1.5);
        cyl.push({ a: start, d: dir, l: len + (k === 0 ? 3 : 1), r: caveCutRadius(t.def.radius) });
      }
    }
  }
  const MAX = cyl.length;
  const A = cyl.map(c => c.a), D = cyl.map(c => c.d), L = cyl.map(c => c.l), R = cyl.map(c => c.r);
  material.onBeforeCompile = shader => {
    shader.uniforms.uCutA = { value: A };
    shader.uniforms.uCutD = { value: D };
    shader.uniforms.uCutL = { value: L };
    shader.uniforms.uCutR = { value: R };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vTerrWorld;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvTerrWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vTerrWorld;
uniform vec3 uCutA[${MAX}];
uniform vec3 uCutD[${MAX}];
uniform float uCutL[${MAX}];
uniform float uCutR[${MAX}];`)
      .replace('void main() {', `void main() {
  for (int i = 0; i < ${MAX}; i++) {
    vec3 d = vTerrWorld - uCutA[i];
    float t = dot(d, uCutD[i]);
    if (t > 0.0 && t < uCutL[i] && length(d - uCutD[i] * t) < uCutR[i]) discard;
  }`);
  };
}
