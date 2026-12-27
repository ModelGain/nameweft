import type { Dataset } from './dataset.ts';
import type { PreferencePatch, Preferences, UpdateMeta } from './state.ts';

export type Request =
  | { type: 'get-state' }
  | { type: 'get-dataset' }
  | { type: 'set-preferences'; patch: PreferencePatch }
  | { type: 'check-updates' }
  | { type: 'reset-data' };

export interface StateSummary {
  schema: number;
  preferences: Preferences;
  update: UpdateMeta;
  bundledVersion: number;
  entityCount: number;
  brandCount: number;
}

export type Response =
  | { ok: true; summary: StateSummary }
  | { ok: true; dataset: Dataset; summary: StateSummary }
  | { ok: true; changed: boolean; upToDate: boolean; error: string | null; summary: StateSummary }
  | { ok: false; error: string };
