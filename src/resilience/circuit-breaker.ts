import CircuitBreaker from "opossum";
import { logger } from "../utils/logger.js";

const breakers = new Map<string, CircuitBreaker>();

const DEFAULT_OPTIONS: CircuitBreaker.Options = {
  errorThresholdPercentage: 50,
  resetTimeout: 30000,
  volumeThreshold: 5,
  timeout: 15000,
};

export function getBreaker<T>(
  name: string,
  fn: (...args: unknown[]) => Promise<T>,
  options?: Partial<CircuitBreaker.Options>,
): CircuitBreaker {
  const existing = breakers.get(name);
  if (existing) return existing;

  const breaker = new CircuitBreaker(fn, {
    ...DEFAULT_OPTIONS,
    ...options,
    name,
  });

  breaker.on("open", () => logger.warn({ breaker: name }, "circuit breaker opened"));
  breaker.on("halfOpen", () => logger.info({ breaker: name }, "circuit breaker half-open"));
  breaker.on("close", () => logger.info({ breaker: name }, "circuit breaker closed"));

  breakers.set(name, breaker);
  return breaker;
}

export function getBreakerStats(name: string) {
  const breaker = breakers.get(name);
  if (!breaker) return null;
  return breaker.stats;
}
