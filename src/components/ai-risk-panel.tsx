"use client";

import { useState } from "react";
import {
  AlertTriangle,
  CheckCircle,
  Clock,
  Cpu,
  ShieldCheck,
} from "@/components/icons";
import { RISK_META } from "@/lib/order-status";
import type {
  AiRiskSignal,
  AiRiskView,
  RiskBaseline,
} from "@/lib/ai-risk-types";

const OUTLOOK_META: Record<
  string,
  { label: string; className: string }
> = {
  ON_TRACK: {
    label: "On track",
    className: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  },
  AT_RISK: {
    label: "At risk",
    className: "bg-amber-50 text-amber-700 ring-amber-200",
  },
  LIKELY_DELAYED: {
    label: "Likely delayed",
    className: "bg-orange-50 text-orange-700 ring-orange-200",
  },
  LIKELY_FAILED: {
    label: "Likely failed",
    className: "bg-red-50 text-red-700 ring-red-200",
  },
};

const SEVERITY_META: Record<
  AiRiskSignal["severity"],
  { label: string; dot: string; chip: string }
> = {
  info: {
    label: "Info",
    dot: "bg-slate-400",
    chip: "bg-slate-100 text-slate-600 ring-slate-200",
  },
  watch: {
    label: "Watch",
    dot: "bg-amber-500",
    chip: "bg-amber-50 text-amber-700 ring-amber-200",
  },
  critical: {
    label: "Critical",
    dot: "bg-red-500",
    chip: "bg-red-50 text-red-700 ring-red-200",
  },
};

interface Props {
  orderId: string;
  initial: AiRiskView | null;
  baseline: RiskBaseline;
}

export default function AiRiskPanel({ orderId, initial, baseline }: Props) {
  const [analysis, setAnalysis] = useState<AiRiskView | null>(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function analyse(refresh: boolean) {
    setBusy(true);
    setError(null);

    try {
      const res = await fetch(`/api/orders/${orderId}/ai-risk`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refresh }),
        cache: "no-store",
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        analysis?: AiRiskView;
        error?: string;
        code?: string;
      };

      if (!res.ok || !data.ok || !data.analysis) {
        setError(
          data.error ??
            "The local model could not complete the analysis. The rule-based assessment is still shown below."
        );
        return;
      }

      setAnalysis(data.analysis);
    } catch {
      setError(
        "Network error — could not reach the analysis endpoint. The rule-based assessment is still shown below."
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card overflow-hidden">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 bg-slate-50/60 px-5 py-4">
        <div className="flex items-start gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700 ring-1 ring-inset ring-brand-100">
            <Cpu className="h-4.5 w-4.5" />
          </span>
          <div>
            <h2 className="font-semibold text-slate-900">AI risk analysis</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Local model reads the whole track · advisory only
            </p>
          </div>
        </div>

        {analysis && !busy && (
          <button
            type="button"
            onClick={() => analyse(true)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 shadow-sm transition hover:bg-slate-50"
          >
            Re-analyse
          </button>
        )}
      </div>

      <div className="space-y-4 px-5 py-5" aria-live="polite">
        {busy && <LoadingState />}

        {!busy && analysis && (
          <AnalysisBody analysis={analysis} baseline={baseline} />
        )}

        {!busy && !analysis && !error && (
          <EmptyState onAnalyse={() => analyse(false)} />
        )}

        {!busy && error && (
          <div className="space-y-3">
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3">
              <p className="flex items-start gap-2 text-sm font-semibold text-amber-900">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                AI analysis unavailable
              </p>
              <p className="mt-1 pl-6 text-xs leading-relaxed text-amber-800">
                {error}
              </p>
            </div>

            <BaselineCard baseline={baseline} />

            <button
              type="button"
              onClick={() => analyse(false)}
              className="flex w-full items-center justify-center gap-2 rounded-lg border border-brand-200 bg-brand-50 px-4 py-2.5 text-sm font-semibold text-brand-800 transition hover:bg-brand-100"
            >
              <Cpu className="h-4 w-4" />
              Try the local model again
            </button>
          </div>
        )}
      </div>

      <div className="border-t border-slate-100 bg-slate-50/60 px-5 py-3">
        <p className="flex items-start gap-2 text-[11px] leading-relaxed text-slate-500">
          <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
          Advisory only — the validation pipeline and rule engine remain
          authoritative. No status, hold or exception is changed automatically.
        </p>
      </div>
    </section>
  );
}

function EmptyState({ onAnalyse }: { onAnalyse: () => void }) {
  return (
    <div className="py-2">
      <p className="text-sm leading-relaxed text-slate-600">
        Ask the local model to review this shipment&apos;s legs, tracking
        events, rider scans, exceptions and delivery messages, then
        propose a risk level with evidence and recommended actions.
      </p>
      <p className="mt-2 text-xs leading-relaxed text-slate-400">
        Runs fully on this machine through Ollama. The first run can take up to
        a minute while the model loads; later runs are faster.
      </p>
      <button
        type="button"
        onClick={onAnalyse}
        className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg bg-brand-700 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-800"
      >
        <Cpu className="h-4 w-4" />
        Analyse journey
      </button>
    </div>
  );
}

function LoadingState() {
  return (
    <div>
      <div className="flex items-center gap-2 text-sm font-medium text-slate-700">
        <span className="flex gap-1">
          <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-brand-500 [animation-delay:-0.3s]" />
          <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-brand-500 [animation-delay:-0.15s]" />
          <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-brand-500" />
        </span>
        Local model is reading the track…
      </div>
      <p className="mt-2 text-xs text-slate-400">
        The first analysis can take 30–60 seconds while the model loads.
      </p>
      <div className="mt-4 space-y-2.5">
        <div className="h-2.5 w-3/4 animate-pulse rounded-full bg-slate-100" />
        <div className="h-2.5 w-full animate-pulse rounded-full bg-slate-100" />
        <div className="h-2.5 w-5/6 animate-pulse rounded-full bg-slate-100" />
        <div className="h-16 w-full animate-pulse rounded-lg bg-slate-100" />
      </div>
    </div>
  );
}

function AnalysisBody({
  analysis,
  baseline,
}: {
  analysis: AiRiskView;
  baseline: RiskBaseline;
}) {
  const meta = RISK_META[analysis.riskLevel] ?? RISK_META.LOW!;
  const outlook = OUTLOOK_META[analysis.deliveryOutlook];
  const generated = formatGeneratedAt(analysis.createdAt);

  return (
    <div className="space-y-4">
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-bold ring-1 ring-inset ${meta.badge}`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} />
            {meta.label} · {analysis.riskScore}/100
          </span>
          <div className="flex items-center gap-2">
            {outlook && (
              <span
                className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${outlook.className}`}
              >
                {outlook.label}
              </span>
            )}
            <span className="text-[11px] font-medium text-slate-400">
              {analysis.confidence}% confidence
            </span>
          </div>
        </div>

        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-100">
          <div
            className={`h-full rounded-full ${meta.bar}`}
            style={{ width: `${Math.max(analysis.riskScore, 3)}%` }}
          />
        </div>

        <p className="mt-3 text-sm leading-relaxed text-slate-700">
          {analysis.summary}
        </p>
      </div>

      {analysis.signals.length > 0 && (
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Evidence
          </h3>
          <ul className="mt-2 space-y-2">
            {analysis.signals.map((signal) => {
              const severity =
                SEVERITY_META[signal.severity] ?? SEVERITY_META.info;
              return (
                <li
                  key={`${signal.code}-${signal.label}`}
                  className="rounded-lg border border-slate-200 bg-white p-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="flex items-start gap-2 text-xs font-semibold text-slate-800">
                      <span
                        className={`mt-1 h-2 w-2 shrink-0 rounded-full ${severity.dot}`}
                      />
                      {signal.label}
                    </p>
                    <span
                      className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ring-1 ring-inset ${severity.chip}`}
                    >
                      {severity.label}
                    </span>
                  </div>
                  <p className="mt-1 pl-4 text-[11px] leading-relaxed text-slate-500">
                    {signal.detail}
                  </p>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {analysis.recommendations.length > 0 && (
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Recommended actions
          </h3>
          <ol className="mt-2 space-y-2">
            {analysis.recommendations.map((recommendation, index) => (
              <li
                key={`${index}-${recommendation.action}`}
                className="flex items-start gap-2.5 rounded-lg bg-slate-50 px-3 py-2.5"
              >
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white text-[11px] font-bold text-slate-500 ring-1 ring-inset ring-slate-200">
                  {index + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-xs leading-relaxed text-slate-700">
                    {recommendation.action}
                  </p>
                  <p className="mt-1 flex flex-wrap gap-1.5 text-[10px] font-semibold uppercase tracking-wide">
                    <span className="rounded bg-white px-1.5 py-0.5 text-slate-500 ring-1 ring-inset ring-slate-200">
                      {recommendation.owner}
                    </span>
                    <span
                      className={`rounded px-1.5 py-0.5 ring-1 ring-inset ${
                        recommendation.urgency === "NOW"
                          ? "bg-red-50 text-red-700 ring-red-200"
                          : recommendation.urgency === "TODAY"
                            ? "bg-amber-50 text-amber-700 ring-amber-200"
                            : "bg-slate-100 text-slate-600 ring-slate-200"
                      }`}
                    >
                      {recommendation.urgency}
                    </span>
                  </p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-[11px] text-slate-400">
        <span className="inline-flex items-center gap-1.5">
          <Clock className="h-3.5 w-3.5" />
          {generated}
        </span>
        <span className="font-mono">
          {analysis.model} · {(analysis.latencyMs / 1000).toFixed(1)}s
        </span>
      </div>

      <BaselineCard baseline={baseline} />
    </div>
  );
}

function BaselineCard({ baseline }: { baseline: RiskBaseline }) {
  const meta = RISK_META[baseline.level] ?? RISK_META.LOW!;
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3.5 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-xs font-semibold text-slate-600">
          <CheckCircle className="h-3.5 w-3.5 text-slate-400" />
          Rule engine (authoritative)
        </p>
        <span
          className={`inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-bold ring-1 ring-inset ${meta.badge}`}
        >
          {meta.label} · {baseline.score}/100
        </span>
      </div>
      {baseline.flags.length > 0 ? (
        <ul className="mt-2 space-y-1">
          {baseline.flags.slice(0, 5).map((flag, index) => (
            <li
              key={`${flag.code ?? "flag"}-${index}`}
              className="flex items-start gap-1.5 text-[11px] leading-relaxed text-slate-500"
            >
              <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-slate-300" />
              {flag.label}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-1.5 text-[11px] text-slate-400">
          No rule-based findings.
        </p>
      )}
    </div>
  );
}

function formatGeneratedAt(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "just now";
  // Fixed time zone keeps server and client markup identical.
  const formatted = new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
  }).format(date);
  return `${formatted} UTC`;
}
