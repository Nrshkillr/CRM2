import { NextResponse } from "next/server";
import { agentHealthMessage } from "@/lib/agent/client";
import { readConnectorConfig } from "@/lib/agent/config";

export const dynamic = "force-dynamic";

export async function GET() {
  const [health, config] = await Promise.all([agentHealthMessage(), readConnectorConfig()]);
  return NextResponse.json({
    status: "ok",
    mode: "local-agent",
    agentConnected: health.ok,
    agentUrl: config.url,
    message: health.message,
    time: new Date().toISOString(),
  });
}
