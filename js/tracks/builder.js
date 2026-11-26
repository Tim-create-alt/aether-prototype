// Baukasten für Strecken: die Flugbahn wird aus Geraden und Kurven zusammengesetzt.
// Jeder Abschnitt kann eine Marke setzen; Gates, Tunnel usw. werden relativ zu Marken platziert.
//
//   { straight: 120 }                       – geradeaus (Meter)
//   { turn: 40, radius: 90 }                – Kurve, + = links, − = rechts (Grad)
//   … beide optional mit  dy: 12            – Höhenänderung über den Abschnitt (weich)
//   … und  mark: 'name'                     – Marke am Abschnittsanfang (marks.name)
//   … und  markEnd: 'name'                  – Marke am Abschnittsende
//
// Marken sind Strecken-Meter (s) entlang der echten 3D-Flugbahn.
// Tunnel-Anfang und -Ende liegen immer in geraden, ebenen Abschnitten.

const STEP = 10;

export function buildPath(segments) {
  let x = 0, y = 0, z = 0, yaw = 0, dist = 0;
  const points = [[x, y, z]];
  const marks = {};

  for (const seg of segments) {
    if (seg.mark) marks[seg.mark] = dist;
    const isTurn = typeof seg.turn === 'number';
    const length = isTurn ? Math.abs(seg.turn) * Math.PI / 180 * seg.radius : seg.straight;
    const steps = Math.max(1, Math.round(length / STEP));
    const ds = length / steps;
    const turnPerStep = isTurn ? (seg.turn * Math.PI / 180) / steps : 0;
    const y0 = y, dy = seg.dy || 0;
    for (let i = 1; i <= steps; i++) {
      yaw += turnPerStep / 2;                      // Mittelpunktverfahren: genaue Kreisbögen
      const nx = x - Math.sin(yaw) * ds;
      const nz = z - Math.cos(yaw) * ds;
      yaw += turnPerStep / 2;
      const t = i / steps;
      const ny = y0 + dy * t * t * (3 - 2 * t);
      dist += Math.hypot(nx - x, ny - y, nz - z);
      x = nx; y = ny; z = nz;
      points.push([x, y, z]);
    }
    if (seg.markEnd) marks[seg.markEnd] = dist;
  }
  marks.end = dist;
  return { points, marks, length: dist };
}
