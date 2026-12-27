// NameWeft MV3 background service worker.
// Stateless by design: every event loads and saves state through chrome.storage.local.
import { reviewedCount } from './core/dataset.ts';
import type { Request, Response, StateSummary } from './core/messages.ts';
import { BUNDLED_DATASET } from './core/seed.ts';
import {
  activeDataset,
  applyPreferencePatch,
  migrate,
  rollbackToBundled,
  type State,
} from './core/state.ts';
import { checkForDataUpdate } from './core/updater.ts';

const UPDATE_ALARM = 'nameweft-data-update';
const UPDATE_PERIOD_MINUTES = 24 * 60;

async function load(): Promise<State> {
  const raw = await chrome.storage.local.get('state');
  return migrate(raw.state, BUNDLED_DATASET);
}

async function save(state: State): Promise<void> {
  await chrome.storage.local.set({ state });
}

function summarize(state: State): StateSummary {
  const ds = activeDataset(state, BUNDLED_DATASET);
  return {
    schema: state.schema,
    preferences: state.preferences,
    update: {
      ...state.update,
      source: state.cachedDataset && state.cachedDataset.version > BUNDLED_DATASET.version ? 'remote' : 'bundled',
      activeVersion: ds.version,
    },
    bundledVersion: BUNDLED_DATASET.version,
    entityCount: reviewedCount(ds),
    brandCount: ds.brands.length,
  };
}

async function ensureAlarm(enabled: boolean): Promise<void> {
  if (!enabled) {
    await chrome.alarms.clear(UPDATE_ALARM);
    return;
  }
  const existing = await chrome.alarms.get(UPDATE_ALARM);
  if (!existing) {
    await chrome.alarms.create(UPDATE_ALARM, {
      delayInMinutes: UPDATE_PERIOD_MINUTES,
      periodInMinutes: UPDATE_PERIOD_MINUTES,
    });
  }
}

chrome.runtime.onInstalled.addListener((details) => {
  void load()
    .then(async (state) => {
      await save(state);
      await ensureAlarm(state.preferences.autoUpdate);
      await chrome.storage.local.set({
        lastInstall: {
          reason: details.reason,
          previousVersion: details.previousVersion ?? null,
        },
      });
    })
    .catch(() => {
      // Storage errors should never leave the service worker in an unhandled rejection state.
    });
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name !== UPDATE_ALARM) return;
  void load()
    .then(async (state) => {
      if (!state.preferences.autoUpdate) return;
      const result = await checkForDataUpdate(state, BUNDLED_DATASET);
      await save(result.state);
    })
    .catch(() => {
      // Keep last known-good state on unexpected errors.
    });
});

async function handle(msg: Request): Promise<Response> {
  switch (msg.type) {
    case 'get-state': {
      const state = await load();
      return { ok: true, summary: summarize(state) };
    }
    case 'get-dataset': {
      const state = await load();
      return {
        ok: true,
        dataset: activeDataset(state, BUNDLED_DATASET),
        summary: summarize(state),
      };
    }
    case 'set-preferences': {
      const state = applyPreferencePatch(await load(), msg.patch);
      await save(state);
      await ensureAlarm(state.preferences.autoUpdate);
      return { ok: true, summary: summarize(state) };
    }
    case 'check-updates': {
      const state = await load();
      const result = await checkForDataUpdate(state, BUNDLED_DATASET);
      await save(result.state);
      return {
        ok: true,
        changed: result.changed,
        upToDate: result.upToDate,
        error: result.error,
        summary: summarize(result.state),
      };
    }
    case 'reset-data': {
      const state = rollbackToBundled(await load(), BUNDLED_DATASET);
      await save(state);
      return { ok: true, summary: summarize(state) };
    }
  }
}

chrome.runtime.onMessage.addListener((msg: Request, sender, sendResponse: (r: Response) => void) => {
  if (sender.id !== chrome.runtime.id) return false;
  void handle(msg).then(sendResponse, (e: unknown) =>
    sendResponse({ ok: false, error: e instanceof Error ? e.message : String(e) })
  );
  return true;
});
