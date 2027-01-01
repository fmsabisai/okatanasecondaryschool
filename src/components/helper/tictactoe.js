/** The rules of tic-tac-toe and how Tate Pasi plays it. A board is nine places: '', 'X' (the visitor) or 'O' (Tate Pasi). */
export const LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
export const LEVELS = [
  { id: 'easy', name: 'Easy', slips: 0.65 },
  { id: 'normal', name: 'Normal', slips: 0.25 },
  { id: 'hard', name: 'Hard', slips: 0 }
];

/** { who: 'X' | 'O' | 'draw', line } when the game is over, otherwise null. */
export function result(board) {
  const line = LINES.find(([a, b, c]) => board[a] && board[a] === board[b] && board[a] === board[c]);
  if (line) return { who: board[line[0]], line };
  return board.every(Boolean) ? { who: 'draw', line: [] } : null;
}

const free = (board) => board.flatMap((piece, place) => (piece ? [] : [place]));
const put = (board, place, piece) => board.map((old, index) => (index === place ? piece : old));

/** How good a board is for Tate Pasi when `turn` plays next: he prefers to win soon and to lose late. */
function worth(board, turn, depth = 0) {
  const over = result(board);
  if (over) return over.who === 'O' ? 10 - depth : over.who === 'X' ? depth - 10 : 0;
  const values = free(board).map((place) => worth(put(board, place, turn), turn === 'O' ? 'X' : 'O', depth + 1));
  return turn === 'O' ? Math.max(...values) : Math.min(...values);
}

const any = (list, random) => list[Math.floor(random() * list.length)];

/** The place where Tate Pasi plays. On the easier levels he sometimes does not look carefully. */
export function choose(board, level = 'normal', random = Math.random) {
  const places = free(board);
  const { slips } = LEVELS.find((item) => item.id === level) || LEVELS[1];
  if (random() < slips) return any(places, random);
  if (places.length === 9) return any([0, 2, 4, 6, 8], random);
  const values = places.map((place) => worth(put(board, place, 'O'), 'X'));
  const best = Math.max(...values);
  return any(places.filter((place, index) => values[index] === best), random);
}
