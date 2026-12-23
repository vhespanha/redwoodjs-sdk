export function NonPageLinks() {
  return (
    <div>
      {/* The download is prefetched, the JSON route is not. */}
      <link rel="x-prefetch" href="/report.csv" />
      <h1>Non-page Links</h1>
      <a id="link-download" href="/report.csv">
        Download a report
      </a>
      <a id="link-json" href="/api/status">
        Open a JSON route
      </a>
      <a id="link-about" href="/about">
        About
      </a>
    </div>
  );
}
