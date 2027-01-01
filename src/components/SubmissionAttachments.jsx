import React, { useState } from 'react';
import { Modal } from './ui.jsx';
import { describeMedia } from '../utils/media.js';

/** Shows the link and photos a learner handed in, with a full-size photo viewer. */
export default function SubmissionAttachments({ submission }) {
  const [open, setOpen] = useState(null);
  if (!submission) return null;
  const photos = submission.photos || [];
  const link = submission.linkUrl || submission.fileUrl || '';
  const linkInfo = link ? describeMedia(link) : null;

  return (
    <div className="submission-attachments">
      {link && (
        <a className="block" href={linkInfo.href || link} target="_blank" rel="noreferrer">
          {linkInfo.kind === 'drive' ? 'Open Google Drive file' : linkInfo.kind === 'youtube' ? 'Watch video' : 'Open link'}
        </a>
      )}
      {photos.length > 0 && (
        <div className="submission-photos">
          {photos.map((photo, index) => (
            <button key={index} type="button" onClick={() => setOpen(index)} aria-label={`View photo ${index + 1}`}>
              <img src={photo} alt="" />
            </button>
          ))}
        </div>
      )}
      <Modal open={open !== null} title={`${submission.learnerName || 'Submission'} — photo ${open !== null ? open + 1 : ''}`} onClose={() => setOpen(null)} wide>
        {open !== null && <img src={photos[open]} alt={`Submitted work, photo ${open + 1}`} className="submission-photo-full" />}
      </Modal>
    </div>
  );
}
