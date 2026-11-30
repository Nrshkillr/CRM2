"use server";

import { revalidatePath } from "next/cache";
import {
  rotateAgentToken,
  runAgentSync,
  switchAgentSource,
  testAgentConnection,
} from "@/lib/agent/client";
import {
  connectorTokenCandidates,
  readConnectorConfig,
  writeConnectorConfig,
} from "@/lib/agent/config";
import { requirePermission } from "@/lib/auth";

export type ConnectorActionState = {
  status: "idle" | "success" | "error";
  message: string;
};

const failure = (error: unknown): ConnectorActionState => ({
  status: "error",
  message: error instanceof Error ? error.message : "The agent request failed.",
});

function revalidateApp() {
  for (const route of [
    "/dashboard",
    "/sales",
    "/credit",
    "/customers",
    "/products",
    "/suppliers",
    "/purchases",
    "/returns",
    "/dispatches",
    "/reminders",
    "/expenses",
    "/reports",
    "/communications",
    "/settings",
    "/api/export/sales",
  ]) {
    revalidatePath(route);
  }
}

/** Try the explicit token first, then saved/env/file tokens until one works. */
async function connect(url: string, enteredToken: string) {
  const explicit = enteredToken.trim();
  if (explicit) {
    const health = await testAgentConnection({ url, token: explicit });
    return { token: explicit, health };
  }

  const candidates = await connectorTokenCandidates();
  if (candidates.length === 0) {
    throw new Error("Enter the agent token shown when the agent started.");
  }
  let lastError: unknown;
  for (const token of candidates) {
    try {
      const health = await testAgentConnection({ url, token });
      return { token, health };
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError ?? new Error("The agent rejected every available token.");
}

export async function saveConnectorAction(
  _previous: ConnectorActionState,
  formData: FormData,
): Promise<ConnectorActionState> {
  await requirePermission("settings.write");
  const url = String(formData.get("url") ?? "").trim();
  const enteredToken = String(formData.get("token") ?? "").trim();
  try {
    const { token } = await connect(url, enteredToken);
    await writeConnectorConfig({ url, token, lastTestedAt: new Date().toISOString() });
    revalidateApp();
    return { status: "success", message: "Connected. The local Innoventry agent is ready." };
  } catch (error) {
    return failure(error);
  }
}

export async function testConnectorAction(_previous: ConnectorActionState): Promise<ConnectorActionState> {
  await requirePermission("settings.write");
  try {
    const config = await readConnectorConfig();
    const { token, health } = await connect(config.url, "");
    await writeConnectorConfig({
      url: config.url,
      token,
      lastTestedAt: new Date().toISOString(),
    });
    return {
      status: "success",
      message: `Connected to ${health.company} (agent ${health.version}).`,
    };
  } catch (error) {
    return failure(error);
  }
}

export async function switchSourceAction(
  _previous: ConnectorActionState,
  formData: FormData,
): Promise<ConnectorActionState> {
  await requirePermission("settings.write");
  const company = String(formData.get("company") ?? "").trim();
  const backupRoot = String(formData.get("backupRoot") ?? "").trim();
  try {
    const source = await switchAgentSource(company, backupRoot || undefined);
    revalidateApp();
    return {
      status: "success",
      message: `Now reading ${source.company} from ${source.databasePath}. Run a sync to import it.`,
    };
  } catch (error) {
    return failure(error);
  }
}

export async function rotateTokenAction(_previous: ConnectorActionState): Promise<ConnectorActionState> {
  await requirePermission("settings.write");
  try {
    const { token } = await rotateAgentToken();
    const config = await readConnectorConfig();
    await writeConnectorConfig({
      url: config.url,
      token,
      lastTestedAt: new Date().toISOString(),
    });
    revalidateApp();
    return { status: "success", message: "New token generated and saved in Settings." };
  } catch (error) {
    return failure(error);
  }
}

export async function syncNowAction(_previous: ConnectorActionState): Promise<ConnectorActionState> {
  await requirePermission("settings.write");
  try {
    const result = await runAgentSync();
    revalidateApp();
    const status = String(result.status ?? "completed");
    const failed = status === "error" || status === "failed";
    const counts = result.counts && typeof result.counts === "object" ? result.counts : {};
    const customerCount = (counts as Record<string, unknown>).customers;
    return {
      status: failed ? "error" : "success",
      message: failed
        ? String(result.error ?? "The sync failed.")
        : `Sync ${status}. ${customerCount ? `${customerCount} customers checked.` : "Local mirror updated."}`,
    };
  } catch (error) {
    return failure(error);
  }
}
