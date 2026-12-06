// node scripts/share-roundtrip.mjs
import assert from 'node:assert/strict';
import { decodeLayout, encodeLayout } from '../js/share.js';

const sample = {
  version: 1,
  wallColor: '#b7c4a8',
  floor: 'tile',
  lighting: 'haunted',
  lampsOn: true,
  shadows: false,
  items: [
    { type: 'sofa', x: -0.4, z: 1.4, rotation: 180, color: null },
    { type: 'pumpkin', x: 1.2, z: -1.5, rotation: 45, color: '#e07b1f' },
  ],
};

const token = encodeLayout(sample);
assert.equal(token.includes('+'), false);
assert.equal(token.includes('/'), false);
assert.equal(token.includes('='), false);
assert.deepEqual(decodeLayout(token), sample);

assert.throws(() => decodeLayout(''), /invalid room link/);
assert.throws(() => decodeLayout('!!!'), /invalid room link/);
assert.throws(() => decodeLayout('a'.repeat(100_001)), /invalid room link/);

const round = decodeLayout(encodeLayout({ version: 1, items: [] }));
assert.deepEqual(round, { version: 1, items: [] });

console.log(`share roundtrip ok (${token.length} chars)`);
