"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { Clock, Fingerprint, LogoutIcon, MapPin } from "@/components/icons";
import {
  FP_KEY,
  type RiderProfile,
  type RiderSessionPayload,
  type RiderShipment,
} from "@/lib/rider-types";

type SessionState =
  | { phase: "loading" }
  | { phase: "anonymous" }
  | { phase: "ready"; rider: RiderProfile; shipments: RiderShipment[] };

interface RiderSessionValue {
  state: SessionState;
  fingerprint: string | null;
  refresh: () => Promise<void>;
  signOut: () => Promise<void>;
}

const RiderSessionContext = createContext<RiderSessionValue | null>(null);

/** Loads the signed-in rider once and shares it across every portal page. */
export function RiderSessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<SessionState>({ phase: "loading" });
  const [fingerprint, setFingerprint] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/rider/shipments");
      if (!res.ok) {
        setState({ phase: "anonymous" });
        return;
      }
      const data = (await res.json()) as RiderSessionPayload;
      // Device enrollment: remember this device's fingerprint after first login.
      const stored =
        localStorage.getItem(FP_KEY) ??
        `web-${crypto.randomUUID().slice(0, 18)}`;
      localStorage.setItem(FP_KEY, stored);
      setFingerprint(data.rider.deviceFingerprint ?? stored);
      setState({
        phase: "ready",
        rider: data.rider,
        shipments: data.shipments,
      });
    } catch {
      setState({ phase: "anonymous" });
    }
  }, []);

  const signOut = useCallback(async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    setState({ phase: "anonymous" });
  }, []);

  useEffect(() => {
    // Mount-only session probe: refresh() awaits the network before any state
    // is written, so nothing is set synchronously inside this effect.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    refresh();
  }, [refresh]);

  return (
    <RiderSessionContext.Provider
      value={{ state, fingerprint, refresh, signOut }}
    >
      {children}
    </RiderSessionContext.Provider>
  );
}

export function useRiderSession(): RiderSessionValue {
  const ctx = useContext(RiderSessionContext);
  if (!ctx) {
    throw new Error("useRiderSession must be used within RiderSessionProvider");
  }
  return ctx;
}

/* --------------------------------- Shell --------------------------------- */

const NAV = [
  { href: "/rider", label: "Home", icon: MapPin, exact: true },
  { href: "/rider/history", label: "History", icon: Clock, exact: false },
  { href: "/rider/profile", label: "Profile", icon: Fingerprint, exact: false },
];

/**
 * Chrome for the rider portal — its own emerald identity so it reads as a
 * separate site from the indigo operations console. Signed-out riders are
 * always returned to the sign-in screen on `/rider`.
 */
export function RiderShell({ children }: { children: ReactNode }) {
  const { state, signOut } = useRiderSession();
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (state.phase === "anonymous" && pathname !== "/rider") {
      router.replace("/rider");
    }
  }, [state.phase, pathname, router]);

  const ready = state.phase === "ready";

  const tabs = NAV.map((item) => {
    const active = item.exact
      ? pathname === item.href
      : pathname.startsWith(item.href);
    const Icon = item.icon;
    return (
      <Link
        key={item.href}
        href={item.href}
        title={item.label}
        className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-medium transition ${
          active
            ? "bg-emerald-50 text-emerald-700"
            : "text-slate-500 hover:bg-slate-100 hover:text-slate-800"
        }`}
      >
        <Icon className="h-4 w-4" />
        <span className="hidden sm:inline">{item.label}</span>
      </Link>
    );
  });

  return (
    <div className="flex min-h-screen flex-col bg-emerald-50/40">
      <header className="sticky top-0 z-30 border-b border-emerald-900/10 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-3xl items-center justify-between gap-3 px-4">
          <Link href="/rider" className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-600 text-white">
              <MapPin className="h-4.5 w-4.5" />
            </span>
            <span className="font-semibold tracking-tight text-slate-900">
              StatusGuard
            </span>
            <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-emerald-700">
              Rider
            </span>
          </Link>

          {ready && (
            <div className="flex items-center gap-1">
              {/* Tab bar — labels collapse to icons on phones */}
              <nav className="flex items-center gap-1" aria-label="Rider portal">
                {tabs}
              </nav>
              <button
                type="button"
                onClick={() => signOut()}
                title="Sign out"
                className="ml-1 flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm font-medium text-slate-500 transition hover:bg-slate-50 hover:text-slate-700"
              >
                <LogoutIcon className="h-4 w-4" />
                <span className="hidden sm:inline">Sign out</span>
              </button>
            </div>
          )}
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-6 pb-24 sm:pb-6">
        {children}
      </main>

      {/* Bottom tab bar on phones — app-style navigation */}
      {ready && (
        <nav
          className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur sm:hidden"
          aria-label="Rider portal sections"
        >
          <ul className="mx-auto flex max-w-3xl">
            {NAV.map((item) => {
              const active = item.exact
                ? pathname === item.href
                : pathname.startsWith(item.href);
              const Icon = item.icon;
              return (
                <li key={item.href} className="flex-1">
                  <Link
                    href={item.href}
                    className={`flex flex-col items-center gap-0.5 py-2.5 text-[11px] font-semibold ${
                      active ? "text-emerald-600" : "text-slate-400"
                    }`}
                  >
                    <Icon className="h-5 w-5" />
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      )}
    </div>
  );
}
