import React, { useEffect, useMemo, useRef, useState } from 'react';
import { chat, MAX_MESSAGE_LENGTH, threadIdFor } from '../services/chatService.js';
import { formatDateTime, timeAgo } from '../utils/exportHelper.js';
import { Avatar, EmptyState, Alert } from './ui.jsx';

/**
 * Live parent–teacher messaging.
 *   me        { uid, name, role }
 *   contacts  [{ uid, name, role, context }] people this user may start a conversation with
 */
export default function ChatPanel({ me, contacts = [], emptyHint, openWith = null }) {
  const [threads, setThreads] = useState([]);
  const [activeThreadId, setActiveThreadId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState('');
  const [typing, setTyping] = useState({});
  const [reads, setReads] = useState({});
  const [presence, setPresence] = useState({ state: 'offline' });
  const [problem, setProblem] = useState('');
  const [picker, setPicker] = useState('');
  const listRef = useRef(null);
  const typingTimer = useRef(null);

  const [connected, setConnected] = useState(true);
  const [sending, setSending] = useState(false);

  useEffect(
    () =>
      chat.subscribeThreads(me.uid, setThreads, (error) =>
        setProblem(`Conversations could not be loaded${error && error.message ? ` (${error.message})` : ''}. Sign out and sign in again; if it continues, tell the school office.`)
      ),
    [me.uid]
  );

  // Warn when the browser cannot reach the message service, instead of letting "Send" hang silently.
  useEffect(() => {
    let timer = null;
    const stop = chat.subscribeConnection((isConnected) => {
      window.clearTimeout(timer);
      if (isConnected) setConnected(true);
      else timer = window.setTimeout(() => setConnected(false), 4000);
    });
    return () => {
      window.clearTimeout(timer);
      stop();
    };
  }, []);

  // A person chosen from the list opens straight away, before anything is saved: the
  // conversation is created on the server together with the first message.
  const [pendingContact, setPendingContact] = useState(null);
  const savedThread = threads.find((thread) => thread.threadId === activeThreadId) || null;
  const activeThread =
    savedThread ||
    (pendingContact && threadIdFor(me.uid, pendingContact.uid) === activeThreadId
      ? { threadId: activeThreadId, otherUid: pendingContact.uid, otherName: pendingContact.name, otherRole: pendingContact.role, context: pendingContact.context || '', pending: true }
      : null);
  const composerRef = useRef(null);

  useEffect(() => {
    if (!activeThreadId) return undefined;
    const stopMessages = chat.subscribeMessages(activeThreadId, setMessages, () => setProblem('Messages could not be loaded.'));
    const stopTyping = chat.subscribeTyping(activeThreadId, setTyping);
    const stopReads = chat.subscribeReads(activeThreadId, setReads);
    return () => {
      stopMessages();
      stopTyping();
      stopReads();
      setMessages([]);
    };
  }, [activeThreadId]);

  useEffect(() => {
    if (!activeThread) return undefined;
    return chat.subscribeUserPresence(activeThread.otherUid, setPresence);
  }, [activeThread?.otherUid]);

  useEffect(() => {
    if (activeThreadId && messages.length) {
      chat.markRead(activeThreadId, me.uid).catch(() => {});
    }
    if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [messages, activeThreadId, me.uid]);

  const availableContacts = useMemo(() => {
    const existing = new Set(threads.map((thread) => thread.otherUid));
    return contacts.filter((contact) => contact.uid !== me.uid && !existing.has(contact.uid));
  }, [contacts, threads, me.uid]);

  const openContact = (uid) => {
    const contact = contacts.find((item) => item.uid === uid);
    if (!contact) return;
    setProblem('');
    setPendingContact(contact);
    setActiveThreadId(threadIdFor(me.uid, contact.uid));
    setPicker('');
    // Bring the typing box into view (on phones the conversation sits below the list) and focus it.
    window.setTimeout(() => {
      if (composerRef.current) {
        composerRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
        composerRef.current.focus({ preventScroll: true });
      }
    }, 50);
  };

  // Live chat opens the conversation with one person directly.
  useEffect(() => {
    if (openWith && contacts.some((contact) => contact.uid === openWith)) openContact(openWith);
  }, [openWith]);

  const handleDraftChange = (value) => {
    setDraft(value);
    if (!activeThreadId || (activeThread && activeThread.pending)) return;
    chat.setTyping(activeThreadId, me.uid, true).catch(() => {});
    window.clearTimeout(typingTimer.current);
    typingTimer.current = window.setTimeout(() => chat.setTyping(activeThreadId, me.uid, false).catch(() => {}), 2500);
  };

  const send = async (event) => {
    event.preventDefault();
    if (!draft.trim() || !activeThread || sending) return;
    setProblem('');
    const text = draft;
    setSending(true);
    try {
      if (activeThread.pending) {
        await chat.openThread({
          me,
          other: { uid: activeThread.otherUid, name: activeThread.otherName, role: activeThread.otherRole },
          context: activeThread.context || ''
        });
      }
      await chat.sendMessage({
        threadId: activeThread.threadId,
        me,
        other: { uid: activeThread.otherUid, name: activeThread.otherName },
        text
      });
      setDraft('');
    } catch (error) {
      setProblem(`Message not sent: ${error.message}`);
    } finally {
      setSending(false);
    }
  };

  const otherTyping = activeThread && typing[activeThread.otherUid];
  const otherReadAt = activeThread ? reads[activeThread.otherUid] || 0 : 0;

  return (
    <div className="chat">
      <aside className="chat__threads">
        {availableContacts.length > 0 && (
          <div className="chat__new">
            <select value={picker} onChange={(event) => openContact(event.target.value)} aria-label="Start a conversation with">
              <option value="">Start a new conversation…</option>
              {availableContacts.map((contact) => (
                <option key={contact.uid} value={contact.uid}>
                  {contact.name}
                  {contact.context ? ` — ${contact.context}` : ''}
                </option>
              ))}
            </select>

          </div>
        )}
        {availableContacts.length === 0 && threads.length === 0 && contacts.length === 0 && (
          <p className="muted small chat__hint">Nobody is available to message yet.</p>
        )}
        {threads.length === 0 ? (
          <p className="muted small chat__hint">{emptyHint || 'No conversations yet.'}</p>
        ) : (
          <ul>
            {threads.map((thread) => (
              <li key={thread.threadId}>
                <button
                  type="button"
                  className={`chat__thread ${thread.threadId === activeThreadId ? 'is-active' : ''}`}
                  onClick={() => setActiveThreadId(thread.threadId)}
                >
                  <Avatar name={thread.otherName} size={36} />
                  <span className="chat__thread-text">
                    <strong>{thread.otherName}</strong>
                    <small>{thread.context || thread.otherRole}</small>
                    {thread.lastMessage && <span className="chat__preview">{thread.lastMessage}</span>}
                  </span>
                  <span className="chat__thread-meta">
                    <small>{timeAgo(thread.updatedAt)}</small>
                    {thread.unread > 0 && <span className="badge">{thread.unread}</span>}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </aside>

      <section className="chat__conversation">
        {!connected && (
          <Alert tone="warning">
            Not connected to the message service. Messages cannot be sent or received until the connection returns; check the internet connection.
          </Alert>
        )}
        <Alert tone="error" onDismiss={() => setProblem('')}>
          {problem}
        </Alert>
        {!activeThread ? (
          <EmptyState title="Choose who to write to">
            {availableContacts.length || threads.length
              ? 'Pick a person under “Start a new conversation” (or one of your conversations) and the box to type your message opens here. Messages are private and arrive instantly.'
              : emptyHint || 'Nobody is available to message yet.'}
          </EmptyState>
        ) : (
          <>
            <header className="chat__header">
              <Avatar name={activeThread.otherName} size={40} />
              <div>
                <strong>{activeThread.otherName}</strong>
                <small>
                  <span className={`presence presence--${presence.state}`} aria-hidden="true" />
                  {presence.state === 'online' ? 'Online now' : presence.lastChanged ? `Last seen ${timeAgo(presence.lastChanged)}` : 'Offline'}
                  {activeThread.context ? ` · ${activeThread.context}` : ''}
                </small>
              </div>
            </header>
            <div className="chat__messages" ref={listRef} aria-live="polite">
              {messages.length === 0 && <p className="muted small center">Say hello — your message will be delivered instantly.</p>}
              {messages.map((message) => {
                const mine = message.senderUid === me.uid;
                return (
                  <div key={message.id} className={`chat__message ${mine ? 'is-mine' : ''}`}>
                    <p>{message.text}</p>
                    <small title={formatDateTime(message.sentAt)}>
                      {timeAgo(message.sentAt)}
                      {mine && (otherReadAt >= message.sentAt ? ' · Read' : ' · Sent')}
                    </small>
                  </div>
                );
              })}
              {otherTyping && <p className="chat__typing">{activeThread.otherName} is typing…</p>}
            </div>
            <form className="chat__composer" onSubmit={send}>
              <textarea
                ref={composerRef}
                value={draft}
                onChange={(event) => handleDraftChange(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.shiftKey) {
                    event.preventDefault();
                    send(event);
                  }
                }}
                maxLength={MAX_MESSAGE_LENGTH}
                rows={2}
                placeholder="Type a message"
                aria-label="Message"
              />
              <button type="submit" className="button" disabled={!draft.trim() || sending}>
                {sending ? 'Sending…' : 'Send'}
              </button>
            </form>
          </>
        )}
      </section>
    </div>
  );
}
