import { subscribe, type RealtimeEvent } from "@/lib/events";

/**
 * Server-Sent Events stream consumed by the ops console's live feed.
 * One connection per open console tab; pushes status verdicts, new
 * exceptions and customer confirmations the moment they happen.
 */
export async function GET(request: Request) {
  const encoder = new TextEncoder();
  let closed = false;
  let unsubscribe: (() => void) | undefined;
  let heartbeat: ReturnType<typeof setInterval> | undefined;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const enqueue = (chunk: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          closed = true;
        }
      };

      const send = (event: RealtimeEvent) => enqueue(`data: ${JSON.stringify(event)}\n\n`);

      const close = () => {
        if (closed) return;
        closed = true;
        if (heartbeat) clearInterval(heartbeat);
        unsubscribe?.();
        try {
          controller.close();
        } catch {
          /* stream already closed */
        }
      };

      unsubscribe = subscribe(send);
      heartbeat = setInterval(() => enqueue(": keep-alive\n\n"), 25_000);
      request.signal.addEventListener("abort", close);
      send({ kind: "hello", at: new Date().toISOString() });
    },
    cancel() {
      closed = true;
      if (heartbeat) clearInterval(heartbeat);
      unsubscribe?.();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
