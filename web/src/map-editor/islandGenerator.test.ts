// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

import { autoBalanceDice, EDITOR_TEMPLATES, generateIsland, type IslandSize } from './editorEnhancements';
import { enumerateHexCells } from './editorGrid';
import { colOf, encodeCoord, parseCoord, rowOf, serializeMapJson, type CustomMap } from './mapSchema';
import { validate } from './validation';

const sizes: IslandSize[] = ['small', 'medium', 'large'];

function neighbors(a: number, b: number): boolean {
  const dr = Math.abs(rowOf(a) - rowOf(b));
  const dc = Math.abs(colOf(a) - colOf(b));
  return (dr === 0 && dc === 2) || (dr === 2 && dc === 1);
}

describe('seeded island generation', () => {
  it('balances gold as a productive hex and clears desert numbers', () => {
    const map = generateIsland(12, 'small');
    map.landHexes[0] = { ...map.landHexes[0], type: 'gold', diceNum: 0 };
    map.landHexes[1] = { ...map.landHexes[1], type: 'desert', diceNum: 8 };
    const balanced = autoBalanceDice(map);
    expect(balanced.landHexes[0].diceNum).toBeGreaterThan(0);
    expect(balanced.landHexes[0].diceNum).not.toBe(7);
    expect(balanced.landHexes[1].diceNum).toBe(0);
  });

  it('provides a larger board for the six-player template', () => {
    const classic = EDITOR_TEMPLATES.find((t) => t.id === 'classic')!.create();
    const six = EDITOR_TEMPLATES.find((t) => t.id === 'six')!.create();
    expect(six.playerCounts).toContain(6);
    expect(six.landHexes.length).toBeGreaterThan(classic.landHexes.length);
    expect(validate(six).filter((issue) => issue.severity === 'error')).toEqual([]);
  });

  for (const size of sizes) {
    it(`generates connected, balanced, valid ${size} islands over many seeds`, () => {
      const shapes = new Set<string>();
      for (let seed = 0; seed < 50; ++seed) {
        const map = generateIsland(seed, size);
        expect(map).toEqual(generateIsland(seed, size));
        expect(validate(map).filter((issue) => issue.severity === 'error')).toEqual([]);
        expect(map.landHexes).toHaveLength({ small: 13, medium: 19, large: 30 }[size]);
        expect(map.ports?.length).toBeGreaterThanOrEqual(4);
        const coords = map.landHexes.map((h) => parseCoord(h.coord)!);
        shapes.add([...coords].sort((a, b) => a - b).join(','));
        const visited = new Set([coords[0]]);
        for (const coord of visited) {
          for (const other of coords) if (neighbors(coord, other)) visited.add(other);
        }
        expect(visited.size).toBe(coords.length);
        const hot = map.landHexes.filter((h) => h.diceNum === 6 || h.diceNum === 8);
        for (let i = 0; i < hot.length; ++i) {
          for (let j = i + 1; j < hot.length; ++j) {
            expect(neighbors(parseCoord(hot[i].coord)!, parseCoord(hot[j].coord)!)).toBe(false);
          }
        }
        const robber = map.landHexes.find((h) => h.coord === map.robberHex);
        expect(robber?.type).toBe('desert');
        const counts = ['clay', 'ore', 'sheep', 'wheat', 'wood']
          .map((type) => map.landHexes.filter((h) => h.type === type).length);
        expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(1);
      }
      expect(shapes.size).toBeGreaterThan(5);
    }, 30_000);
  }

  it.skipIf(process.env.JS_JAVA_MAP_TEST !== '1')('round-trips generated maps through the Java validator', () => {
    const dir = mkdtempSync(resolve(tmpdir(), 'jsettlers-islands-'));
    try {
      const script = resolve(process.cwd(), 'scripts/validate-map.sh');
      for (const size of sizes) {
        for (const seed of [0, 1, 42, 987654]) {
          const path = resolve(dir, `${size}-${seed}.map.json`);
          writeFileSync(path, serializeMapJson(generateIsland(seed, size)));
          expect(execFileSync(script, [path], { encoding: 'utf8' })).toContain('VALID:');
        }
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 60_000);
});

describe('automatic dice placement', () => {
  it('separates red numbers on irregular hand-painted boards deterministically', () => {
    const cells = enumerateHexCells(22, 23);
    for (let offset = 0; offset < 12; ++offset) {
      const map: CustomMap = {
        name: 'Painted',
        playerCounts: [4],
        shuffle: false,
        landHexes: cells.filter((cell, i) =>
          cell.row >= 5 && cell.row <= 15 && cell.col >= 5 && cell.col <= 17 &&
          (i + offset) % 5 !== 0,
        ).map((cell) => ({ type: 'wood', coord: encodeCoord(cell.coord), diceNum: 0 })),
      };
      const balanced = autoBalanceDice(map);
      expect(balanced).toEqual(autoBalanceDice(map));
      const hot = balanced.landHexes.filter((hex) => hex.diceNum === 6 || hex.diceNum === 8);
      expect(hot.length).toBeGreaterThan(0);
      for (let i = 0; i < hot.length; ++i) {
        for (let j = i + 1; j < hot.length; ++j) {
          expect(neighbors(parseCoord(hot[i].coord)!, parseCoord(hot[j].coord)!)).toBe(false);
        }
      }
      expect(balanced.landHexes.every((hex) => hex.diceNum >= 2 && hex.diceNum <= 12 && hex.diceNum !== 7))
        .toBe(true);
    }
  });
});
