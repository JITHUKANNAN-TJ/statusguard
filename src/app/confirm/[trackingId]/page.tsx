import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { prisma } from "@/lib/prisma";
import ChatConfirm from "@/components/chat-confirm";
import { ShieldCheck } from "@/components/icons";

export const metadata = { title: "Confirm delivery" };

export default function ConfirmPage(props: PageProps<"/confirm/[trackingId]">) {
  return (
    <div className="flex min-h-screen flex-col bg-gradient-to-b from-slate-900 via-slate-900 to-[#1e1b4b]">
      <header className="flex items-center justify-between px-4 py-4 sm:px-6">
        <Link href="/" className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-500 text-white">
            <ShieldCheck className="h-4.5 w-4.5" />
          </span>
          <span className="font-semibold text-white">StatusGuard</span>
        </Link>
        <span className="rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-slate-300">
          Customer verification
        </span>
      </header>

      <main className="mx-auto w-full max-w-lg flex-1 px-4 pb-12">
        <div className="mb-4 text-center">
          <h1 className="text-lg font-semibold text-white">
            Confirm your delivery
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Your answer is cross-checked against the associate&apos;s scan.
          </p>
        </div>

        <Suspense
          fallback={
            <div className="h-[560px] animate-pulse rounded-2xl bg-white/10" />
          }
        >
          <ConfirmationChat params={props.params} />
        </Suspense>
      </main>
    </div>
  );
}

async function ConfirmationChat({
  params,
}: {
  params: Promise<{ trackingId: string }>;
}) {
  const { trackingId } = await params;
  const shipment = await prisma.shipment.findUnique({
    where: { trackingId },
    select: {
      trackingId: true,
      consigneeName: true,
      status: true,
      address: true,
    },
  });

  if (!shipment) notFound();

  return (
    <>
      <ChatConfirm
        trackingId={shipment.trackingId}
        consigneeName={shipment.consigneeName}
        currentStatus={shipment.status}
      />
      <div className="mt-5 rounded-xl border border-white/10 bg-white/5 p-4 text-center">
        <p className="text-sm text-slate-300">
          Delivering to <span className="font-medium text-white">{shipment.address}</span>
        </p>
        <p className="mt-1 text-xs text-slate-500">
          Wrong recipient? Report it and we&apos;ll open an exception instantly.
        </p>
      </div>
    </>
  );
}
