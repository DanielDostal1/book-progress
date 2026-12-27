import { Component, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import './shared.css';
import './cmd.css';

class StorageBoundary extends Component<{ children: ReactNode }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    return this.state.failed
      ? <p role="alert">Cannot open your log. Check browser storage and reload. Your existing data has been left in place.</p>
      : this.props.children;
  }
}

const root = document.getElementById('stage');
if (!root) throw Error('Missing reading tracker root.');
createRoot(root).render(<StorageBoundary><App /></StorageBoundary>);
if (import.meta.env.PROD && 'serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js');
