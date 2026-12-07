import type { WaveformData, WaveSignal } from "../types";

/**
 * Append `next` waveform ahead of `prev`, shifting `next` transitions by `prev.end_time`
 * so repeated simulation runs accumulate sequentially like Vivado's `run <time>`.
 */
export function mergeWaveformsSequential(
  prev: WaveformData | null,
  next: WaveformData,
  sampleGap: number = 0
): WaveformData {
  if (!prev || prev.signals.length === 0) {
    return next;
  }

  const offset = prev.end_time + sampleGap;
  const newEndTime = offset + next.end_time;

  const nextByName = new Map<string, WaveSignal>();
  for (const s of next.signals) {
    nextByName.set(s.name, s);
  }

  const mergedSignals: WaveSignal[] = [];
  const seen = new Set<string>();

  for (const prevSig of prev.signals) {
    seen.add(prevSig.name);
    const transitions: Array<[number, string]> = [...prevSig.transitions];
    const lastPrevVal =
      transitions.length > 0 ? transitions[transitions.length - 1][1] : "0";

    const nextSig = nextByName.get(prevSig.name);
    if (nextSig) {
      for (const [t, val] of nextSig.transitions) {
        const shiftedT = offset + t;
        const curLast =
          transitions.length > 0 ? transitions[transitions.length - 1] : null;
        if (curLast && curLast[0] === shiftedT) {
          transitions[transitions.length - 1] = [shiftedT, val];
        } else if (!curLast || curLast[1] !== val) {
          transitions.push([shiftedT, val]);
        }
      }
    } else if (transitions.length === 0) {
      transitions.push([0, lastPrevVal]);
    }

    mergedSignals.push({
      ...prevSig,
      transitions,
    });
  }

  for (const nextSig of next.signals) {
    if (seen.has(nextSig.name)) continue;
    const defaultInit = nextSig.width > 1 ? "0".repeat(nextSig.width) : "0";
    const transitions: Array<[number, string]> = [[0, defaultInit]];
    for (const [t, val] of nextSig.transitions) {
      const shiftedT = offset + t;
      const curLast = transitions[transitions.length - 1];
      if (curLast[0] === shiftedT) {
        transitions[transitions.length - 1] = [shiftedT, val];
      } else if (curLast[1] !== val) {
        transitions.push([shiftedT, val]);
      }
    }
    mergedSignals.push({
      ...nextSig,
      transitions,
    });
  }

  return {
    timescale: next.timescale || prev.timescale,
    end_time: newEndTime,
    signals: mergedSignals,
  };
}
