"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { WhatsAppIcon } from "@/components/icons";

export interface ThreadMessage {
  id: string;
  direction: string;
  kind: string;
  body: string;
  createdAt: string;
}

interface Props {
  shipmentId: string;
  consigneePhone: string;
  configured: boolean;
  /** Which provider is active: twilio | meta (null when unconfigured). */
  provider: string | null;
  thread: ThreadMessage[];
}

/**
 * Formatted from the ISO string in UTC with no locale involved, so the server
 * render and the client render are byte-identical — timestamps are the classic
 * source of hydration mismatches, and the rest of the app renders UTC too.
 */
function clock(iso: string): string {
  const at = new Date(iso);
  const hh = String(at.getUTCHours()).padStart(2, "0");
  const mm = String(at.getUTCMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

/**
 * Ops-console panel for the WhatsApp confirmation channel: picks the
 * destination number, sends the prompt through the active provider (Twilio or
 * Meta) and shows the resulting thread exactly as it is stored.
 */
export default function WhatsAppConfirm({
  shipmentId,
  consigneePhone,
  configured,
  provider,
  thread,
}: Props) {
  const router = useRouter();
  const [phone, setPhone] = useState(consigneePhone);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [mode, setMode] = useState<string | null>(null);

  async function send() {
    setBusy(true);
    setError(null);
    setHint(null);

    try {
      const res = await fetch("/api/whatsapp/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ shipmentId, phone }),
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        setError(data.error ?? "Could not send the message.");
        setHint(data.hint ?? null);
        return;
      }

      setSentTo(data.phone);
      setMode(data.mode);
      router.refresh();
    } catch {
      setError("Network error — please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card overflow-hidden p-0">
      <div className="flex items-center gap-2.5 border-b border-slate-100 px-5 py-4">
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#25D366] text-white">
          <WhatsAppIcon className="h-4.5 w-4.5" />
        </span>
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-slate-900">
            WhatsApp confirmation
          </h2>
          <p className="truncate text-xs text-slate-500">
            {configured
              ? provider === "twilio"
                ? "Sent through Twilio's WhatsApp API"
                : "Sent through the Meta WhatsApp Cloud API"
              : "Channel not connected yet"}
          </p>
        </div>
        <span
          className={`ml-auto rounded-full px-2.5 py-1 text-[11px] font-semibold ${
            configured
              ? "bg-emerald-50 text-emerald-700"
              : "bg-slate-100 text-slate-500"
          }`}
        >
          {configured ? "Connected" : "Not configured"}
        </span>
      </div>

      <div className="space-y-4 p-5">
        {!configured ? (
          <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-4">
            <p className="text-sm leading-relaxed text-slate-600">
              Connect WhatsApp to ask consignees directly in their own app. Set{" "}
              <code className="rounded bg-slate-200 px-1 font-mono text-xs">
                TWILIO_ACCOUNT_SID
              </code>{" "}
              +{" "}
              <code className="rounded bg-slate-200 px-1 font-mono text-xs">
                TWILIO_AUTH_TOKEN
              </code>
              , or{" "}
              <code className="rounded bg-slate-200 px-1 font-mono text-xs">
                WHATSAPP_TOKEN
              </code>{" "}
              +{" "}
              <code className="rounded bg-slate-200 px-1 font-mono text-xs">
                WHATSAPP_PHONE_NUMBER_ID
              </code>
              , in the Render environment — see{" "}
              <code className="rounded bg-slate-200 px-1 font-mono text-xs">
                docs/WHATSAPP.md
              </code>
              .
            </p>
          </div>
        ) : (
          <>
            <div>
              <label
                htmlFor="wa-phone"
                className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-slate-500"
              >
                Send to
              </label>
              <div className="flex gap-2">
                <input
                  id="wa-phone"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value.slice(0, 24))}
                  placeholder="+919840011101"
                  inputMode="tel"
                  className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-800 placeholder:text-slate-400 focus:border-[#25D366] focus:outline-none focus:ring-2 focus:ring-[#25D366]/20"
                />
                <button
                  type="button"
                  onClick={send}
                  disabled={busy || !phone.trim()}
                  className="shrink-0 rounded-lg bg-[#075E54] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#064e46] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {busy ? "Sending…" : "Send prompt"}
                </button>
              </div>
              <p className="mt-1.5 text-xs text-slate-400">
                {provider === "twilio"
                  ? "Trial accounts send an approved template (TWILIO_CONTENT_SID) and can only reach numbers that have joined the sandbox — send 'join' to the Twilio number first."
                  : "While your Meta app is in development, use a number registered under WhatsApp → API Setup → To."}
              </p>
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700"
              >
                <p>{error}</p>
                {hint && <p className="mt-1 text-xs text-rose-600/80">{hint}</p>}
              </div>
            )}

            {sentTo && !error && (
              <div
                role="status"
                className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-700"
              >
                Prompt sent to{" "}
                <span className="font-mono font-semibold">{sentTo}</span>
                {mode && (
                  <span className="text-emerald-600/80">
                    {" "}
                    ·{" "}
                    {mode === "interactive"
                      ? "with reply buttons"
                      : mode === "template"
                        ? "via an approved template"
                        : provider === "twilio"
                          ? "via Twilio"
                          : "as text"}
                  </span>
                )}
                . Ask the customer to reply here.
              </div>
            )}

            {/* Thread */}
            <div>
              <p className="mb-2 text-xs font-medium uppercase tracking-wide text-slate-500">
                Conversation
              </p>
              {thread.length === 0 ? (
                <p className="rounded-lg bg-slate-50 px-3.5 py-3 text-sm text-slate-400">
                  No messages yet — send a prompt to start the conversation.
                </p>
              ) : (
                <div className="max-h-[320px] space-y-2.5 overflow-y-auto rounded-xl bg-[#ECE5DD] p-3.5">
                  {thread.map((m) => {
                    const out = m.direction === "OUTBOUND";
                    return (
                      <div
                        key={m.id}
                        className={`flex ${out ? "justify-end" : "justify-start"}`}
                      >
                        <div
                          className={`max-w-[85%] rounded-lg px-3 py-2 text-sm leading-relaxed shadow-sm ${
                            out
                              ? "rounded-tr-none bg-[#DCF8C6] text-slate-800"
                              : "rounded-tl-none bg-white text-slate-800"
                          }`}
                        >
                          <p className="whitespace-pre-wrap">{m.body}</p>
                          <span className="mt-1 flex items-center justify-end gap-1 text-[10px] text-slate-500">
                            {clock(m.createdAt)}
                            {out && <span className="text-[#53bdeb]">✓✓</span>}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
