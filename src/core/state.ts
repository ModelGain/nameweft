// Pure, unit-tested state model for NameWeft.
// The MV3 service worker is stateless; all preferences and cached validated datasets live in
// chrome.storage.local and are normalised through migrate().
import { validateDataset, type Dataset } from './dataset.ts';
import { SUPPORTED_EBAY_HOSTS } from './ebay.ts';

export const SCHEMA_VERSION = 3 as const;
export const MAX_HIDDEN_HOSTS = 20;
export const DEFAULT_MARKETPLACE = 'www.ebay.com';

export interface Preferences {
  enabled: boolean;
  autoUpdate: boolean;
  hiddenHosts: string[];
  defaultMarketplace: string;
}

export interface UpdateMeta {
  lastCheckedAt: number | null;
  lastUpdatedAt: number | null;
  lastError: string | null;
  source: 'bundled' | 'remote';
  activeVersion: number;
  activeSha256: string | null;
}

export interface State {
  schema: typeof SCHEMA_VERSION;
  preferences: Preferences;
  cachedDataset: Dataset | null;
  update: UpdateMeta;
}

export function defaultState(bundledVersion: number): State {
  return {
    schema: SCHEMA_VERSION,
    preferences: {
      enabled: true,
      autoUpdate: true,
      hiddenHosts: [],
      defaultMarketplace: DEFAULT_MARKETPLACE,
    },
    cachedDataset: null,
    update: {
      lastCheckedAt: null,
      lastUpdatedAt: null,
      lastError: null,
      source: 'bundled',
      activeVersion: bundledVersion,
      activeSha256: null,
    },
  };
}

function sanitizeMarketplace(raw: unknown): string {
  if (typeof raw === 'string') {
    const h = raw.trim().toLowerCase();
    if (SUPPORTED_EBAY_HOSTS.has(h)) return h;
  }
  return DEFAULT_MARKETPLACE;
}

function sanitizeHostList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const h = item.trim().toLowerCase();
    if (!h || seen.has(h)) continue;
    if (SUPPORTED_EBAY_HOSTS.has(h) || h === '127.0.0.1') {
      seen.add(h);
      out.push(h);
      if (out.length >= MAX_HIDDEN_HOSTS) break;
    }
  }
  return out;
}

function finiteOrNull(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null;
}

function shortErrorOrNull(v: unknown): string | null {
  return typeof v === 'string' && v.trim() ? v.trim().slice(0, 180) : null;
}

/**
 * Normalises any stored value (missing, corrupt, legacy schema 1/2, or schema 3) into a valid
 * State. Always enforces dataset validation and supersedes stale cached datasets when a newer
 * bundled dataset ships with an extension upgrade.
 */
export function migrate(raw: unknown, bundled: Dataset): State {
  const base = defaultState(bundled.version);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base;

  const r = raw as Record<string, unknown>;
  // Legacy schemas 1 or 2 from early scaffold: cleanly upgrade to schema 3 defaults.
  if (r.schema !== SCHEMA_VERSION) {
    return base;
  }

  const rawPrefs = r.preferences && typeof r.preferences === 'object' ? (r.preferences as Record<string, unknown>) : {};
  const preferences: Preferences = {
    enabled: typeof rawPrefs.enabled === 'boolean' ? rawPrefs.enabled : true,
    autoUpdate: typeof rawPrefs.autoUpdate === 'boolean' ? rawPrefs.autoUpdate : true,
    hiddenHosts: sanitizeHostList(rawPrefs.hiddenHosts),
    defaultMarketplace: sanitizeMarketplace(rawPrefs.defaultMarketplace),
  };

  let cachedDataset: Dataset | null = null;
  if (r.cachedDataset !== null && r.cachedDataset !== undefined) {
    const validated = validateDataset(r.cachedDataset);
    if (validated.ok && validated.data.version > bundled.version) {
      cachedDataset = validated.data;
    }
  }

  const rawUpd = r.update && typeof r.update === 'object' ? (r.update as Record<string, unknown>) : {};
  const useRemote = cachedDataset !== null;
  const sha = typeof rawUpd.activeSha256 === 'string' && /^[a-f0-9]{64}$/.test(rawUpd.activeSha256)
    ? rawUpd.activeSha256
    : null;

  return {
    schema: SCHEMA_VERSION,
    preferences,
    cachedDataset,
    update: {
      lastCheckedAt: finiteOrNull(rawUpd.lastCheckedAt),
      lastUpdatedAt: useRemote ? finiteOrNull(rawUpd.lastUpdatedAt) : null,
      lastError: shortErrorOrNull(rawUpd.lastError),
      source: useRemote ? 'remote' : 'bundled',
      activeVersion: useRemote ? cachedDataset!.version : bundled.version,
      activeSha256: useRemote ? sha : null,
    },
  };
}

/** Returns the active validated dataset: newer remote cache if valid, else bundled seed. */
export function activeDataset(state: State, bundled: Dataset): Dataset {
  if (state.cachedDataset && state.cachedDataset.version > bundled.version) {
    return state.cachedDataset;
  }
  return bundled;
}

export interface PreferencePatch {
  enabled?: boolean;
  autoUpdate?: boolean;
  hideHost?: string;
  unhideHost?: string;
  defaultMarketplace?: string;
}

export function applyPreferencePatch(state: State, patch: PreferencePatch): State {
  let hiddenHosts = [...state.preferences.hiddenHosts];
  if (patch.hideHost) {
    const h = patch.hideHost.trim().toLowerCase();
    if ((SUPPORTED_EBAY_HOSTS.has(h) || h === '127.0.0.1') && !hiddenHosts.includes(h)) {
      hiddenHosts = [h, ...hiddenHosts].slice(0, MAX_HIDDEN_HOSTS);
    }
  }
  if (patch.unhideHost) {
    const h = patch.unhideHost.trim().toLowerCase();
    hiddenHosts = hiddenHosts.filter((x) => x !== h);
  }
  const defaultMarketplace =
    patch.defaultMarketplace !== undefined
      ? sanitizeMarketplace(patch.defaultMarketplace)
      : state.preferences.defaultMarketplace;
  return {
    ...state,
    preferences: {
      enabled: typeof patch.enabled === 'boolean' ? patch.enabled : state.preferences.enabled,
      autoUpdate: typeof patch.autoUpdate === 'boolean' ? patch.autoUpdate : state.preferences.autoUpdate,
      hiddenHosts,
      defaultMarketplace,
    },
  };
}

/** Rolls back to the bundled seed dataset while preserving user preferences. */
export function rollbackToBundled(state: State, bundled: Dataset): State {
  return {
    ...state,
    cachedDataset: null,
    update: {
      lastCheckedAt: state.update.lastCheckedAt,
      lastUpdatedAt: null,
      lastError: null,
      source: 'bundled',
      activeVersion: bundled.version,
      activeSha256: null,
    },
  };
}
