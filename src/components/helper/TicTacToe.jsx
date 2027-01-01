import React, { useEffect, useRef, useState } from 'react';
import { LEVELS, choose, result } from './tictactoe.js';

const EMPTY = Array(9).fill('');
const KEEP = 'tate-pasi-game';
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const WORDS = {
  start: ['You begin. Good luck!', 'Your turn first. Show me!', 'Take any square.'],
  mine: ['I begin this time.', 'My turn to start.'],
  think: ['Hmm, let me think…', 'Wait, I see something…', 'One moment…'],
  turn: ['Your turn.', 'Now you.', 'What will you do?', 'Careful now!'],
  X: ['You won! Well played.', 'Eish, you got me!', 'Three in a row. Bravo!'],
  O: ['I won this one. Again?', 'Three in a row! Try again?', 'Got you! One more?'],
  draw: ['A draw. We are both clever!', 'Nobody wins. Another one?']
};
const load = () => { try { return { level: 'normal', X: 0, O: 0, draw: 0, ...JSON.parse(localStorage.getItem(KEEP)) }; } catch { return { level: 'normal', X: 0, O: 0, draw: 0 }; } };

const Piece = ({ piece }) => (
  <svg viewBox="0 0 60 60" aria-hidden="true" className={`piece piece--${piece}`}>
    {piece === 'X' ? <path pathLength="1" d="M15 15 45 45M45 15 15 45" /> : <circle pathLength="1" cx="30" cy="30" r="17" />}
  </svg>
);

/** A quick game for a break. onSay and onMood are for Tate Pasi in the header. */
export default function TicTacToe({ onSay, onMood, onChat }) {
  const [board, setBoard] = useState(EMPTY);
  const [turn, setTurn] = useState('X');
  const [round, setRound] = useState(0);
  const [score, setScore] = useState(load);
  const squares = useRef([]);
  const over = result(board);

  useEffect(() => { try { localStorage.setItem(KEEP, JSON.stringify(score)); } catch { /* private window */ } }, [score]);

  // Who begins changes with every game.
  useEffect(() => {
    const first = round % 2 ? 'O' : 'X';
    setBoard(EMPTY);
    setTurn(first);
    onSay(pick(first === 'X' ? WORDS.start : WORDS.mine));
    onMood('idle');
  }, [round]);

  useEffect(() => {
    if (turn !== 'O' || result(board)) return undefined;
    onMood('think');
    const first = window.setTimeout(() => onSay(pick(WORDS.think)), 250);
    const play = window.setTimeout(() => {
      const next = board.map((piece, place) => piece || (place === choice ? 'O' : ''));
      setBoard(next);
      setTurn('X');
      if (!result(next)) { onSay(pick(WORDS.turn)); onMood('idle'); }
    }, 950 + Math.random() * 500);
    const choice = choose(board, score.level);
    return () => { window.clearTimeout(first); window.clearTimeout(play); };
  }, [turn, board]);

  useEffect(() => {
    if (!over) return undefined;
    onSay(pick(WORDS[over.who]));
    onMood(over.who === 'X' ? 'cheer' : over.who === 'O' ? 'cheer' : 'wave');
    setScore((now) => ({ ...now, [over.who]: now[over.who] + 1 }));
    const rest = window.setTimeout(() => onMood('idle'), 3200);
    return () => window.clearTimeout(rest);
  }, [over?.who, round]);

  const play = (place) => {
    if (turn !== 'X' || over || board[place]) return;
    setBoard(board.map((piece, index) => (index === place ? 'X' : piece)));
    setTurn('O');
  };
  const walk = (event, place) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -3, ArrowDown: 3 }[event.key];
    if (!step) return;
    event.preventDefault();
    squares.current[(place + step + 9) % 9]?.focus();
  };

  return (
    <div className="game">
      <div className="game__levels" role="group" aria-label="How well Tate Pasi plays">
        {LEVELS.map((level) => (
          <button key={level.id} type="button" className={`chip ${score.level === level.id ? 'is-active' : ''}`} aria-pressed={score.level === level.id} onClick={() => { setScore({ ...score, level: level.id }); if (!over && board.some(Boolean)) setRound(round + 2); }}>{level.name}</button>
        ))}
      </div>
      <div className={`game__board ${over ? 'is-over' : ''}`} role="grid" aria-label="Tic-tac-toe">
        {board.map((piece, place) => (
          <button
            key={place}
            ref={(element) => { squares.current[place] = element; }}
            type="button"
            className={`game__square ${over?.line.includes(place) ? `is-won is-${over.who}` : ''} ${!piece && turn === 'X' && !over ? 'is-free' : ''}`}
            aria-label={`Row ${Math.floor(place / 3) + 1}, column ${(place % 3) + 1}: ${piece === 'X' ? 'you' : piece === 'O' ? 'Tate Pasi' : 'free'}`}
            aria-disabled={Boolean(piece) || turn !== 'X' || Boolean(over)}
            onClick={() => play(place)}
            onKeyDown={(event) => walk(event, place)}
          >
            {piece && <Piece piece={piece} />}
          </button>
        ))}
      </div>
      <dl className="game__score">
        <div><dt>You</dt><dd>{score.X}</dd></div>
        <div><dt>Draws</dt><dd>{score.draw}</dd></div>
        <div><dt>Tate Pasi</dt><dd>{score.O}</dd></div>
      </dl>
      <div className="game__foot">
        <button type="button" className={`button button--small ${over ? '' : 'button--ghost'}`} onClick={() => setRound(round + 1)}>{over ? 'Play again' : 'Start over'}</button>
        <button type="button" className="button button--ghost button--small" onClick={onChat}>Back to questions</button>
        {score.X + score.O + score.draw > 0 && <button type="button" className="link-button" onClick={() => setScore({ ...score, X: 0, O: 0, draw: 0 })}>Clear the score</button>}
      </div>
    </div>
  );
}
