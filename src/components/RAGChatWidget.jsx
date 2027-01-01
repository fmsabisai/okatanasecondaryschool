import React, { useEffect, useRef, useState } from 'react';
import { askAssistant, loadKnowledgeBase, onAssistantStatus } from '../services/ragService.js';

const SUGGESTIONS = [
  'Which grades does the school offer?',
  'What subjects can I take at AS level?',
  'How do I apply for Grade 8?',
  'How can I contact the school?',
  'Who is the principal?'
];

const STATUS_TEXT = {
  idle: 'Answers only from verified school information',
  'loading-model': 'Loading the search model…',
  indexing: 'Preparing the school knowledge base…',
  ready: 'Answers only from verified school information',
  'keyword-only': 'Keyword search mode · answers only from verified school information'
};

let messageCounter = 0;
function nextId() {
  messageCounter += 1;
  return `m${messageCounter}`;
}

export default function RAGChatWidget() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([
    {
      id: nextId(),
      from: 'assistant',
      text: 'Hello! I am the Okatana school assistant. Ask me about subjects, grades, admissions, the hostel, contact details or the portal. I only answer from information the school has verified.',
      answered: true,
      sources: []
    }
  ]);
  const [input, setInput] = useState('');
  const [thinking, setThinking] = useState(false);
  const [status, setStatus] = useState('idle');
  const listRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => onAssistantStatus(setStatus), []);

  useEffect(() => {
    if (open) {
      loadKnowledgeBase().catch(() => {});
      window.setTimeout(() => inputRef.current && inputRef.current.focus(), 50);
    }
  }, [open]);

  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [messages, thinking]);

  const send = async (text) => {
    const question = text.trim();
    if (!question || thinking) return;
    setInput('');
    setMessages((current) => [...current, { id: nextId(), from: 'user', text: question }]);
    setThinking(true);
    try {
      const reply = await askAssistant(question);
      setMessages((current) => [...current, { id: nextId(), from: 'assistant', ...reply }]);
    } catch (error) {
      setMessages((current) => [
        ...current,
        {
          id: nextId(),
          from: 'assistant',
          answered: false,
          text: 'The assistant could not load the school information right now. Please call the office on 065 221 310 or email info@okatanass.com.',
          sources: []
        }
      ]);
    } finally {
      setThinking(false);
    }
  };

  return (
    <div className={`assistant ${open ? 'is-open' : ''}`}>
      {open && (
        <section className="assistant__panel" role="dialog" aria-label="Okatana school assistant">
          <header className="assistant__header">
            <div>
              <strong>School assistant</strong>
              <span className="assistant__status">{STATUS_TEXT[status] || STATUS_TEXT.idle}</span>
            </div>
            <button type="button" className="icon-button icon-button--light" onClick={() => setOpen(false)} aria-label="Close assistant">
              ×
            </button>
          </header>

          <div className="assistant__messages" ref={listRef} aria-live="polite">
            {messages.map((message) => (
              <div key={message.id} className={`bubble bubble--${message.from} ${message.answered === false ? 'bubble--fallback' : ''}`}>
                {message.text.split('\n\n').map((paragraph, index) => (
                  <p key={index}>{paragraph}</p>
                ))}
                {message.contact && (
                  <div className="bubble__contact">
                    <a href={`tel:${message.contact.phone.replace(/\s+/g, '')}`}>Call {message.contact.phone}</a>
                    <a href={`https://wa.me/${message.contact.whatsapp.replace(/[^0-9]/g, '')}`} target="_blank" rel="noreferrer">
                      WhatsApp
                    </a>
                    <a href={`mailto:${message.contact.email}`}>Email</a>
                  </div>
                )}
                {message.sources && message.sources.length > 0 && (
                  <p className="bubble__sources">
                    Source: {message.sources.map((source) => `${source.title} (${source.source})`).join('; ')}
                  </p>
                )}
              </div>
            ))}
            {thinking && (
              <div className="bubble bubble--assistant bubble--thinking" aria-label="Searching">
                <span />
                <span />
                <span />
              </div>
            )}
          </div>

          {messages.length <= 2 && (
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
              placeholder="Ask about Okatana Secondary School"
              maxLength={500}
              aria-label="Your question"
            />
            <button type="submit" className="button button--small" disabled={!input.trim() || thinking}>
              Ask
            </button>
          </form>
        </section>
      )}

      <button
        type="button"
        className="assistant__launcher"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-label={open ? 'Close school assistant' : 'Open school assistant'}
      >
        {open ? (
          <span aria-hidden="true">×</span>
        ) : (
          <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true">
            <path
              d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H10l-4.2 3.6c-.5.4-1.3.1-1.3-.6V16A2.5 2.5 0 0 1 4 13.5z"
              fill="currentColor"
            />
            <circle cx="8.5" cy="9.5" r="1.2" fill="var(--ochre-400)" />
            <circle cx="12" cy="9.5" r="1.2" fill="var(--ochre-400)" />
            <circle cx="15.5" cy="9.5" r="1.2" fill="var(--ochre-400)" />
          </svg>
        )}
        {!open && <span className="assistant__launcher-label">Ask us</span>}
      </button>
    </div>
  );
}
