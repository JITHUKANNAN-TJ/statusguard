import type { ReactNode } from "react";
import Link from "next/link";
import { ShieldCheck } from "@/components/icons";

const NAV = [
  { href: "/store", label: "Storefront" },
  { href: "/track", label: "Track order" },
  { href: "/partner", label: "Partner portal" },
];

/** Shared storefront/tracking chrome — public, no session required. */
export default function PublicShell({
  children,
  active,
}: {
  children: ReactNode;
  active?: string;
}) {
  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-700 text-white">
              <ShieldCheck className="h-5 w-5" />
            </span>
            <span className="text-base font-semibold tracking-tight text-slate-900">
              StatusGuard
            </span>
          </Link>

          <nav className="hidden items-center gap-1 sm:flex" aria-label="Storefront">
            {NAV.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className={`rounded-lg px-3 py-2 text-sm font-medium transition ${
                  active === item.href
                    ? "bg-brand-50 text-brand-800"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                }`}
              >
                {item.label}
              </Link>
            ))}
            <Link
              href="/login"
              className="ml-1 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50"
            >
              Operations sign in
            </Link>
          </nav>

          <Link
            href="/store"
            className="rounded-lg bg-brand-700 px-3.5 py-2 text-sm font-semibold text-white sm:hidden"
          >
            Store
          </Link>
        </div>
      </header>

      <main className="flex-1">{children}</main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-8 text-sm text-slate-500 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="flex items-center gap-2.5">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand-700 text-white">
              <ShieldCheck className="h-4 w-4" />
            </span>
            <span>
              StatusGuard · verified chain of custody, from supplier to doorstep.
            </span>
          </div>
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            <Link href="/store" className="hover:text-slate-900">
              Storefront
            </Link>
            <Link href="/track" className="hover:text-slate-900">
              Track order
            </Link>
            <Link href="/partner" className="hover:text-slate-900">
              Partner portal
            </Link>
            <Link href="/login" className="hover:text-slate-900">
              Operations
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
