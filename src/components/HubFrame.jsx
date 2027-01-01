import React, { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useSession } from '../context/SessionContext.jsx';
import { createHubBridge } from '../services/hubBridge.js';
import { Spinner } from './ui.jsx';

const HUB = `${import.meta.env.BASE_URL}hub/${import.meta.env.DEV ? 'index.html' : ''}`;

/**
 * Teacher Hub inside a portal page. The page that is open in the hub is kept in the address
 * (?page=class/…/marks), so a refresh, a bookmark and the back button work as everywhere else.
 * onPage is told the name of the open page, so that the menu of the portal can follow it.
 */
export default function HubFrame({ page, title = 'Teacher Hub' }) {
  const { actor, profile, roles } = useSession();
  const [, setParams] = useSearchParams();
  const frame = useRef(null);
  const [ready, setReady] = useState(false);
  const [bridged, setBridged] = useState(false);
  const wanted = useRef(page);
  const [first] = useState(`${HUB}#/${page}`);

  useEffect(() => {
    const make = window.__okatanaHubTest || createHubBridge; // the preview of the developer has no database
    const bridge = make({ uid: actor.uid, name: actor.displayName || actor.email, email: actor.email, roles, subjects: profile?.subjects || [], department: profile?.department || '', headOf: profile?.headOf || [], calculates: Boolean(profile?.calculates) });
    window.okatanaHub = bridge;
    setBridged(true);
    return () => {
      bridge.close();
      delete window.okatanaHub;
    };
  }, [actor.uid]);

  const hash = () => {
    try {
      return frame.current.contentWindow.location.hash.replace(/^#\/?/, '');
    } catch {
      return '';
    }
  };

  // the portal's menu or the back button asks for another page
  useEffect(() => {
    wanted.current = page;
    if (!ready || hash() === page) return;
    // The full address of the hub: a bare '#/…' would be read as an address of this portal page
    // and would open the portal a second time inside the frame.
    const inner = frame.current.contentWindow.location;
    inner.replace(`${inner.href.split('#')[0]}#/${page}`);
  }, [page, ready]);

  const loaded = () => {
    setReady(true);
    const inner = frame.current.contentWindow;
    inner.addEventListener('hashchange', () => {
      const now = hash();
      if (now === wanted.current) return;
      wanted.current = now;
      setParams((old) => {
        const next = new URLSearchParams(old);
        next.set('page', now);
        return next;
      }, { replace: true });
    });
  };

  return (
    <div className="hub-frame">
      {!ready && <Spinner label="Opening Teacher Hub" />}
      {bridged && <iframe ref={frame} title={title} src={first} onLoad={loaded} allow="clipboard-write" />}
    </div>
  );
}
