/**
 * In-process pub/sub bus for real-time updates.
 *
 * The ops console subscribes via Server-Sent Events (`/api/events`);
 * API routes publish verdicts, exceptions and order-chain updates here.
 *
 * Single-node only — for a multi-node deployment swap this module for
 * Redis pub/sub while keeping the same `publish` / `subscribe` interface.
 */
export type RealtimeEvent =
  | { kind: "hello"; at: string }
  | {
      kind: "status";
      id: string;
      trackingId: string;
      type: string;
      verdict: "ACCEPTED" | "REVIEW" | "BLOCKED";
      anomalyScore: number;
      riderName: string;
      at: string;
    }
  | {
      kind: "exception";
      action: "raised" | "updated";
      id: string;
      type: string;
      status: string;
      severity: number;
      detail: string;
      trackingId: string;
      at: string;
    }
  | {
      kind: "order";
      action:
        | "placed"
        | "risk_hold"
        | "released"
        | "advanced"
        | "delivered"
        | "exception";
      orderId: string;
      orderNumber: string;
      riskLevel: "LOW" | "MEDIUM" | "HIGH";
      detail: string;
      at: string;
    };

export type Listener = (event: RealtimeEvent) => void;

// Survive dev-server HMR by keeping the listener set on globalThis.
const globalStore = globalThis as unknown as { __sgListeners?: Set<Listener> };
const listeners: Set<Listener> = (globalStore.__sgListeners ??= new Set());

/** Subscribe to the bus. Returns an unsubscribe function. */
export function subscribe(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Broadcast an event to every connected ops-console client. */
export function publish(event: RealtimeEvent): void {
  for (const listener of listeners) {
    try {
      listener(event);
    } catch (error) {
      console.error("[events] listener failed", error);
    }
  }
}
