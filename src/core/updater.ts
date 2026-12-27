// Whitelisted, schema-validated, checksum-verified static dataset updater.
// Fetches only a fixed static manifest and immutable versioned JSON from modelgain.github.io;
// never transmits user search queries, URLs, credentials or telemetry. On any failure or bad
// release, the last known-good dataset (cached or bundled) is retained atomically.
import {
  DATA_FORMAT,
  MAX_DATASET_BYTES,
  MAX_MANIFEST_BYTES,
  reviewedCount,
  validateDataset,
  validateManifest,
  type Dataset,
} from './dataset.ts';
import { activeDataset, type State } from './state.ts';

export const DATA_ORIGIN = 'https://modelgain.github.io';
export const DATA_BASE_PATH = '/nameweft/data/';
export const MANIFEST_URL = 'https://modelgain.github.io/nameweft/data/manifest.json';
export const FETCH_TIMEOUT_MS = 10_000;

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export interface UpdateResult {
  changed: boolean;
  upToDate: boolean;
  error: string | null;
  state: State;
}

async function readBoundedBytes(res: Response, maxBytes: number): Promise<Uint8Array> {
  const lenHeader = res.headers.get('content-length');
  if (lenHeader !== null) {
    const declared = Number(lenHeader);
    if (Number.isFinite(declared) && declared > maxBytes) {
      throw new Error(`response exceeds ${maxBytes} byte limit`);
    }
  }
  if (!res.body) {
    const buf = new Uint8Array(await res.arrayBuffer());
    if (buf.byteLength > maxBytes) throw new Error(`response exceeds ${maxBytes} byte limit`);
    return buf;
  }
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw new Error(`response exceeds ${maxBytes} byte limit`);
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.byteLength;
  }
  return out;
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const digest = await crypto.subtle.digest('SHA-256', copy.buffer);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

async function fetchStaticBytes(url: string, maxBytes: number, fetchFn: FetchLike): Promise<Uint8Array> {
  const parsed = new URL(url);
  if (parsed.origin !== DATA_ORIGIN || !parsed.pathname.startsWith(DATA_BASE_PATH)) {
    throw new Error('blocked non-allowlisted update URL');
  }
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetchFn(parsed.href, {
      method: 'GET',
      credentials: 'omit',
      redirect: 'error',
      mode: 'cors',
      signal: ac.signal,
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return await readBoundedBytes(res, maxBytes);
  } finally {
    clearTimeout(timer);
  }
}

function recordFailure(state: State, now: number, reason: string): UpdateResult {
  const cleanReason = reason.slice(0, 160);
  return {
    changed: false,
    upToDate: false,
    error: cleanReason,
    state: {
      ...state,
      update: {
        ...state.update,
        lastCheckedAt: now,
        lastError: cleanReason,
      },
    },
  };
}

export async function checkForDataUpdate(
  currentState: State,
  bundled: Dataset,
  fetchFn: FetchLike = fetch,
  now: number = Date.now()
): Promise<UpdateResult> {
  const active = activeDataset(currentState, bundled);
  let manifestBytes: Uint8Array;
  try {
    manifestBytes = await fetchStaticBytes(MANIFEST_URL, MAX_MANIFEST_BYTES, fetchFn);
  } catch (e) {
    return recordFailure(currentState, now, `Manifest unavailable (${e instanceof Error ? e.message : String(e)})`);
  }

  let manifestJson: unknown;
  try {
    manifestJson = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(manifestBytes));
  } catch {
    return recordFailure(currentState, now, 'Manifest JSON could not be parsed');
  }

  const mCheck = validateManifest(manifestJson);
  if (!mCheck.ok) {
    return recordFailure(currentState, now, `Manifest rejected: ${mCheck.errors[0]}`);
  }
  const manifest = mCheck.manifest;
  if (manifest.format !== DATA_FORMAT) {
    return recordFailure(currentState, now, 'Unsupported dataset format');
  }
  if (manifest.version <= active.version) {
    return {
      changed: false,
      upToDate: true,
      error: null,
      state: {
        ...currentState,
        update: {
          ...currentState.update,
          lastCheckedAt: now,
          lastError: null,
        },
      },
    };
  }

  const dataUrl = `${DATA_ORIGIN}${DATA_BASE_PATH}${manifest.file}`;
  let dataBytes: Uint8Array;
  try {
    dataBytes = await fetchStaticBytes(dataUrl, Math.min(MAX_DATASET_BYTES, manifest.bytes), fetchFn);
  } catch (e) {
    return recordFailure(currentState, now, `Dataset download failed (${e instanceof Error ? e.message : String(e)})`);
  }

  if (dataBytes.byteLength !== manifest.bytes) {
    return recordFailure(currentState, now, 'Dataset size did not match manifest');
  }

  const actualSha = await sha256Hex(dataBytes);
  if (actualSha !== manifest.sha256) {
    return recordFailure(currentState, now, 'Dataset SHA-256 checksum mismatch');
  }

  let parsedData: unknown;
  try {
    parsedData = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(dataBytes));
  } catch {
    return recordFailure(currentState, now, 'Dataset JSON could not be parsed');
  }

  const dCheck = validateDataset(parsedData);
  if (!dCheck.ok) {
    return recordFailure(currentState, now, `Dataset rejected: ${dCheck.errors[0]}`);
  }
  if (dCheck.data.version !== manifest.version) {
    return recordFailure(currentState, now, 'Dataset version did not match manifest');
  }
  if (reviewedCount(dCheck.data) !== manifest.entities) {
    return recordFailure(currentState, now, 'Dataset entity count did not match manifest');
  }

  return {
    changed: true,
    upToDate: true,
    error: null,
    state: {
      ...currentState,
      cachedDataset: dCheck.data,
      update: {
        lastCheckedAt: now,
        lastUpdatedAt: now,
        lastError: null,
        source: 'remote',
        activeVersion: dCheck.data.version,
        activeSha256: actualSha,
      },
    },
  };
}
