import React, { useEffect, useRef, useState } from 'react';
import { askAssistant, loadKnowledgeBase, onAssistantStatus } from '../services/ragService.js';
import { Link, useLocation } from 'react-router-dom';
import HelperStage from './helper/HelperStage.jsx';
import { useTyping } from './helper/useTyping.js';

const SUGGESTIONS = [
  'How do I enter marks?',
  'How do I sign in to the portal?',
  'Which grades does the school offer?',
  'How do parents see the marks?',
  'How do I apply for Grade 8?',
  'How can I contact the school?'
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

  useEffect(() => onAssistantStatus(setStatus), []);

  // On a phone the chat would cover the page that an answer leads to.
  const { pathname } = useLocation();
  useEffect(() => { if (window.matchMedia('(max-width: 700px)').matches) setOpen(false); }, [pathname]);

  // The guide opens the chat with its own button.
  useEffect(() => {
    const show = () => setOpen(true);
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

  const mood = thinking ? 'think' : typing ? 'talk' : input ? 'listen' : 'idle';

  return (
    <div className={`assistant ${open ? 'is-open' : ''}`}>
      {open && (
        <section className="assistant__panel" role="dialog" aria-label="Tate Pasi, the school helper">
          <header className="assistant__header">
            <HelperStage mood={mood} voice={voice} className="assistant__stage" />
            <div className="assistant__title">
              <strong>Tate Pasi</strong>
              <span className="assistant__status">{(mood === 'think' && LOADING[status]) || SAYS[mood]}</span>
            </div>
            <button type="button" className="icon-button icon-button--light" onClick={() => setOpen(false)} aria-label="Close the chat with Tate Pasi">
              ×
            </button>
          </header>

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
        </section>
      )}

      {!open && (
        <>
          {hello && (
            <button type="button" className="assistant__hello" onClick={() => setOpen(true)}>
              Hi, I am Tate Pasi. Can I help you?
            </button>
          )}
          <button
            type="button"
            className="assistant__launcher"
            onClick={() => setOpen(true)}
            onPointerEnter={() => setNear(true)}
            onPointerLeave={() => setNear(false)}
            onFocus={() => setNear(true)}
            onBlur={() => setNear(false)}
            aria-expanded="false"
            aria-label="Ask Tate Pasi, the school helper"
          >
            <span className="assistant__disc" aria-hidden="true" />
            <HelperStage mood={near || hello ? 'wave' : 'idle'} className="assistant__figure" />
            <span className="assistant__ribbon">Tate Pasi</span>
          </button>
        </>
      )}
    </div>
  );
}
