"use client";

import { useRef, useState } from "react";
import { ChatIcon, ShieldCheck } from "@/components/icons";

interface Message {
  id: number;
  from: "bot" | "user";
  text: string;
}

interface Props {
  trackingId: string;
  consigneeName: string;
  currentStatus: string;
}

export default function ChatConfirm({ trackingId, consigneeName, currentStatus }: Props) {
  const [messages, setMessages] = useState<Message[]>([
    {
      id: 1,
      from: "bot",
      text: `Hi ${consigneeName.split(" ")[0]}! 👋 This is Blue Dart support. Did you receive package ${trackingId}?`,
    },
  ]);
  const [choice, setChoice] = useState<"DELIVERED" | "NOT_DELIVERED" | "PARTIAL" | null>(null);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const nextId = useRef(2);

  function push(from: "bot" | "user", text: string) {
    setMessages((m) => [...m, { id: nextId.current++, from, text }]);
  }

  async function choose(value: "DELIVERED" | "NOT_DELIVERED" | "PARTIAL", label: string) {
    setChoice(value);
    push("user", label);
    setBusy(true);

    const res = await fetch("/api/confirm", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ trackingId, response: value, comment: comment || undefined }),
    });
    const data = await res.json().catch(() => ({}));

    if (!res.ok) {
      push("bot", data.error ?? "Sorry, something went wrong. Please try again.");
      setBusy(false);
      return;
    }

    push("bot", data.message);
    setDone(true);
    setBusy(false);
  }

  return (
    <div className="flex h-[560px] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl shadow-slate-200/60">
      {/* Header */}
      <div className="flex items-center gap-3 bg-slate-900 px-4 py-3.5 text-white">
        <span className="flex h-9 w-9 items-center justify-center rounded-full bg-indigo-500">
          <ChatIcon className="h-4.5 w-4.5" />
        </span>
        <div>
          <p className="text-sm font-semibold">Blue Dart · Delivery assistant</p>
          <p className="text-xs text-slate-400">Typically replies instantly</p>
        </div>
        <span className="ml-auto flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-medium text-slate-300">
          <ShieldCheck className="h-3.5 w-3.5" />
          Verified channel
        </span>
      </div>

      {/* Messages */}
      <div className="flex-1 space-y-3 overflow-y-auto bg-[#f6f7fb] px-4 py-4">
        {messages.map((m) => (
          <div
            key={m.id}
            className={`bubble-in flex ${m.from === "user" ? "justify-end" : "justify-start"}`}
          >
            <div
              className={`max-w-[80%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                m.from === "user"
                  ? "rounded-br-md bg-indigo-600 text-white"
                  : "rounded-bl-md border border-slate-200 bg-white text-slate-700"
              }`}
            >
              {m.text}
            </div>
          </div>
        ))}

        {busy && (
          <div className="flex justify-start">
            <div className="rounded-2xl rounded-bl-md border border-slate-200 bg-white px-4 py-3">
              <span className="flex gap-1">
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-400 [animation-delay:-0.3s]" />
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-400 [animation-delay:-0.15s]" />
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-400" />
              </span>
            </div>
          </div>
        )}

        {!choice && (
          <div className="flex flex-wrap justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => choose("DELIVERED", "✅ Yes, I received it")}
              className="rounded-full border border-emerald-300 bg-emerald-50 px-4 py-2 text-sm font-semibold text-emerald-700 hover:bg-emerald-100"
            >
              ✅ Yes, I received it
            </button>
            <button
              type="button"
              onClick={() => choose("NOT_DELIVERED", "❌ No, I didn't receive it")}
              className="rounded-full border border-rose-300 bg-rose-50 px-4 py-2 text-sm font-semibold text-rose-700 hover:bg-rose-100"
            >
              ❌ No, I didn&apos;t
            </button>
            <button
              type="button"
              onClick={() => choose("PARTIAL", "⚠️ Partially / wrong item")}
              className="rounded-full border border-amber-300 bg-amber-50 px-4 py-2 text-sm font-semibold text-amber-700 hover:bg-amber-100"
            >
              ⚠️ Partially
            </button>
          </div>
        )}

        {done && (
          <div className="flex justify-center pt-2">
            <p className="rounded-lg bg-slate-100 px-3 py-1.5 text-center text-xs text-slate-500">
              Recorded status was <strong>{currentStatus.replace(/_/g, " ")}</strong>{" "}
              · confirmation logged for {trackingId}
            </p>
          </div>
        )}
      </div>

      {/* Composer (used only before choosing) */}
      {!choice && (
        <div className="border-t border-slate-200 bg-white px-4 py-3">
          <input
            value={comment}
            onChange={(e) => setComment(e.target.value.slice(0, 500))}
            placeholder="Add a comment (optional)…"
            className="w-full rounded-full border border-slate-300 bg-slate-50 px-4 py-2.5 text-sm placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          />
        </div>
      )}
    </div>
  );
}
