import type { Agent } from "../types/agent.js";

/** Truncate Ethereum address for display */
export function truncateAddress(address: string): string {
  if (!address) return "-";
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}

/** Get display name for agent (fallback to ID if no name) */
export function getDisplayName(agent: Agent): string {
  if (
    agent.registrationFile?.name &&
    agent.registrationFile.name !== agent.id
  ) {
    return agent.registrationFile.name;
  }
  return `Agent #${agent.agentId.split(":")[1] || agent.agentId}`;
}

/** Format Unix timestamp to readable date */
export function formatDate(timestamp: string): string {
  const date = new Date(parseInt(timestamp) * 1000);
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

/** Format Unix timestamp with time */
export function formatDateTime(timestamp: string): string {
  const date = new Date(parseInt(timestamp) * 1000);
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** Format timestamp as relative time (e.g., "5 minutes ago") */
export function formatRelativeTime(timestamp: string): string {
  const date = new Date(parseInt(timestamp) * 1000);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMs / 3600000);
  const diffDays = Math.floor(diffMs / 86400000);

  if (diffMins < 1) return "just now";
  if (diffMins < 60) return `${diffMins} minute${diffMins !== 1 ? "s" : ""} ago`;
  if (diffHours < 24) return `${diffHours} hour${diffHours !== 1 ? "s" : ""} ago`;
  if (diffDays < 30) return `${diffDays} day${diffDays !== 1 ? "s" : ""} ago`;
  return formatDate(timestamp);
}

/** Get protocols supported by agent */
export function getProtocols(agent: Agent): string[] {
  const protocols: string[] = [];
  if (agent.registrationFile?.mcpEndpoint) protocols.push("MCP");
  if (agent.registrationFile?.a2aEndpoint) protocols.push("A2A");
  if (protocols.length === 0) protocols.push("CUSTOM");
  return protocols;
}

/** Format a feedback value (stored as raw integer out of 500) to X.X/5.0 scale */
export function formatFeedbackScore(value: string): string {
  const num = parseInt(value);
  if (isNaN(num)) return "0.0/5.0";
  return `${(num / 100).toFixed(1)}/5.0`;
}
