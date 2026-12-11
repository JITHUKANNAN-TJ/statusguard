import "server-only";

import { redirect } from "next/navigation";
import { connection } from "next/server";
import { getAdminUser } from "./auth";

/** Server-side guard: redirect to login when no valid admin session exists. */
export async function requireAdmin() {
  // Ensure session/time checks run at request time, not during prerender.
  await connection();
  const user = await getAdminUser();
  if (!user) redirect("/login");
  return user;
}
