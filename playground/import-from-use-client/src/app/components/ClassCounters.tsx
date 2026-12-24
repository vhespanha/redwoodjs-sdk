"use client";

import { Component } from "react";

export class ClassCounter extends Component<{}, { count: number }> {
  state = { count: 0 };

  render() {
    return (
      <button
        id="class-counter"
        onClick={() => this.setState(({ count }) => ({ count: count + 1 }))}
      >
        {this.state.count}
      </button>
    );
  }
}

export default class DefaultClassCounter extends Component<
  {},
  { count: number }
> {
  state = { count: 0 };

  render() {
    return (
      <button
        id="default-class-counter"
        onClick={() => this.setState(({ count }) => ({ count: count + 1 }))}
      >
        {this.state.count}
      </button>
    );
  }
}
