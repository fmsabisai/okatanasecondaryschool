import React, { useEffect, useState } from 'react';
import { demo, isDemo } from '../services/demo.js';
import { useSession } from '../context/SessionContext.jsx';
import { authRepository } from '../services/authService.js';

/** Always on top while this browser is in the demo, so that nobody takes practice marks for real ones. */
export default function DemoBar() {
  const { status } = useSession();
  const [over, setOver] = useState(false);
  useEffect(() => {
    if (!isDemo) return undefined;
    document.documentElement.classList.add('in-demo');
    return demo.subscribe((state) => {
      if (!state.on && !state.unknown) setOver(true);
    });
  }, []);
  if (!isDemo) return null;
  if (over) {
    return (
      <div className="demo-over" role="alertdialog" aria-modal="true" aria-label="The demo is over">
        <div className="card">
          <h2>The demo is over</h2>
          <p>The principal has switched the demo mode off. The practice users and their marks are no longer part of the website.</p>
          <button type="button" className="button" autoFocus onClick={() => demo.leave()}>
            Go to the school website
          </button>
        </div>
      </div>
    );
  }
  return (
    <div className="demo-bar" role="status">
      <span className="demo-bar__tape" aria-hidden="true" />
      <p>
        <strong>Demo mode</strong> <span>Invented people and marks. Try everything.</span>
      </p>
      {status === 'signedIn' && (
        <button type="button" onClick={() => authRepository.signOut()}>
          Try another user
        </button>
      )}
      <button type="button" onClick={() => demo.leave()}>
        Leave the demo
      </button>
    </div>
  );
}
