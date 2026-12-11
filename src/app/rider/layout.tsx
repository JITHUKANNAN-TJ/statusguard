import { Suspense } from "react";
import { RiderSessionProvider, RiderShell } from "@/components/rider-session";

export const metadata = { title: "Rider portal" };

/** Layout for the rider portal — a site of its own, visually distinct from
 *  the operations console (emerald identity, phone-first shell).
 *
 *  The shell reads the URL (usePathname / useParams), which is only known at
 *  request time for `/rider/scan/[id]`; the Suspense boundary lets every other
 *  rider route prerender its static shell (Next 16 cacheComponents rule). */
export default function RiderLayout({ children }: LayoutProps<"/rider">) {
  return (
    <RiderSessionProvider>
      <Suspense
        fallback={
          <div className="min-h-screen bg-emerald-50/40">
            <div className="h-14 border-b border-emerald-900/10 bg-white" />
            <main className="mx-auto w-full max-w-3xl px-4 py-6">
              <div className="card h-32 animate-pulse bg-slate-100/70" />
            </main>
          </div>
        }
      >
        <RiderShell>{children}</RiderShell>
      </Suspense>
    </RiderSessionProvider>
  );
}
