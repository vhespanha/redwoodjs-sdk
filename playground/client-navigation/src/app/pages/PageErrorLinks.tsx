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
      <a id="widget-throws" href="/page-errors/widget">
        Page beside a widget that throws
      </a>
      <a id="child-throws" href="/page-errors/child">
        Page with a child that throws
      </a>
    </main>
  );
}
