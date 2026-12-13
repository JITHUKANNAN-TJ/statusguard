"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

type Tone = "rose" | "amber" | "indigo";

interface ToastItem {
  id: string;
  title: string;
  body: string;
  tone: Tone;
}

const TONE_STYLES: Record<Tone, string> = {
  rose: "border-red-200 bg-red-50 text-red-800",
  amber: "border-amber-200 bg-amber-50 text-amber-800",
  indigo: "border-brand-200 bg-brand-50 text-brand-800",
};

function prettyType(value: string): string {
  return value.replace(/_/g, " ").toLowerCase();
}

/**
 * Real-time ops feed: subscribes to `/api/events` (SSE), raises toast
 * notifications for new alerts and debounces a `router.refresh()` so the
 * server-rendered KPIs, tables and queues stay current without polling.
 */
export default function LiveFeed() {
  const router = useRouter();
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const toastSeq = useRef(0);
  const refreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const dismiss = useCallback((id: string) => {
    setToasts((list) => list.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback(
    (toast: Omit<ToastItem, "id">) => {
      const id = `toast-${++toastSeq.current}`;
      setToasts((list) => [...list.slice(-3), { ...toast, id }]);
      setTimeout(() => dismiss(id), 7000);
    },
    [dismiss]
  );

  const scheduleRefresh = useCallback(() => {
    if (refreshTimer.current) return;
    refreshTimer.current = setTimeout(() => {
      refreshTimer.current = null;
      router.refresh();
    }, 600);
  }, [router]);

  useEffect(() => {
    const source = new EventSource("/api/events");

    source.onmessage = (message) => {
      let event: {
        kind?: string;
        action?: string;
        verdict?: string;
        severity?: number;
        detail?: string;
        type?: string;
        status?: string;
        trackingId?: string;
        anomalyScore?: number;
        orderNumber?: string;
        riskLevel?: string;
      };
      try {
        event = JSON.parse(message.data);
      } catch {
        return;
      }

      switch (event.kind) {
        case "exception": {
          const raised = event.action === "raised";
          pushToast({
            tone: (event.severity ?? 0) >= 70 ? "rose" : "amber",
            title: raised
              ? `New alert · ${prettyType(event.type ?? "exception")}`
              : `Exception ${prettyType(event.status ?? "updated")}`,
            body: `${event.trackingId} — ${event.detail ?? ""}`,
          });
          scheduleRefresh();
          break;
        }
        case "status":
          // Toasts are reserved for exceptions; scans just refresh the tables.
          scheduleRefresh();
          break;
        case "order": {
          scheduleRefresh();
          if (event.action === "risk_hold") {
            pushToast({
              tone: "amber",
              title: `Pre-flight hold · ${event.orderNumber ?? "order"}`,
              body: event.detail ?? "Review the order before dispatch.",
            });
          } else if (event.action === "delivered") {
            pushToast({
              tone: "indigo",
              title: `Order delivered · ${event.orderNumber ?? ""}`,
              body: "The last-mile scan passed every check.",
            });
          } else if (event.action === "exception") {
            pushToast({
              tone: "rose",
              title: `Order at risk · ${event.orderNumber ?? ""}`,
              body: event.detail ?? "Open the order for details.",
            });
          }
          break;
        }
        default:
          break;
      }
    };

    return () => {
      source.close();
      if (refreshTimer.current) clearTimeout(refreshTimer.current);
    };
  }, [pushToast, scheduleRefresh]);

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed right-4 top-4 z-50 flex w-[min(360px,calc(100vw-2rem))] flex-col gap-2"
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className={`bubble-in pointer-events-auto rounded-xl border p-3.5 shadow-lg ${TONE_STYLES[toast.tone]}`}
          role="status"
        >
          <div className="flex items-start justify-between gap-3">
            <p className="text-sm font-semibold">{toast.title}</p>
            <button
              type="button"
              onClick={() => dismiss(toast.id)}
              aria-label="Dismiss notification"
              className="text-xs opacity-60 transition hover:opacity-100"
            >
              ✕
            </button>
          </div>
          <p className="mt-0.5 text-xs leading-relaxed opacity-80">
            {toast.body}
          </p>
        </div>
      ))}
    </div>
  );
}
