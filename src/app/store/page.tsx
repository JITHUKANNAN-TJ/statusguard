import { Suspense } from "react";
import { connection } from "next/server";
import { prisma } from "@/lib/prisma";
import PublicShell from "@/components/public-shell";
import StoreCheckout from "@/components/store-checkout";
import { CITY_ZONES, DEMO_CHECKOUT } from "@/lib/catalog";

export const metadata = { title: "Storefront" };

export default function StorePage() {
  return (
    <PublicShell active="/store">
      <StoreHero />
      <Suspense
        fallback={
          <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
            <div className="card h-[420px] animate-pulse bg-slate-100/70" />
          </div>
        }
      >
        <StoreContent />
      </Suspense>
    </PublicShell>
  );
}

async function StoreContent() {
  await connection();

  const products = await prisma.product.findMany({
    where: { active: true },
    orderBy: [{ category: "asc" }, { name: "asc" }],
    select: {
      id: true,
      sku: true,
      name: true,
      description: true,
      category: true,
      priceCents: true,
      stock: true,
      fragile: true,
    },
  });

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <StoreCheckout
        products={products}
        cities={CITY_ZONES}
        defaults={{
          customerName: DEMO_CHECKOUT.customerName,
          customerPhone: DEMO_CHECKOUT.customerPhone,
          address: DEMO_CHECKOUT.address,
          landmark: DEMO_CHECKOUT.landmark,
          cityId: DEMO_CHECKOUT.cityId,
          pincode: DEMO_CHECKOUT.pincode,
        }}
      />
    </div>
  );
}

function StoreHero() {
  return (
    <section className="border-b border-slate-200 bg-white">
      <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16">
        <div className="max-w-2xl">
          <span className="inline-flex items-center gap-2 rounded-full border border-brand-200 bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-700">
            Verified supply chain
          </span>
          <h1 className="mt-4 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
            Workspace essentials, delivered through a chain you can see.
          </h1>
          <p className="mt-3 text-slate-600">
            Every order is risk-checked before dispatch, moves from the
            supplier to a distribution hub, then to a last-mile associate —
            tracked at every step and sent a real delivery code at the
            doorstep.
          </p>
        </div>
        <dl className="mt-8 grid gap-4 sm:grid-cols-3">
          {[
            ["Pre-flight risk check", "Address, PIN, stock and lane issues caught before dispatch."],
            ["Continuous chain tracking", "Supplier → hub → associate, with timestamps and events."],
            ["OTP-verified handover", "The customer receives a real code at the doorstep."],
          ].map(([title, body]) => (
            <div key={title} className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <dt className="text-sm font-semibold text-slate-900">{title}</dt>
              <dd className="mt-1 text-xs leading-relaxed text-slate-500">{body}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
