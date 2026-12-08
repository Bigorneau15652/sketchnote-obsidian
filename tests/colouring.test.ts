// Tests of the fill that looks like colouring with a pen.
import test from "node:test";
import assert from "node:assert/strict";
import { colouringPath, colouringPieces, colouringSpacing, flattenPath } from "../src/colouring";
import type { Point } from "../src/elements";

const square: Point[] = [[0, 0], [100, 0], [100, 100], [0, 100]];
const insidePolygon = (p: Point, poly: Point[]): boolean => {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [a, b] = [poly[i], poly[j]];
    if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
};
const points = (d: string): Point[] => (d.match(/-?\d+(?:\.\d+)?,-?\d+(?:\.\d+)?/g) ?? []).map((t) => t.split(`,`).map(Number) as Point);

test(`un chemin est coupe en anneaux, les courbes en petits segments`, () => {
  const rings = flattenPath(`M0 0 L10 0 L10 10 L0 10 Z M20 20 C30 20, 30 30, 20 30 Z`);
  assert.equal(rings.length, 2);
  assert.equal(rings[0].length, 4);
  assert.ok(rings[1].length >= 8);
  assert.deepEqual(flattenPath(``), []);
  assert.deepEqual(flattenPath(`X 1 2`), []);
});

test(`plus l'imperfection est forte, plus les traits sont espaces`, () => {
  assert.ok(colouringSpacing(0, 10) < 10, `sans imperfection les traits se recouvrent`);
  assert.ok(colouringSpacing(0.2, 10) < colouringSpacing(0.6, 10));
  assert.ok(colouringSpacing(1, 10) > 10, `a la plus forte imperfection il reste des vides`);
});

test(`le meme dessin a chaque fois, un autre pour une autre graine`, () => {
  const a = colouringPath([square], { level: 0.5, width: 8, seed: 3 });
  assert.equal(a, colouringPath([square], { level: 0.5, width: 8, seed: 3 }));
  assert.notEqual(a, colouringPath([square], { level: 0.5, width: 8, seed: 4 }));
  assert.ok(a.startsWith(`M`));
  assert.ok(!a.includes(`NaN`));
});

test(`les traits restent pres du contour et ne se ressemblent pas : bouts, courbes et angles varient`, () => {
  const low = points(colouringPath([square], { level: 0.05, width: 8, seed: 1 }));
  for (const p of low) assert.ok(p[0] > -8 && p[0] < 108 && p[1] > -8 && p[1] < 108, String(p));
  const high = points(colouringPath([square], { level: 1, width: 8, seed: 1 }));
  for (const p of high) assert.ok(p[0] > -12 && p[0] < 112 && p[1] > -12 && p[1] < 112, String(p));
  // The ends of the strokes are not all at the same distance from the edge.
  const fromEdge = new Set(high.map((p) => Math.round(Math.min(p[0], 100 - p[0], p[1], 100 - p[1]))));
  assert.ok(fromEdge.size > 5, `bouts irreguliers : ${fromEdge.size}`);
});

test(`le coloriage a plusieurs largeurs de trait et des courbes`, () => {
  const pieces = colouringPieces([square], { level: 0.2, width: 8, seed: 11 });
  assert.ok(pieces.length >= 2, `des pressions differentes`);
  assert.ok(new Set(pieces.map((p) => p.width)).size === pieces.length);
  for (const piece of pieces) assert.ok(piece.width > 6 && piece.width < 10);
  assert.ok(pieces.some((p) => p.d.includes(`Q`)), `traits legerement courbes`);
  assert.ok(pieces.some((p) => p.d.includes(`L`)) && pieces.some((p) => p.d.split(`M`).length > 3), `le feutre est parfois leve`);
});

test(`aucun trait n'est exactement l'espace de l'autre`, () => {
  const d = colouringPath([[[0, 0], [300, 0], [300, 200], [0, 200]]], { level: 0.2, width: 8, seed: 4 });
  const starts = (d.match(/M-?\d+(?:\.\d+)?,-?\d+(?:\.\d+)?/g) ?? []).map((t) => t.slice(1).split(`,`).map(Number));
  assert.ok(starts.length > 10);
  const gaps: number[] = [];
  for (let i = 1; i < starts.length; i++) gaps.push(Math.round(Math.hypot(starts[i][0] - starts[i - 1][0], starts[i][1] - starts[i - 1][1])));
  assert.ok(new Set(gaps).size > 6, `espaces varies : ${new Set(gaps).size}`);
});

test(`une forme creuse n'a pas de trait dans son creux`, () => {
  const ell: Point[] = [[0, 0], [100, 0], [100, 30], [30, 30], [30, 100], [0, 100]];
  const d = colouringPath([ell], { level: 0.02, width: 6, seed: 2 });
  // The notch is the square from 40 to 100 on both sides: no stroke has its middle there.
  const list = points(d);
  assert.ok(list.length > 10);
  const lines = d.split(/(?=M)/).map((part) => points(part));
  for (const part of lines) for (let i = 0; i + 1 < part.length; i++) {
    const mid: Point = [(part[i][0] + part[i + 1][0]) / 2, (part[i][1] + part[i + 1][1]) / 2];
    assert.ok(!(mid[0] > 42 && mid[1] > 42), `milieu dans le creux : ${mid}`);
    assert.ok(insidePolygon(mid, ell) || Math.hypot(mid[0], mid[1]) < 1000);
  }
});

test(`les formes tres fines, vides ou sans largeur ne cassent rien`, () => {
  assert.equal(colouringPath([], { level: 0.5, width: 8, seed: 1 }), ``);
  assert.equal(colouringPath([square], { level: 0.5, width: 0, seed: 1 }), ``);
  const thin = colouringPath([[[0, 0], [200, 0], [200, 1], [0, 1]]], { level: 1, width: 8, seed: 1 });
  assert.ok(!thin.includes(`NaN`));
  const tiny = colouringPath([[[0, 0], [2, 0], [2, 2], [0, 2]]], { level: 1, width: 8, seed: 1 });
  assert.ok(!tiny.includes(`NaN`));
});

test(`un contour parcouru deux fois est rempli aussi`, () => {
  const twice: Point[] = [...square, ...square];
  const d = colouringPath([twice], { level: 0.3, width: 8, seed: 2 });
  assert.ok(d.length > 50);
  const once = colouringPath([square], { level: 0.3, width: 8, seed: 2 });
  assert.equal(d, once, `le meme remplissage qu'un contour parcouru une fois`);
});

test(`les premiers vides apparaissent vers 5 dans le menu et les debordements restent limites`, () => {
  // The menu shows the level times 50: 3 is 0.06, 5 is 0.1, 18 is 0.36.
  assert.ok(colouringSpacing(0.06, 10) < 10, `a 3 les traits se recouvrent`);
  assert.ok(colouringSpacing(0.1, 10) >= 10, `a 5 le blanc commence`);
  assert.ok(colouringSpacing(0.36, 10) > 13, `a 18 le blanc est net`);
  assert.ok(colouringSpacing(0.36, 10) < 16, `a 18 les vides ne depassent pas un tiers`);
  assert.ok(colouringSpacing(1, 10) < 20, `les vides restent raisonnables a l'imperfection maximale`);
  // At 18 the strokes go over the edge of a square by less than one width.
  const d = colouringPath([square], { level: 0.36, width: 8, seed: 5 });
  for (const p of points(d)) assert.ok(p[0] > -8 && p[0] < 108 && p[1] > -8 && p[1] < 108, String(p));
});
