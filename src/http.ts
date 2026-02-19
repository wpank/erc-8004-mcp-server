#!/usr/bin/env node
import express from "express";
import { randomUUID } from "node:crypto";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { createServer } from "./server.js";
import { logger } from "./utils/logger.js";
import { getDefaultClient } from "./subgraph/client.js";

const PORT = parseInt(process.env.PORT || "3100", 10);
const BIND_ADDRESS = process.env.BIND_ADDRESS || "127.0.0.1";
const CORS_ORIGINS = process.env.CORS_ORIGINS
  ? process.env.CORS_ORIGINS.split(",").map((o) => o.trim())
  : [];

const app = express();
app.use(express.json());

// --- Security headers middleware ---
app.use((_req, res, next) => {
  res.setHeader("Strict-Transport-Security", "max-age=63072000; includeSubDomains");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Content-Security-Policy", "default-src 'none'");
  next();
});

// --- CORS middleware ---
app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin) {
    if (CORS_ORIGINS.length > 0 && !CORS_ORIGINS.includes(origin)) {
      res.status(403).json({ error: "Origin not allowed" });
      return;
    }
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader(
      "Access-Control-Allow-Headers",
      "Content-Type, Mcp-Session-Id, Authorization",
    );
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
    res.setHeader("Access-Control-Expose-Headers", "Mcp-Session-Id");
  }
  if (req.method === "OPTIONS") {
    res.status(204).end();
    return;
  }
  next();
});

// Map of session ID -> transport for stateful sessions
const sessions = new Map<string, StreamableHTTPServerTransport>();

// POST /mcp - main MCP endpoint (Streamable HTTP)
app.post("/mcp", async (req, res) => {
  const sessionId = req.headers["mcp-session-id"] as string | undefined;

  if (sessionId && sessions.has(sessionId)) {
    // Existing session
    const transport = sessions.get(sessionId)!;
    await transport.handleRequest(req, res, req.body);
    return;
  }

  // New session - create a new server + transport pair
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: () => randomUUID(),
  });

  const server = createServer();

  transport.onclose = () => {
    const sid = transport.sessionId;
    if (sid) {
      sessions.delete(sid);
      logger.info({ sessionId: sid }, "session closed");
    }
  };

  await server.connect(transport);

  // Store session after connect (sessionId is set during initialization)
  await transport.handleRequest(req, res, req.body);

  const newSessionId = transport.sessionId;
  if (newSessionId) {
    sessions.set(newSessionId, transport);
    logger.info({ sessionId: newSessionId }, "new session created");
  }
});

// GET /mcp - SSE stream for server-initiated notifications
app.get("/mcp", async (req, res) => {
  const sessionId = req.headers["mcp-session-id"] as string | undefined;
  if (!sessionId || !sessions.has(sessionId)) {
    res.status(400).json({ error: "Invalid or missing session ID" });
    return;
  }
  const transport = sessions.get(sessionId)!;
  await transport.handleRequest(req, res);
});

// DELETE /mcp - close session
app.delete("/mcp", async (req, res) => {
  const sessionId = req.headers["mcp-session-id"] as string | undefined;
  if (!sessionId || !sessions.has(sessionId)) {
    res.status(400).json({ error: "Invalid or missing session ID" });
    return;
  }
  const transport = sessions.get(sessionId)!;
  await transport.close();
  sessions.delete(sessionId);
  res.status(200).json({ status: "session closed" });
});

// Health check
app.get("/health", (_req, res) => {
  res.json({
    status: "ok",
    server: "erc-8004-mcp-server",
    sessions: sessions.size,
  });
});

// Liveness probe - process health, no dependency checks
app.get("/livez", (_req, res) => {
  res.json({ status: "ok" });
});

// Readiness probe - subgraph + IPFS reachability check
app.get("/readyz", async (_req, res) => {
  const checks: Record<string, string> = {};

  // Check subgraph
  try {
    const client = getDefaultClient();
    await client.request(`{ _meta { block { number } } }`);
    checks.subgraph = "ok";
  } catch (err) {
    checks.subgraph = `unreachable: ${err instanceof Error ? err.message : String(err)}`;
  }

  // Check IPFS gateway (HEAD request to first gateway)
  try {
    const resp = await fetch("https://ipfs.io/", {
      method: "HEAD",
      signal: AbortSignal.timeout(5000),
    });
    checks.ipfs = resp.ok ? "ok" : `http_${resp.status}`;
  } catch (err) {
    checks.ipfs = `unreachable: ${err instanceof Error ? err.message : String(err)}`;
  }

  const allOk = Object.values(checks).every((v) => v === "ok");
  res.status(allOk ? 200 : 503).json({
    status: allOk ? "ready" : "not_ready",
    ...checks,
  });
});

// OAuth 2.1 protected resource metadata
app.get("/.well-known/oauth-protected-resource", (_req, res) => {
  res.json({
    resource: `http://${BIND_ADDRESS}:${PORT}`,
    bearer_methods_supported: ["header"],
    resource_signing_alg_values_supported: ["RS256"],
    resource_documentation: "https://erc8004.org",
    resource_policy_uri: "https://erc8004.org/privacy",
    resource_tos_uri: "https://erc8004.org/terms",
  });
});

app.listen(PORT, BIND_ADDRESS, () => {
  logger.info(
    `ERC-8004 MCP Server (Streamable HTTP) listening on http://${BIND_ADDRESS}:${PORT}/mcp`,
  );
  logger.info(`Health check: http://${BIND_ADDRESS}:${PORT}/health`);
  logger.info(`Liveness probe: http://${BIND_ADDRESS}:${PORT}/livez`);
  logger.info(`Readiness probe: http://${BIND_ADDRESS}:${PORT}/readyz`);
});
