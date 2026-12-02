"use client";

import { Component, type ErrorInfo, type ReactNode } from "react";
import { LoaderCircle, RotateCcw, TriangleAlert } from "lucide-react";
import { firebaseAuth } from "../lib/firebase-client";

type Props = {
  source: "video-studio" | "checkout";
  children: ReactNode;
};

type State = {
  error: Error | null;
  hasRetried: boolean;
};

async function reportError(error: Error, info: ErrorInfo, source: Props["source"]) {
  try {
    const user = firebaseAuth?.currentUser;
    if (!user || typeof window === "undefined") return;
    const token = await user.getIdToken();
    const response = await fetch("/api/errors", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        source,
        message: error.message,
        stack: [error.stack, info.componentStack].filter(Boolean).join("\n\nReact component stack:\n"),
        path: window.location.pathname,
      }),
    });
    if (!response.ok) console.error("Could not submit the client error report.", response.status);
  } catch (reportingError) {
    console.error("Could not submit the client error report.", reportingError);
  }
}

export class SectionErrorBoundary extends Component<Props, State> {
  state: State = { error: null, hasRetried: false };
  private retryTimer: ReturnType<typeof setTimeout> | null = null;

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    void reportError(error, info, this.props.source);
    if (!this.state.hasRetried) {
      this.retryTimer = setTimeout(() => {
        this.setState({ error: null, hasRetried: true });
      }, 400);
    }
  }

  componentWillUnmount() {
    if (this.retryTimer) clearTimeout(this.retryTimer);
  }

  private retry = () => {
    this.setState({ error: null, hasRetried: false });
  };

  render() {
    if (!this.state.error) return this.props.children;
    if (!this.state.hasRetried) {
      return (
        <div className="section-recovery" role="status" aria-live="polite">
          <LoaderCircle size={18} className="spin" />
          Restoring this section…
        </div>
      );
    }

    return (
      <div className="section-recovery section-recovery-error" role="alert">
        <TriangleAlert size={18} />
        <span>This section couldn’t recover automatically.</span>
        <button onClick={this.retry}>
          <RotateCcw size={13} /> Try again
        </button>
      </div>
    );
  }
}
