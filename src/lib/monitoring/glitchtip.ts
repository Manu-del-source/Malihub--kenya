import type { ErrorEvent, StackFrame } from "@sentry/nextjs";

const ERROR_TYPES = new Set([
  "Error",
  "TypeError",
  "ReferenceError",
  "RangeError",
  "SyntaxError",
  "URIError",
  "EvalError",
  "AggregateError",
]);

export function glitchtipEnabled(
  dsn: string | undefined,
  environment: string | undefined,
): boolean {
  // Do not send telemetry to arbitrary hosts or from local/preview builds.
  return (
    environment === "production" &&
    /^https:\/\/[a-f0-9]+@app\.glitchtip\.com\/\d+$/.test(dsn ?? "")
  );
}

function safeFrame(frame: StackFrame): StackFrame | null {
  // Only static build artifacts or app source paths: never a visited URL,
  // function arguments, source context, local variables or dynamic route IDs.
  const filename = frame.filename?.split(/[?#]/, 1)[0];
  const match = filename?.match(
    /(?:^|\/)((?:\.next\/(?:static|server)\/|_next\/static\/|src\/)[\w/()[\].-]+\.[cm]?[jt]sx?)$/,
  );
  if (!match) return null;
  return {
    filename: match[1],
    lineno: frame.lineno,
    colno: frame.colno,
    in_app: frame.in_app,
  };
}

// Only fixed route groups are sent, never a raw URL, query or identifier.
export function routeGroup(pathname: string): string {
  if (pathname === "/messages/assistant") return "malibot";
  if (pathname === "/admin/support") return "admin-support";
  if (pathname === "/notifications") return "notifications";
  if (/^\/messages(?:\/|$)/.test(pathname)) return "messages";
  if (/^\/admin(?:\/|$)/.test(pathname)) return "admin";
  if (/^\/seller(?:\/|$)/.test(pathname)) return "seller";
  if (/^\/buyer(?:\/|$)/.test(pathname)) return "buyer";
  if (/^\/(?:app|marketplace|products|categories)(?:\/|$)/.test(pathname)) return "storefront";
  if (/^\/(?:login|register|signup|reset-password)(?:\/|$)/.test(pathname)) return "auth";
  return "other";
}

export function sanitizeErrorEvent(
  event: ErrorEvent,
  service: "nextjs-browser" | "nextjs-server" | "nextjs-edge",
): ErrorEvent | null {
  const values = event.exception?.values;
  if (!values?.length) return null; // Never forward arbitrary log/message events.
  return {
    type: undefined,
    event_id: event.event_id,
    timestamp: event.timestamp,
    platform: "javascript",
    level: "error",
    environment: "production",
    tags: { service, ...(service === "nextjs-browser" && typeof window !== "undefined" ? { route_group: routeGroup(window.location.pathname) } : {}) },
    exception: {
      values: values.map((value) => ({
        type: ERROR_TYPES.has(value.type ?? "") ? value.type : "Error",
        value: /^Minified React error #418(?:;|\s|$)/.test(value.value ?? "")
          ? "React hydration mismatch (#418)"
          : "[exception details removed]",
        stacktrace: {
          frames: (value.stacktrace?.frames ?? [])
            .map(safeFrame)
            .filter((frame): frame is StackFrame => frame !== null),
        },
      })),
    },
  };
}

export function monitoringOptions(
  service: "nextjs-browser" | "nextjs-server" | "nextjs-edge",
  dsn: string | undefined,
) {
  const enabled = glitchtipEnabled(dsn, process.env.NEXT_PUBLIC_VERCEL_ENV);
  return {
    dsn: enabled ? dsn : undefined,
    enabled,
    environment: "production",
    sendDefaultPii: false,
    // No trace exports or propagation, sessions, replay, or SDK client reports.
    tracePropagationTargets: [],
    integrations: <T extends { name: string }>(defaults: T[]) =>
      defaults.filter(
        ({ name }) =>
          ![
            "BrowserSession",
            "BrowserTracing",
            "Breadcrumbs",
            "HttpContext",
            "ContextLines",
            "RequestData",
          ].includes(name),
      ),
    replaysSessionSampleRate: 0,
    replaysOnErrorSampleRate: 0,
    sendClientReports: false,
    beforeSend: (event: ErrorEvent) => sanitizeErrorEvent(event, service),
  };
}
