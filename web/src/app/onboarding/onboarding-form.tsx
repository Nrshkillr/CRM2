"use client";

import { useActionState } from "react";
import { AlertCircle, ArrowRight, Loader2 } from "lucide-react";
import { Button, inputClass, labelClass } from "@/components/ui/primitives";
import { createWorkspace, type OnboardingState } from "./actions";

export function OnboardingForm({ email }: { email: string }) {
  const [state, action, pending] = useActionState<OnboardingState, FormData>(createWorkspace, null);
  return (
    <form action={action} className="space-y-4">
      {state?.error ? (
        <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-700">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{state.error}</span>
        </div>
      ) : null}
      <div>
        <label htmlFor="orgName" className={labelClass}>
          Business name
        </label>
        <input id="orgName" name="orgName" required placeholder="Liberty Enterprises" className={inputClass} />
      </div>
      <div>
        <label htmlFor="fullName" className={labelClass}>
          Your name
        </label>
        <input id="fullName" name="fullName" required placeholder="Arun Kumar" className={inputClass} />
      </div>
      <div className="rounded-lg bg-ink-50 px-3 py-2 text-[11px] text-ink-500">
        Signed in as <span className="font-medium text-ink-700">{email}</span>. You will be the owner of this
        workspace.
      </div>
      <Button type="submit" className="w-full" disabled={pending}>
        {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowRight className="h-4 w-4" />}
        {pending ? "Creating workspace…" : "Create workspace"}
      </Button>
    </form>
  );
}
