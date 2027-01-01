import React, { useEffect, useState } from 'react';
import MediaView from './MediaView.jsx';
import { lms } from '../services/lmsService.js';
import { timeAgo, formatDateTime } from '../utils/exportHelper.js';
import { EmptyState, Spinner } from './ui.jsx';

/** Live event broadcast feed (sports days, prize-givings, results days). Updates in real time. */
export default function LiveFeed({ maxItems = 10, compact = false }) {
  const [updates, setUpdates] = useState(null);

  useEffect(() => lms.subscribeLiveUpdates(setUpdates, () => setUpdates([]), maxItems), [maxItems]);

  if (updates === null) return <Spinner label="Loading live updates" />;
  if (updates.length === 0) {
    return <EmptyState title="No live updates right now">During school events, staff post updates here as they happen.</EmptyState>;
  }

  const newest = updates[0];
  const isLive = newest && Date.now() - (newest.createdAt || 0) < 3 * 60 * 60 * 1000;

  return (
    <div className={`live-feed ${compact ? 'live-feed--compact' : ''}`}>
      {isLive && (
        <p className="live-feed__badge">
          <span className="live-dot" aria-hidden="true" /> Live{newest.eventName ? ` · ${newest.eventName}` : ''}
        </p>
      )}
      <ol className="live-feed__list">
        {updates.map((update) => (
          <li key={update.id}>
            <time title={formatDateTime(update.createdAt)}>{timeAgo(update.createdAt)}</time>
            <div>
              {update.eventName && <span className="tag">{update.eventName}</span>}
              <p>{update.text}</p>
              {update.mediaUrl && !compact && <MediaView url={update.mediaUrl} title={update.eventName || 'Live update'} className="live-feed__media" />}
              <small>{update.authorName}</small>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
