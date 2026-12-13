import PublicShell from "@/components/public-shell";
import TrackLookup from "@/components/track-lookup";

export const metadata = { title: "Track order" };

export default function TrackPage() {
  return (
    <PublicShell active="/track">
      <section className="mx-auto max-w-3xl px-4 py-16 sm:px-6 sm:py-24">
        <div className="text-center">
          <h1 className="text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
            Follow every handover.
          </h1>
          <p className="mx-auto mt-3 max-w-xl text-slate-600">
            Enter the order number from checkout to see the supplier dispatch,
            hub intake, last-mile handover and your delivery code in one place.
          </p>
        </div>
        <TrackLookup />
        <p className="mt-6 text-center text-xs text-slate-400">
          Order numbers look like <span className="font-mono">ORD-1042</span>.
          Need help? <a href="mailto:support@statusguard.io" className="underline hover:text-slate-600">support@statusguard.io</a>
        </p>
      </section>
    </PublicShell>
  );
}
