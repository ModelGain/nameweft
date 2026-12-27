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

const SHADOW_CSS = `
:host {
  all: initial;
  display: block;
  margin: 0 0 12px 0;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
  color: #1c1917;
  box-sizing: border-box;
}
*, *::before, *::after {
  box-sizing: border-box;
}
.nw-bar {
  background: #faf8f4;
  border: 1px solid #d6d1c7;
  border-left: 3px solid #1d4ed8;
  border-radius: 8px;
  padding: 10px 14px;
  color: #1c1917;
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
  font-weight: 600;
  color: #1c1917;
  white-space: nowrap;
}
.nw-mark {
  display: inline-block;
  width: 14px;
  height: 14px;
  flex: 0 0 14px;
}
.nw-scope {
  display: inline-block;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.02em;
  color: #44403c;
  background: #ede9e0;
  border: 1px solid #d6d1c7;
  border-radius: 999px;
  padding: 1px 8px;
  white-space: nowrap;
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
  gap: 5px;
  padding: 5px 10px;
  border-radius: 6px;
  border: 1px solid #1d4ed8;
  background: #ffffff;
  color: #1e40af;
  text-decoration: none;
  font-weight: 600;
  font-size: 13px;
  line-height: 1.3;
  max-width: 100%;
}
.nw-chip:hover {
  background: #eff6ff;
  border-color: #1e3a8a;
  color: #1e3a8a;
  text-decoration: underline;
}
.nw-chip:focus-visible,
.nw-btn:focus-visible,
.nw-pick:focus-visible,
.nw-src-link:focus-visible {
  outline: 2px solid #1d4ed8;
  outline-offset: 2px;
}
.nw-market {
  font-size: 11px;
  font-weight: 500;
  color: #57534e;
}
.nw-actions {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 10px;
  margin-left: auto;
}
.nw-btn {
  appearance: none;
  background: transparent;
  border: 1px solid transparent;
  border-radius: 5px;
  padding: 4px 7px;
  font: inherit;
  font-size: 12px;
  font-weight: 500;
  color: #44403c;
  cursor: pointer;
  white-space: nowrap;
}
.nw-btn:hover {
  background: #ede9e0;
  color: #1c1917;
}
.nw-btn[aria-expanded="true"] {
  background: #e7e2d7;
  color: #1c1917;
}
.nw-pick {
  appearance: none;
  background: #ffffff;
  border: 1px solid #a8a29e;
  border-radius: 6px;
  padding: 5px 10px;
  font: inherit;
  font-size: 12.5px;
  font-weight: 600;
  color: #1c1917;
  cursor: pointer;
}
.nw-pick:hover {
  border-color: #1d4ed8;
  background: #eff6ff;
  color: #1e40af;
}
.nw-sub {
  margin: 6px 0 0 0;
  font-size: 12px;
  color: #57534e;
}
.nw-evidence {
  margin-top: 10px;
  padding-top: 10px;
  border-top: 1px solid #e2ddd3;
  font-size: 12px;
  color: #44403c;
}
.nw-evidence[hidden] {
  display: none;
}
.nw-ev-title {
  font-weight: 600;
  color: #1c1917;
  margin: 0 0 4px 0;
}
.nw-ev-note {
  margin: 4px 0;
}
.nw-ev-caution {
  margin: 6px 0 0 0;
  padding: 6px 9px;
  background: #f3efe6;
  border-radius: 5px;
  color: #44403c;
}
.nw-ev-sources {
  margin: 6px 0 0 0;
  padding-left: 18px;
}
.nw-ev-sources li {
  margin: 3px 0;
}
.nw-src-link {
  color: #1e40af;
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
@media (prefers-reduced-motion: reduce) {
  * {
    transition: none !important;
  }
}
`;

function isE2eFixture(): boolean {
  return (
    location.hostname === '127.0.0.1' &&
    document.querySelector('meta[name="nameweft-e2e-fixture"]') !== null
  );
}

function createMarkSvg(): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 128 128');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', 'nw-mark');

  const parts: Array<[string, string]> = [
    ['M22 40 L40 22 L106 88 L88 106 Z', '#1D4ED8'],
    ['M22 88 L88 22 L106 40 L40 106 Z', '#C2410C'],
    ['M64 44 L84 64 L64 84 L44 64 Z', '#FAF8F4'],
  ];
  for (const [d, fill] of parts) {
    const p = document.createElementNS(ns, 'path');
    p.setAttribute('d', d);
    p.setAttribute('fill', fill);
    svg.appendChild(p);
  }
  const c = document.createElementNS(ns, 'circle');
  c.setAttribute('cx', '64');
  c.setAttribute('cy', '64');
  c.setAttribute('r', '9');
  c.setAttribute('fill', '#1C1917');
  svg.appendChild(c);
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

function kindLabel(entity: Entity): string {
  const allModelId = entity.names.every((n) => n.kind === 'model-identifier');
  return allModelId ? 'Model identifiers' : 'Regional names';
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

  const caution = document.createElement('p');
  caution.className = 'nw-ev-caution';
  caution.textContent =
    'Scope: these are manufacturer-listed regional marketing names for the same camera model family, not a guarantee of identical SKU, language menus, charger/voltage, warranty, or included accessories. Your original search and filters stay unchanged unless you click an alternate search.';
  panel.appendChild(caution);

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

  const aside = document.createElement('aside');
  aside.className = 'nw-bar';
  aside.setAttribute('role', 'region');
  aside.setAttribute('aria-label', 'NameWeft alternate product names');

  const row = document.createElement('div');
  row.className = 'nw-row';

  const lead = document.createElement('span');
  lead.className = 'nw-lead';
  lead.appendChild(createMarkSvg());
  const leadText = document.createElement('span');
  leadText.textContent = 'Also sold as';
  lead.appendChild(leadText);
  row.appendChild(lead);

  const scope = document.createElement('span');
  scope.className = 'nw-scope';
  scope.textContent = kindLabel(opt.entity);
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
  });
  actions.appendChild(whyBtn);

  const hideBtn = document.createElement('button');
  hideBtn.type = 'button';
  hideBtn.className = 'nw-btn';
  hideBtn.textContent = parsed.host === '127.0.0.1' ? 'Hide on this site' : `Hide on ${parsed.host.replace(/^www\./, '')}`;
  hideBtn.addEventListener('click', () => {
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
    removeExisting();
  });
  actions.appendChild(dismissBtn);

  row.appendChild(actions);
  aside.appendChild(row);
  aside.appendChild(evPanel);

  aside.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && !evPanel.hidden) {
      evPanel.hidden = true;
      whyBtn.setAttribute('aria-expanded', 'false');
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
  group.setAttribute('aria-label', 'Choose a model to see regional names');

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
  dismissBtn.addEventListener('click', () => removeExisting());
  actions.appendChild(dismissBtn);
  row.appendChild(actions);

  aside.appendChild(row);

  const sub = document.createElement('p');
  sub.className = 'nw-sub';
  sub.textContent = 'Select which camera model you meant to view verified regional search names.';
  aside.appendChild(sub);

  root.replaceChildren(root.querySelector('style')!, aside);
}

async function mountForCurrentPage(): Promise<void> {
  removeExisting();
  const allowLocalhost = isE2eFixture();
  const parsed = parseEbaySearchUrl(location.href, { allowLocalhost });
  if (!parsed) return;

  const res = await sendMessage({ type: 'get-dataset' });
  let dataset: Dataset = BUNDLED_DATASET;
  if (res && res.ok && 'dataset' in res) {
    if (!res.summary.preferences.enabled) return;
    if (res.summary.preferences.hiddenHosts.includes(parsed.host)) return;
    dataset = res.dataset;
  }

  const compiled = compile(dataset);
  const match = matchQuery(compiled, parsed.query);
  if (match.status === 'none') return;

  const mount = findMountPoint();
  if (!mount) return;

  if (match.status === 'match') {
    if (alternatives(match.option).length === 0) return;
    const host = document.createElement('div');
    host.id = HOST_ID;
    const shadow = host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = SHADOW_CSS;
    shadow.appendChild(style);
    renderOptionBar(shadow, compiled, parsed, match.option, allowLocalhost);
    if (shadow.childElementCount > 1) {
      mount.parent.insertBefore(host, mount.before);
    }
    return;
  }

  const viable = match.options.filter((o) => alternatives(o).length > 0);
  if (viable.length === 0) return;

  const host = document.createElement('div');
  host.id = HOST_ID;
  const shadow = host.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  style.textContent = SHADOW_CSS;
  shadow.appendChild(style);
  renderAmbiguousBar(shadow, compiled, parsed, viable, allowLocalhost);
  mount.parent.insertBefore(host, mount.before);
}

void mountForCurrentPage();
window.addEventListener('popstate', () => {
  void mountForCurrentPage();
});
