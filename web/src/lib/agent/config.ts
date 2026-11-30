import "server-only";
import { promises as fs } from "node:fs";
import path from "node:path";

export type ConnectorConfig = {
  url: string;
  token: string;
  updatedAt?: string | null;
  lastTestedAt?: string | null;
};

export const DEFAULT_AGENT_URL = "http://127.0.0.1:8787";

function storageDir(): string {
  const cwd = process.cwd();
  return path.basename(cwd).toLowerCase() === "web"
    ? path.resolve(cwd, "..", "storage")
    : path.resolve(cwd, "storage");
}

export function connectorConfigPath(): string {
  return process.env.CRM_CONNECTOR_CONFIG || path.join(storageDir(), "web-connector.json");
}

export function validateAgentUrl(input: string): string {
  const raw = input.trim();
  if (!raw) throw new Error("Enter the agent URL.");
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("Enter a valid URL, for example http://127.0.0.1:8787.");
  }
  if (url.protocol !== "http:") throw new Error("Only a local http:// agent URL is supported.");
  if (url.username || url.password) throw new Error("Do not put credentials in the agent URL.");
  if (!["127.0.0.1", "localhost", "::1"].includes(url.hostname)) {
    throw new Error("For safety, the agent URL must point to this Windows PC.");
  }
  if (url.pathname !== "/" && url.pathname) throw new Error("Use the agent root URL only.");
  return `http://${url.host}`;
}

export function maskToken(token: string): string {
  if (!token) return "not set";
  if (token.length <= 10) return "••••••••";
  return `${token.slice(0, 4)}••••••••${token.slice(-4)}`;
}

async function readSavedConnectorConfig(): Promise<Partial<ConnectorConfig>> {
  try {
    return JSON.parse(
      await fs.readFile(/* turbopackIgnore: true */ connectorConfigPath(), "utf8"),
    ) as Partial<ConnectorConfig>;
  } catch {
    return {};
  }
}

async function readTokenFile(): Promise<string> {
  try {
    const value = await fs.readFile(path.join(storageDir(), "agent.token"), "utf8");
    return value.trim();
  } catch {
    return "";
  }
}

/** Tokens worth trying when Settings has no explicitly entered token. */
export async function connectorTokenCandidates(): Promise<string[]> {
  const saved = await readSavedConnectorConfig();
  const candidates = [saved.token, process.env.CRM_AGENT_TOKEN, await readTokenFile()]
    .map((value) => value?.trim() ?? "")
    .filter(Boolean);
  return [...new Set(candidates)];
}

export async function readConnectorConfig(): Promise<ConnectorConfig> {
  const saved = await readSavedConnectorConfig();

  const url = saved.url ? validateAgentUrl(saved.url) : validateAgentUrl(process.env.CRM_AGENT_URL || DEFAULT_AGENT_URL);
  const token =
    saved.token?.trim() || process.env.CRM_AGENT_TOKEN?.trim() || (await readTokenFile());
  return {
    url,
    token,
    updatedAt: saved.updatedAt ?? null,
    lastTestedAt: saved.lastTestedAt ?? null,
  };
}

export async function writeConnectorConfig(input: {
  url: string;
  token: string;
  lastTestedAt?: string | null;
}): Promise<ConnectorConfig> {
  const current = await readConnectorConfig();
  const config: ConnectorConfig = {
    url: validateAgentUrl(input.url),
    token: input.token.trim() || current.token,
    updatedAt: new Date().toISOString(),
    lastTestedAt: input.lastTestedAt ?? new Date().toISOString(),
  };
  if (!config.token) throw new Error("Enter the agent token shown when the agent started.");
  const filePath = connectorConfigPath();
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, `${JSON.stringify(config, null, 2)}\n`, "utf8");
  try {
    await fs.chmod(filePath, 0o600);
  } catch {
    // Windows ignores POSIX permissions; the config remains outside the web root.
  }
  return config;
}

