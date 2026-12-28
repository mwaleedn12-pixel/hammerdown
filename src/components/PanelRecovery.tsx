"use client";

import { Component, type ReactNode } from "react";
import { RefreshCw } from "lucide-react";

// Keep the account, navigation and room subscriptions alive when a panel fails.
export class PanelRecovery extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }

  render() {
    if (!this.state.failed) return this.props.children;
    return <section className="ad-empty" role="status">
      <h2>This view couldn’t load</h2>
      <p>Try opening it again or switch to another tab.</p>
      <button type="button" className="ad-btn ad-go" onClick={() => this.setState({ failed: false })}>
        <RefreshCw size={16}/> Try again
      </button>
      <button type="button" className="ad-btn" onClick={() => location.reload()}>Reload page</button>
    </section>;
  }
}

export function DeskLoading({ label }: { label: string }) {
  return <section role="status" className="hd-desk-loading">
    <strong>{label}</strong>
    <div aria-hidden="true"><i/><i/><i/><i/><i/></div>
  </section>;
}
