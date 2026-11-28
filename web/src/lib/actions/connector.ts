"use server";

import { revalidatePath } from "next/cache";
import { testAgentConnection, runAgentSync } from "@/lib/agent/client";
import { readConnectorConfig, writeConnectorConfig } from "@/lib/agent/config";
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

export async function saveConnectorAction(
  _previous: ConnectorActionState,
  formData: FormData,
): Promise<ConnectorActionState> {
  await requirePermission("settings.write");
  const url = String(formData.get("url") ?? "").trim();
  const enteredToken = String(formData.get("token") ?? "").trim();
  try {
    let currentToken = "";
    try {
      currentToken = (await readConnectorConfig()).token;
    } catch {
      // A previously invalid URL must not prevent saving a corrected one.
    }
    const token = enteredToken || currentToken;
    await testAgentConnection({ url, token });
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
    const [health, config] = await Promise.all([testAgentConnection(), readConnectorConfig()]);
    await writeConnectorConfig({
      url: config.url,
      token: config.token,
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

export async function syncNowAction(_previous: ConnectorActionState): Promise<ConnectorActionState> {
  await requirePermission("settings.write");
  try {
    const result = await runAgentSync();
    revalidateApp();
    const status = String(result.status ?? "completed");
    const counts = result.counts && typeof result.counts === "object" ? result.counts : {};
    const customerCount = (counts as Record<string, unknown>).customers;
    return {
      status: status === "error" ? "error" : "success",
      message:
        status === "error"
          ? String(result.error ?? "The sync failed.")
          : `Sync ${status}. ${customerCount ? `${customerCount} customers checked.` : "Local mirror updated."}`,
    };
  } catch (error) {
    return failure(error);
  }
}
