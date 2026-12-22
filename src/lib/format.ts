export function formatMs(value: number | null | undefined): string {
  if (value === null || value === undefined) return '–';
  return value >= 1000 ? `${(value / 1000).toFixed(2)} s` : `${Math.round(value)} ms`;
}

export function formatUsd(value: number | undefined): string {
  if (!value) return '$0.0000';
  return `$${value.toFixed(value < 0.01 ? 4 : 3)}`;
}

export function percentile(values: number[], p: number): number | null {
  const sorted = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (sorted.length === 0) return null;
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[index]!;
}

export const uid = (() => {
  let counter = 0;
  return (prefix = 'id') => `${prefix}-${Date.now().toString(36)}-${(counter++).toString(36)}`;
})();
