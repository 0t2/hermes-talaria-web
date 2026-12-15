export interface Usage {
  input?: number;
  output?: number;
  reasoning?: number;
  total?: number;
  calls?: number;
  context_used?: number;
  context_max?: number;
  context_percent?: number;
  context_estimated?: boolean;
  compressions?: number;
  cache_hit_pct?: number;
  avg_tps?: number;
  model?: string;
}

/** Usage updates can lack the context numbers: absent means unknown, so keep the last ones. */
export function mergeUsage(prev: Usage | null, next: Usage): Usage {
  return { ...(prev ?? {}), ...Object.fromEntries(Object.entries(next).filter(([, v]) => v !== undefined && v !== null)) };
}
