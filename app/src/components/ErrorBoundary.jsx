import { Component } from "react";

// Last line of defence: a render error anywhere in the app must show a
// recoverable message, never a blank page.
export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error("PackDrop render error:", error, info);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0a0a12] px-5 text-[#eceaf4]">
        <div className="max-w-md rounded-2xl border border-[#23233a] bg-[#12121e] p-6 text-center">
          <p className="font-display text-2xl font-bold">
            PACK<span className="text-[#ffb62e]">DROP</span>
          </p>
          <p className="mt-3 text-sm leading-relaxed text-[#b9b9cc]">
            Something went wrong while loading your wallet view. Your funds
            and drops are safe onchain; this is only a display error.
          </p>
          <button
            onClick={() => window.location.reload()}
            className="mt-5 rounded-xl bg-[#ffb62e] px-6 py-3 font-display text-base font-bold text-[#14100a] transition hover:bg-[#ffc65c]"
          >
            Reload
          </button>
        </div>
      </div>
    );
  }
}
