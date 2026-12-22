import * as Sentry from "@sentry/nextjs";
import { connection } from "next/server";

class SentryExampleAPIError extends Error {
  constructor(message: string | undefined) {
    super(message);
    this.name = "SentryExampleAPIError";
  }
}

// A faulty API route to test Sentry's error monitoring
export async function GET() {
  // Request-time only. Since Next 16.5, `cacheComponents` prerenders a GET
  // handler that reads no request data at build time, where this deliberate
  // throw failed `next build`.
  await connection();
  Sentry.logger.info("Sentry example API called");
  throw new SentryExampleAPIError(
    "This error is raised on the backend called by the example page.",
  );
}
