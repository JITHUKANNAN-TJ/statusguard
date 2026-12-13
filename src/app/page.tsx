import { Fragment } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Camera,
  ChatIcon,
  CheckCircle,
  Clock,
  Cpu,
  DocumentIcon,
  Fingerprint,
  Lock,
  MapPin,
  ShieldCheck,
} from "@/components/icons";

const PIPELINE = [
  {
    title: "Device authentication",
    body: "Every update must come from the associate's enrolled device fingerprint.",
    icon: Fingerprint,
  },
  {
    title: "Geofence check",
    body: "Status is only accepted within 100 m of the consignee's doorstep.",
    icon: MapPin,
  },
  {
    title: "Timestamp sanity",
    body: "Future-dated and backdated scans are rejected before they enter the system.",
    icon: CheckCircle,
  },
  {
    title: "Pattern detection",
    body: "Duplicate, bulk and physically impossible scans are flagged instantly.",
    icon: Cpu,
  },
  {
    title: "Proof of delivery",
    body: "Photo + consignee OTP required before a delivery can be recorded.",
    icon: Camera,
  },
  {
    title: "Chain handover",
    body: "Supplier → hub → associate handovers are recorded with actor and timestamp.",
    icon: DocumentIcon,
  },
];

const ROLES = [
  {
    title: "Delivery associate",
    body: "Scan a shipment, capture photo proof and the consignee OTP. Every attempt returns an instant verdict with the exact reason.",
    cta: "Open rider console",
    href: "/rider",
    icon: Camera,
  },
  {
    title: "Operations team",
    body: "Watch live scans on the map, clear the severity-ranked exception queue, and keep an immutable audit trail of every decision.",
    cta: "Open ops console",
    href: "/login",
    icon: ShieldCheck,
  },
  {
    title: "Customer",
    body: "Browse the catalog, place an order and follow it from the supplier through the hub to your doorstep — with the delivery OTP in hand.",
    cta: "Place an order",
    href: "/store",
    icon: ChatIcon,
  },
];

const IMPACT = [
  { value: "7", label: "checks on every status scan" },
  { value: "100%", label: "updates validated before acceptance" },
  { value: "100 m", label: "doorstep geofence for DELIVERED" },
  { value: "< 300ms", label: "pipeline decision per scan" },
];

const CAPABILITIES = [
  "GPS geofencing",
  "Device fingerprints",
  "Photo proof",
  "Consignee OTP",
  "Live exception alerts",
  "Immutable audit trail",
];

const STEPS = [
  {
    n: "01",
    title: "Capture",
    body: "The associate scans at the doorstep — GPS fix, photo proof, consignee OTP and the enrolled device fingerprint travel with every update.",
  },
  {
    n: "02",
    title: "Validate",
    body: "Seven checks run in-process in under 300 ms: geofence, device identity, timestamp sanity, duplicate and velocity patterns, proof of delivery and OTP.",
  },
  {
    n: "03",
    title: "Decide",
    body: "Accepted updates apply instantly. Suspicious ones are held for a supervisor. Dangerous ones are blocked and never written to the database.",
  },
  {
    n: "04",
    title: "Verify",
    body: "Exceptions appear live on the operations console, the customer follows the chain and shares the OTP only at the doorstep, and every decision lands in the audit trail.",
  },
];

const SECURITY = [
  {
    title: "Credential hashing",
    body: "Admin passwords and rider PINs are stored as bcrypt hashes — never logged, never returned in clear text.",
    icon: Fingerprint,
  },
  {
    title: "Secure sessions",
    body: "Opaque session tokens with only their hashes stored server-side, delivered as HttpOnly, SameSite cookies with expiry and IP binding.",
    icon: Lock,
  },
  {
    title: "Input validation",
    body: "Every request body passes a strict schema before it can touch the database — malformed input never gets further.",
    icon: CheckCircle,
  },
  {
    title: "Rate limiting",
    body: "Per-IP and per-rider limits on sign-in and status endpoints stop brute force and scan flooding.",
    icon: Clock,
  },
  {
    title: "Immutable audit trail",
    body: "Security-relevant actions append before and after snapshots with the actor, entity and source IP.",
    icon: DocumentIcon,
  },
  {
    title: "Hardened headers",
    body: "Content-Security-Policy, HSTS, frame denial and MIME-sniffing protection shipped on every response.",
    icon: ShieldCheck,
  },
];

const FAQ = [
  {
    q: "Does this replace our rider app?",
    a: "No. StatusGuard exposes the validation pipeline as a single endpoint — your rider app posts each scan and receives a verdict, a reason code and the rider's updated reliability score in the same response.",
  },
  {
    q: "What happens when a scan is blocked?",
    a: "The status is never written. A high-severity exception opens instantly, the operations console is alerted live, and the attempt is recorded with its exact reason.",
  },
  {
    q: "Can a customer dispute a delivery?",
    a: "Yes. The doorstep handover requires the consignee's OTP, and every scan is checked against the address geofence and photo proof. A failed check opens an exception instead of marking the parcel delivered.",
  },
  {
    q: "Where does the data live?",
    a: "In an embedded database behind Prisma by default, so it runs anywhere from a laptop to a container. Moving to PostgreSQL is a datasource change, not a rewrite.",
  },
];

const DEMO_LINK =
  "mailto:sales@statusguard.io?subject=StatusGuard%20demo%20request";

export default function LandingPage() {
  return (
    <div className="flex flex-col min-h-screen">
      {/* Header */}
      <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/85 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-700 text-white">
              <ShieldCheck className="h-5 w-5" />
            </span>
            <span className="text-base font-semibold tracking-tight text-slate-900 sm:text-lg max-[359px]:hidden">
              StatusGuard
            </span>
          </Link>
          <nav className="hidden items-center gap-7 text-sm font-medium text-slate-600 md:flex">
            <Link href="/store" className="hover:text-slate-900">
              Storefront
            </Link>
            <a href="#how" className="hover:text-slate-900">
              How it works
            </a>
            <a href="#security" className="hover:text-slate-900">
              Security
            </a>
            <a href="#faq" className="hover:text-slate-900">
              FAQ
            </a>
          </nav>
          <div className="flex items-center gap-1 sm:gap-2">
            <Link
              href="/login"
              className="rounded-lg px-2 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 sm:px-3"
            >
              User login
            </Link>
            <Link
              href="/rider"
              className="rounded-lg border border-slate-300 bg-white px-2 py-2 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50 sm:px-3.5"
            >
              Rider login
            </Link>
            <a
              href="#contact"
              className="hidden rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-brand-800 sm:block"
            >
              Book a demo
            </a>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero */}
        <section className="relative overflow-hidden">
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-brand-100/70 via-transparent to-transparent" />
          <div className="relative mx-auto max-w-6xl px-4 pb-14 pt-16 sm:px-6 sm:pt-24">
            <div className="mx-auto max-w-3xl text-center">
              <span className="inline-flex items-center gap-2 rounded-full border border-brand-200 bg-brand-50 px-3.5 py-1.5 text-xs font-semibold text-brand-700">
                <ShieldCheck className="h-3.5 w-3.5" />
                Delivery status integrity platform
              </span>
              <h1 className="mt-6 text-4xl font-bold tracking-tight text-slate-900 sm:text-6xl">
                Every delivery status,{" "}
                <span className="text-brand-600">verified at the doorstep.</span>
              </h1>
              <p className="mx-auto mt-5 max-w-2xl text-lg leading-relaxed text-slate-600">
                StatusGuard validates every DELIVERED / UNDELIVERED scan in real
                time — geofence, device identity, proof of delivery, chain
                handover and anomaly scoring — before a wrong status code can
                ever reach your customers.
              </p>
              <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
                <Link
                  href="/store"
                  className="group inline-flex w-full items-center justify-center gap-2 rounded-xl bg-brand-700 px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-brand-900/20 transition hover:bg-brand-800 sm:w-auto"
                >
                  Place an order
                  <ArrowRight className="h-4 w-4 transition group-hover:translate-x-0.5" />
                </Link>
                <Link
                  href="/login"
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-6 py-3 text-sm font-semibold text-slate-800 shadow-sm hover:bg-slate-50 sm:w-auto"
                >
                  Sign in to console
                </Link>
              </div>
            </div>

            {/* Product metrics */}
            <dl className="mx-auto mt-14 grid max-w-4xl grid-cols-2 gap-4 sm:grid-cols-4">
              {IMPACT.map((stat) => (
                <div
                  key={stat.label}
                  className="card px-4 py-5 text-center"
                >
                  <dt className="text-2xl font-bold text-slate-900 sm:text-3xl">
                    {stat.value}
                  </dt>
                  <dd className="mt-1 text-xs leading-snug text-slate-500 sm:text-sm">
                    {stat.label}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        {/* Capability strip */}
        <div className="border-y border-slate-200 bg-white">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-center gap-x-5 gap-y-2 px-4 py-4 text-xs font-semibold uppercase tracking-wider text-slate-500 sm:px-6">
            {CAPABILITIES.map((item, i) => (
              <Fragment key={item}>
                {i > 0 && (
                  <span className="text-slate-300" aria-hidden>
                    ·
                  </span>
                )}
                <span>{item}</span>
              </Fragment>
            ))}
          </div>
        </div>

        {/* Chain */}
        <section id="chain" className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-brand-600">
              One chain of custody
            </h2>
            <p className="mt-3 text-3xl font-bold tracking-tight text-slate-900">
              Supplier to hub to doorstep — one tracked order.
            </p>
            <p className="mt-4 text-slate-600">
              Public customers order from the catalog. The main provider
              dispatches, the intermediate hub receives and hands over, and the
              last-mile associate closes the chain with a verified OTP.
            </p>
          </div>
          <div className="mt-10 grid gap-5 md:grid-cols-3">
            {[
              {
                step: "01",
                title: "Main provider",
                body: "Owns the stock and can only dispatch after the pre-flight risk check clears.",
                href: "/partner",
              },
              {
                step: "02",
                title: "Intermediate hub",
                body: "Receives the inbound parcel, scans it in, then hands it to the last-mile associate.",
                href: "/partner",
              },
              {
                step: "03",
                title: "Customer",
                body: "Follows every handover live and shares the delivery OTP only at the doorstep.",
                href: "/track",
              },
            ].map((item) => (
              <div key={item.step} className="card flex flex-col p-6">
                <span className="font-mono text-xs font-bold text-brand-500">
                  {item.step}
                </span>
                <h3 className="mt-3 text-base font-semibold text-slate-900">
                  {item.title}
                </h3>
                <p className="mt-1.5 flex-1 text-sm leading-relaxed text-slate-600">
                  {item.body}
                </p>
                <Link
                  href={item.href}
                  className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-brand-600 hover:text-brand-800"
                >
                  Open <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            ))}
          </div>
        </section>

        {/* How it works */}
        <section id="how" className="bg-slate-900 text-slate-100">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-20">
            <div className="mx-auto max-w-2xl text-center">
              <h2 className="text-sm font-semibold uppercase tracking-wider text-brand-400">
                How it works
              </h2>
              <p className="mt-3 text-3xl font-bold tracking-tight text-white">
                From doorstep scan to verified status — in under a second.
              </p>
              <p className="mt-4 text-slate-400">
                Four steps, every time, for every scan — the same contract,
                start to finish.
              </p>
            </div>
            <ol className="mt-12 grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
              {STEPS.map((step) => (
                <li key={step.n} className="border-t border-slate-700 pt-5">
                  <span className="font-mono text-xs font-bold text-brand-400">
                    {step.n}
                  </span>
                  <h3 className="mt-3 text-base font-semibold text-white">
                    {step.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-400">
                    {step.body}
                  </p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Pipeline */}
        <section id="pipeline" className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-brand-600">
              The validation pipeline
            </h2>
            <p className="mt-3 text-3xl font-bold tracking-tight text-slate-900">
              A status code is a promise. We verify it first.
            </p>
            <p className="mt-4 text-slate-600">
              Each scan runs through seven checks in under 300 ms. Fail any
              blocking check and the update is held or rejected — never applied
              silently.
            </p>
          </div>

          <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {PIPELINE.map((step, i) => (
              <div key={step.title} className="card p-6 transition hover:-translate-y-0.5 hover:shadow-lg">
                <div className="flex items-start justify-between">
                  <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
                    <step.icon className="h-5.5 w-5.5" />
                  </span>
                  <span className="font-mono text-xs font-semibold text-slate-300">
                    0{i + 1}
                  </span>
                </div>
                <h3 className="mt-4 text-base font-semibold text-slate-900">
                  {step.title}
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                  {step.body}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Verdicts */}
        <section className="border-y border-slate-200 bg-white">
          <div className="mx-auto grid max-w-6xl gap-8 px-4 py-16 sm:px-6 md:grid-cols-3">
            <div>
              <span className="inline-flex items-center gap-2 rounded-lg bg-emerald-50 px-3 py-1.5 text-sm font-bold text-emerald-700">
                <CheckCircle className="h-4 w-4" /> ACCEPTED
              </span>
              <h3 className="mt-3 font-semibold text-slate-900">
                Applied instantly
              </h3>
              <p className="mt-1.5 text-sm text-slate-600">
                At the doorstep, with proof — the associate&apos;s productivity is
                untouched. Status lands in tracking systems immediately.
              </p>
            </div>
            <div>
              <span className="inline-flex items-center gap-2 rounded-lg bg-amber-50 px-3 py-1.5 text-sm font-bold text-amber-700">
                <AlertTriangle className="h-4 w-4" /> REVIEW
              </span>
              <h3 className="mt-3 font-semibold text-slate-900">
                Held for verification
              </h3>
              <p className="mt-1.5 text-sm text-slate-600">
                Suspicious but plausible updates enter the exception queue with
                an anomaly score, ready for a supervisor&apos;s one-click decision.
              </p>
            </div>
            <div>
              <span className="inline-flex items-center gap-2 rounded-lg bg-red-50 px-3 py-1.5 text-sm font-bold text-red-700">
                <XIcon /> BLOCKED
              </span>
              <h3 className="mt-3 font-semibold text-slate-900">
                Rejected with reason
              </h3>
              <p className="mt-1.5 text-sm text-slate-600">
                Scans from the wrong location, device or time are rejected
                with a recorded reason — never silently written, never quietly
                corrected later.
              </p>
            </div>
          </div>
        </section>

        {/* Roles */}
        <section id="roles" className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-brand-600">
              One source of truth
            </h2>
            <p className="mt-3 text-3xl font-bold tracking-tight text-slate-900">
              Three roles, one verified status
            </p>
            <p className="mt-4 text-slate-600">
              The associate records it, operations defends it, the customer
              confirms it — and every action lands in the same audited record.
            </p>
          </div>
          <div className="mt-10 grid gap-5 md:grid-cols-3">
            {ROLES.map((role) => (
              <Link
                key={role.title}
                href={role.href}
                className="card group flex flex-col p-6 transition hover:-translate-y-0.5 hover:shadow-lg"
              >
                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
                  <role.icon className="h-5.5 w-5.5" />
                </span>
                <h3 className="mt-4 text-base font-semibold text-slate-900">
                  {role.title}
                </h3>
                <p className="mt-1.5 flex-1 text-sm leading-relaxed text-slate-600">
                  {role.body}
                </p>
                <span className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-brand-600">
                  {role.cta}
                  <ArrowRight className="h-4 w-4 transition group-hover:translate-x-0.5" />
                </span>
              </Link>
            ))}
          </div>
        </section>

        {/* Security */}
        <section id="security" className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-brand-600">
              Security
            </h2>
            <p className="mt-3 text-3xl font-bold tracking-tight text-slate-900">
              Secure by default, auditable by design.
            </p>
            <p className="mt-4 text-slate-600">
              Every status update is treated as untrusted input — and so is
              every request to StatusGuard itself.
            </p>
          </div>
          <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {SECURITY.map((item) => (
              <div key={item.title} className="card p-6">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
                  <item.icon className="h-5 w-5" />
                </span>
                <h3 className="mt-4 text-base font-semibold text-slate-900">
                  {item.title}
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                  {item.body}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" className="border-t border-slate-200 bg-slate-50">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
            <div className="mx-auto max-w-2xl text-center">
              <h2 className="text-sm font-semibold uppercase tracking-wider text-brand-600">
                FAQ
              </h2>
              <p className="mt-3 text-3xl font-bold tracking-tight text-slate-900">
                Questions, answered.
              </p>
            </div>
            <div className="mt-10 grid gap-6 md:grid-cols-2">
              {FAQ.map((item) => (
                <div key={item.q} className="card p-6">
                  <h3 className="font-semibold text-slate-900">{item.q}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600">
                    {item.a}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Contact CTA */}
        <section id="contact" className="bg-brand-900">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-20">
            <div className="mx-auto max-w-2xl text-center">
              <h2 className="text-3xl font-bold tracking-tight text-white sm:text-4xl">
                Ready to eliminate wrong status codes?
              </h2>
              <p className="mt-4 text-brand-100">
                See StatusGuard run against your own scan flow — pipeline,
                console and audit trail, walked through with your team.
              </p>
              <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
                <a
                  href={DEMO_LINK}
                  className="group inline-flex items-center justify-center gap-2 rounded-xl bg-white px-6 py-3 text-sm font-semibold text-brand-800 shadow-lg transition hover:bg-brand-50"
                >
                  Book a demo
                  <ArrowRight className="h-4 w-4 transition group-hover:translate-x-0.5" />
                </a>
                <Link
                  href="/login"
                  className="inline-flex items-center justify-center rounded-xl border border-white/30 px-6 py-3 text-sm font-semibold text-white transition hover:bg-white/10"
                >
                  Sign in to console
                </Link>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
          <div className="grid gap-10 md:grid-cols-4">
            <div>
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-700 text-white">
                  <ShieldCheck className="h-5 w-5" />
                </span>
                <span className="text-lg font-semibold tracking-tight text-slate-900">
                  StatusGuard
                </span>
              </div>
              <p className="mt-3 text-sm leading-relaxed text-slate-500">
                Every delivery status, verified at the doorstep.
              </p>
            </div>
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Product
              </h3>
              <ul className="mt-3 space-y-2 text-sm text-slate-600">
                <li>
                  <a href="#pipeline" className="hover:text-slate-900">
                    Validation pipeline
                  </a>
                </li>
                <li>
                  <a href="#how" className="hover:text-slate-900">
                    How it works
                  </a>
                </li>
                <li>
                  <a href="#security" className="hover:text-slate-900">
                    Security
                  </a>
                </li>
                <li>
                  <a href="#faq" className="hover:text-slate-900">
                    FAQ
                  </a>
                </li>
              </ul>
            </div>
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Consoles
              </h3>
              <ul className="mt-3 space-y-2 text-sm text-slate-600">
                <li>
                  <Link href="/login" className="hover:text-slate-900">
                    Operations console
                  </Link>
                </li>
                <li>
                  <Link href="/rider" className="hover:text-slate-900">
                    Rider console
                  </Link>
                </li>
                <li>
                  <Link href="/track" className="hover:text-slate-900">
                    Track an order
                  </Link>
                </li>
                <li>
                  <Link href="/partner" className="hover:text-slate-900">
                    Partner portal
                  </Link>
                </li>
              </ul>
            </div>
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Contact
              </h3>
              <ul className="mt-3 space-y-2 text-sm text-slate-600">
                <li>
                  <a href={DEMO_LINK} className="hover:text-slate-900">
                    Book a demo
                  </a>
                </li>
                <li>
                  <a
                    href="mailto:sales@statusguard.io"
                    className="hover:text-slate-900"
                  >
                    sales@statusguard.io
                  </a>
                </li>
              </ul>
            </div>
          </div>
          <div className="mt-10 border-t border-slate-200 pt-6 text-sm text-slate-500">
            © 2026 StatusGuard. All rights reserved.
          </div>
        </div>
      </footer>
    </div>
  );
}

function XIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      className="h-4 w-4"
      aria-hidden
    >
      <circle cx="12" cy="12" r="9" />
      <path d="M9 9l6 6M15 9l-6 6" />
    </svg>
  );
}
