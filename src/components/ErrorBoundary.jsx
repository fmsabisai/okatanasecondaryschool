import React from 'react';

/**
 * Shows a readable message when a page crashes, instead of a blank screen.
 * It recovers by itself when the visitor moves to another page (resetKey changes).
 */
export default class ErrorBoundary extends React.Component {
  state = { error: null };

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error) {
    console.error('Page error', error);
  }

  componentDidUpdate(previous) {
    if (this.state.error && previous.resetKey !== this.props.resetKey) this.setState({ error: null });
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <main className="page container section narrow" role="alert">
        <h1>This page could not be shown</h1>
        <p>Something went wrong on our side. Your information is safe. Reload the page; if it happens again, tell the school office which page it was.</p>
        <p className="muted small">{String(this.state.error.message || this.state.error)}</p>
        <button type="button" className="button" onClick={() => window.location.reload()}>
          Reload the page
        </button>
      </main>
    );
  }
}
