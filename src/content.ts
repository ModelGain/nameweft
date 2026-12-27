// NameWeft content script for supported eBay desktop search pages.
// Non-destructive: renders an isolated Shadow DOM "Also sold as" region only when a
// deterministic match and at least one real alternate name exist. Never alters existing
// eBay links, cookies, forms, or auto-navigates.
import type { Dataset, Entity } from './core/dataset.ts';
import { buildAlternateSearchUrl, parseEbaySearchUrl, type ParsedEbaySearch } from './core/ebay.ts';
import {
  alternateQuery,
  alternatives,
  compile,
  entityLabel,
  matchQuery,
  type Compiled,
  type Option,
} from './core/match.ts';
import type { Request, Response } from './core/messages.ts';
import { BUNDLED_DATASET } from './core/seed.ts';

const HOST_ID = 'nameweft-search-hint-host';
const REPORT_ERROR_URL =
  'https://github.com/ModelGain/nameweft/issues/new?template=report-error.yml';

const SHADOW_CSS = `
:host {
  all: initial;
  display: block;
  margin: 0 0 12px 0;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
  color: #181613;
  box-sizing: border-box;
  --nw-canvas: #faf8f4;
  --nw-surface: #ffffff;
  --nw-quiet: #f1ece3;
  --nw-hover: #e7e0d3;
  --nw-border: #d7cfc2;
  --nw-ink: #181613;
  --nw-ink-2: #47423b;
  --nw-muted: #5e584f;
  --nw-accent: #1b3b6f;
  --nw-accent-dark: #12294d;
  --nw-accent-soft: #edf2f9;
  --nw-weft: #c25521;
}
:host(.is-dark) {
  --nw-canvas: #1a1e26;
  --nw-surface: #232833;
  --nw-quiet: #2b313e;
  --nw-hover: #353c4c;
  --nw-border: #3d4556;
  --nw-ink: #f3efe8;
  --nw-ink-2: #c9c2b8;
  --nw-muted: #a69f94;
  --nw-accent: #82aeeb;
  --nw-accent-dark: #a6c7f5;
  --nw-accent-soft: #1f2e45;
  --nw-weft: #ec966c;
}
*, *::before, *::after {
  box-sizing: border-box;
}
.nw-sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}
.nw-bar {
  background: var(--nw-canvas);
  border: 1px solid var(--nw-border);
  border-left: 3px solid var(--nw-accent);
  border-radius: 9px;
  padding: 10px 14px;
  color: var(--nw-ink);
  font-size: 13px;
  line-height: 1.45;
  max-width: 100%;
  overflow-wrap: anywhere;
}
.nw-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 10px;
}
.nw-lead {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-weight: 700;
  color: var(--nw-ink);
  white-space: nowrap;
}
.nw-mark {
  display: inline-block;
  width: 16px;
  height: 16px;
  flex: 0 0 16px;
}
.nw-scope {
  display: inline-block;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.02em;
  color: var(--nw-ink-2);
  background: var(--nw-quiet);
  border: 1px solid var(--nw-border);
  border-radius: 999px;
  padding: 1px 8px;
  white-space: nowrap;
}
.nw-scope.is-code {
  color: var(--nw-accent);
  background: var(--nw-accent-soft);
  border-color: color-mix(in srgb, var(--nw-accent) 32%, var(--nw-border));
}
.nw-chips {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 8px;
  flex: 1 1 220px;
  min-width: 0;
}
.nw-chip {
  display: inline-flex;
  align-items: baseline;
  gap: 6px;
  padding: 5px 10px;
  border-radius: 7px;
  border: 1px solid var(--nw-accent);
  background: var(--nw-surface);
  color: var(--nw-accent);
  text-decoration: none;
  font-weight: 600;
  font-size: 13px;
  line-height: 1.3;
  max-width: 100%;
}
.nw-chip:hover {
  background: var(--nw-accent-soft);
  border-color: var(--nw-accent-dark);
  color: var(--nw-accent-dark);
  text-decoration: underline;
}
.nw-chip:focus-visible,
.nw-btn:focus-visible,
.nw-pick:focus-visible,
.nw-src-link:focus-visible {
  outline: 2px solid var(--nw-accent);
  outline-offset: 2px;
}
.nw-market {
  font-size: 11px;
  font-weight: 500;
  color: var(--nw-muted);
}
.nw-actions {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
  margin-left: auto;
}
.nw-btn {
  appearance: none;
  background: transparent;
  border: 1px solid transparent;
  border-radius: 6px;
  padding: 4px 8px;
  font: inherit;
  font-size: 12px;
  font-weight: 500;
  color: var(--nw-ink-2);
  cursor: pointer;
  white-space: nowrap;
}
.nw-btn:hover {
  background: var(--nw-quiet);
  color: var(--nw-ink);
}
.nw-btn[aria-expanded="true"] {
  background: var(--nw-hover);
  color: var(--nw-ink);
}
.nw-pick {
  appearance: none;
  background: var(--nw-surface);
  border: 1px solid var(--nw-border);
  border-radius: 7px;
  padding: 5px 10px;
  font: inherit;
  font-size: 12.5px;
  font-weight: 600;
  color: var(--nw-ink);
  cursor: pointer;
}
.nw-pick:hover {
  border-color: var(--nw-accent);
  background: var(--nw-accent-soft);
  color: var(--nw-accent);
}
.nw-sub {
  margin: 6px 0 0 0;
  font-size: 12px;
  color: var(--nw-muted);
}
.nw-evidence {
  margin-top: 10px;
  padding-top: 10px;
  border-top: 1px solid var(--nw-border);
  font-size: 12px;
  color: var(--nw-ink-2);
}
.nw-evidence[hidden] {
  display: none;
}
.nw-ev-title {
  font-weight: 600;
  color: var(--nw-ink);
  margin: 0 0 4px 0;
}
.nw-ev-note {
  margin: 4px 0;
}
.nw-ev-caution {
  margin: 7px 0 0 0;
  padding: 7px 10px;
  background: var(--nw-quiet);
  border-left: 2px solid var(--nw-weft);
  border-radius: 5px;
  color: var(--nw-ink-2);
}
.nw-ev-sources {
  margin: 6px 0 0 0;
  padding-left: 18px;
}
.nw-ev-sources li {
  margin: 3px 0;
}
.nw-ev-foot {
  margin: 7px 0 0 0;
  font-size: 11.5px;
  color: var(--nw-muted);
}
.nw-src-link {
  color: var(--nw-accent);
  text-decoration: underline;
}
@media (max-width: 720px) {
  .nw-bar {
    padding: 10px 11px;
  }
  .nw-actions {
    margin-left: 0;
    width: 100%;
    padding-top: 2px;
  }
}
@media (forced-colors: active) {
  .nw-bar, .nw-chip, .nw-pick, .nw-scope {
    border: 1px solid CanvasText;
  }
}
@media (prefers-reduced-motion: reduce) {
  * {
    transition: none !important;
  }
}
`;

let dismissedUrl: string | null = null;
let lastMountedUrl: string | null = null;
let observer: MutationObserver | null = null;
let remountTimer: ReturnType<typeof setTimeout> | null = null;

function isE2eFixture(): boolean {
  return (
    location.hostname === '127.0.0.1' &&
    document.querySelector('meta[name="nameweft-e2e-fixture"]') !== null
  );
}

function isPageDarkBackground(): boolean {
  try {
    const bg = getComputedStyle(document.body).backgroundColor;
    const m = bg.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
    if (!m) return false;
    const alpha = m[4] !== undefined ? Number(m[4]) : 1;
    if (alpha === 0) return false;
    const r = Number(m[1]);
    const g = Number(m[2]);
    const b = Number(m[3]);
    const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    return lum < 0.35;
  } catch {
    return false;
  }
}

/** Inline NameWeft interlaced-weave vector mark matching brand/nameweft-mark-light.svg. */
function createMarkSvg(): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 128 128');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', 'nw-mark');

  // Crisp flat-cut interlaced warp (Indigo) and weft (Terracotta) bands using explicit segments
  // so no SVG mask IDs can collide inside Shadow DOM.
  const warpColor = 'var(--nw-accent)';
  const weftColor = 'var(--nw-weft)';
  const rects: Array<[number, number, number, number, number, string]> = [
    // Left vertical warp (top stub + lower shaft)
    [32, 12, 22, 15, 4, warpColor],
    [32, 60, 22, 56, 4, warpColor],
    // Right vertical warp (upper shaft + bottom stub)
    [74, 12, 22, 56, 4, warpColor],
    [74, 101, 22, 15, 4, warpColor],
    // Top horizontal weft (left-over-warp bar + right emerging stub)
    [12, 32, 56, 22, 4, weftColor],
    [101, 32, 15, 22, 4, weftColor],
    // Bottom horizontal weft (left emerging stub + right-over-warp bar)
    [12, 74, 15, 22, 4, weftColor],
    [60, 74, 56, 22, 4, weftColor],
  ];
  for (const [x, y, w, h, rx, fill] of rects) {
    const r = document.createElementNS(ns, 'rect');
    r.setAttribute('x', String(x));
    r.setAttribute('y', String(y));
    r.setAttribute('width', String(w));
    r.setAttribute('height', String(h));
    r.setAttribute('rx', String(rx));
    r.setAttribute('fill', fill);
    svg.appendChild(r);
  }
  return svg;
}

async function sendMessage(msg: Request): Promise<Response | null> {
  try {
    return (await chrome.runtime.sendMessage(msg)) as Response;
  } catch {
    return null;
  }
}

function findMountPoint(): { parent: Element; before: Element | null } | null {
  const selectors = [
    '#srp-river-main',
    '.srp-river-results',
    '.srp-controls__row-cells',
    '#mainContent',
    'main',
    '[role="main"]',
  ];
  for (const sel of selectors) {
    const el = document.querySelector(sel);
    if (el && el.parentElement) {
      return { parent: el.parentElement, before: el };
    }
  }
  return null;
}

function removeExisting(): void {
  document.getElementById(HOST_ID)?.remove();
}

function kindMeta(entity: Entity): { label: string; isCode: boolean; leadText: string } {
  const allModelId = entity.names.every((n) => n.kind === 'model-identifier');
  const allRegional = entity.names.every((n) => n.kind === 'regional-name');
  if (allModelId) return { label: 'Model codes', isCode: true, leadText: 'Also listed as' };
  if (allRegional) return { label: 'Regional names', isCode: false, leadText: 'Also sold as' };
  return { label: 'Regional & model codes', isCode: false, leadText: 'Also listed as' };
}

function categoryNoun(category: string): string {
  switch (category) {
    case 'camera-body':
      return 'camera body';
    case 'mirrorless-camera-body':
      return 'mirrorless camera body';
    case 'compact-camera':
      return 'compact camera';
    case 'bridge-camera':
      return 'bridge camera';
    case 'film-camera-body':
      return '35mm film camera body';
    default:
      return 'product model';
  }
}

function buildEvidencePanel(compiled: Compiled, opt: Option, panelId: string): HTMLDivElement {
  const panel = document.createElement('div');
  panel.className = 'nw-evidence';
  panel.id = panelId;
  panel.hidden = true;

  const title = document.createElement('p');
  title.className = 'nw-ev-title';
  const matchedName = opt.entity.names[opt.name]?.name ?? '';
  title.textContent = `Matched "${matchedName}" in model family: ${entityLabel(opt.entity)}`;
  panel.appendChild(title);

  if (opt.entity.note) {
    const note = document.createElement('p');
    note.className = 'nw-ev-note';
    note.textContent = opt.entity.note;
    panel.appendChild(note);
  }

  if (opt.entity.distinct_from.length > 0) {
    const distinctLabels = opt.entity.distinct_from
      .map((id) => compiled.entities.get(id))
      .filter((e): e is Entity => !!e)
      .map((e) => entityLabel(e));
    if (distinctLabels.length > 0) {
      const dist = document.createElement('p');
      dist.className = 'nw-ev-note';
      dist.textContent = `Not the same model as: ${distinctLabels.join('; ')}.`;
      panel.appendChild(dist);
    }
  }

  const ul = document.createElement('ul');
  ul.className = 'nw-ev-sources';
  for (const src of opt.entity.sources) {
    const li = document.createElement('li');
    const a = document.createElement('a');
    a.className = 'nw-src-link';
    a.href = src.url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.textContent = src.publisher;
    li.appendChild(a);
    li.appendChild(document.createTextNode(` (checked ${src.checked}): ${src.claim}`));
    ul.appendChild(li);
  }
  panel.appendChild(ul);

  const noun = categoryNoun(opt.entity.category);
  const allModelId = opt.entity.names.every((n) => n.kind === 'model-identifier');
  const caution = document.createElement('p');
  caution.className = 'nw-ev-caution';
  caution.textContent = allModelId
    ? `Scope: manufacturer-documented model identifier and marketing name for the same ${noun} — never a substitute, successor, or guarantee of identical regional firmware, menu language, voltage, or included kit accessories. Your original search and filters stay unchanged unless you click an alternate search.`
    : `Scope: manufacturer-listed regional marketing names for the same ${noun} — never a substitute, successor, or guarantee of identical SKU, menu language, charger/voltage, warranty, or included accessories. Your original search and filters stay unchanged unless you click an alternate search.`;
  panel.appendChild(caution);

  const foot = document.createElement('p');
  foot.className = 'nw-ev-foot';
  foot.appendChild(document.createTextNode('Spot an incorrect match? '));
  const reportLink = document.createElement('a');
  reportLink.className = 'nw-src-link';
  reportLink.href = REPORT_ERROR_URL;
  reportLink.target = '_blank';
  reportLink.rel = 'noopener noreferrer';
  reportLink.textContent = 'Report an error or request a retraction';
  foot.appendChild(reportLink);
  foot.appendChild(document.createTextNode(' (no Git required).'));
  panel.appendChild(foot);

  return panel;
}

function renderOptionBar(
  root: ShadowRoot,
  compiled: Compiled,
  parsed: ParsedEbaySearch,
  opt: Option,
  allowLocalhost: boolean,
  onBack?: () => void
): void {
  const alts = alternatives(opt);
  if (alts.length === 0) return;

  const meta = kindMeta(opt.entity);
  const aside = document.createElement('aside');
  aside.className = 'nw-bar';
  aside.setAttribute('role', 'region');
  aside.setAttribute('aria-label', 'NameWeft alternate product names');

  const live = document.createElement('span');
  live.className = 'nw-sr-only';
  live.setAttribute('role', 'status');
  live.setAttribute('aria-live', 'polite');

  const row = document.createElement('div');
  row.className = 'nw-row';

  const lead = document.createElement('span');
  lead.className = 'nw-lead';
  lead.appendChild(createMarkSvg());
  const leadText = document.createElement('span');
  leadText.textContent = meta.leadText;
  lead.appendChild(leadText);
  row.appendChild(lead);

  const scope = document.createElement('span');
  scope.className = meta.isCode ? 'nw-scope is-code' : 'nw-scope';
  scope.textContent = meta.label;
  row.appendChild(scope);

  const chips = document.createElement('div');
  chips.className = 'nw-chips';
  for (const alt of alts) {
    const nextQuery = alternateQuery(compiled, parsed.query, opt, alt.index);
    const href = buildAlternateSearchUrl(parsed.url, nextQuery, { allowLocalhost });
    if (!href) continue;

    const a = document.createElement('a');
    a.className = 'nw-chip';
    a.href = href;
    a.title = `Search ${parsed.marketplaceLabel} for "${nextQuery}" (keeps your current filters)`;
    a.setAttribute(
      'aria-label',
      `Search ${parsed.marketplaceLabel} for ${nextQuery} (${alt.name.markets.join(', ')})`
    );

    const nameSpan = document.createElement('span');
    nameSpan.textContent = alt.name.name;
    a.appendChild(nameSpan);

    const mkt = document.createElement('span');
    mkt.className = 'nw-market';
    mkt.textContent = alt.name.markets.join(' / ');
    a.appendChild(mkt);

    chips.appendChild(a);
  }
  if (chips.childElementCount === 0) return;
  row.appendChild(chips);

  const actions = document.createElement('div');
  actions.className = 'nw-actions';

  if (onBack) {
    const backBtn = document.createElement('button');
    backBtn.type = 'button';
    backBtn.className = 'nw-btn';
    backBtn.textContent = 'Switch model';
    backBtn.addEventListener('click', onBack);
    actions.appendChild(backBtn);
  }

  const evidenceId = 'nw-evidence-panel';
  const evPanel = buildEvidencePanel(compiled, opt, evidenceId);

  const whyBtn = document.createElement('button');
  whyBtn.type = 'button';
  whyBtn.className = 'nw-btn';
  whyBtn.textContent = 'Sources & scope';
  whyBtn.setAttribute('aria-expanded', 'false');
  whyBtn.setAttribute('aria-controls', evidenceId);
  whyBtn.addEventListener('click', () => {
    const opening = evPanel.hidden;
    evPanel.hidden = !opening;
    whyBtn.setAttribute('aria-expanded', String(opening));
    live.textContent = opening ? 'Manufacturer sources and scope details shown.' : 'Sources hidden.';
  });
  actions.appendChild(whyBtn);

  const hideBtn = document.createElement('button');
  hideBtn.type = 'button';
  hideBtn.className = 'nw-btn';
  hideBtn.textContent =
    parsed.host === '127.0.0.1'
      ? 'Hide on this site'
      : `Hide on ${parsed.host.replace(/^www\./, '')}`;
  hideBtn.addEventListener('click', () => {
    dismissedUrl = location.href;
    void sendMessage({ type: 'set-preferences', patch: { hideHost: parsed.host } });
    removeExisting();
  });
  actions.appendChild(hideBtn);

  const dismissBtn = document.createElement('button');
  dismissBtn.type = 'button';
  dismissBtn.className = 'nw-btn';
  dismissBtn.textContent = 'Dismiss';
  dismissBtn.setAttribute('aria-label', 'Dismiss NameWeft hint for this search');
  dismissBtn.addEventListener('click', () => {
    dismissedUrl = location.href;
    removeExisting();
  });
  actions.appendChild(dismissBtn);

  row.appendChild(actions);
  aside.appendChild(live);
  aside.appendChild(row);
  aside.appendChild(evPanel);

  aside.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && !evPanel.hidden) {
      evPanel.hidden = true;
      whyBtn.setAttribute('aria-expanded', 'false');
      live.textContent = 'Sources hidden.';
      whyBtn.focus();
    }
  });

  root.replaceChildren(root.querySelector('style')!, aside);
}

function renderAmbiguousBar(
  root: ShadowRoot,
  compiled: Compiled,
  parsed: ParsedEbaySearch,
  options: Option[],
  allowLocalhost: boolean
): void {
  const aside = document.createElement('aside');
  aside.className = 'nw-bar';
  aside.setAttribute('role', 'region');
  aside.setAttribute('aria-label', 'NameWeft model selection');

  const row = document.createElement('div');
  row.className = 'nw-row';

  const lead = document.createElement('span');
  lead.className = 'nw-lead';
  lead.appendChild(createMarkSvg());
  const leadText = document.createElement('span');
  leadText.textContent = 'Multiple models in query';
  lead.appendChild(leadText);
  row.appendChild(lead);

  const group = document.createElement('div');
  group.className = 'nw-chips';
  group.setAttribute('role', 'group');
  group.setAttribute('aria-label', 'Choose a model to see verified alternate names');

  for (const opt of options) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'nw-pick';
    const matched = opt.entity.names[opt.name]?.name ?? opt.entity.id;
    btn.textContent = matched;
    btn.addEventListener('click', () => {
      renderOptionBar(root, compiled, parsed, opt, allowLocalhost, () => {
        renderAmbiguousBar(root, compiled, parsed, options, allowLocalhost);
      });
    });
    group.appendChild(btn);
  }
  row.appendChild(group);

  const actions = document.createElement('div');
  actions.className = 'nw-actions';
  const dismissBtn = document.createElement('button');
  dismissBtn.type = 'button';
  dismissBtn.className = 'nw-btn';
  dismissBtn.textContent = 'Dismiss';
  dismissBtn.addEventListener('click', () => {
    dismissedUrl = location.href;
    removeExisting();
  });
  actions.appendChild(dismissBtn);
  row.appendChild(actions);

  aside.appendChild(row);

  const sub = document.createElement('p');
  sub.className = 'nw-sub';
  sub.textContent = 'Select which model you meant to view verified alternate search names.';
  aside.appendChild(sub);

  root.replaceChildren(root.querySelector('style')!, aside);
}

async function mountForCurrentPage(): Promise<void> {
  const currentHref = location.href;
  if (dismissedUrl && dismissedUrl !== currentHref) {
    dismissedUrl = null;
  }
  if (dismissedUrl === currentHref) {
    removeExisting();
    return;
  }

  removeExisting();
  lastMountedUrl = currentHref;

  const allowLocalhost = isE2eFixture();
  const parsed = parseEbaySearchUrl(currentHref, { allowLocalhost });
  if (!parsed) return;

  const res = await sendMessage({ type: 'get-dataset' });
  let dataset: Dataset = BUNDLED_DATASET;
  if (res && res.ok && 'dataset' in res) {
    if (!res.summary.preferences.enabled) return;
    if (res.summary.preferences.hiddenHosts.includes(parsed.host)) return;
    dataset = res.dataset;
  }

  // Bail if URL navigated again while awaiting storage.
  if (location.href !== currentHref || dismissedUrl === currentHref) return;

  const compiled = compile(dataset);
  const match = matchQuery(compiled, parsed.query);
  if (match.status === 'none') return;

  const mount = findMountPoint();
  if (!mount) return;

  const createHost = (): { host: HTMLDivElement; shadow: ShadowRoot } => {
    const host = document.createElement('div');
    host.id = HOST_ID;
    if (isPageDarkBackground()) host.classList.add('is-dark');
    const shadow = host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = SHADOW_CSS;
    shadow.appendChild(style);
    return { host, shadow };
  };

  if (match.status === 'match') {
    if (alternatives(match.option).length === 0) return;
    const { host, shadow } = createHost();
    renderOptionBar(shadow, compiled, parsed, match.option, allowLocalhost);
    if (shadow.childElementCount > 1) {
      mount.parent.insertBefore(host, mount.before);
    }
    return;
  }

  const viable = match.options.filter((o) => alternatives(o).length > 0);
  if (viable.length === 0) return;

  const { host, shadow } = createHost();
  renderAmbiguousBar(shadow, compiled, parsed, viable, allowLocalhost);
  mount.parent.insertBefore(host, mount.before);
}

function scheduleCheck(): void {
  if (remountTimer !== null) return;
  remountTimer = setTimeout(() => {
    remountTimer = null;
    if (location.href !== lastMountedUrl) {
      void mountForCurrentPage();
    } else if (dismissedUrl !== location.href && !document.getElementById(HOST_ID)) {
      // eBay SPA filter refresh occasionally replaces #srp-river-main; re-mount cleanly if needed.
      if (findMountPoint()) void mountForCurrentPage();
    }
  }, 250);
}

void mountForCurrentPage();
window.addEventListener('popstate', () => {
  void mountForCurrentPage();
});
window.addEventListener('hashchange', () => {
  void mountForCurrentPage();
});
if (document.body) {
  observer = new MutationObserver(() => {
    if (location.href !== lastMountedUrl || (!document.getElementById(HOST_ID) && dismissedUrl !== location.href)) {
      scheduleCheck();
    }
  });
  observer.observe(document.body, { childList: true, subtree: true });
}
window.addEventListener('pagehide', () => {
  observer?.disconnect();
  if (remountTimer !== null) clearTimeout(remountTimer);
});
