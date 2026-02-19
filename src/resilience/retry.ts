import { logger } from "../utils/logger.js";

const RETRYABLE_CODES = new Set(["ECONNRESET", "ECONNREFUSED", "ETIMEDOUT", "EPIPE"]);
const RETRYABLE_STATUS = new Set([429, 502, 503, 504]);

function isRetryable(err: unknown): boolean {
  if (err instanceof Error) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code && RETRYABLE_CODES.has(code)) return true;
    // Check for HTTP status in the error message or properties
    const status = (err as { status?: number }).status;
    if (status && RETRYABLE_STATUS.has(status)) return true;
  }
  return false;
}

export async function withRetry<T>(
  fn: () => Promise<T>,
  options: { maxRetries?: number; maxDelay?: number; label?: string } = {},
): Promise<T> {
  const { maxRetries = 3, maxDelay = 30000, label = "operation" } = options;

  let lastError: Error | null = null;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));

      if (attempt === maxRetries || !isRetryable(err)) {
        throw lastError;
      }

      // Exponential backoff with full jitter
      const baseDelay = Math.min(maxDelay, 1000 * Math.pow(2, attempt));
      const jitter = baseDelay * (0.5 + Math.random());
      const delay = Math.min(maxDelay, jitter);

      logger.warn(
        { attempt: attempt + 1, maxRetries, delay: Math.round(delay), label },
        "retrying after transient error",
      );
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }

  throw lastError;
}
