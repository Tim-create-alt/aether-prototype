// Flugbahn: das Schiff bewegt sich entlang eines Pfads (Abstand s), gesteuert wird
// nur der seitliche (x) und vertikale (y) Versatz im mitlaufenden Koordinatensystem.
import * as THREE from 'three';

const WORLD_UP = new THREE.Vector3(0, 1, 0);

export function makeFrame() {
  return {
    pos: new THREE.Vector3(),
    tangent: new THREE.Vector3(),
    right: new THREE.Vector3(),
    up: new THREE.Vector3()
  };
}

// Kurviger Hauptpfad aus Kontrollpunkten; Frames werden einmal vorab in 1-m-Schritten berechnet
export class TrackPath {
  constructor(points, sampleStep = 1) {
    const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(p[0], p[1], p[2])), false, 'centripetal');
    this.length = curve.getLength();
    const n = Math.max(2, Math.ceil(this.length / sampleStep) + 1);
    this.n = n;
    this.step = this.length / (n - 1);
    this.data = new Float32Array(n * 12);   // pos, tangent, right, up je Sample
    const p = new THREE.Vector3(), t = new THREE.Vector3(), r = new THREE.Vector3(), u = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      const k = i / (n - 1);
      curve.getPointAt(k, p);
      curve.getTangentAt(k, t).normalize();
      r.crossVectors(t, WORLD_UP).normalize();
      u.crossVectors(r, t).normalize();
      this.data.set([p.x, p.y, p.z, t.x, t.y, t.z, r.x, r.y, r.z, u.x, u.y, u.z], i * 12);
    }
  }

  // Frame an Position s; vor dem Anfang / nach dem Ende wird geradeaus verlängert
  frameAt(s, out) {
    const d = this.data;
    if (s <= 0 || s >= this.length) {
      const i = s <= 0 ? 0 : this.n - 1;
      const extra = s <= 0 ? s : s - this.length;
      const o = i * 12;
      out.tangent.set(d[o + 3], d[o + 4], d[o + 5]);
      out.right.set(d[o + 6], d[o + 7], d[o + 8]);
      out.up.set(d[o + 9], d[o + 10], d[o + 11]);
      out.pos.set(d[o], d[o + 1], d[o + 2]).addScaledVector(out.tangent, extra);
      return out;
    }
    const f = s / this.step;
    const i = Math.min(Math.floor(f), this.n - 2);
    const k = f - i;
    const a = i * 12, b = a + 12;
    const mix = j => d[a + j] + (d[b + j] - d[a + j]) * k;
    out.pos.set(mix(0), mix(1), mix(2));
    out.tangent.set(mix(3), mix(4), mix(5)).normalize();
    out.right.set(mix(6), mix(7), mix(8)).normalize();
    out.up.set(mix(9), mix(10), mix(11)).normalize();
    return out;
  }

  toWorld(s, x, y, frame, out) {
    this.frameAt(s, frame);
    return out.copy(frame.pos).addScaledVector(frame.right, x).addScaledVector(frame.up, y);
  }

  // Rohdaten für die Landschaft: Positionen in festem Abstand
  samplePositions(step) {
    const count = Math.ceil(this.length / step) + 1;
    const out = [];
    const f = makeFrame();
    for (let i = 0; i < count; i++) {
      const s = Math.min(i * step, this.length);
      this.frameAt(s, f);
      out.push({ s, x: f.pos.x, y: f.pos.y, z: f.pos.z });
    }
    return out;
  }
}

// Gerade Strecke (Tunnel-Abkürzung) mit derselben Schnittstelle wie TrackPath
export class LinePath {
  constructor(a, b) {
    this.a = a.clone();
    this.b = b.clone();
    this.dir = b.clone().sub(a);
    this.length = this.dir.length();
    this.dir.normalize();
    this.right = new THREE.Vector3().crossVectors(this.dir, WORLD_UP).normalize();
    this.up = new THREE.Vector3().crossVectors(this.right, this.dir).normalize();
  }
  frameAt(s, out) {
    out.pos.copy(this.a).addScaledVector(this.dir, s);
    out.tangent.copy(this.dir);
    out.right.copy(this.right);
    out.up.copy(this.up);
    return out;
  }
  toWorld(s, x, y, frame, out) {
    this.frameAt(s, frame);
    return out.copy(frame.pos).addScaledVector(frame.right, x).addScaledVector(frame.up, y);
  }
}

// Ausrichtung eines Objekts entlang eines Frames (lokal −Z = Flugrichtung)
const basis = new THREE.Matrix4();
const back = new THREE.Vector3();
export function frameQuaternion(frame, out) {
  back.copy(frame.tangent).negate();
  basis.makeBasis(frame.right, frame.up, back);
  return out.setFromRotationMatrix(basis);
}
