import React, { useEffect, useMemo, useState } from 'react';
import { lms } from '../services/lmsService.js';
import { formatDate, timeAgo } from '../utils/exportHelper.js';
import { EmptyState, Spinner } from './ui.jsx';

/**
 * Live notice board.
 *   mode="board"   cards with category filter (default)
 *   mode="ticker"  the scrolling announcements strip on the homepage
 *   classIds       also include notices for these classes (learner/parent portals)
 *   includePublic  include the public notices (default true)
 */
export default function NoticeBoard({ mode = 'board', maxItems = 12, showFilters = false, classIds = [], includePublic = true, title }) {
  const [publicNotices, setPublicNotices] = useState(null);
  const [classNotices, setClassNotices] = useState({});
  const [category, setCategory] = useState('All');
  const [error, setError] = useState('');
  const classKey = classIds.filter(Boolean).sort().join('|');

  useEffect(() => {
    if (!includePublic) {
      setPublicNotices([]);
      return undefined;
    }
    return lms.subscribePublicNotices(setPublicNotices, () => {
      setPublicNotices([]);
      setError('Notices could not be loaded right now.');
    }, 60);
  }, [includePublic]);

  useEffect(() => {
    const ids = classKey ? classKey.split('|') : [];
    const unsubscribers = ids.map((classId) =>
      lms.subscribeClassNotices(classId, (notices) => setClassNotices((current) => ({ ...current, [classId]: notices })))
    );
    return () => unsubscribers.forEach((unsubscribe) => unsubscribe());
  }, [classKey]);

  const notices = useMemo(() => {
    if (publicNotices === null) return null;
    const merged = [...publicNotices, ...Object.values(classNotices).flat()];
    const unique = new Map(merged.map((notice) => [notice.id, notice]));
    return [...unique.values()].sort((a, b) => {
      if (Boolean(b.pinned) !== Boolean(a.pinned)) return b.pinned ? 1 : -1;
      return (b.createdAt || 0) - (a.createdAt || 0);
    });
  }, [publicNotices, classNotices]);

  const categories = useMemo(() => ['All', ...new Set((notices || []).map((notice) => notice.category || 'General'))], [notices]);
  const visible = (notices || []).filter((notice) => category === 'All' || (notice.category || 'General') === category).slice(0, maxItems);

  if (mode === 'ticker') {
    const tickerItems = (notices || []).filter((notice) => notice.ticker || notice.pinned).slice(0, 8);
    const items = tickerItems.length ? tickerItems : (notices || []).slice(0, 5);
    if (!items.length) return null;
    return (
      <div className="ticker" aria-label="Latest announcements">
        <span className="ticker__label">
          <span className="live-dot" aria-hidden="true" /> Latest
        </span>
        <div className="ticker__viewport">
          <div className="ticker__track">
            {[...items, ...items].map((notice, position) => (
              <span className="ticker__item" key={`${notice.id}-${position}`} aria-hidden={position >= items.length}>
                <strong>{notice.title}</strong> — {notice.body.length > 110 ? `${notice.body.slice(0, 107)}…` : notice.body}
              </span>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="notice-board">
      {title && <h2 className="section-title">{title}</h2>}
      {showFilters && categories.length > 2 && (
        <div className="chip-row" role="group" aria-label="Filter notices by category">
          {categories.map((name) => (
            <button key={name} type="button" className={`chip ${category === name ? 'is-active' : ''}`} onClick={() => setCategory(name)}>
              {name}
            </button>
          ))}
        </div>
      )}
      {notices === null ? (
        <Spinner label="Loading notices" />
      ) : visible.length === 0 ? (
        <EmptyState title="No notices yet">{error || 'New announcements from the school will appear here as soon as they are published.'}</EmptyState>
      ) : (
        <ul className="notice-list">
          {visible.map((notice) => (
            <li key={notice.id} className={`notice-card ${notice.pinned ? 'notice-card--pinned' : ''}`}>
              <div className="notice-card__meta">
                <span className="tag">{notice.audience === 'class' ? notice.className || 'Class notice' : notice.category || 'General'}</span>
                {notice.pinned && <span className="tag tag--ochre">Pinned</span>}
                <time dateTime={new Date(notice.createdAt || Date.now()).toISOString()} title={formatDate(notice.createdAt)}>
                  {timeAgo(notice.createdAt)}
                </time>
              </div>
              <h3>{notice.title}</h3>
              <p className="notice-card__body">{notice.body}</p>
              <p className="notice-card__author">— {notice.authorName}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
