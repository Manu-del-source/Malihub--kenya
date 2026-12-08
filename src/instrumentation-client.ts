import * as Sentry from "@sentry/nextjs";
import { monitoringOptions } from "./lib/monitoring/glitchtip";

const options = monitoringOptions(
  "nextjs-browser",
  process.env.NEXT_PUBLIC_SENTRY_DSN,
);
if (options.enabled) Sentry.init(options);
