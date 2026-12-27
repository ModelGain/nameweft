// NameWeft toolbar popup:
// 1. Toolbar fallback for the active eBay search tab (works even if eBay's page layout changes).
// 2. Instant offline local model name lookup across all bundled/cached brands with marketplace picker.
// 3. Preferences (enable/disable, unhide hidden sites, auto-update toggle) and dataset rollback.
import type { Dataset, Entity } from './core/dataset.ts';
import {
  buildAlternateSearchUrl,
  buildManualEbaySearchUrl,
  parseEbaySearchUrl,
  type ParsedEbaySearch,
} from './core/ebay.ts';
import {
  alternateQuery,
  alternatives,
  compile,
  entityLabel,
  lookup,
  matchQuery,
  type Compiled,
  type Option,
} from './core/match.ts';
import type { Request, Response, StateSummary } from './core/messages.ts';
import { BUNDLED_DATASET } from './core/seed.ts';
import { DEFAULT_MARKETPLACE } from './core/state.ts';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const QUICK_EXAMPLES = ['Canon Kiss X7', 'PowerShot SD1000', 'Lumix GX85', 'Sony A7 III'];

let currentCompiled: Compiled = compile(BUNDLED_DATASET);
let currentSummary: StateSummary | null = null;
let activeTabId: number | null = null;
let activeSearch: ParsedEbaySearch | null = null;

async function send(msg: Request): Promise<Response> {
  return (await chrome.runtime.sendMessage(msg)) as Response;
}

function setStatus(text: string, isError = false): void {
  const el = $('status');
  el.textContent = text;
  el.classList.toggle('is-error', isError);
}

function formatDateTime(ts: number | null): string {
  if (!ts) return 'Not checked yet';
  try {
    return new Date(ts).toLocaleString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return new Date(ts).toISOString();
  }
}

function kindBadgeLabel(entity: Entity): { label: string; isCode: boolean } {
  const allCode = entity.names.every((n) => n.kind === 'model-identifier');
  const allRegional = entity.names.every((n) => n.kind === 'regional-name');
  if (allCode) return { label: 'Model codes', isCode: true };
  if (allRegional) return { label: 'Regional names', isCode: false };
  return { label: 'Regional & codes', isCode: false };
}

function openSearchUrl(url: string, openInActiveTab: boolean): void {
  if (openInActiveTab && activeTabId !== null) {
    void chrome.tabs.update(activeTabId, { url });
    window.close();
  } else {
    void chrome.tabs.create({ url });
  }
}

function effectiveManualMarketplace(): string {
  const sel = $<HTMLSelectElement>('market-select');
  if (sel && sel.value) return sel.value;
  if (activeSearch && activeSearch.host !== '127.0.0.1') return activeSearch.host;
  return currentSummary?.preferences.defaultMarketplace ?? DEFAULT_MARKETPLACE;
}

function renderActiveTab(): void {
  const box = $('tab-section');
  box.replaceChildren();

  if (!activeSearch) {
    const p = document.createElement('p');
    p.className = 'muted';
    p.textContent =
      'Search any supported eBay site to see verified alternate model names automatically, or try an offline lookup below.';
    box.appendChild(p);

    const quick = document.createElement('div');
    quick.className = 'quick-examples';
    const lbl = document.createElement('span');
    lbl.className = 'quick-label';
    lbl.textContent = 'Try:';
    quick.appendChild(lbl);
    for (const sample of QUICK_EXAMPLES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sample-btn';
      btn.textContent = sample;
      btn.addEventListener('click', () => {
        const input = $<HTMLInputElement>('lookup-input');
        input.value = sample;
        renderLookup(sample);
        input.focus();
      });
      quick.appendChild(btn);
    }
    box.appendChild(quick);
    return;
  }

  const head = document.createElement('div');
  head.className = 'tab-query';
  const mkt = document.createElement('span');
  mkt.className = 'pill';
  mkt.textContent = activeSearch.marketplaceLabel;
  const q = document.createElement('span');
  q.className = 'query-text';
  q.textContent = activeSearch.query;
  head.append(mkt, q);
  box.appendChild(head);

  if (currentSummary?.preferences.hiddenHosts.includes(activeSearch.host)) {
    const note = document.createElement('div');
    note.className = 'inline-notice';
    const txt = document.createElement('span');
    txt.textContent = `Page bar hidden on ${activeSearch.host.replace(/^www\./, '')}.`;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'link-btn';
    btn.textContent = 'Show again';
    btn.addEventListener('click', () => {
      void updatePreferences({ unhideHost: activeSearch!.host });
    });
    note.append(txt, btn);
    box.appendChild(note);
  }

  const match = matchQuery(currentCompiled, activeSearch.query);
  if (match.status === 'none') {
    const p = document.createElement('p');
    p.className = 'muted';
    p.textContent = 'No verified alternate names matched this search.';
    box.appendChild(p);
    return;
  }

  if (match.status === 'match') {
    renderTabOption(box, match.option, activeSearch);
    return;
  }

  const viable = match.options.filter((o) => alternatives(o).length > 0);
  if (viable.length === 0) {
    const p = document.createElement('p');
    p.className = 'muted';
    p.textContent = 'All verified names for this model are already in your query.';
    box.appendChild(p);
    return;
  }

  const prompt = document.createElement('p');
  prompt.className = 'muted';
  prompt.textContent = 'Multiple models matched — choose one:';
  box.appendChild(prompt);

  const picker = document.createElement('div');
  picker.className = 'chips';
  for (const opt of viable) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'chip-btn';
    btn.textContent = opt.entity.names[opt.name]?.name ?? opt.entity.id;
    btn.addEventListener('click', () => {
      box.replaceChildren(head);
      renderTabOption(box, opt, activeSearch!);
    });
    picker.appendChild(btn);
  }
  box.appendChild(picker);
}

function renderTabOption(container: HTMLElement, opt: Option, search: ParsedEbaySearch): void {
  const alts = alternatives(opt);
  if (alts.length === 0) {
    const p = document.createElement('p');
    p.className = 'muted';
    p.textContent = 'All verified names for this model are already in your search.';
    container.appendChild(p);
    return;
  }

  const badge = kindBadgeLabel(opt.entity);
  const caption = document.createElement('p');
  caption.className = 'caption';
  caption.textContent = badge.isCode
    ? 'Also listed as (official model codes — keeps your current filters):'
    : 'Also sold as (regional marketing names — keeps your current filters):';
  container.appendChild(caption);

  const chips = document.createElement('div');
  chips.className = 'chips';
  const allowLocalhost = search.host === '127.0.0.1';

  for (const alt of alts) {
    const nextQuery = alternateQuery(currentCompiled, search.query, opt, alt.index);
    const href = buildAlternateSearchUrl(search.url, nextQuery, { allowLocalhost });
    if (!href) continue;

    const a = document.createElement('a');
    a.className = 'chip-link';
    a.href = href;
    a.title = `Search for "${nextQuery}"`;
    const main = document.createElement('strong');
    main.textContent = alt.name.name;
    const sub = document.createElement('small');
    sub.textContent = alt.name.markets.join(' / ');
    a.append(main, sub);
    a.addEventListener('click', (ev) => {
      if (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.button === 1) return;
      ev.preventDefault();
      openSearchUrl(href, true);
    });
    chips.appendChild(a);
  }
  container.appendChild(chips);
  container.appendChild(renderSourceBlock(opt.entity));
}

function renderSourceBlock(entity: Entity): HTMLDetailsElement {
  const details = document.createElement('details');
  details.className = 'evidence';

  const summary = document.createElement('summary');
  summary.textContent = `Evidence & scope · ${entityLabel(entity)}`;
  details.appendChild(summary);

  if (entity.note) {
    const note = document.createElement('p');
    note.className = 'ev-text';
    note.textContent = entity.note;
    details.appendChild(note);
  }

  if (entity.distinct_from.length > 0) {
    const distinctLabels = entity.distinct_from
      .map((id) => currentCompiled.entities.get(id))
      .filter((e): e is Entity => !!e)
      .map((e) => entityLabel(e));
    if (distinctLabels.length > 0) {
      const dist = document.createElement('p');
      dist.className = 'ev-text';
      dist.textContent = `Distinct from: ${distinctLabels.join('; ')}.`;
      details.appendChild(dist);
    }
  }

  const list = document.createElement('ul');
  list.className = 'ev-list';
  for (const src of entity.sources) {
    const li = document.createElement('li');
    const a = document.createElement('a');
    a.href = src.url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.textContent = src.publisher;
    li.append(a, document.createTextNode(` (${src.checked}): ${src.claim}`));
    list.appendChild(li);
  }
  details.appendChild(list);

  const allCode = entity.names.every((n) => n.kind === 'model-identifier');
  const scope = document.createElement('p');
  scope.className = 'ev-caution';
  scope.textContent = allCode
    ? 'Manufacturer model code and marketing name for the same product — never a substitute or guaranteed identical kit/firmware.'
    : 'Manufacturer regional names for the same product model — never a substitute or guaranteed identical SKU, menu language, voltage, or accessories.';
  details.appendChild(scope);

  return details;
}

function renderLookup(query: string): void {
  const results = $('lookup-results');
  results.replaceChildren();
  const trimmed = query.trim();
  if (!trimmed) {
    const p = document.createElement('p');
    p.className = 'muted';
    p.textContent =
      'Search locally across Canon, Panasonic Lumix, and Sony Alpha models (e.g. "Kiss X7", "SD1000", "GX85", "ILCE-7M3").';
    results.appendChild(p);
    return;
  }

  const hits = lookup(currentCompiled, trimmed, 6);
  if (hits.length === 0) {
    const p = document.createElement('p');
    p.className = 'muted';
    p.textContent =
      'No reviewed match in local dataset. Try a brand + model name (e.g. "Canon 100D", "Lumix TZ200", "Sony A6400").';
    results.appendChild(p);
    return;
  }

  const marketHost = effectiveManualMarketplace();

  for (const entity of hits) {
    const card = document.createElement('article');
    card.className = 'lookup-card';

    const head = document.createElement('div');
    head.className = 'lookup-head';
    const title = document.createElement('div');
    title.className = 'lookup-title';
    title.textContent = entityLabel(entity);
    const badge = kindBadgeLabel(entity);
    const pill = document.createElement('span');
    pill.className = badge.isCode ? 'pill pill-code' : 'pill';
    pill.textContent = badge.label;
    head.append(title, pill);
    card.appendChild(head);

    const chips = document.createElement('div');
    chips.className = 'chips';
    const brandName = currentCompiled.brands.get(entity.brand)?.name ?? '';

    for (const n of entity.names) {
      const searchStr = brandName ? `${brandName} ${n.search}` : n.search;
      const href = buildManualEbaySearchUrl(marketHost, searchStr);
      if (!href) continue;

      const a = document.createElement('a');
      a.className = 'chip-link';
      a.href = href;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      const main = document.createElement('strong');
      main.textContent = n.name;
      const sub = document.createElement('small');
      sub.textContent = n.markets.join(' / ');
      a.append(main, sub);
      chips.appendChild(a);
    }
    card.appendChild(chips);
    card.appendChild(renderSourceBlock(entity));
    results.appendChild(card);
  }
}

function renderSummary(summary: StateSummary): void {
  currentSummary = summary;

  const toggle = $<HTMLButtonElement>('toggle-enabled');
  toggle.setAttribute('aria-checked', String(summary.preferences.enabled));
  toggle.textContent = summary.preferences.enabled ? 'On' : 'Paused';

  const autoUpdate = $<HTMLInputElement>('auto-update');
  autoUpdate.checked = summary.preferences.autoUpdate;

  const marketSelect = $<HTMLSelectElement>('market-select');
  const preferred =
    activeSearch && activeSearch.host !== '127.0.0.1'
      ? activeSearch.host
      : summary.preferences.defaultMarketplace;
  if (marketSelect && Array.from(marketSelect.options).some((o) => o.value === preferred)) {
    marketSelect.value = preferred;
  }

  const meta = $('data-meta');
  const srcLabel = summary.update.source === 'remote' ? 'Cached static update' : 'Bundled offline seed';
  meta.textContent = `v${summary.update.activeVersion} · ${summary.entityCount} models (${summary.brandCount} brands) · ${srcLabel}`;

  const checkedEl = $('data-checked');
  checkedEl.textContent = `Last update check: ${formatDateTime(summary.update.lastCheckedAt)}`;

  const resetBtn = $<HTMLButtonElement>('reset-data');
  resetBtn.hidden = summary.update.source !== 'remote';

  const hiddenWrap = $('hidden-hosts');
  hiddenWrap.replaceChildren();
  if (summary.preferences.hiddenHosts.length > 0) {
    const label = document.createElement('span');
    label.className = 'muted';
    label.textContent = 'Hidden on: ';
    hiddenWrap.appendChild(label);
    for (const host of summary.preferences.hiddenHosts) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'link-btn';
      btn.textContent = `Restore ${host.replace(/^www\./, '')}`;
      btn.addEventListener('click', () => {
        void updatePreferences({ unhideHost: host });
      });
      hiddenWrap.appendChild(btn);
    }
  }

  if (summary.update.lastError) {
    setStatus(`Update note: ${summary.update.lastError} (using known-good local data).`, false);
  }
}

async function updatePreferences(patch: {
  enabled?: boolean;
  autoUpdate?: boolean;
  hideHost?: string;
  unhideHost?: string;
  defaultMarketplace?: string;
}): Promise<void> {
  const res = await send({ type: 'set-preferences', patch });
  if (!res.ok) {
    setStatus(res.error, true);
    return;
  }
  renderSummary(res.summary);
  renderActiveTab();
  renderLookup($<HTMLInputElement>('lookup-input').value);
}

async function refreshDatasetAndUi(): Promise<void> {
  const res = await send({ type: 'get-dataset' });
  if (!res.ok || !('dataset' in res)) {
    setStatus(res.ok ? 'Could not load dataset' : res.error, true);
    return;
  }
  currentCompiled = compile(res.dataset as Dataset);
  renderSummary(res.summary);
  renderActiveTab();
  renderLookup($<HTMLInputElement>('lookup-input').value);
}

async function detectActiveTab(): Promise<void> {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    activeTabId = tab?.id ?? null;
    if (tab?.url) {
      activeSearch = parseEbaySearchUrl(tab.url, { allowLocalhost: false });
    } else {
      activeSearch = null;
    }
  } catch {
    activeTabId = null;
    activeSearch = null;
  }
}

$('toggle-enabled').addEventListener('click', () => {
  const next = !(currentSummary?.preferences.enabled ?? true);
  void updatePreferences({ enabled: next });
});

$('auto-update').addEventListener('change', (ev) => {
  const checked = (ev.target as HTMLInputElement).checked;
  void updatePreferences({ autoUpdate: checked });
});

$('market-select').addEventListener('change', (ev) => {
  const nextHost = (ev.target as HTMLSelectElement).value;
  void updatePreferences({ defaultMarketplace: nextHost });
});

$('lookup-input').addEventListener('input', (ev) => {
  renderLookup((ev.target as HTMLInputElement).value);
});

$('check-updates').addEventListener('click', async () => {
  const btn = $<HTMLButtonElement>('check-updates');
  btn.disabled = true;
  setStatus('Checking static dataset manifest…');
  try {
    const res = await send({ type: 'check-updates' });
    if (!res.ok) {
      setStatus(res.error, true);
      return;
    }
    if ('changed' in res) {
      await refreshDatasetAndUi();
      if (res.error) {
        setStatus(`Update unavailable (${res.error}). Keeping known-good local data.`);
      } else if (res.changed) {
        setStatus(`Updated to dataset v${res.summary.update.activeVersion}.`);
      } else {
        setStatus(`Already up to date (v${res.summary.update.activeVersion}).`);
      }
    }
  } finally {
    btn.disabled = false;
  }
});

$('reset-data').addEventListener('click', async () => {
  const res = await send({ type: 'reset-data' });
  if (!res.ok) {
    setStatus(res.error, true);
    return;
  }
  await refreshDatasetAndUi();
  setStatus(`Reverted to bundled dataset v${res.summary.bundledVersion}.`);
});

void (async () => {
  await detectActiveTab();
  await refreshDatasetAndUi();
})();
