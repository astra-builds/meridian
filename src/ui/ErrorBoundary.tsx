/* If a screen cannot be drawn, say so and keep the rest of the app usable. */
import { Component, type ReactNode } from "react";

export default class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div role="alert" className="border border-risk bg-coal p-6 text-[14px]">
        <p>This screen could not be shown. Nothing was changed.</p>
        <button type="button" onClick={() => window.location.reload()} className="mono mt-3 border border-amber px-4 py-2.5 !text-[11px] text-amber hover:bg-amber hover:text-ink">
          Reload
        </button>
      </div>
    );
  }
}
