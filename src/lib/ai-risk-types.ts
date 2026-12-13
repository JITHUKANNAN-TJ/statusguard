/** Client-safe types shared by the AI risk service and the console panel. */

export type RiskLevelName = "LOW" | "MEDIUM" | "HIGH";

export type AiSignalSeverity = "info" | "watch" | "critical";

export interface AiRiskSignal {
  code: string;
  label: string;
  detail: string;
  severity: AiSignalSeverity;
}

export interface AiRiskRecommendation {
  action: string;
  owner: "OPS" | "HUB" | "RIDER" | "SUPPLIER";
  urgency: "NOW" | "TODAY" | "MONITOR";
}

export interface RiskBaseline {
  score: number;
  level: RiskLevelName;
  flags: Array<{ code?: string; label: string; action?: string }>;
}

export interface AiRiskView {
  id: string;
  riskScore: number;
  riskLevel: RiskLevelName;
  confidence: number;
  deliveryOutlook: string;
  summary: string;
  signals: AiRiskSignal[];
  recommendations: AiRiskRecommendation[];
  model: string;
  promptVersion: string;
  latencyMs: number;
  createdAt: string;
}
