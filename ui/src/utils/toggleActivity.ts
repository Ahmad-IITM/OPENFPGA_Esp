import type { WaveformData, WaveSignal } from "../types";

export type HeatTier = "cool" | "warm" | "hot";

export interface SignalToggleActivity {
  signalId: string;
  signalName: string;
  transitions: number;
  sampleCount: number;
  /** Switching activity factor (transitions / sampleCount), clamped to 0..1. */
  alpha: number;
  /** Activity normalized against the hottest signal in the waveform (0..1). */
  normalized: number;
  tier: HeatTier;
}

export interface WaveformToggleSummary {
  windowStart: number;
  windowEnd: number;
  sampleCount: number;
  maxTransitions: number;
  avgAlpha: number;
  hotCount: number;
  warmCount: number;
  coolCount: number;
  signals: SignalToggleActivity[];
  bySignalId: Record<string, SignalToggleActivity>;
  bySignalName: Record<string, SignalToggleActivity>;
}

export interface ToggleActivityOptions {
  /** Inclusive start time of the analysis window (defaults to 0). */
  windowStart?: number;
  /** Inclusive end time of the analysis window (defaults to waveform.end_time). */
  windowEnd?: number;
  /** Optional explicit denominator (total sample cycles in the window). */
  sampleCount?: number;
}

export interface HeatTierStyle {
  tier: HeatTier;
  label: string;
  color: string;
  bgColor: string;
  borderColor: string;
  barGradient: string;
}

export function classifyHeatTier(
  normalized: number,
  transitions: number
): HeatTier {
  if (transitions <= 0 || normalized < 0.33) return "cool";
  if (normalized < 0.67) return "warm";
  return "hot";
}

export function getHeatTierStyle(tier: HeatTier): HeatTierStyle {
  switch (tier) {
    case "hot":
      return {
        tier,
        label: "HOT",
        color: "#f87171",
        bgColor: "rgba(239, 68, 68, 0.16)",
        borderColor: "rgba(239, 68, 68, 0.45)",
        barGradient: "linear-gradient(90deg, #f59e0b 0%, #ef4444 100%)",
      };
    case "warm":
      return {
        tier,
        label: "WARM",
        color: "#fbbf24",
        bgColor: "rgba(245, 158, 11, 0.16)",
        borderColor: "rgba(245, 158, 11, 0.42)",
        barGradient: "linear-gradient(90deg, #38bdf8 0%, #f59e0b 100%)",
      };
    case "cool":
    default:
      return {
        tier: "cool",
        label: "COOL",
        color: "#38bdf8",
        bgColor: "rgba(56, 189, 248, 0.12)",
        borderColor: "rgba(56, 189, 248, 0.35)",
        barGradient: "linear-gradient(90deg, #1d4ed8 0%, #38bdf8 100%)",
      };
  }
}

/** Count value transitions inside `(windowStart, windowEnd]` using the value active at `windowStart` as baseline. */
export function countSignalTransitions(
  signal: WaveSignal,
  windowStart: number,
  windowEnd: number
): number {
  const sorted = signal.transitions;
  if (sorted.length <= 1) return 0;

  let baseline: string | null = null;
  let count = 0;
  for (let i = 0; i < sorted.length; i++) {
    const [t, val] = sorted[i];
    if (t > windowEnd) break;
    if (t <= windowStart) {
      baseline = val;
      continue;
    }
    if (baseline === null) {
      baseline = val;
    } else if (val !== baseline) {
      count += 1;
      baseline = val;
    }
  }
  return count;
}

/** Compute switching activity metrics for a single signal trace. */
export function computeSignalToggleActivity(
  signal: WaveSignal,
  windowStart: number,
  windowEnd: number,
  sampleCount: number,
  maxTransitions?: number
): SignalToggleActivity {
  const safeSamples = Math.max(1, sampleCount);
  const transitions = countSignalTransitions(signal, windowStart, windowEnd);
  const alpha = Math.min(1, transitions / safeSamples);
  const denom =
    maxTransitions !== undefined && maxTransitions > 0 ? maxTransitions : safeSamples;
  const normalized = transitions <= 0 ? 0 : Math.min(1, transitions / denom);
  const tier = classifyHeatTier(normalized, transitions);

  return {
    signalId: signal.id,
    signalName: signal.name,
    transitions,
    sampleCount: safeSamples,
    alpha,
    normalized,
    tier,
  };
}

/** Compute per-signal switching activity and summary counts for a full waveform. */
export function computeWaveformToggleActivity(
  waveform: WaveformData | null,
  options?: ToggleActivityOptions
): WaveformToggleSummary {
  if (!waveform || waveform.signals.length === 0) {
    return {
      windowStart: options?.windowStart ?? 0,
      windowEnd: options?.windowEnd ?? 0,
      sampleCount: 1,
      maxTransitions: 0,
      avgAlpha: 0,
      hotCount: 0,
      warmCount: 0,
      coolCount: 0,
      signals: [],
      bySignalId: {},
      bySignalName: {},
    };
  }

  const windowStart = Math.max(0, options?.windowStart ?? 0);
  const windowEnd = Math.max(windowStart, options?.windowEnd ?? waveform.end_time);

  let sampleCount = options?.sampleCount ?? 0;
  if (sampleCount <= 0) {
    const timestamps = new Set<number>();
    for (const sig of waveform.signals) {
      for (const [t] of sig.transitions) {
        if (t >= windowStart && t <= windowEnd) {
          timestamps.add(t);
        }
      }
    }
    sampleCount =
      timestamps.size > 1
        ? timestamps.size - 1
        : Math.max(1, windowEnd - windowStart);
  }

  const rawCounts = waveform.signals.map((sig) => ({
    sig,
    transitions: countSignalTransitions(sig, windowStart, windowEnd),
  }));
  const maxTransitions = rawCounts.reduce(
    (max, item) => (item.transitions > max ? item.transitions : max),
    0
  );

  const bySignalId: Record<string, SignalToggleActivity> = {};
  const bySignalName: Record<string, SignalToggleActivity> = {};
  const signals: SignalToggleActivity[] = [];
  let alphaSum = 0;
  let hotCount = 0;
  let warmCount = 0;
  let coolCount = 0;

  for (const { sig, transitions } of rawCounts) {
    const alpha = Math.min(1, transitions / Math.max(1, sampleCount));
    const normalized =
      maxTransitions > 0 ? Math.min(1, transitions / maxTransitions) : 0;
    const tier = classifyHeatTier(normalized, transitions);

    const entry: SignalToggleActivity = {
      signalId: sig.id,
      signalName: sig.name,
      transitions,
      sampleCount: Math.max(1, sampleCount),
      alpha,
      normalized,
      tier,
    };

    signals.push(entry);
    bySignalId[sig.id] = entry;
    bySignalName[sig.name] = entry;
    alphaSum += alpha;
    if (tier === "hot") hotCount += 1;
    else if (tier === "warm") warmCount += 1;
    else coolCount += 1;
  }

  return {
    windowStart,
    windowEnd,
    sampleCount: Math.max(1, sampleCount),
    maxTransitions,
    avgAlpha: signals.length > 0 ? alphaSum / signals.length : 0,
    hotCount,
    warmCount,
    coolCount,
    signals,
    bySignalId,
    bySignalName,
  };
}

/** Compact label for activity badges in WaveformIlaView signal rows. */
export function formatActivityBadge(activity: SignalToggleActivity): string {
  const pct = Math.round(activity.alpha * 100);
  return `${activity.transitions}t · ${pct}%`;
}

/** Inline style object for an activity heatmap bar inside a signal row. */
export function getToggleActivityBarStyle(activity: SignalToggleActivity): {
  width: string;
  background: string;
  opacity: number;
} {
  const tierStyle = getHeatTierStyle(activity.tier);
  const pct =
    activity.transitions <= 0
      ? 4
      : Math.max(8, Math.round(activity.normalized * 100));
  return {
    width: `${pct}%`,
    background: tierStyle.barGradient,
    opacity: activity.transitions <= 0 ? 0.35 : 0.9,
  };
}

/** Detailed tooltip text for a signal's switching activity badge/bar. */
export function formatActivityTooltip(activity: SignalToggleActivity): string {
  const style = getHeatTierStyle(activity.tier);
  return `${activity.signalName}: ${activity.transitions} transitions / ${activity.sampleCount} samples (alpha=${activity.alpha.toFixed(2)}, ${style.label})`;
}
