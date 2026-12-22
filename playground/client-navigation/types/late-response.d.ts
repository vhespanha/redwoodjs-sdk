interface Window {
  /** How the last server function called on /late-response settled. */
  __serverFunctionOutcome?: string;
  /** Statuses passed to `onActionResponse`. */
  __actionResponseStatuses?: number[];
}
