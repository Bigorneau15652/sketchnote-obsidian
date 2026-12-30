import { test } from "node:test";
import assert from "node:assert/strict";
import { StrokedElement } from "../src/elements";
import { elementPaths } from "../src/shape-paths";

const base = { stroke: `#112233`, strokeWidth: 3, roughness: 1, seed: 42 };
const all: StrokedElement[] = [
  { id: `a`, type: `rect`, x: 10, y: 10, width: 100, height: 60, ...base },
  { id: `b`, type: `ellipse`, cx: 50, cy: 50, rx: 40, ry: 20, angle: 30, ...base },
  { id: `c`, type: `diamond`, x: 0, y: 0, width: 80, height: 50, ...base },
  { id: `d`, type: `line`, points: [[0, 0], [50, 20], [90, 5]], ...base },
  { id: `e`, type: `arrow`, points: [[0, 0], [80, 40]], ...base },
  { id: `f`, type: `freedraw`, points: [[0, 0], [5, 3], [10, 9], [18, 12], [30, 10]], ...base },
  { id: `g`, type: `rect`, x: 0, y: 0, width: 50, height: 50, fill: `#ff0000`, fillStyle: `hachure`, ...base },
  { id: `h`, type: `ellipse`, cx: 20, cy: 20, rx: 10, ry: 10, fill: `#00ff00`, fillStyle: `solid`, ...base },
];

test(`chaque type d'element donne au moins un trace fait seulement de commandes et de nombres`, () => {
  for (const el of all) {
    const { pieces } = elementPaths(el);
    assert.ok(pieces.length > 0, el.type);
    for (const p of pieces) {
      assert.ok(/^[MLCQTZmlcqtz0-9eE.,\s+-]+$/.test(p.d), `${el.type} : ${p.d.slice(0, 60)}`);
      assert.ok(Number.isFinite(p.strokeWidth));
    }
  }
});

test(`le meme element donne toujours le meme dessin`, () => {
  for (const el of all) {
    const a = JSON.stringify(elementPaths({ ...el } as StrokedElement));
    const b = JSON.stringify(elementPaths({ ...el } as StrokedElement));
    assert.equal(a, b, el.type);
  }
});

test(`une autre graine ou une autre rugosite change le dessin`, () => {
  const rect = all[0];
  const other = JSON.stringify(elementPaths({ ...rect, seed: 43 } as StrokedElement));
  const clean = JSON.stringify(elementPaths({ ...rect, roughness: 0 } as StrokedElement));
  const same = JSON.stringify(elementPaths(rect));
  assert.notEqual(same, other);
  assert.notEqual(same, clean);
});

test(`un element tourne donne une rotation autour de son centre`, () => {
  assert.equal(elementPaths(all[1]).transform, `rotate(30 50 50)`);
  assert.equal(elementPaths(all[0]).transform, null);
});

test(`une fleche a des traits en plus pour sa pointe`, () => {
  const line = elementPaths({ id: `x`, type: `line`, points: [[0, 0], [80, 40]], ...base }).pieces.length;
  const arrow = elementPaths(all[4]).pieces.length;
  assert.ok(arrow > line);
});

test(`un remplissage uni ou hachure ajoute un trace avec la couleur du remplissage`, () => {
  const hatch = elementPaths(all[6]).pieces;
  assert.ok(hatch.some((p) => p.stroke === `#ff0000` || p.fill === `#ff0000`));
  const solid = elementPaths(all[7]).pieces;
  assert.ok(solid.some((p) => p.fill === `#00ff00` || p.stroke === `#00ff00`), `la couleur plate ou les traits du coloriage`);
  const none = elementPaths(all[0]).pieces;
  assert.ok(none.every((p) => p.fill === `none`));
});

test(`le trait libre est un contour rempli de la couleur du trait`, () => {
  const { pieces } = elementPaths(all[5]);
  assert.equal(pieces.length, 1);
  assert.equal(pieces[0].fill, `#112233`);
  assert.equal(pieces[0].stroke, `none`);
});

test(`les traces sont gardes pour un meme element`, () => {
  assert.equal(elementPaths(all[0]), elementPaths(all[0]));
});

test(`la transparence ne touche que le remplissage et jamais le trait`, () => {
  const solid = elementPaths({ id: `s`, type: `rect`, x: 0, y: 0, width: 50, height: 50, fill: `#ff0000`, fillStyle: `solid`, fillOpacity: 0.3, ...base } as StrokedElement).pieces;
  const outline = solid.filter((p) => p.stroke === base.stroke);
  // The fill is a flat colour or the strokes of the colouring (a stroke of the colour of the fill).
  const fill = solid.filter((p) => p.fill === `#ff0000` || p.stroke === `#ff0000`);
  assert.ok(outline.length > 0 && fill.length > 0);
  assert.ok(outline.every((p) => p.opacity === 1), `outline stays opaque`);
  assert.ok(fill.every((p) => p.opacity === 0.3), `fill takes the opacity`);
  const hatch = elementPaths({ id: `h`, type: `ellipse`, cx: 30, cy: 30, rx: 20, ry: 20, fill: `#00aa00`, fillStyle: `hachure`, fillOpacity: 0.5, ...base } as StrokedElement).pieces;
  assert.ok(hatch.some((p) => p.stroke === `#00aa00` && p.opacity > 0 && p.opacity <= 0.5), `hatching takes the opacity`);
  assert.ok(hatch.some((p) => p.stroke === base.stroke && p.opacity === 1), `outline of the hatched shape stays opaque`);
  const opaque = elementPaths({ id: `o`, type: `rect`, x: 0, y: 0, width: 50, height: 50, fill: `#ff0000`, fillStyle: `solid`, ...base } as StrokedElement).pieces;
  assert.ok(opaque.every((p) => p.opacity === 1));
});

test(`le remplissage uni est un coloriage : des traits quand il y a de l'imperfection, une couleur plate sans imperfection`, () => {
  const make = (roughness: number): StrokedElement => ({ id: `c`, type: `rect`, x: 0, y: 0, width: 80, height: 60, fill: `#3366cc`, fillStyle: `solid`, ...base, roughness } as StrokedElement);
  const perfect = elementPaths(make(0)).pieces;
  assert.ok(perfect.some((p) => p.fill === `#3366cc`), `sans imperfection : couleur plate`);
  assert.ok(!perfect.some((p) => p.stroke === `#3366cc`));
  // Up to 3 on the scale of the menu (0.3) the fill is flat: no stroke, perfectly even.
  const light = elementPaths(make(0.3)).pieces;
  assert.ok(light.some((p) => p.fill === `#3366cc`) && !light.some((p) => p.stroke === `#3366cc`), `a 3 dans le menu la couleur est plate`);
  const medium = elementPaths(make(1)).pieces;
  assert.ok(medium.some((p) => p.stroke === `#3366cc` && p.strokeWidth >= 4), `a 10 dans le menu : des traits larges`);
  assert.ok(!medium.some((p) => p.fill === `#3366cc`), `et plus de couleur plate dessous`);
  const strong = elementPaths(make(5)).pieces;
  assert.ok(strong.some((p) => p.stroke === `#3366cc`) && !strong.some((p) => p.fill === `#3366cc`));
  // Another style of fill is not coloured with strokes.
  const hatched = elementPaths({ ...make(3), fillStyle: `hachure` } as StrokedElement).pieces;
  assert.ok(!hatched.some((p) => p.stroke === `#3366cc` && p.strokeWidth >= 4));
});

test(`un solide a le coloriage de ses faces et des lignes plus imparfaites`, async () => {
  const { solidElement, DEFAULT_SOLID } = await import(`../src/solids`);
  const { elementPaths } = await import(`../src/shape-paths`);
  const { applyStyle } = await import(`../src/style`);
  const cube = solidElement({ ...DEFAULT_SOLID, kind: `cube` }, { x: 0, y: 0, w: 200, h: 200 }, `#ff8800`, { stroke: `#000000`, strokeWidth: 3, roughness: 1, seed: 7 }, `s`);
  const scribbles = (e: Parameters<typeof elementPaths>[0]) => elementPaths(e).pieces.filter((p) => p.fill === `none` && p.outline !== true).length;
  const flats = (e: Parameters<typeof elementPaths>[0]) => elementPaths(e).pieces.filter((p) => p.fill !== `none`).length;
  // An older solid (no colouring of its own) and a colouring up to 3 keep flat faces.
  assert.equal(scribbles(cube), 0);
  assert.ok(flats(cube) >= 3);
  assert.equal(scribbles(applyStyle(cube, { fillRoughness: 0.3 })), 0);
  // Above 3 the faces are coloured with strokes only.
  const rough = applyStyle(cube, { fillRoughness: 2 });
  assert.ok(scribbles(rough) >= 3);
  assert.equal(flats(rough), 0);
  // The imperfection of the lines changes the drawing of the edges.
  const edges = (e: Parameters<typeof elementPaths>[0]) => elementPaths(e).pieces.filter((p) => p.outline === true).map((p) => p.d).join(``);
  assert.notEqual(edges(applyStyle(cube, { roughness: 0 })), edges(applyStyle(cube, { roughness: 3 })));
});

test(`l imperfection du remplissage regle les traits, celle du trait le contour que le remplissage suit`, () => {
  const make = (roughness: number, fillRoughness: number, fillStyle: `solid` | `hachure`): StrokedElement => ({ id: `q`, type: `rect`, x: 10, y: 10, width: 120, height: 80, stroke: `#000000`, strokeWidth: 3, seed: 5, roughness, fill: `#ff0000`, fillStyle, fillRoughness });
  const lineOf = (e: StrokedElement): string => elementPaths(e).pieces.filter((p) => p.outline === true).map((p) => p.d).join(`|`);
  const fillsOf = (e: StrokedElement): string => elementPaths(e).pieces.filter((p) => p.outline !== true).map((p) => p.d).join(`|`);
  // The directions of the straight strokes of a careful fill, rounded, and their number.
  const strokes = (e: StrokedElement): { count: number; angles: Set<number> } => {
    const all = [...fillsOf(e).matchAll(/M([-\d.]+),([-\d.]+)L([-\d.]+),([-\d.]+)/g)].map((m) => m.slice(1).map(Number)).filter(([x0, y0, x1, y1]) => Math.hypot(x1 - x0, y1 - y0) > 8);
    return { count: all.length, angles: new Set(all.map(([x0, y0, x1, y1]) => Math.round((Math.atan2(y1 - y0, x1 - x0) * 180) / Math.PI / 3))) };
  };
  for (const style of [`solid`, `hachure`] as const) {
    // The line is the same whatever the fill, and the fill changes with its own setting.
    assert.equal(lineOf(make(1, 0, style)), lineOf(make(1, 4, style)), style);
    assert.notEqual(fillsOf(make(1, 0, style)), fillsOf(make(1, 4, style)), style);
    assert.notEqual(lineOf(make(0, 2, style)), lineOf(make(4, 2, style)), style);
  }
  // With a careful fill, a trembling line moves the ends of the hatching only: same directions, nearly the same number of strokes.
  const steady = strokes(make(0, 0, `hachure`));
  const trembling = strokes(make(4, 0, `hachure`));
  assert.ok(Math.abs(steady.count - trembling.count) <= steady.count * 0.1, `${steady.count} ${trembling.count}`);
  assert.equal(steady.angles.size, 1);
  assert.deepEqual([...trembling.angles], [...steady.angles]);
});
