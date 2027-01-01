// Tests of the numbers that mark the drawings.
import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_NUMBER_SPEC, nextValue, NUMBER_SHAPES, numberElement, numberText, readingOrder, readNumberMark, withValue } from "../src/numbers";
import { readElements } from "../src/elements";

const palette = [`#000000`, `#c0392b`, `#2b6cb0`];

test(`les quatre series de numeros`, () => {
  assert.deepEqual([numberText(`digits`, 3), numberText(`lower`, 28), numberText(`upper`, 2), numberText(`roman`, 14)], [`3`, `ab`, `B`, `XIV`]);
});

test(`chaque forme de numero est relue sans erreur d un fichier`, () => {
  for (const shape of NUMBER_SHAPES) {
    const el = numberElement({ ...DEFAULT_NUMBER_SPEC, shape }, 2, [100, 100], `n`, `caveat`, `#000000`, palette);
    const file = readElements([el]);
    assert.equal(file.ok, true, shape);
    assert.deepEqual((file as { elements: unknown[] }).elements[0], el, shape);
  }
});

test(`une couleur par numero prend la palette sans l encre`, () => {
  const spec = { ...DEFAULT_NUMBER_SPEC, varied: true };
  const fill = (n: number): string | undefined => (numberElement(spec, n, [0, 0], `n`, `caveat`, `#000000`, palette) as { fill?: string }).fill;
  assert.deepEqual([fill(1), fill(2), fill(3)], [`#c0392b`, `#2b6cb0`, `#c0392b`]);
});

test(`ordre de lecture, numero suivant et renumerotation`, () => {
  assert.deepEqual(readingOrder([{ id: `c`, x: 0, y: 300, h: 50 }, { id: `b`, x: 400, y: 0, h: 50 }, { id: `a`, x: 0, y: 10, h: 50 }]), [`a`, `b`, `c`]);
  const el = numberElement({ ...DEFAULT_NUMBER_SPEC, series: `upper` }, 4, [0, 0], `n`, `caveat`, `#000000`, palette);
  assert.equal(nextValue([el], 1), 5);
  assert.equal(nextValue([], 3), 3);
  assert.equal((withValue(el, 1) as { label: { text: string } }).label.text, `A`);
  assert.equal(readNumberMark({ series: `digits`, value: 0 }), null);
});
