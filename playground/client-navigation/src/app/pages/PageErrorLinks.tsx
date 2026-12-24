export function PageErrorLinks() {
  return (
    <main>
      <h1>Page error links</h1>
      <a id="page-throws" href="/page-errors/page">
        Page that throws
      </a>
      <a id="layout-throws" href="/page-errors/layout">
        Page in a layout that throws
      </a>
      <a id="unhandled" href="/unhandled-page-error">
        Page that throws, without an except handler
      </a>
    </main>
  );
}
