import type { OffChainMetadata } from "../types/agent.js";

const IPFS_GATEWAYS = [
  "https://ipfs.io/ipfs/",
  "https://cloudflare-ipfs.com/ipfs/",
  "https://dweb.link/ipfs/",
];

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

/**
 * Fetch off-chain metadata JSON from an agent's URI.
 * Tries multiple IPFS gateways on failure.
 */
export async function fetchOffChainMetadata(
  agentURI: string
): Promise<OffChainMetadata> {
  let lastError: Error | null = null;

  for (let i = 0; i < IPFS_GATEWAYS.length; i++) {
    const url = ipfsToHttp(agentURI, i);
    try {
      const response = await fetch(url, {
        signal: AbortSignal.timeout(15000),
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }
      const json = (await response.json()) as OffChainMetadata;
      return json;
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
    }
  }

  throw new Error(
    `Failed to fetch metadata from all gateways: ${lastError?.message}`
  );
}

/**
 * Flatten nested metadata into a key-value record for display.
 * Handles nested objects by joining keys with ":" (e.g., "model:name", "social:twitter").
 */
export function flattenMetadata(
  obj: Record<string, unknown>,
  prefix = ""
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
        fullKey
      );
      Object.assign(result, nested);
    } else {
      result[fullKey] = String(value);
    }
  }

  return result;
}
