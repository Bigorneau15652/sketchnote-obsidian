// Tests of the hand drawn look: the line keeps the shape, the fill follows it, its pen depends on the kind of fill only, and the white grows with the imperfection.
import { test } from "node:test";
import assert from "node:assert/strict";
import { handFill, handRings, HandStroke, wobbleOutline } from "../src/hand-fill";
import { elementPaths } from "../src/shape-paths";
import type { Point, StrokedElement } from "../src/elements";

const circle: Point[] = Array.from({ length: 96 }, (_, i): Point => [100 + 80 * Math.cos((i / 96) * Math.PI * 2), 100 + 80 * Math.sin((i / 96) * Math.PI * 2)]);

test(`un trait imparfait tremble autour du rond sans en changer la forme`, () => {
  assert.deepEqual(wobbleOutline(circle, 0, 3), circle);
  for (const level of [10, 25, 50]) {
    const drawn = wobbleOutline(circle, level, 3);
    const radii = drawn.map((p) => Math.hypot(p[0] - 100, p[1] - 100));
    assert.ok(Math.min(...radii) > 80 - 8 && Math.max(...radii) < 80 + 8, `${level}: ${Math.min(...radii)} ${Math.max(...radii)}`);
    const width = Math.max(...drawn.map((p) => p[0])) - Math.min(...drawn.map((p) => p[0]));
    const height = Math.max(...drawn.map((p) => p[1])) - Math.min(...drawn.map((p) => p[1]));
    assert.ok(Math.abs(width - height) < 12, `still round: ${width} ${height}`);
  }
});

// The part of the points of the circle that no stroke covers, the strokes taken as their chords (curves are cut in pieces).
function white(strokes: HandStroke[]): number {
  const segments: { a: Point; b: Point; half: number }[] = [];
  for (const s of strokes) {
    let a: Point = [0, 0];
    for (const m of s.d.matchAll(/([MLQ])([-\d.]+),([-\d.]+)(?: ([-\d.]+),([-\d.]+))?/g)) {
      const first: Point = [Number(m[2]), Number(m[3])];
      if (m[1] === `M`) {
        a = first;
        continue;
      }
      const c = first;
      const e: Point = m[1] === `L` ? first : [Number(m[4]), Number(m[5])];
      let before = a;
      for (let i = 1; i <= 6; i++) {
        const u = i / 6;
        const v = 1 - u;
        const p: Point = m[1] === `L` ? [a[0] + (e[0] - a[0]) * u, a[1] + (e[1] - a[1]) * u] : [v * v * a[0] + 2 * v * u * c[0] + u * u * e[0], v * v * a[1] + 2 * v * u * c[1] + u * u * e[1]];
        segments.push({ a: before, b: p, half: s.width / 2 });
        before = p;
      }
      a = e;
    }
  }
  let total = 0;
  let open = 0;
  for (let y = 24; y <= 176; y += 3) {
    for (let x = 24; x <= 176; x += 3) {
      if (Math.hypot(x - 100, y - 100) > 76) continue;
      total++;
      const covered = segments.some(({ a, b, half }) => {
        const dx = b[0] - a[0];
        const dy = b[1] - a[1];
        const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
        return Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy) <= half;
      });
      if (!covered) open++;
    }
  }
  return open / total;
}

test(`le remplissage uni est plein quand il est parfait et laisse de plus en plus de blanc`, () => {
  assert.equal(handFill([circle], `solid`, 0, 5), null);
  assert.equal(handFill([circle], `solid`, 3, 5), null);
  const at = (level: number): number => [1, 2, 3, 4, 5].reduce((sum, seed) => sum + white(handFill([circle], `solid`, level, seed) as HandStroke[]), 0) / 5;
  const parts = [6, 10, 20, 30, 40, 50].map(at);
  assert.ok(parts[0] < 0.04, `almost solid at first: ${parts[0]}`);
  for (let i = 1; i < parts.length; i++) assert.ok(parts[i] >= parts[i - 1] - 0.03, `more white, or nearly as much: ${parts.join(` `)}`);
  assert.ok(parts[parts.length - 1] > 0.08 && parts[parts.length - 1] < 0.5, `some white remains white: ${parts[parts.length - 1]}`);
});

test(`le type de remplissage donne la taille du feutre, pas l epaisseur du trait`, () => {
  const widths = (fillStyle: `solid` | `hachure` | `hachure-wide`, strokeWidth: number): number[] => {
    const el: StrokedElement = { id: `q`, type: `rect`, x: 0, y: 0, width: 100, height: 100, stroke: `#000000`, strokeWidth, seed: 3, roughness: 1, fill: `#ff0000`, fillStyle, fillRoughness: 1 };
    return elementPaths(el).pieces.filter((p) => p.outline !== true && p.fill === `none`).map((p) => p.strokeWidth);
  };
  for (const style of [`solid`, `hachure`, `hachure-wide`] as const) assert.deepEqual(widths(style, 1), widths(style, 16), style);
  const mean = (list: number[]): number => list.reduce((a, b) => a + b, 0) / list.length;
  assert.ok(mean(widths(`hachure`, 3)) < mean(widths(`hachure-wide`, 3)));
  assert.ok(mean(widths(`hachure-wide`, 3)) < mean(widths(`solid`, 3)));
});

test(`les traits restent separes et dans le meme sens, de plus en plus irreguliers`, () => {
  // One stroke from the start of a path to its end: its direction in degrees and the place of its middle across the hatching.
  const strokes = (level: number): { angle: number; across: number }[] =>
    (handFill([circle], `hachure-wide`, level, 4) as HandStroke[]).flatMap((s) =>
      s.d.split(`M`).slice(1).map((part) => {
        const n = (part.match(/-?\d+(\.\d+)?/g) as string[]).map(Number);
        const [x0, y0, x1, y1] = [n[0], n[1], n[n.length - 2], n[n.length - 1]];
        let angle = Math.atan2(y1 - y0, x1 - x0);
        if (angle < 0) angle += Math.PI;
        return { angle: (angle * 180) / Math.PI, across: -Math.sin(0.95) * ((x0 + x1) / 2) + Math.cos(0.95) * ((y0 + y1) / 2) };
      }),
    );
  const spread = (level: number): number => {
    const places = strokes(level).map((s) => s.across).sort((a, b) => a - b);
    const gaps = places.slice(1).map((p, i) => p - places[i]);
    const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
    return Math.sqrt(gaps.reduce((a, g) => a + (g - mean) ** 2, 0) / gaps.length);
  };
  for (const level of [0, 25, 50]) {
    const long = strokes(level).filter((_, i, all) => i > 0 && i < all.length - 1);
    assert.ok(long.length > 8);
    const angles = long.map((s) => s.angle).sort((a, b) => a - b);
    const middle = angles[Math.floor(angles.length / 2)];
    assert.ok(Math.abs(middle - 54.4) < 4, `${level}: ${middle}`);
    assert.ok(angles.filter((a) => Math.abs(a - middle) < 12).length >= angles.length * 0.85, `${level}: ${angles.join(` `)}`);
  }
  assert.ok(spread(0) < 0.5 && spread(50) > spread(20) && spread(20) > 1, `${spread(0)} ${spread(20)} ${spread(50)}`);
});

test(`le crayon trace des lignes fines de differentes intensites`, () => {
  const strokes = handFill([circle], `hachure`, 10, 4) as HandStroke[];
  assert.ok(strokes.length >= 6 && strokes.every((s) => s.width < 2 && s.opacity !== undefined && s.opacity <= 1 && s.dash !== undefined));
});

test(`le meme objet donne le meme dessin, et chaque motif remplit la forme`, () => {
  for (const style of [`hachure`, `hachure-wide`, `dots`, `grid`] as const) {
    const first = handFill([circle], style, 20, 9);
    assert.deepEqual(first, handFill([circle], style, 20, 9));
    assert.ok(first && first.length > 0, style);
  }
  assert.deepEqual(handFill([], `hachure`, 20, 9), []);
});

test(`l espacement rapproche ou ecarte les traits sans changer leur regularite`, () => {
  const count = (spacing: number): number => (handFill([circle], `hachure-wide`, 0, 4, spacing) as HandStroke[]).reduce((n, s) => n + (s.d.match(/M/g)?.length ?? 0), 0);
  assert.ok(count(0.5) > count(1) * 1.7 && count(2) < count(1) * 0.6, `${count(0.5)} ${count(1)} ${count(2)}`);
  assert.deepEqual(handFill([circle], `solid`, 20, 4, 2), handFill([circle], `solid`, 20, 4));
  const el: StrokedElement = { id: `q`, type: `rect`, x: 0, y: 0, width: 100, height: 100, stroke: `#000000`, strokeWidth: 3, seed: 3, fill: `#ff0000`, fillStyle: `hachure-wide`, fillRoughness: 0 };
  const length = (e: StrokedElement): number => elementPaths(e).pieces.filter((p) => p.outline !== true).reduce((n, p) => n + p.d.length, 0);
  assert.ok(length({ ...el, fillSpacing: 2 }) < length(el));
});

test(`l angle tourne les hachures`, () => {
  // The direction of the first long stroke, anticlockwise in degrees from the horizontal.
  const angle = (degrees: number | undefined): number => {
    const strokes = handFill([circle], `hachure-wide`, 0, 4, 1, degrees) as HandStroke[];
    const m = [...strokes[0].d.matchAll(/M([-\d.]+),([-\d.]+)L([-\d.]+),([-\d.]+)/g)].map((found) => found.slice(1).map(Number)).find(([x0, y0, x1, y1]) => Math.hypot(x1 - x0, y1 - y0) > 40) as number[];
    return (Math.round((Math.atan2(m[1] - m[3], m[2] - m[0]) * 180) / Math.PI) + 360) % 180;
  };
  for (const degrees of [0, 45, 90, 150]) assert.ok(Math.abs(angle(degrees) - degrees) <= 1 || Math.abs(angle(degrees) - degrees) >= 179, `${degrees}: ${angle(degrees)}`);
  assert.ok(Math.abs(angle(undefined) - 126) <= 1);
});

test(`les faces d un solide se hachurent, chacune depuis sa propre horizontale`, async () => {
  const { solidElement, solidGeometry, withSolid, DEFAULT_SOLID } = await import(`../src/solids`);
  const ink = { stroke: `#000000`, strokeWidth: 3, roughness: 1, fillRoughness: 1, seed: 7 };
  const box = { x: 0, y: 0, w: 200, h: 200 };
  const hatched = solidElement({ ...DEFAULT_SOLID, kind: `cube` }, box, `#ff8800`, { ...ink, fillStyle: `hachure-wide`, fillAngle: 30 }, `b`);
  assert.deepEqual([hatched.fillStyle, hatched.fillAngle, withSolid(hatched, hatched.solid ?? DEFAULT_SOLID).fillStyle], [`hachure-wide`, 30, `hachure-wide`]);
  const data = solidGeometry(hatched.solid ?? DEFAULT_SOLID, `#ff8800`).hatch();
  assert.deepEqual([data.faces.length, data.bands.length], [3, 0]);
  // The horizontal of the faces is not the same on the page: the hatching turns from one face to the next.
  const horizontals = data.faces.map((f) => Math.round((Math.atan2(f.axes[1], f.axes[0]) * 180) / Math.PI));
  assert.equal(new Set(horizontals).size > 1, true, horizontals.join(`, `));
  const pieces = elementPaths(hatched).pieces;
  assert.equal(pieces.filter((p) => p.fill === `#ffffff`).length, 3);
  for (const face of data.faces) assert.ok(pieces.some((p) => p.stroke === face.paint && p.fill === `none`), face.paint);
  const flat = solidElement({ ...DEFAULT_SOLID, kind: `cube` }, box, `#ff8800`, ink, `a`);
  assert.ok(!elementPaths(flat).pieces.some((p) => p.fill === `#ffffff`));
});

test(`les surfaces rondes se hachurent en anneaux continus, sans dépendre de l angle`, async () => {
  const { solidElement, solidGeometry, DEFAULT_SOLID } = await import(`../src/solids`);
  const ink = { stroke: `#000000`, strokeWidth: 3, roughness: 0, fillRoughness: 0, fillStyle: `hachure-wide` as const, seed: 7 };
  for (const kind of [`cylinder`, `cone`, `sphere`] as const) {
    const data = solidGeometry({ ...DEFAULT_SOLID, kind }, `#ff8800`).hatch();
    assert.ok(data.bands.length > 10, kind);
    const rings = handRings(data.bands, `hachure-wide`, 0, 1);
    assert.ok(rings.length > 1, kind);
    const made = (angle: number): string => elementPaths(solidElement({ ...DEFAULT_SOLID, kind }, { x: 0, y: 0, w: 200, h: 200 }, `#ff8800`, { ...ink, fillAngle: angle }, `k`)).pieces.filter((p) => data.bands.some((b) => b.paint === p.stroke)).map((p) => p.d).join(``);
    assert.ok(made(45).length > 100, kind);
    // The angle of the flat faces does not move the rings; their own inclination does.
    if (kind !== `cylinder`) assert.equal(made(45), made(90), kind);
    const inclined = elementPaths(solidElement({ ...DEFAULT_SOLID, kind }, { x: 0, y: 0, w: 200, h: 200 }, `#ff8800`, { ...ink, ringAngle: 30 }, `k`)).pieces.filter((p) => data.bands.some((b) => b.paint === p.stroke)).map((p) => p.d).join(``);
    assert.notEqual(inclined, made(45), kind);
  }
  // Two bands that touch: the ring goes on from one to the next.
  const [a, b] = handRings([{ quad: [[0, 0], [10, 0], [10, 100], [0, 100]], at: [[0, 0], [0.1, 0], [0.1, 1], [0, 1]], paint: `#111111` }, { quad: [[10, 0], [20, 3], [20, 103], [10, 100]], at: [[0.1, 0], [0.2, 0], [0.2, 1], [0.1, 1]], paint: `#222222` }], `hachure-wide`, 20, 5);
  const ends = (d: string, which: number): string[] => [...d.matchAll(/M([-\d.]+,[-\d.]+)L([-\d.]+,[-\d.]+)/g)].map((m) => m[which]);
  // The ends on the shared edge (x near 10) are the same on both sides.
  const shared = (d: string): string[] => [...ends(d, 1), ...ends(d, 2)].filter((p) => Math.abs(Number(p.split(`,`)[0]) - 10) < 0.5).sort();
  assert.ok(shared(a.strokes[0].d).length > 3);
  assert.deepEqual(shared(a.strokes[0].d), shared(b.strokes[0].d));
});

test(`avec la perspective, les arêtes qui s éloignent se rapprochent`, async () => {
  const { solidGeometry, DEFAULT_SOLID } = await import(`../src/solids`);
  // A box seen from above and straight ahead: its back edge is shorter than its front edge with a perspective, as long without.
  const lengths = (perspective: number): number[] => {
    const top = solidGeometry({ ...DEFAULT_SOLID, kind: `parallelepiped`, yaw: 0, pitch: 30, perspective }, `#ff8800`).hatch().faces.map((f) => [...f.d.matchAll(/(-?[\d.]+),(-?[\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])])).sort((a, b) => Math.min(...a.map((p) => p[1])) - Math.min(...b.map((p) => p[1])))[0];
    const byHeight = [...top].sort((a, b) => a[1] - b[1]);
    return [Math.abs(byHeight[0][0] - byHeight[1][0]), Math.abs(byHeight[2][0] - byHeight[3][0])];
  };
  const [back, front] = lengths(0);
  assert.ok(Math.abs(back - front) < 0.5, `${back} ${front}`);
  const [far, near] = lengths(60);
  assert.ok(far < near - 3, `${far} ${near}`);
});

test(`la profondeur n est proposée que là où elle agit`, async () => {
  const { solidShapes, DEFAULT_SOLID, DEPTH_SOLIDS, SOLID_KINDS, hasPerspectiveSetting } = await import(`../src/solids`);
  for (const kind of SOLID_KINDS) {
    const drawn = (depth: number): string => JSON.stringify(solidShapes({ ...DEFAULT_SOLID, kind, depth }, `#ff8800`));
    assert.equal(drawn(20) !== drawn(60), DEPTH_SOLIDS.includes(kind), kind);
  }
  assert.deepEqual(SOLID_KINDS.filter((k) => !hasPerspectiveSetting(k)), [`cone`, `sphere`]);
});
