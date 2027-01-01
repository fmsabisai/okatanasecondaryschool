import React, { useEffect, useRef, useState } from 'react';
import { askAssistant, loadKnowledgeBase, onAssistantStatus } from '../services/ragService.js';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import Icon from './Icon.jsx';
import HelperStage from './helper/HelperStage.jsx';
import { useTyping } from './helper/useTyping.js';
import { usePlace } from './helper/usePlace.js';
import { canRead, readAloud } from './helper/readAloud.js';
import HelperMenu from './helper/HelperMenu.jsx';
import TicTacToe from './helper/TicTacToe.jsx';

const SUGGESTIONS = [
  'How do I enter marks?',
  'How do I sign in to the portal?',
  'Which grades does the school offer?',
  'How do parents see the marks?',
  'How do I apply for Grade 8?',
  'How can I contact the school?',
  'Let us play tic-tac-toe'
];

const SAYS = {
  idle: 'Ask me anything about the school',
  listen: 'I am listening…',
  think: 'Let me look that up…',
  talk: 'Typing…'
};
const LOADING = { 'loading-model': 'Getting my books ready…', indexing: 'Reading the school information…' };

let messageCounter = 0;
function nextId() {
  messageCounter += 1;
  return `m${messageCounter}`;
}
const PLAY = /\b(play|game|tic|tik|tac|toe|noughts|bored)\b/i;
const HOLD = 550; // how long a finger rests on him to open his menu
const pause = (time) => new Promise((resolve) => { window.setTimeout(resolve, time); });

function Extras({ message }) {
  return (
    <>
      {message.link && <Link className="bubble__link" to={message.link.to}>{message.link.label}</Link>}
      {message.contact && (
        <div className="bubble__contact">
          <a href={`tel:${message.contact.phone.replace(/\s+/g, '')}`}>Call {message.contact.phone}</a>
          <a href={`https://wa.me/${message.contact.whatsapp.replace(/[^0-9]/g, '')}`} target="_blank" rel="noreferrer">
            WhatsApp
          </a>
          <a href={`mailto:${message.contact.email}`}>Email</a>
        </div>
      )}
      {message.sources?.length > 0 && (
        <p className="bubble__sources">
          Source: {message.sources.map((source) => `${source.title} (${source.source})`).join('; ')}
        </p>
      )}
    </>
  );
}

/** An answer that is typed letter by letter. Who cannot see it gets the whole text at once. A tap shows all of it. */
function Answer({ message, voice, onDone, onGrow }) {
  const [written, finished, finish] = useTyping(message.text, { voice, off: Boolean(message.old), onDone });
  useEffect(onGrow, [written, finished]);
  const parts = written.split('\n\n');
  return (
    <div className={`bubble bubble--assistant ${message.answered === false ? 'bubble--fallback' : ''}`} onClick={finished ? undefined : finish}>
      {!finished && <span className="sr-only">{message.text}</span>}
      <div aria-hidden={!finished}>
        {parts.map((paragraph, index) => (
          <p key={index}>
            {paragraph}
            {!finished && index === parts.length - 1 && <span className="bubble__caret" />}
          </p>
        ))}
      </div>
      {finished && <Extras message={message} />}
    </div>
  );
}

export default function RAGChatWidget() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([
    {
      id: nextId(),
      from: 'assistant',
      text: 'Hello! I am Tate Pasi, the helper of our school. Ask me about subjects, admissions, the hostel or the portal. I only answer from information the school has checked.',
      answered: true,
      sources: []
    }
  ]);
  const [input, setInput] = useState('');
  const [thinking, setThinking] = useState(false);
  const [typing, setTyping] = useState('');
  const [status, setStatus] = useState('idle');
  const [near, setNear] = useState(false);
  const [hello, setHello] = useState(false);
  const listRef = useRef(null);
  const inputRef = useRef(null);
  const voice = useRef(0);
  const corner = useRef(null);
  const launcher = useRef(null);
  const hold = useRef(0);
  const place = usePlace(corner);
  const navigate = useNavigate();
  const [game, setGame] = useState(null); // { say, mood } while we play
  const [menu, setMenu] = useState(null); // { x, y } where it opens
  const [tip, setTip] = useState(false);
  const [reading, setReading] = useState(null); // what stops the reading
  const [hidden, setHidden] = useState(() => { try { return sessionStorage.getItem('tate-pasi-rests') === '1'; } catch { return false; } });

  useEffect(() => onAssistantStatus(setStatus), []);

  // On a phone the chat would cover the page that an answer leads to.
  const { pathname } = useLocation();
  useEffect(() => { if (window.matchMedia('(max-width: 700px)').matches) setOpen(false); }, [pathname]);

  // The guide opens the chat with its own button.
  useEffect(() => {
    const show = () => { setHidden(false); setGame(null); setOpen(true); };
    window.addEventListener('ask-tate-pasi', show);
    return () => window.removeEventListener('ask-tate-pasi', show);
  }, []);

  // Says hello once in a visit, and not in the portal, where people work.
  useEffect(() => {
    if (window.location.pathname.startsWith('/portal')) return undefined;
    try { if (sessionStorage.getItem('helper-hello')) return undefined; } catch { /* private window */ }
    const show = window.setTimeout(() => { setHello(true); try { sessionStorage.setItem('helper-hello', '1'); } catch { /* private window */ } }, 5000);
    const hide = window.setTimeout(() => setHello(false), 13000);
    return () => { window.clearTimeout(show); window.clearTimeout(hide); };
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    setHello(false);
    setTyping((current) => current || (messages.length === 1 && !messages[0].old ? messages[0].id : ''));
    loadKnowledgeBase().catch(() => {});
    const timer = window.setTimeout(() => inputRef.current && inputRef.current.focus({ preventScroll: true }), 50);
    return () => window.clearTimeout(timer);
  }, [open]);

  const toEnd = () => { if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight; };
  useEffect(toEnd, [messages, thinking]);

  const say = (reply) => {
    const id = nextId();
    setTyping(id);
    setMessages((current) => [...current, { id, from: 'assistant', ...reply }]);
  };
  const typed = (id) => {
    setTyping((current) => (current === id ? '' : current));
    setMessages((current) => current.map((message) => (message.id === id ? { ...message, old: true } : message)));
  };

  const send = async (text) => {
    const question = text.trim();
    if (!question || thinking) return;
    if (PLAY.test(question) && question.length < 60 && !/sport|team|field|netball|football|soccer/i.test(question)) {
      setInput('');
      setMessages((current) => [...current.map((message) => ({ ...message, old: true })), { id: nextId(), from: 'user', text: question }, { id: nextId(), from: 'assistant', text: 'With pleasure! That was fun. Ask me anything else.', old: true }]);
      setTyping('');
      setGame({ say: '', mood: 'idle' });
      return;
    }
    if (typing) typed(typing); // who asks does not have to wait for the end of the last answer
    setInput('');
    setMessages((current) => [...current, { id: nextId(), from: 'user', text: question }]);
    setThinking(true);
    try {
      // Nobody answers at once: a moment to write it down and look it up.
      const [reply] = await Promise.all([askAssistant(question), pause(1100)]);
      say(reply);
    } catch (error) {
      say({ answered: false, text: 'I could not load the school information right now. Please call the office on 065 221 310 or email info@okatanass.com.', sources: [] });
    } finally {
      setThinking(false);
    }
  };

  /** Opens the chat or the game. He runs to his corner first, unless he is pinned. */
  const meet = (next) => {
    setHello(false);
    setTip(false);
    const begin = () => { setGame(next === 'game' ? { say: '', mood: 'idle' } : null); setOpen(true); };
    const time = place.away && !place.pinned ? place.goHome() : 0;
    if (time) window.setTimeout(begin, time); else begin();
  };
  useEffect(() => () => reading?.stop(), [reading]);
  useEffect(() => { reading?.stop(); }, [pathname]);
  useEffect(() => {
    if (!tip) return undefined;
    const timer = window.setTimeout(() => setTip(false), 7000);
    return () => window.clearTimeout(timer);
  }, [tip]);
  const read = () => {
    const page = document.querySelector('#main-content main') || document.querySelector('#main-content');
    const job = { stop: () => {} };
    job.stop = readAloud(page, () => setReading((now) => (now === job ? null : now)));
    setReading(job);
  };
  const rest = () => { reading?.stop(); setHidden(true); try { sessionStorage.setItem('tate-pasi-rests', '1'); } catch { /* private window */ } };
  const openMenu = (x, y) => { window.clearTimeout(hold.current); setTip(false); setHello(false); setMenu({ x, y }); };
  const functions = [
    { id: 'ask', icon: 'chats-circle', label: 'Ask me a question', run: () => meet('chat') },
    { id: 'play', icon: 'game-controller', label: 'Play tic-tac-toe', hint: 'A quick game for a break', run: () => meet('game') },
    ...(reading ? [{ id: 'read', icon: 'stop-circle', label: 'Stop reading', run: () => reading.stop() }] : canRead() ? [{ id: 'read', icon: 'speaker-high', label: 'Read this page to me', run: read }] : []),
    { id: 'guide', icon: 'play-circle', label: 'Show me the guide', hint: 'Videos and pictures', run: () => navigate('/guide') },
    null,
    place.pinned ? { id: 'pin', icon: 'push-pin-slash', gold: true, label: 'Take out the pin', hint: 'I run home when you ask me something', run: () => place.pin(false) } : { id: 'pin', icon: 'push-pin', gold: true, label: 'Pin me here', hint: 'I stay in this place', run: () => place.pin(true) },
    ...(place.away ? [{ id: 'home', icon: 'house-line', gold: true, label: 'Go back to your corner', run: () => place.goHome() }] : []),
    { id: 'size', icon: place.small ? 'arrows-out' : 'corners-in', gold: true, label: place.small ? 'Make me bigger' : 'Make me smaller', run: place.resize },
    { id: 'rest', icon: 'moon-stars', gold: true, label: 'Hide until my next visit', run: rest }
  ];
  // A pinned Tate Pasi answers where he stands; on a phone the chat needs the whole width.
  const stays = place.pinned && place.away && !window.matchMedia('(max-width: 700px)').matches;
  const panelAt = () => {
    if (!stays || !corner.current) return undefined;
    const box = corner.current.getBoundingClientRect();
    const wide = Math.min(380, document.documentElement.clientWidth - 32);
    const high = Math.min(620, window.innerHeight - 32);
    const left = box.left + place.shift.x;
    const top = box.top + place.shift.y;
    return { position: 'fixed', left: Math.max(16, Math.min(left + box.width / 2 > document.documentElement.clientWidth / 2 ? left + box.width - wide : left, document.documentElement.clientWidth - wide - 16)), top: Math.max(16, Math.min(top + box.height - high, window.innerHeight - high - 16)) };
  };

  const mood = game ? game.mood : thinking ? 'think' : typing ? 'talk' : input ? 'listen' : 'idle';

  return (
    <div className={`assistant ${open ? 'is-open' : ''} ${place.small ? 'is-small' : ''}`}>
      <span className="assistant__corner" ref={corner} aria-hidden="true" />
      {open && (
        <section className="assistant__panel" style={panelAt()} role="dialog" aria-label="Tate Pasi, the school helper">
          <header className="assistant__header">
            <HelperStage mood={mood} voice={voice} className="assistant__stage" />
            <div className="assistant__title">
              <strong>Tate Pasi</strong>
              <span className="assistant__status" aria-live={game ? 'polite' : undefined}>{game ? game.say : (mood === 'think' && LOADING[status]) || SAYS[mood]}</span>
            </div>
            <button type="button" className="icon-button icon-button--light" onClick={() => { setOpen(false); setGame(null); }} aria-label={game ? 'Close the game' : 'Close the chat with Tate Pasi'}>
              ×
            </button>
          </header>

          {game ? <TicTacToe onSay={(say) => setGame((now) => now && { ...now, say })} onMood={(next) => setGame((now) => now && { ...now, mood: next })} onChat={() => setGame(null)} /> : <>
          <div className="assistant__messages" ref={listRef} role="log">
            {messages.map((message) =>
              message.from === 'user' ? (
                <div key={message.id} className="bubble bubble--user">
                  <p>{message.text}</p>
                </div>
              ) : (
                <Answer key={message.id} message={message} voice={voice} onGrow={toEnd} onDone={() => typed(message.id)} />
              )
            )}
            {thinking && (
              <div className="bubble bubble--assistant bubble--thinking" aria-label="Looking it up">
                <span />
                <span />
                <span />
              </div>
            )}
          </div>

          {messages.length <= 2 && !typing && !thinking && (
            <div className="assistant__suggestions">
              {SUGGESTIONS.map((suggestion) => (
                <button key={suggestion} type="button" className="chip" onClick={() => send(suggestion)}>
                  {suggestion}
                </button>
              ))}
            </div>
          )}

          <form
            className="assistant__form"
            onSubmit={(event) => {
              event.preventDefault();
              send(input);
            }}
          >
            <input
              ref={inputRef}
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder="Type your question"
              maxLength={500}
              aria-label="Your question"
            />
            <button type="submit" className="button button--small" disabled={!input.trim() || thinking}>
              Ask
            </button>
          </form>
          </>}
        </section>
      )}

      {!open && !hidden && (
        <div className={`assistant__walker ${place.dragging ? 'is-dragged' : ''}`} style={{ transform: `translate(${place.shift.x}px, ${place.shift.y}px)` }}>
          {(hello || tip || reading) && (
            <div className={`assistant__hello ${place.away && (corner.current?.getBoundingClientRect().left || 0) + place.shift.x < 200 ? 'is-right' : ''} ${place.away && (corner.current?.getBoundingClientRect().top || 0) + place.shift.y < 90 ? 'is-below' : ''}`}>
              {reading ? <button type="button" onClick={() => reading.stop()}>I am reading the page. Tap to stop.</button> : tip ? <button type="button" onClick={() => { place.pin(true); setTip(false); }}>Shall I stay here? <b>Pin me</b></button> : <button type="button" onClick={() => meet('chat')}>Hi, I am Tate Pasi. Can I help you?</button>}
            </div>
          )}
          <button
            ref={launcher}
            type="button"
            className="assistant__launcher"
            {...place.handlers}
            onClick={() => { window.clearTimeout(hold.current); if (place.wasDragged()) { if (!place.pinned) setTip(true); return; } if (!menu) meet('chat'); }}
            onContextMenu={(event) => { event.preventDefault(); const box = event.currentTarget.getBoundingClientRect(); openMenu(event.clientX || box.left, event.clientY || box.top); }}
            onPointerDown={(event) => {
              place.handlers.onPointerDown(event);
              if (event.pointerType === 'mouse') return;
              // iPhones have no right click of their own.
              const at = { x: event.clientX, y: event.clientY };
              window.clearTimeout(hold.current);
              hold.current = window.setTimeout(() => { navigator.vibrate?.(12); openMenu(at.x - 120, at.y - 200); }, HOLD);
            }}
            onPointerMove={(event) => { place.handlers.onPointerMove(event); if (place.dragging) window.clearTimeout(hold.current); }}
            onPointerUp={(event) => { place.handlers.onPointerUp(event); window.clearTimeout(hold.current); }}
            onPointerCancel={(event) => { place.handlers.onPointerCancel(event); window.clearTimeout(hold.current); }}
            onPointerEnter={() => setNear(true)}
            onPointerLeave={() => setNear(false)}
            onFocus={() => setNear(true)}
            onBlur={() => setNear(false)}
            aria-expanded="false"
            aria-haspopup="menu"
            aria-label="Ask Tate Pasi, the school helper"
            aria-description="Drag to move him, or press Alt and an arrow. Right click, or a long press, opens his menu."
          >
            <span className="assistant__disc" aria-hidden="true" />
            <HelperStage mood={reading ? 'talk' : place.dragging ? 'cheer' : near || hello ? 'wave' : 'idle'} className="assistant__figure" />
            <span className="assistant__ribbon">Tate Pasi</span>
            {place.pinned && <span className="assistant__pin" aria-hidden="true"><Icon name="push-pin" size={20} /></span>}
          </button>
        </div>
      )}
      {menu && <HelperMenu at={menu} items={functions} onClose={() => { setMenu(null); launcher.current?.focus({ preventScroll: true }); }} />}
    </div>
  );
}
