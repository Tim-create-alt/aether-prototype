// Planetenoberfläche: prozedurale Berglandschaft, entlang der Flugbahn ausgeformt.
// - 'canyon': Tal mit hohen Bergwänden links und rechts
// - 'hills' : flache Hügel knapp unter der Flugbahn (darüber hinwegfliegen)
// Gipfel (peaks) stehen neben der Bahn – durch sie führen die Tunnel-Abkürzungen.
import * as THREE from 'three';
import { makeNoise2D, fbm, smoothstep, clamp, lerp } from './util.js';
import { makeFrame } from './path.js';

const DEFAULTS = {
  seed: 1,
  cell: 10,             // Rasterweite der Landschaft (Meter)
  margin: 240,          // so weit reicht die Landschaft über die Bahn hinaus
  sampleStep: 5,        // Abstand der Bahnpunkte für die Ausformung
  noiseScale: 0.0065,
  mountainBase: 18,     // Bergfuß über der Flughöhe
  mountainHeight: 75,   // zusätzliche Berghöhe
  floorDepth: 14,       // Talboden unter der Flugbahn (Canyon)
  wallRamp: 16,         // Breite des Hangs vom Talboden zur Bergwand
  hillClearance: 9,     // Hügel-Grundhöhe unter der Flugbahn
  hillBump: 4,          // Höhe der kleinen Hügel direkt unter der Bahn (±)
  hillHeight: 24,       // Höhe der Hügel weiter weg
  sectionBlend: 30,     // weicher Übergang zwischen Abschnitten (Meter)
  sections: [{ from: 0, to: Infinity, type: 'canyon', width: 18 }],
  peaks: []
};

const MAX_TUNNELS = 4;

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

export function buildTerrain(track, mainPath, tunnels, palette) {
  const cfg = { ...DEFAULTS, ...(track.terrain || {}) };
  const samples = mainPath.samplePositions(cfg.sampleStep);
  const frame = makeFrame();
  const tmp = new THREE.Vector3();

  // Gipfel in Weltkoordinaten
  const peaks = cfg.peaks.map(p => {
    mainPath.toWorld(p.s, p.x, 0, frame, tmp);
    return { x: tmp.x, y: tmp.y, z: tmp.z, radius: p.radius, height: p.height };
  });

  // Ausdehnung
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const p of samples) {
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
    minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z);
  }
  minX -= cfg.margin; maxX += cfg.margin; minZ -= cfg.margin; maxZ += cfg.margin;
  const cols = Math.ceil((maxX - minX) / cfg.cell) + 1;
  const rows = Math.ceil((maxZ - minZ) / cfg.cell) + 1;
  const heights = new Float32Array(cols * rows);
  const shade = new Float32Array(cols * rows);   // 0…1 für die Färbung

  const noise = makeNoise2D(cfg.seed);
  const noise2 = makeNoise2D(cfg.seed + 101);
  const ns = cfg.noiseScale;
  const sx = new Float32Array(samples.length), sz = new Float32Array(samples.length);
  samples.forEach((p, i) => { sx[i] = p.x; sz[i] = p.z; });

  for (let r = 0; r < rows; r++) {
    const z = minZ + r * cfg.cell;
    for (let c = 0; c < cols; c++) {
      const x = minX + c * cfg.cell;
      // nächster Bahnpunkt (waagerecht)
      let best = Infinity, bi = 0;
      for (let i = 0; i < sx.length; i++) {
        const dx = x - sx[i], dz = z - sz[i];
        const d2 = dx * dx + dz * dz;
        if (d2 < best) { best = d2; bi = i; }
      }
      const d = Math.sqrt(best);
      const smp = samples[bi];
      const sec = sectionAt(cfg.sections, smp.s, cfg.sectionBlend);

      const n = fbm(noise, x * ns, z * ns, 4);
      const ridge = 1 - Math.abs(2 * fbm(noise2, x * ns * 1.4, z * ns * 1.4, 3) - 1);
      const rough = 0.55 * n + 0.45 * ridge;
      const mountain = smp.y + cfg.mountainBase + rough * cfg.mountainHeight;

      // Canyon: Talboden → steile Wände
      const floor = smp.y - cfg.floorDepth + (n - 0.5) * 4;
      const wall = smoothstep(sec.width, sec.width + cfg.wallRamp, d);
      const canyonH = lerp(floor, mountain, wall);

      // Hügel: dicht unter der Bahn, weiter weg höher
      const bump = (noise2(x * 0.045, z * 0.045) - 0.5) * 2 * cfg.hillBump;
      const hillNear = smp.y - cfg.hillClearance + bump;
      const hillFar = smp.y - cfg.hillClearance * 0.4 + n * cfg.hillHeight + ridge * cfg.hillHeight * 0.6;
      const hillsH = lerp(hillNear, hillFar, smoothstep(sec.width, sec.width * 2.6, d));

      let h = lerp(hillsH, canyonH, sec.canyon);

      // Gipfel neben der Bahn (die Bahn selbst bleibt frei)
      const keepClear = smoothstep(sec.width, sec.width + cfg.wallRamp, d);
      for (const p of peaks) {
        const dp = Math.hypot(x - p.x, z - p.z);
        const g = Math.exp(-(dp / p.radius) * (dp / p.radius) * 2.2);
        const peakH = p.y + cfg.mountainBase * 0.5 + p.height * g + rough * 12 * g;
        h = Math.max(h, lerp(h, peakH, keepClear));
      }

      const idx = r * cols + c;
      heights[idx] = h;
      const range = cfg.floorDepth + cfg.mountainBase + cfg.mountainHeight;
      shade[idx] = clamp((h - (smp.y - cfg.floorDepth)) / range, 0, 1) * 0.85 + n * 0.15;
    }
  }

  // Geometrie
  const positions = new Float32Array(cols * rows * 3);
  const colors = new Float32Array(cols * rows * 3);
  const cLow = new THREE.Color(palette.terrainLow);
  const cMid = new THREE.Color(palette.terrainMid);
  const cHigh = new THREE.Color(palette.terrainHigh);
  const col = new THREE.Color();
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const idx = r * cols + c;
      positions[idx * 3] = minX + c * cfg.cell;
      positions[idx * 3 + 1] = heights[idx];
      positions[idx * 3 + 2] = minZ + r * cfg.cell;
      const t = shade[idx];
      if (t < 0.5) col.lerpColors(cLow, cMid, t / 0.5);
      else col.lerpColors(cMid, cHigh, (t - 0.5) / 0.5);
      colors[idx * 3] = col.r; colors[idx * 3 + 1] = col.g; colors[idx * 3 + 2] = col.b;
    }
  }
  const index = [];
  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < cols - 1; c++) {
      const a = r * cols + c, b = a + 1, d = a + cols, e = d + 1;
      index.push(a, d, b, b, d, e);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setIndex(index);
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
    // gleiche Dreiecksaufteilung wie das Mesh (a-d-b / b-d-e)
    const ha = heights[i], hb = heights[i + 1], hd = heights[i + cols], he = heights[i + cols + 1];
    if (u + v <= 1) return ha + (hb - ha) * u + (hd - ha) * v;
    return he + (hd - he) * (1 - u) + (hb - he) * (1 - v);
  }

  return { mesh, heightAt };
}

// Schneidet die Tunnelröhren aus der Landschaft heraus, damit die Öffnungen sichtbar sind
function applyTunnelCutout(material, tunnels) {
  if (!tunnels.length) return;
  const A = [], D = [], L = [], R = [];
  for (let i = 0; i < MAX_TUNNELS; i++) {
    const t = tunnels[i];
    A.push(t ? t.path.a.clone() : new THREE.Vector3());
    D.push(t ? t.path.dir.clone() : new THREE.Vector3(0, 0, 1));
    L.push(t ? t.path.length : 0);
    R.push(t ? t.def.radius * 1.04 : 0);
  }
  material.onBeforeCompile = shader => {
    shader.uniforms.uTunA = { value: A };
    shader.uniforms.uTunDir = { value: D };
    shader.uniforms.uTunLen = { value: L };
    shader.uniforms.uTunR = { value: R };
    shader.uniforms.uTunCount = { value: Math.min(tunnels.length, MAX_TUNNELS) };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vTerrWorld;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvTerrWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vTerrWorld;
uniform vec3 uTunA[${MAX_TUNNELS}];
uniform vec3 uTunDir[${MAX_TUNNELS}];
uniform float uTunLen[${MAX_TUNNELS}];
uniform float uTunR[${MAX_TUNNELS}];
uniform int uTunCount;`)
      .replace('void main() {', `void main() {
  for (int i = 0; i < ${MAX_TUNNELS}; i++) {
    if (i >= uTunCount) break;
    vec3 d = vTerrWorld - uTunA[i];
    float t = dot(d, uTunDir[i]);
    if (t > 0.0 && t < uTunLen[i] && length(d - uTunDir[i] * t) < uTunR[i]) discard;
  }`);
  };
}
