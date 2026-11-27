"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { createSupabaseServerClient, isDemoMode } from "@/lib/supabase/server";

export type LoginState = { error?: string } | null;

const schema = z.object({
  email: z.string().email("Enter a valid email address"),
  password: z.string().min(6, "Password must be at least 6 characters"),
});

export async function signIn(_prev: LoginState, formData: FormData): Promise<LoginState> {
  if (isDemoMode()) redirect("/dashboard");

  const parsed = schema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Check your details and try again." };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) {
    return { error: error.message === "Invalid login credentials" ? "Invalid email or password." : error.message };
  }
  redirect("/dashboard");
}

export async function signOut() {
  if (isDemoMode()) redirect("/login");
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut();
  redirect("/login");
}
