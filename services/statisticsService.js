// services/statisticsService.js
// Motor de estatísticas descritivas - apenas resultados históricos anteriores.
// NÃO constitui previsão nem sinal de aposta para rondas futuras.

import { round2 } from './storageService.js';

export function computeStatistics(rounds, windowSize = 50) {
  const list = Array.isArray(rounds) ? rounds : [];
  const valid = list.filter((r) => typeof r?.value === 'number' && Number.isFinite(r.value) && r.value >= 1);
  const sliced = windowSize > 0 ? valid.slice(-windowSize) : valid;
  const total = sliced.length;

  const detectedCount = sliced.filter((r) => r.source === 'detected' && !r.confirmed).length;
  const confirmedCount = sliced.filter((r) => r.confirmed || r.source === 'manual').length;

  if (total === 0) {
    return {
      total: 0,
      totalStored: valid.length,
      detectedCount: 0,
      confirmedCount: 0,
      average: 0,
      median: 0,
      max: 0,
      min: 0,
      buckets: {
        low: { label: '< 1.50x', count: 0, percent: 0 },
        midLow: { label: '1.50x – 2.00x', count: 0, percent: 0 },
        midHigh: { label: '2.00x – 5.00x', count: 0, percent: 0 },
        high: { label: '≥ 5.00x', count: 0, percent: 0 }
      },
      series: [],
      disclaimer: 'Estatísticas exclusivamente descritivas de rondas anteriores. Cada ronda é independente e não pode ser prevista.'
    };
  }

  let sum = 0;
  let max = -Infinity;
  let min = Infinity;
  let low = 0;
  let midLow = 0;
  let midHigh = 0;
  let high = 0;

  const values = [];
  for (const r of sliced) {
    const v = r.value;
    values.push(v);
    sum += v;
    if (v > max) max = v;
    if (v < min) min = v;

    if (v < 1.5) low += 1;
    else if (v < 2.0) midLow += 1;
    else if (v < 5.0) midHigh += 1;
    else high += 1;
  }

  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];

  const pct = (c) => round2((c / total) * 100);

  return {
    total,
    totalStored: valid.length,
    detectedCount,
    confirmedCount,
    average: round2(sum / total),
    median: round2(median),
    max: round2(max),
    min: round2(min),
    buckets: {
      low: { label: '< 1.50x', count: low, percent: pct(low) },
      midLow: { label: '1.50x – 2.00x', count: midLow, percent: pct(midLow) },
      midHigh: { label: '2.00x – 5.00x', count: midHigh, percent: pct(midHigh) },
      high: { label: '≥ 5.00x', count: high, percent: pct(high) }
    },
    series: sliced.map((r) => ({
      value: r.value,
      confirmed: Boolean(r.confirmed),
      source: r.source,
      detectedAt: r.detectedAt
    })),
    disclaimer: 'Estatísticas exclusivamente descritivas de rondas anteriores. Cada ronda é independente e não pode ser prevista.'
  };
}
