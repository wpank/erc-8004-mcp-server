import type { ChainConfig } from "../types/agent.js";

const KNOWN_CHAINS: Record<string, Omit<ChainConfig, "enabled">> = {
  "1": {
    chainId: "1",
    name: "Ethereum Mainnet",
    subgraphUrl:
      "https://gateway.thegraph.com/api/{apiKey}/subgraphs/id/6wQRC7geo9XYAhckfmfo8kbMRLeWU8KQd3XsJqFKmZLT",
    contracts: {
      identity: "0x8004A169FB4a3325136EB29fA0ceB6D2e539a432",
      reputation: "0x8004A169FB4a3325136EB29fA0ceB6D2e539a432",
      validation: "0x8004A169FB4a3325136EB29fA0ceB6D2e539a432",
    },
  },
  "11155111": {
    chainId: "11155111",
    name: "Ethereum Sepolia",
    subgraphUrl:
      "https://gateway.thegraph.com/api/{apiKey}/subgraphs/id/6wQRC7geo9XYAhckfmfo8kbMRLeWU8KQd3XsJqFKmZLT",
    contracts: {
      identity: "0x8004A818BFB912233c491871b3d84c89A494BD9e",
      reputation: "0x8004A818BFB912233c491871b3d84c89A494BD9e",
      validation: "0x8004A818BFB912233c491871b3d84c89A494BD9e",
    },
  },
  "137": {
    chainId: "137",
    name: "Polygon",
    subgraphUrl:
      "https://gateway.thegraph.com/api/{apiKey}/subgraphs/id/6wQRC7geo9XYAhckfmfo8kbMRLeWU8KQd3XsJqFKmZLT",
    contracts: {
      identity: "",
      reputation: "",
      validation: "",
    },
  },
  "8453": {
    chainId: "8453",
    name: "Base",
    subgraphUrl:
      "https://gateway.thegraph.com/api/{apiKey}/subgraphs/id/6wQRC7geo9XYAhckfmfo8kbMRLeWU8KQd3XsJqFKmZLT",
    contracts: {
      identity: "",
      reputation: "",
      validation: "",
    },
  },
  "42161": {
    chainId: "42161",
    name: "Arbitrum",
    subgraphUrl:
      "https://gateway.thegraph.com/api/{apiKey}/subgraphs/id/6wQRC7geo9XYAhckfmfo8kbMRLeWU8KQd3XsJqFKmZLT",
    contracts: {
      identity: "",
      reputation: "",
      validation: "",
    },
  },
  "56": {
    chainId: "56",
    name: "BNB Chain",
    subgraphUrl:
      "https://gateway.thegraph.com/api/{apiKey}/subgraphs/id/6wQRC7geo9XYAhckfmfo8kbMRLeWU8KQd3XsJqFKmZLT",
    contracts: {
      identity: "",
      reputation: "",
      validation: "",
    },
  },
};

const ENV_CHAIN_FLAGS: Record<string, string> = {
  "1": "ENABLE_ETHEREUM",
  "11155111": "ENABLE_SEPOLIA",
  "137": "ENABLE_POLYGON",
  "8453": "ENABLE_BASE",
  "42161": "ENABLE_ARBITRUM",
  "56": "ENABLE_BNB",
};

function isChainEnabled(chainId: string): boolean {
  const envVar = ENV_CHAIN_FLAGS[chainId];
  if (envVar) {
    const val = process.env[envVar];
    if (val !== undefined) return val === "true";
  }
  // Default: mainnet and sepolia enabled
  if (chainId === "1" || chainId === "11155111") return true;
  return false;
}

export function getGraphApiKey(): string {
  return process.env.GRAPH_API_KEY || "00a452ad3cd1900273ea62c1bf283f93";
}

export function getEnabledChains(): string[] {
  const chainsEnv = process.env.CHAINS;
  if (chainsEnv) {
    return chainsEnv.split(",").map((c) => c.trim()).filter(Boolean);
  }
  return Object.keys(KNOWN_CHAINS).filter(isChainEnabled);
}

export function getChainConfig(chainId: string): ChainConfig | null {
  const known = KNOWN_CHAINS[chainId];
  if (!known) return null;
  return { ...known, enabled: isChainEnabled(chainId) };
}

export function getAllChainConfigs(): ChainConfig[] {
  return Object.keys(KNOWN_CHAINS).map((id) => ({
    ...KNOWN_CHAINS[id],
    enabled: isChainEnabled(id),
  }));
}

export function resolveSubgraphUrl(chainId: string): string | null {
  const config = getChainConfig(chainId);
  if (!config) return null;
  return config.subgraphUrl.replace("{apiKey}", getGraphApiKey());
}
