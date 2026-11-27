import { NextResponse } from "next/server";
import { isDemoMode, isSupabaseConfigured } from "@/lib/supabase/server";

export async function GET() {
  return NextResponse.json({
    status: "ok",
    mode: isDemoMode() ? "demo" : "supabase",
    supabaseConfigured: isSupabaseConfigured(),
    time: new Date().toISOString(),
  });
}
