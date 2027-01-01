/* Tate Pasi never loses on the level Hard, whatever the visitor plays. node --test tests/tictactoe.test.mjs */
import test from 'node:test'; import assert from 'node:assert/strict'; import { choose, result } from '../src/components/helper/tictactoe.js';
const put = (b, i, p) => b.map((x, k) => (k === i ? p : x));
test('a row, a draw and an open game', () => { assert.equal(result(['X', 'X', 'X', 'O', 'O', '', '', '', '']).who, 'X'); assert.deepEqual(result(['O', 'X', 'X', '', 'O', '', '', 'X', 'O']).line, [0, 4, 8]); assert.equal(result(['X', 'O', 'X', 'X', 'O', 'O', 'O', 'X', 'X']).who, 'draw'); assert.equal(result(Array(9).fill('')), null); });
test('he takes the win and stops a row', () => { assert.equal(choose(['O', 'O', '', 'X', 'X', '', '', '', ''], 'hard'), 2); assert.equal(choose(['X', 'X', '', 'O', '', '', '', '', ''], 'hard'), 2); });
test('he never loses on Hard, and every move is allowed on Easy', () => {
  let games = 0; const all = (b, turn) => { const r = result(b); if (r) { games += 1; assert.notEqual(r.who, 'X'); return; } if (turn === 'O') all(put(b, choose(b, 'hard'), 'O'), 'X'); else b.forEach((p, i) => p || all(put(b, i, 'X'), 'O')); };
  all(Array(9).fill(''), 'X'); all(Array(9).fill(''), 'O'); assert.ok(games > 100);
  for (let i = 0; i < 300; i += 1) { const b = Array(9).fill('').map(() => ['', 'X', 'O'][Math.floor(Math.random() * 3)]); if (result(b) || !b.includes('')) continue; assert.equal(b[choose(b, 'easy')], ''); }
});
