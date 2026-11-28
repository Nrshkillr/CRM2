"use server";

import { redirect } from "next/navigation";

export async function signIn(): Promise<void> {
  redirect("/dashboard");
}

export async function signOut(): Promise<void> {
  redirect("/login");
}
