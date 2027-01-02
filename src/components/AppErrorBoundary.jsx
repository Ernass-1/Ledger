import React from "react";

export default class AppErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { failed: false, error: null };
  }
  static getDerivedStateFromError(error) {
    return { failed: true, error };
  }
  componentDidCatch(error, info) {
    console.error("Ledger UI recovered from a rendering error", error, info);
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return <main className="app-error-boundary" role="alert">
      <h1>Ledger could not display this screen</h1>
      <p>Your saved data has not been intentionally cleared. Reload Ledger to try again. If the problem continues, export or recover a backup before making further changes.</p>
      <button type="button" onClick={() => window.location.reload()}>Reload Ledger</button>
      <details><summary>Technical details</summary><pre>{String(this.state.error?.message || "Unknown rendering error")}</pre></details>
    </main>;
  }
}
