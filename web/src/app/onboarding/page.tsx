import { redirect } from "next/navigation";
import { Boxes } from "lucide-react";
import { createSupabaseServerClient, isDemoMode } from "@/lib/supabase/server";
import { OnboardingForm } from "./onboarding-form";

export const metadata = { title: "Set up your workspace" };

export default async function OnboardingPage() {
  if (isDemoMode()) redirect("/dashboard");
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: profile } = await supabase.from("profiles").select("id").eq("id", user.id).maybeSingle();
  if (profile) redirect("/dashboard");

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#f4f6f8] px-5 py-12">
      <div className="w-full max-w-md">
        <div className="mb-6 flex items-center gap-2.5">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-700">
            <Boxes className="h-5 w-5 text-white" />
          </span>
          <div>
            <p className="text-base font-semibold tracking-tight text-ink-900">Tradebook</p>
            <p className="text-[10px] font-medium uppercase tracking-[0.18em] text-ink-400">Wholesale CRM</p>
          </div>
        </div>
        <div className="surface card-shadow p-6">
          <h1 className="text-lg font-semibold tracking-tight text-ink-900">Create your workspace</h1>
          <p className="mt-1 text-sm text-ink-500">
            Your account is ready. Set up the organisation that will own your customers and invoices.
          </p>
          <div className="mt-5">
            <OnboardingForm email={user.email ?? ""} />
          </div>
        </div>
      </div>
    </div>
  );
}
