import { lookup } from "node:dns/promises";
import type { OffChainMetadata } from "../types/agent.js";
import { ipfsCache, withCache } from "../cache/lru.js";
import { logger } from "./logger.js";

const IPFS_GATEWAYS = [
  "https://ipfs.io/ipfs/",
  "https://cloudflare-ipfs.com/ipfs/",
  "https://dweb.link/ipfs/",
  "https://gateway.pinata.cloud/ipfs/",
];

const MAX_RESPONSE_SIZE = 1024 * 1024; // 1MB

/** Check if an IP address is in a private/reserved range */
function isPrivateIp(ip: string): boolean {
  // IPv4 private ranges
  if (ip.startsWith("127.")) return true;           // 127.0.0.0/8
  if (ip.startsWith("10.")) return true;            // 10.0.0.0/8
  if (ip.startsWith("192.168.")) return true;       // 192.168.0.0/16
  if (ip === "169.254.169.254") return true;         // AWS metadata
  if (ip.startsWith("169.254.")) return true;       // link-local
  if (ip === "0.0.0.0") return true;
  // 172.16.0.0/12
  if (ip.startsWith("172.")) {
    const second = parseInt(ip.split(".")[1], 10);
    if (second >= 16 && second <= 31) return true;
  }
  // IPv6 loopback and private
  if (ip === "::1" || ip === "::") return true;
  if (ip.startsWith("fc") || ip.startsWith("fd")) return true; // ULA
  if (ip.startsWith("fe80")) return true; // link-local
  return false;
}

/** Resolve hostname and reject private IP ranges (SSRF protection) */
async function validateNotPrivateIp(hostname: string): Promise<void> {
  try {
    const { address } = await lookup(hostname);
    if (isPrivateIp(address)) {
      throw new Error(`SSRF protection: ${hostname} resolves to private IP ${address}`);
    }
  } catch (err) {
    if (err instanceof Error && err.message.startsWith("SSRF protection:")) {
      throw err;
    }
    // DNS resolution failure — let fetch handle it
    logger.warn({ hostname, error: (err as Error).message }, "DNS lookup failed, proceeding with fetch");
  }
}

/** Validate CID format (CIDv0: Qm... 46 chars, CIDv1: bafy...) */
export function isValidCid(cid: string): boolean {
  if (!cid) return false;
  // CIDv0: starts with Qm, 46 chars
  if (/^Qm[1-9A-HJ-NP-Za-km-z]{44}$/.test(cid)) return true;
  // CIDv1: starts with bafy (bafybeig...)
  if (/^bafy[a-z2-7]{52,}$/i.test(cid)) return true;
  return false;
}

/** Extract CID from an IPFS URI */
export function extractCid(uri: string): string | null {
  if (uri.startsWith("ipfs://ipfs/")) {
    return uri.slice("ipfs://ipfs/".length).split("/")[0];
  }
  if (uri.startsWith("ipfs://")) {
    return uri.slice("ipfs://".length).split("/")[0];
  }
  if (uri.startsWith("http://") || uri.startsWith("https://")) {
    // Extract CID from gateway URLs
    const match = uri.match(/\/ipfs\/([^/?#]+)/);
    return match ? match[1] : null;
  }
  // Bare CID
  return uri.split("/")[0];
}

/**
 * Convert an IPFS URI to an HTTP gateway URL.
 * Handles ipfs://, ipfs://ipfs/, and bare CID formats.
 */
export function ipfsToHttp(uri: string, gatewayIndex = 0): string {
  const gateway = IPFS_GATEWAYS[gatewayIndex] ?? IPFS_GATEWAYS[0];

  if (uri.startsWith("ipfs://ipfs/")) {
    return gateway + uri.slice("ipfs://ipfs/".length);
  }
  if (uri.startsWith("ipfs://")) {
    return gateway + uri.slice("ipfs://".length);
  }
  // Already an HTTP URL
  if (uri.startsWith("http://") || uri.startsWith("https://")) {
    return uri;
  }
  // Bare CID
  return gateway + uri;
}

/** Fetch with 1MB body size limit using stream byte counting */
async function fetchWithSizeLimit(
  url: string,
  signal: AbortSignal,
): Promise<unknown> {
  // SSRF: validate DNS does not resolve to private IP
  const hostname = new URL(url).hostname;
  await validateNotPrivateIp(hostname);

  const response = await fetch(url, {
    signal,
    redirect: "error", // SSRF protection: no redirects
  });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status}: ${response.statusText}`);
  }

  if (!response.body) {
    throw new Error("No response body");
  }

  // Stream-count bytes
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    totalBytes += value.byteLength;
    if (totalBytes > MAX_RESPONSE_SIZE) {
      reader.cancel();
      throw new Error(`Response exceeds ${MAX_RESPONSE_SIZE} byte limit`);
    }
    chunks.push(value);
  }

  const decoder = new TextDecoder();
  const text = chunks.map((c) => decoder.decode(c, { stream: true })).join("") +
    decoder.decode();
  return JSON.parse(text);
}

/**
 * Fetch off-chain metadata JSON from an agent's URI.
 * Uses Promise.any() to race all gateways simultaneously.
 */
export async function fetchOffChainMetadata(
  agentURI: string,
): Promise<OffChainMetadata> {
  // Validate CID if it's an IPFS URI
  const cid = extractCid(agentURI);
  if (cid && !isValidCid(cid)) {
    logger.warn({ cid, agentURI }, "potentially invalid CID format");
  }

  // Check cache first (IPFS content is immutable)
  if (cid) {
    const cached = await withCache(ipfsCache, `ipfs:${cid}`, async () => {
      return await fetchFromGateways(agentURI);
    });
    return cached as OffChainMetadata;
  }

  return await fetchFromGateways(agentURI);
}

async function fetchFromGateways(agentURI: string): Promise<OffChainMetadata> {
  // If it's already an HTTPS URL, fetch directly
  if (agentURI.startsWith("https://")) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      const result = await fetchWithSizeLimit(agentURI, controller.signal);
      return result as OffChainMetadata;
    } finally {
      clearTimeout(timeout);
    }
  }

  // SSRF protection: only allow HTTPS gateways
  if (agentURI.startsWith("http://")) {
    throw new Error("SSRF protection: HTTP not allowed, use HTTPS");
  }

  // Race all gateways with Promise.any()
  const controllers: AbortController[] = [];

  const promises = IPFS_GATEWAYS.map((_, i) => {
    const controller = new AbortController();
    controllers.push(controller);
    const url = ipfsToHttp(agentURI, i);

    // Set per-gateway timeout
    const timeout = setTimeout(() => controller.abort(), 15000);

    return fetchWithSizeLimit(url, controller.signal).then((result) => {
      clearTimeout(timeout);
      // Abort all other gateways
      for (const c of controllers) {
        if (c !== controller) {
          try { c.abort(); } catch { /* ignore */ }
        }
      }
      return result as OffChainMetadata;
    }).catch((err) => {
      clearTimeout(timeout);
      throw err;
    });
  });

  try {
    return await Promise.any(promises);
  } catch (err) {
    if (err instanceof AggregateError) {
      throw new Error(
        `Failed to fetch metadata from all gateways: ${err.errors.map((e) => (e as Error).message).join("; ")}`,
      );
    }
    throw err;
  }
}

/**
 * Flatten nested metadata into a key-value record for display.
 * Handles nested objects by joining keys with ":" (e.g., "model:name", "social:twitter").
 */
export function flattenMetadata(
  obj: Record<string, unknown>,
  prefix = "",
): Record<string, string> {
  const result: Record<string, string> = {};

  for (const [key, value] of Object.entries(obj)) {
    const fullKey = prefix ? `${prefix}:${key}` : key;

    if (value === null || value === undefined) {
      continue;
    }

    if (Array.isArray(value)) {
      if (value.length > 0) {
        // For arrays of primitives, join them
        if (typeof value[0] !== "object") {
          result[fullKey] = value.join(", ");
        } else {
          // For arrays of objects (like services), serialize each
          result[fullKey] = JSON.stringify(value, null, 2);
        }
      }
    } else if (typeof value === "object") {
      const nested = flattenMetadata(
        value as Record<string, unknown>,
        fullKey,
      );
      Object.assign(result, nested);
    } else {
      result[fullKey] = String(value);
    }
  }

  return result;
}
