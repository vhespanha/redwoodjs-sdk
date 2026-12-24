import { except, layout, prefix, route } from "rwsdk/router";
import type { LayoutProps } from "rwsdk/router";
import type { RequestInfo } from "rwsdk/worker";

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// While background work is pending, the runtime cannot tell that a request is
// stuck, so a hang lasts as long as this timer.
function keepRequestAlive({ cf }: RequestInfo) {
  cf.waitUntil(wait(15_000));
}

function Links() {
  return (
    <main>
      <h1>Skipped page links</h1>
      <a id="login-link" href="/skipped-page/login">
        Page behind a login
      </a>
      <a id="gate-link" href="/skipped-page/gate">
        Page behind a gate that throws
      </a>
    </main>
  );
}

function LoginLayout() {
  return <h1 id="login">Please log in</h1>;
}

async function ThrowingGate(_props: {
  children?: React.ReactNode;
}): Promise<React.ReactNode> {
  await wait(50);
  throw new Error("This gate always throws");
}

function GateLayout({ children }: LayoutProps) {
  return (
    <main>
      <ThrowingGate>{children}</ThrowingGate>
    </main>
  );
}

function PlainLayout({ children }: LayoutProps) {
  return <main>{children}</main>;
}

function Page() {
  return <p id="skipped-page">The page</p>;
}

async function SlowPage({ request, response }: RequestInfo) {
  await wait(300);
  if (new URL(request.url).searchParams.has("redirect")) {
    return Response.redirect(new URL("/about", request.url).href);
  }
  response.status = 404;
  response.headers.set("x-slow-page", "yes");
  return <p id="slow-page">Slow page</p>;
}

export const skippedPageRoutes = prefix("/skipped-page", [
  except((error) => (
    <main>
      <h1 id="skipped-page-error">Something went wrong</h1>
      <p>{error instanceof Error ? error.message : String(error)}</p>
    </main>
  )),
  route("/links", Links),
  layout(LoginLayout, [route("/login", [keepRequestAlive, Page])]),
  layout(GateLayout, [route("/gate", [keepRequestAlive, Page])]),
  layout(PlainLayout, [route("/slow", SlowPage)]),
]);
