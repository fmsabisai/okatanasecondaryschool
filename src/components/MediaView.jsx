import React from 'react';
import { describeMedia } from '../utils/media.js';

/**
 * Displays a stored media value: a compressed photo (data URL), an image link,
 * a Google Drive file, a YouTube video, a video file link or a plain web link.
 *   mode="thumb"  small preview (no players, a play badge on videos)
 *   mode="full"   full view with an embedded player where possible
 */
export default function MediaView({ url, type = '', title = '', mode = 'full', className = '' }) {
  const media = describeMedia(url, type);

  if (mode === 'thumb') {
    if (media.thumb) {
      return (
        <span className={`media-thumb ${className}`}>
          <img src={media.thumb} alt={title} loading="lazy" decoding="async" referrerPolicy="no-referrer" />
          {(media.kind === 'youtube' || (media.kind === 'drive' && type === 'video')) && (
            <span className="media-thumb__play" aria-hidden="true">
              ▶
            </span>
          )}
        </span>
      );
    }
    return (
      <span className={`media-thumb media-thumb--link ${className}`}>
        <span aria-hidden="true">{media.kind === 'video' ? '▶' : '🔗'}</span>
        <small>{title || 'Open link'}</small>
      </span>
    );
  }

  if (media.kind === 'image') {
    return <img className={className} src={media.thumb} alt={title} loading="lazy" decoding="async" referrerPolicy="no-referrer" />;
  }
  if (media.kind === 'youtube' || media.kind === 'drive') {
    return (
      <div className={`media-embed ${className}`}>
        <iframe
          src={media.embed}
          title={title || 'Embedded media'}
          loading="lazy"
          allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
        />
      </div>
    );
  }
  if (media.kind === 'video') {
    return <video className={className} src={media.href} controls preload="metadata" />;
  }
  return (
    <a className={`media-link ${className}`} href={media.href} target="_blank" rel="noreferrer">
      {title || media.href}
    </a>
  );
}
