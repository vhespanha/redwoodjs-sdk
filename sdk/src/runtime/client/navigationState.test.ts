import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  abortPendingNavigation,
  beginPendingNavigation,
  commitPendingNavigation,
  configureNavigationRecovery,
  getLatestNavigationId,
  getNavigationSnapshot,
  hasNavigatedAwayFrom,
  resetNavigationStateForTests,
} from "./navigationState";

const assignMock = vi.fn();

vi.stubGlobal("window", {
  location: { href: "http://localhost/", assign: assignMock },
});

describe("navigation commit watchdog", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    assignMock.mockClear();
    resetNavigationStateForTests("http://localhost/");
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("is disabled by default", () => {
    beginPendingNavigation("http://localhost/results?page=2");

    vi.advanceTimersByTime(60_000);

    expect(assignMock).not.toHaveBeenCalled();
    expect(getNavigationSnapshot().pending).not.toBeNull();
  });

  it("recovers with a hard navigation when a navigation never commits", () => {
    configureNavigationRecovery({ timeoutMs: 10_000 });
    beginPendingNavigation("http://localhost/results?page=2");

    vi.advanceTimersByTime(10_000);

    expect(assignMock).toHaveBeenCalledWith("http://localhost/results?page=2");
    expect(getNavigationSnapshot().pending).toBeNull();
  });

  it("does not fire when the navigation commits in time", () => {
    configureNavigationRecovery({ timeoutMs: 10_000 });
    const pending = beginPendingNavigation("http://localhost/results?page=2");
    commitPendingNavigation(pending.pendingUrl);

    vi.advanceTimersByTime(20_000);

    expect(assignMock).not.toHaveBeenCalled();
  });

  it("does not fire when the navigation is aborted in time", () => {
    configureNavigationRecovery({ timeoutMs: 10_000 });
    const pending = beginPendingNavigation("http://localhost/results?page=2");
    abortPendingNavigation(pending.id);

    vi.advanceTimersByTime(20_000);

    expect(assignMock).not.toHaveBeenCalled();
  });

  it("does not fire for a superseded navigation; the newer navigation gets the timeout", () => {
    configureNavigationRecovery({ timeoutMs: 10_000 });
    beginPendingNavigation("http://localhost/results?page=2");
    vi.advanceTimersByTime(5_000);
    beginPendingNavigation("http://localhost/results?page=3");

    vi.advanceTimersByTime(5_000);
    expect(assignMock).not.toHaveBeenCalled();

    vi.advanceTimersByTime(5_000);
    expect(assignMock).toHaveBeenCalledWith("http://localhost/results?page=3");
  });

  it("prefers a configured onTimeout handler over the hard navigation", () => {
    const onTimeout = vi.fn();
    configureNavigationRecovery({ timeoutMs: 2_000, onTimeout });

    beginPendingNavigation("http://localhost/results?page=2");
    vi.advanceTimersByTime(2_000);

    expect(onTimeout).toHaveBeenCalledWith({
      href: "http://localhost/results?page=2",
    });
    expect(assignMock).not.toHaveBeenCalled();
  });

  it("does not fire for a handler configured without a timeout", () => {
    configureNavigationRecovery({ onTimeout: vi.fn() });

    beginPendingNavigation("http://localhost/results?page=2");
    vi.advanceTimersByTime(60_000);

    expect(assignMock).not.toHaveBeenCalled();
  });
});

describe("hasNavigatedAwayFrom", () => {
  const pageUrl = "http://localhost/inbox";

  beforeEach(() => {
    resetNavigationStateForTests(pageUrl);
  });

  it("is true from the start of a navigation to a different page", () => {
    const navigationId = getLatestNavigationId();
    expect(hasNavigatedAwayFrom(pageUrl, navigationId)).toBe(false);

    beginPendingNavigation("http://localhost/message");
    expect(hasNavigatedAwayFrom(pageUrl, navigationId)).toBe(true);

    commitPendingNavigation("http://localhost/message");
    expect(hasNavigatedAwayFrom(pageUrl, navigationId)).toBe(true);
  });

  it("is false when the navigation is aborted", () => {
    const navigationId = getLatestNavigationId();
    beginPendingNavigation("http://localhost/message");
    abortPendingNavigation();

    expect(hasNavigatedAwayFrom(pageUrl, navigationId)).toBe(false);
  });

  it("is false when the navigation the call was made during is aborted", () => {
    beginPendingNavigation("http://localhost/message");
    const navigationId = getLatestNavigationId();
    abortPendingNavigation();

    expect(hasNavigatedAwayFrom("http://localhost/message", navigationId)).toBe(
      false,
    );
  });

  it("is false after navigating away and back", () => {
    const navigationId = getLatestNavigationId();
    beginPendingNavigation("http://localhost/message");
    commitPendingNavigation("http://localhost/message");
    beginPendingNavigation(pageUrl);

    expect(hasNavigatedAwayFrom(pageUrl, navigationId)).toBe(false);
  });

  it("ignores URL changes the app made without navigating", () => {
    const pageUrlFromApp = "http://localhost/inbox?tab=unread";
    const navigationId = getLatestNavigationId();
    expect(hasNavigatedAwayFrom(pageUrlFromApp, navigationId)).toBe(false);

    beginPendingNavigation(pageUrl);
    expect(hasNavigatedAwayFrom(pageUrlFromApp, navigationId)).toBe(true);
  });
});
