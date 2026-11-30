import "server-only";
import { cache } from "react";
import { readConnectorConfig, validateAgentUrl, type ConnectorConfig } from "./config";

export type AgentRecord = Record<string, unknown> & { source_id?: string; id?: string };

export type AgentDataset = {
  generatedAt: string;
  organizationId: string;
  sourceSystem: string;
  company: {
    name: string;
    address: string;
    city: string;
    state: string;
    pincode: string;
    phone: string;
    email: string;
    gstin: string;
    books_from: string;
  };
  entities: {
    customers: AgentRecord[];
    suppliers: AgentRecord[];
    products: AgentRecord[];
    sales_invoices: AgentRecord[];
    customer_payments: AgentRecord[];
    purchase_invoices: AgentRecord[];
    supplier_payments: AgentRecord[];
    returns: AgentRecord[];
  };
  snapshots: Record<string, unknown>[];
  syncRuns: Record<string, unknown>[];
  crm: Record<string, AgentRecord[]>;
};

export type AgentHealth = {
  status: string;
  service: string;
  version: string;
  readOnlySource: boolean;
  sourceSystem: string;
  company: string;
  organizationId: string;
  time: string;
};

export type AgentStatus = {
  status: string;
  company: string;
  organizationId: string;
  sourceSystem: string;
  sourceRoot: string;
  readOnlySource: boolean;
  stats: {
    snapshots: number;
    records: number;
    pending_outbox: number;
    last_snapshot?: Record<string, unknown>;
  };
  time: string;
};

export type AgentCompany = {
  name: string;
  folder: string;
  backupCount: number;
  latestFolder: string | null;
  latestFile: string | null;
  problems: string[];
};

export type AgentSource = {
  company: string;
  backupRoot: string;
  companyFolder: string;
  databasePath: string;
  mirrorFolder: string;
  organizationId: string;
  latestSnapshot: Record<string, unknown> | null;
  activeSourcePath: string;
  updatedAt: string;
  companies: AgentCompany[];
};

export class AgentError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "AgentError";
  }
}

async function request<T>(apiPath: string, init?: RequestInit, override?: Partial<ConnectorConfig>): Promise<T> {
  const saved = override ? { ...(await readConnectorConfig()), ...override } : await readConnectorConfig();
  if (!saved.token) throw new AgentError("The agent token is not configured. Open Settings to connect.");
  const endpoint = new URL(apiPath, `${validateAgentUrl(saved.url)}/`);
  let response: Response;
  try {
    response = await fetch(endpoint, {
      ...init,
      cache: "no-store",
      headers: {
        Authorization: `Bearer ${saved.token}`,
        "Content-Type": "application/json",
        ...init?.headers,
      },
    });
  } catch (error) {
    throw new AgentError(
      `Cannot reach the CRM agent at ${saved.url}. Start it with "CRM: Agent serve (Settings connector)".`,
    );
  }
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 401) {
      throw new AgentError(
        "The agent rejected that token. Copy the current token from the agent terminal or storage/agent.token and save it in Settings.",
        401,
      );
    }
    throw new AgentError(String(body.error ?? `Agent request failed (${response.status})`), response.status);
  }
  return body as T;
}

export function testAgentConnection(override?: Partial<ConnectorConfig>): Promise<AgentHealth> {
  return request<AgentHealth>("/health", undefined, override);
}

export function getAgentStatus(): Promise<AgentStatus> {
  return request<AgentStatus>("/status");
}

export function getAgentSource(): Promise<AgentSource> {
  return request<AgentSource>("/source");
}

export function switchAgentSource(company: string, backupRoot?: string): Promise<AgentSource> {
  return request<AgentSource>("/source", {
    method: "POST",
    body: JSON.stringify({ company, backupRoot: backupRoot || null }),
  });
}

export function rotateAgentToken(): Promise<{ ok: boolean; token: string }> {
  return request<{ ok: boolean; token: string }>("/token/rotate", {
    method: "POST",
    body: JSON.stringify({}),
  });
}

export const getAgentDataset = cache(async (): Promise<AgentDataset> => request<AgentDataset>("/dataset"));

export function runAgentSync(options: { folder?: string; dryRun?: boolean; force?: boolean; skipWait?: boolean } = {}) {
  return request<Record<string, unknown>>("/sync", {
    method: "POST",
    body: JSON.stringify({
      folder: options.folder || null,
      dryRun: Boolean(options.dryRun),
      force: Boolean(options.force),
      skipWait: Boolean(options.skipWait),
    }),
  });
}

export function mutateAgentRecord(entity: string, action: "create" | "update" | "delete", values: Record<string, unknown>) {
  return request<{ ok: boolean; record?: AgentRecord }>("/crm", {
    method: "POST",
    body: JSON.stringify({ entity, action, id: values.id, values }),
  });
}

export async function agentHealthMessage(): Promise<{ ok: boolean; message: string }> {
  try {
    const health = await testAgentConnection();
    return { ok: health.status === "ok", message: `Connected to ${health.company}` };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : "Agent unavailable" };
  }
}
