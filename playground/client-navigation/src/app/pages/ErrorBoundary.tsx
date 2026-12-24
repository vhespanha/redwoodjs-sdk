"use client";

import { Component, type ReactNode } from "react";

class ErrorBoundary extends Component<
  { children?: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? (
      <p id="widget-error">Widget failed</p>
    ) : (
      this.props.children
    );
  }
}

export { ErrorBoundary };
