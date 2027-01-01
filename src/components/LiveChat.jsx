import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useSession } from '../context/SessionContext.jsx';
import { lms } from '../services/lmsService.js';
import { ROLE_LABELS, primaryRole } from '../services/roles.js';
import { MAX_LIVE_LENGTH, isStaffRole, liveChat, roomsFor } from '../services/liveChatService.js';
import { formatDateTime } from '../utils/exportHelper.js';
import { friendlyAuthError } from '../services/authService.js';
import ChatPanel from './ChatPanel.jsx';
import { Alert, Avatar, ConfirmButton, EmptyState, Spinner } from './ui.jsx';

const ROLE_NAMES = { principal: 'Principal', admin: 'School office', teacher: 'Teacher', hostel: 'Hostel staff', parent: 'Parent', learner: 'Learner' };
const roleName = (card) => (card ? [ROLE_NAMES[card.role] || ROLE_LABELS[card.role] || '', card.detail].filter(Boolean).join(', ') : '');
const clock = (time) => new Date(time).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
const dayOf = (time) => new Date(time).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });

const seenKey = (uid) => `live-chat-seen-${uid}`;
const readSeen = (uid) => {
  try {
    return JSON.parse(localStorage.getItem(seenKey(uid))) || {};
  } catch {
    return {};
  }
};

/** Names and roles of the given people, looked up as they appear. */
function useCards(uids) {
  const [found, setFound] = useState({});
  const wanted = [...new Set(uids)].sort().join('|');
  useEffect(() => {
    let live = true;
    (wanted ? wanted.split('|') : []).forEach((uid) => {
      if (found[uid] === undefined) liveChat.card(uid).then((card) => live && setFound((old) => ({ ...old, [uid]: card })));
    });
    return () => {
      live = false;
    };
  }, [wanted]);
  return found;
}

/**
 * The rooms of the signed-in person with their state. Used by the portal frame, so that the
 * menu shows new messages on every page.
 */
export function useLiveRooms() {
  const { actor, roles } = useSession();
  const isLearner = roles.includes('learner');
  const [classes, setClasses] = useState([]);
  const [learner, setLearner] = useState(undefined);
  const [state, setState] = useState({});
  const [last, setLast] = useState({});
  const [seen, setSeen] = useState(() => readSeen(actor.uid));

  useEffect(() => lms.subscribeClasses(setClasses, () => setClasses([])), []);
  useEffect(() => (isLearner ? lms.subscribeLearner(actor.uid, setLearner, () => setLearner(null)) : undefined), [actor.uid, isLearner]);

  const role = primaryRole(roles);
  useEffect(() => {
    if (isLearner && !learner) return;
    const card = isLearner && role === 'learner' ? { name: learner.fullName, role, detail: learner.className || '' } : { name: actor.displayName, role };
    liveChat.saveCard({ uid: actor.uid, ...card }).catch((error) => console.warn('Chat card:', error.message));
  }, [actor.uid, actor.displayName, role, learner?.fullName, learner?.className]);

  const rooms = useMemo(() => (isLearner && learner === undefined ? [] : roomsFor({ roles, learner, classes })), [roles.join(), learner, classes]);
  // A teacher belongs to every class. Only the general rooms and the own classes are followed all the time.
  const [opened, setOpened] = useState([]);
  const followed = rooms.filter((room) => !room.group || isLearner || opened.includes(room.id) || classes.some((item) => `class-${item.id}` === room.id && item.classTeacherUid === actor.uid)).map((room) => room.id);
  const followedKey = followed.join('|');
  useEffect(() => {
    const stops = followed.map((id) =>
      liveChat.watchRoom(
        id,
        (room) => setState((old) => ({ ...old, [id]: room })),
        (error) => {
          console.warn('Room', id, error.message);
          setState((old) => ({ ...old, [id]: { id, failed: friendlyAuthError(error) } }));
        }
      )
    );
    return () => stops.forEach((stop) => stop());
  }, [followedKey]);

  const keys = followed.map((id) => `${id}=${state[id]?.key || ''}`).join('|');
  useEffect(() => {
    const stops = followed.filter((id) => state[id]?.key).map((id) => liveChat.watchLast(state[id].key, (value) => setLast((old) => ({ ...old, [id]: value }))));
    return () => stops.forEach((stop) => stop());
  }, [keys]);

  const markSeen = (id, time) => {
    setSeen((old) => {
      if ((old[id] || 0) >= time) return old;
      const next = { ...old, [id]: time };
      try {
        localStorage.setItem(seenKey(actor.uid), JSON.stringify(next));
      } catch {
        /* the badge is then only kept for this visit */
      }
      return next;
    });
  };
  const list = rooms.map((room) => ({ ...room, ...(state[room.id] || {}), last: last[room.id] || null, fresh: Boolean(last[room.id] && last[room.id].by !== actor.uid && last[room.id].at > (seen[room.id] || 0) && !state[room.id]?.closed) }));
  return { rooms: list, fresh: list.filter((room) => room.fresh).length, markSeen, openRoom: (id) => setOpened((old) => (old.includes(id) ? old : [...old, id])) };
}

function Room({ room, me, staff, manager, onSeen, onPrivate }) {
  const [messages, setMessages] = useState(null);
  const [online, setOnline] = useState([]);
  const [typing, setTyping] = useState([]);
  const [draft, setDraft] = useState('');
  const [answer, setAnswer] = useState(null);
  const [problem, setProblem] = useState('');
  const [people, setPeople] = useState(false);
  const list = useRef(null);
  const box = useRef(null);
  const typingTimer = useRef(null);
  const { key, closed } = room;

  useEffect(() => {
    if (!key || closed) return undefined;
    setMessages(null);
    const stops = [
      liveChat.watchMessages(key, setMessages, (error) => {
        setMessages([]);
        setProblem(`The messages could not be loaded (${error.message}).`);
      }),
      liveChat.watchOnline(key, setOnline),
      liveChat.watchTyping(key, setTyping),
      liveChat.enter(key, me.uid)
    ];
    return () => {
      window.clearTimeout(typingTimer.current);
      stops.forEach((stop) => stop());
    };
  }, [key, closed, me.uid]);

  const hidden = new Set(room.hidden || []);
  const muted = new Set(room.muted || []);
  const shown = (messages || []).filter((message) => !hidden.has(message.id) && !muted.has(message.by));
  const cards = useCards([...shown.map((message) => message.by), ...online, ...typing, ...(staff ? muted : [])]);
  const nameOf = (uid) => (uid === me.uid ? 'You' : cards[uid] ? cards[uid].name : cards[uid] === null ? 'Somebody without a chat name' : '…');
  const newest = shown.length ? shown[shown.length - 1] : null;

  useEffect(() => {
    if (newest) onSeen(room.id, newest.at);
    const element = list.current;
    // stay where the reader is when they scrolled up to read older messages
    if (element && (element.scrollHeight - element.scrollTop - element.clientHeight < 260 || newest?.by === me.uid)) element.scrollTop = element.scrollHeight;
  }, [newest?.id, messages === null]);

  const act = async (work) => {
    setProblem('');
    try {
      await work();
    } catch (error) {
      setProblem(friendlyAuthError(error));
    }
  };
  const type = (value) => {
    setDraft(value);
    window.clearTimeout(typingTimer.current);
    if (!typingTimer.on) {
      typingTimer.on = true;
      liveChat.typing(key, me.uid, true);
    }
    typingTimer.current = window.setTimeout(() => {
      typingTimer.on = false;
      liveChat.typing(key, me.uid, false);
    }, 2500);
  };
  const send = (event) => {
    event.preventDefault();
    const text = draft;
    if (!text.trim()) return;
    setDraft('');
    const re = answer?.id || null;
    setAnswer(null);
    typingTimer.on = false;
    window.clearTimeout(typingTimer.current);
    act(async () => {
      try {
        await liveChat.send(key, me.uid, text, re);
      } catch (error) {
        setDraft((now) => now || text);
        throw /permission/i.test(error.message) ? new Error('The message was refused. Sign out and in again, then try once more.') : error;
      }
    });
  };

  if (room.failed) return <Alert tone="error">This room could not be opened. {room.failed}</Alert>;
  if (!key) return <Spinner label="Opening the room" />;
  const writing = typing.filter((uid) => uid !== me.uid && !muted.has(uid) && cards[uid]).map((uid) => cards[uid].name);
  const iAmMuted = muted.has(me.uid);
  let day = '';

  return (
    <>
      <header className="chat__header live__header">
        <div>
          <strong>{room.name}</strong>
          <small>{room.who}</small>
        </div>
        <button type="button" className="live__count" onClick={() => setPeople(!people)} aria-expanded={people}>
          <span className="presence presence--online" aria-hidden="true" /> {online.length} here now
        </button>
      </header>
      {people && (
        <div className="live__people">
          {online.map((uid) => (
            <span key={uid} className="live__person">
              {nameOf(uid)} <small>{roleName(cards[uid])}</small>
              {uid !== me.uid && cards[uid] && (staff || isStaffRole(cards[uid].role)) && (
                <button type="button" className="link-button" onClick={() => onPrivate({ uid, ...cards[uid] })}>
                  Chat privately
                </button>
              )}
            </span>
          ))}
          {staff &&
            [...muted].map((uid) => (
              <span key={uid} className="live__person">
                {nameOf(uid)} <small>muted</small>
                <button type="button" className="link-button" onClick={() => act(() => liveChat.mute(room.id, uid, false))}>
                  Let them write again
                </button>
              </span>
            ))}
          {manager && (
            <span className="button-row">
              <ConfirmButton className="button button--ghost button--small" onConfirm={() => act(() => liveChat.setClosed(room.id, !closed))}>
                {closed ? 'Open the room again' : 'Close the room'}
              </ConfirmButton>
              <ConfirmButton className="button button--ghost button--small" onConfirm={() => act(() => liveChat.clear(room.id))}>
                Remove all messages
              </ConfirmButton>
            </span>
          )}
        </div>
      )}
      <Alert tone="error" onDismiss={() => setProblem('')}>
        {problem}
      </Alert>
      {closed ? (
        <EmptyState title="This room is closed">The school management closed it for now.</EmptyState>
      ) : (
        <>
          <div className="chat__messages" ref={list} aria-live="polite">
            {messages === null ? <Spinner label="Loading messages" /> : shown.length === 0 && <p className="muted small center">No messages yet. Write the first one.</p>}
            {shown.map((message, index) => {
              const mine = message.by === me.uid;
              const before = shown[index - 1];
              const today = dayOf(message.at);
              const newDay = today !== day;
              day = today;
              const again = !newDay && before && before.by === message.by && message.at - before.at < 300000;
              const source = message.re && shown.find((item) => item.id === message.re);
              return (
                <React.Fragment key={message.id}>
                  {newDay && <p className="live__day">{today}</p>}
                  <div className={`chat__message live__message ${mine ? 'is-mine' : ''} ${!mine && isStaffRole(cards[message.by]?.role) ? 'is-staff' : ''}`}>
                    {!mine && !again && (
                      <span className="live__who">
                        {nameOf(message.by)} <small>{roleName(cards[message.by])}</small>
                      </span>
                    )}
                    {source && (
                      <span className="live__quote">
                        {nameOf(source.by)}: {source.text.slice(0, 90)}
                      </span>
                    )}
                    <p>{message.text}</p>
                    <small title={formatDateTime(message.at)}>{clock(message.at)}</small>
                    <span className="live__actions">
                      {!iAmMuted && (
                        <button
                          type="button"
                          onClick={() => {
                            setAnswer(message);
                            box.current?.focus();
                          }}
                        >
                          Answer
                        </button>
                      )}
                      {mine && (
                        <button type="button" onClick={() => act(() => liveChat.takeBack(key, message.id))}>
                          Take back
                        </button>
                      )}
                      {!mine && staff && (
                        <button type="button" onClick={() => act(() => liveChat.hide(room.id, message.id))}>
                          Hide
                        </button>
                      )}
                      {!mine && staff && !isStaffRole(cards[message.by]?.role) && (
                        <button type="button" onClick={() => act(() => liveChat.mute(room.id, message.by, true))}>
                          Mute this person
                        </button>
                      )}
                    </span>
                  </div>
                </React.Fragment>
              );
            })}
          </div>
          <p className="chat__typing live__typing" aria-live="polite">
            {writing.length ? `${writing.slice(0, 2).join(' and ')}${writing.length > 2 ? ` and ${writing.length - 2} more` : ''} ${writing.length > 1 ? 'are' : 'is'} typing…` : ''}
          </p>
          {iAmMuted ? (
            <p className="muted small chat__hint">A member of staff has muted you in this room. You can read along. Speak to your class teacher.</p>
          ) : (
            <form className="chat__composer" onSubmit={send}>
              {answer && (
                <span className="live__answer">
                  Answer to {nameOf(answer.by)}: {answer.text.slice(0, 60)}
                  <button type="button" className="link-button" onClick={() => setAnswer(null)}>
                    Cancel
                  </button>
                </span>
              )}
              <textarea
                ref={box}
                rows={2}
                maxLength={MAX_LIVE_LENGTH}
                value={draft}
                placeholder={`Write to ${room.name}`}
                aria-label={`Message to ${room.name}`}
                onChange={(event) => type(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) send(event);
                }}
              />
              <button type="submit" className="button" disabled={!draft.trim()}>
                Send
              </button>
            </form>
          )}
        </>
      )}
    </>
  );
}

function OnlineNow({ me, staff, onPrivate }) {
  const [uids, setUids] = useState([]);
  useEffect(() => liveChat.watchPeopleOnline(setUids), []);
  const cards = useCards(uids);
  // Learners and parents can start a private chat with staff only; staff with everybody.
  const people = uids
    .filter((uid) => uid !== me.uid && cards[uid] && (staff || isStaffRole(cards[uid].role)))
    .map((uid) => ({ uid, ...cards[uid] }))
    .sort((a, b) => isStaffRole(b.role) - isStaffRole(a.role) || a.name.localeCompare(b.name));
  return (
    <>
      <p className="live__group">{staff ? 'Online now' : 'Staff online now'}</p>
      {people.length === 0 ? (
        <p className="muted small chat__hint">{staff ? 'Nobody else is online.' : 'No staff member is online. You can still write to them under Messages.'}</p>
      ) : (
        <ul>
          {people.map((person) => (
            <li key={person.uid}>
              <button type="button" className="chat__thread" onClick={() => onPrivate(person)}>
                <Avatar name={person.name} size={30} />
                <span className="chat__thread-text">
                  <strong>{person.name}</strong>
                  <small>{roleName(person)}</small>
                </span>
                <span className="presence presence--online" aria-label="online" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/** The Live chat page of every portal. */
export default function LiveChat({ live }) {
  const { actor, roles } = useSession();
  const [active, setActive] = useState('school');
  const [person, setPerson] = useState(null);
  const [connected, setConnected] = useState(true);
  const staff = roles.some(isStaffRole);
  const manager = roles.includes('principal') || roles.includes('admin');
  const me = { uid: actor.uid, name: actor.displayName };

  useEffect(() => {
    let timer = null;
    const stop = liveChat.watchConnection((on) => {
      window.clearTimeout(timer);
      if (on) setConnected(true);
      else timer = window.setTimeout(() => setConnected(false), 4000);
    });
    return () => {
      window.clearTimeout(timer);
      stop();
    };
  }, []);

  const room = live.rooms.find((item) => item.id === active) || live.rooms[0];
  const open = (id) => {
    live.openRoom(id);
    setPerson(null);
    setActive(id);
  };
  const button = (item) => (
    <li key={item.id}>
      <button type="button" className={`chat__thread ${!person && room?.id === item.id ? 'is-active' : ''}`} aria-current={!person && room?.id === item.id ? 'true' : undefined} onClick={() => open(item.id)}>
        <span className="chat__thread-text">
          <strong>{item.name}</strong>
          <small>{item.closed ? 'Closed' : item.who}</small>
        </span>
        {item.fresh && <span className="badge">New</span>}
      </button>
    </li>
  );

  return (
    <div className="stack">
      {!connected && <Alert tone="warning">There is no connection to the chat now. It comes back by itself when the internet does.</Alert>}
      <div className="chat live">
        <aside className="chat__threads">
          <p className="live__group">Rooms</p>
          <ul>{live.rooms.filter((item) => !item.group).map(button)}</ul>
          {live.rooms.some((item) => item.group) && (
            <>
              <p className="live__group">{roles.includes('learner') ? 'My class' : 'Classes'}</p>
              <ul>{live.rooms.filter((item) => item.group).map(button)}</ul>
            </>
          )}
          <OnlineNow me={me} staff={staff} onPrivate={setPerson} />
        </aside>
        <section className="chat__conversation">
          {person ? null : room ? <Room key={room.id} room={room} me={me} staff={staff} manager={manager} onSeen={live.markSeen} onPrivate={setPerson} /> : <Spinner label="Opening the chat" />}
          {person && (
            <div className="live__private">
              <button type="button" className="link-button" onClick={() => setPerson(null)}>
                Back to the rooms
              </button>
              <ChatPanel key={person.uid} me={{ ...me, role: primaryRole(roles) }} contacts={[{ uid: person.uid, name: person.name, role: person.role, context: roleName(person) }]} openWith={person.uid} />
            </div>
          )}
        </section>
      </div>
      <p className="muted small">
        Messages in a room can be read by everybody in that room. {staff ? 'You can hide a message or mute a learner or parent.' : 'Be polite and keep private matters for a private chat. Staff can remove messages.'}
      </p>
    </div>
  );
}
