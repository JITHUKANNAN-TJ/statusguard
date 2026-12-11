import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { getAdminUser } from "@/lib/auth";
import { LogoutButton } from "@/components/ui";
import { ShieldCheck } from "@/components/icons";
import AdminNav from "@/components/admin-nav";
import LiveFeed from "@/components/live-feed";

export default function AdminLayout({ children }: LayoutProps<"/user">) {
  return (
    <div className="min-h-screen bg-[#f6f7fb]">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-6">
            <Link href="/" className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white">
                <ShieldCheck className="h-4.5 w-4.5" />
              </span>
              <span className="font-semibold tracking-tight text-slate-900">
                StatusGuard
              </span>
            </Link>
            <div className="hidden md:block">
              <Suspense
                fallback={
                  <div className="h-8 w-48 animate-pulse rounded-lg bg-slate-100" />
                }
              >
                <AdminNav />
              </Suspense>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <Suspense
              fallback={
                <span className="hidden h-6 w-16 animate-pulse rounded-full bg-slate-100 sm:inline-block" />
              }
            >
              <LiveFeed />
            </Suspense>
            <Suspense
              fallback={
                <div className="h-8 w-32 animate-pulse rounded-lg bg-slate-100" />
              }
            >
              <UserChip />
            </Suspense>
            <LogoutButton />
          </div>
        </div>
        <div className="border-t border-slate-100 px-4 py-2 md:hidden">
          <Suspense
            fallback={
              <div className="h-8 w-full animate-pulse rounded-lg bg-slate-100" />
            }
          >
            <AdminNav />
          </Suspense>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">{children}</main>
    </div>
  );
}

async function UserChip() {
  await connection();
  const user = await getAdminUser();

  if (!user) {
    return (
      <Link
        href="/login"
        className="rounded-lg px-3 py-1.5 text-sm font-medium text-indigo-600 hover:bg-indigo-50"
      >
        Sign in
      </Link>
    );
  }

  const initials = user.displayName
    .split(" ")
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  return (
    <div className="flex items-center gap-2.5">
      <span className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-900 text-xs font-bold text-white">
        {initials}
      </span>
      <div className="hidden leading-tight sm:block">
        <p className="text-sm font-medium text-slate-900">{user.displayName}</p>
        <p className="text-xs text-slate-500">{user.role.toLowerCase()}</p>
      </div>
    </div>
  );
}
