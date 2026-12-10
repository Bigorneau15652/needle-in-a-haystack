import { cycleMode, removeCondition } from "../core/conditions";
import { toBaseFile } from "../core/base";
import { makeSnippet } from "../core/snippet";
import type { Condition, Hit, Neighborhood, Op, SortKey } from "../core/types";
import { describeShort, fieldLabel, opText, opTip, readSentence } from "./describe";
import { clear, h, icon } from "./dom";
import { renderGraph } from "./graph";
import type { UiHost, UiState } from "./host";
import { buildMenu, MENU_WIDTH, opsFor, PopoverHost, valueKind, type FilterKind } from "./menus";
import { s } from "./strings";

const BADGES: Record<string, string> = { pdf: `PDF`, docx: `DOCX`, xlsx: `XLSX`, pptx: `PPTX`, md: `MD`, sketchnote: `SKETCH`, canvas: `CANVAS`, png: `IMG`, jpg: `IMG`, jpeg: `IMG` };
const BADGE_KIND: Record<string, string> = { pdf: `pdf`, docx: `doc`, xlsx: `xls`, pptx: `ppt`, md: `md` };

export const FILTERS: FilterKind[] = [`name`, `tag`, `bookmark`, `folder`, `ext`, `created`, `modified`, `property`, `links`];

function fmtDate(ms: number): string {
  return new Date(ms).toLocaleDateString(undefined, { day: `numeric`, month: `short`, year: `numeric` });
}

function fmtSize(n: number): string {
  if (n < 1024) return n + ` o`;
  if (n < 1024 * 1024) return Math.round(n / 1024) + ` Ko`;
  return (n / 1024 / 1024).toFixed(1).replace(`.`, `,`) + ` Mo`;
}

export function appendHighlighted(el: HTMLElement, text: string, ranges: Array<[number, number]>): void {
  let pos = 0;
  const doc = el.ownerDocument;
  for (const [a, b] of ranges) {
    if (a > pos) el.appendChild(doc.createTextNode(text.slice(pos, a)));
    h(`mark`, el, { cls: `needle-hl`, text: text.slice(a, b) });
    pos = b;
  }
  if (pos < text.length) el.appendChild(doc.createTextNode(text.slice(pos)));
}

/** Interface complete de recherche : champ, menus, lignes ET OU EXCLURE, resultats, apercu, graphique. */
export class SearchUI {
  readonly root: HTMLElement;
  private state: UiState;
  private input!: HTMLInputElement;
  private filtersEl!: HTMLElement;
  private activeEl!: HTMLElement;
  private listEl!: HTMLElement;
  private previewEl!: HTMLElement;
  private footEl!: HTMLElement;
  private popovers: PopoverHost;
  private hits: Hit[] = [];
  private selected = -1;
  private plusOpen = false;
  private graphOpen = false;
  private graphDepth = 1;
  private timer: number | null = null;
  private lastTerms: string[] = [];

  constructor(parent: HTMLElement, private readonly host: UiHost, initial?: UiState) {
    this.state = initial ? { ...initial, conditions: [...initial.conditions] } : { query: ``, conditions: [], sort: `relevance` };
    this.root = h(`div`, parent, { cls: `needle-ui` });
    this.popovers = new PopoverHost(this.root);
    this.build();
    this.run();
  }

  focus(): void {
    this.input.focus();
    this.input.select();
  }

  destroy(): void {
    if (this.timer !== null) window.clearTimeout(this.timer);
    this.popovers.close();
    this.root.remove();
  }

  getState(): UiState {
    return { query: this.state.query, conditions: [...this.state.conditions], sort: this.state.sort };
  }

  setState(next: UiState): void {
    this.state = { ...next, conditions: [...next.conditions] };
    this.input.value = this.state.query;
    this.run();
  }

  private nameOf = (path: string): string => this.host.engine.get(path)?.name ?? path.slice(path.lastIndexOf(`/`) + 1).replace(/\.[^.]+$/, ``);

  private build(): void {
    const bar = h(`div`, this.root, { cls: `needle-bar` });
    const mag = h(`span`, bar, { cls: `needle-bar-icon` });
    icon(mag, `search`, 20);
    this.input = h(`input`, bar, { cls: `needle-input`, attrs: { type: `text`, placeholder: s(`placeholder`), "aria-label": s(`placeholder`), spellcheck: `false` } });
    this.input.value = this.state.query;
    this.input.addEventListener(`input`, () => {
      this.state.query = this.input.value;
      if (this.timer !== null) window.clearTimeout(this.timer);
      this.timer = window.setTimeout(() => this.run(), 120);
    });
    this.input.addEventListener(`keydown`, (e) => this.onKey(e));

    const savedBtn = h(`button`, bar, { cls: `needle-ghost`, text: s(`saved`), attrs: { type: `button`, "aria-haspopup": `dialog`, "aria-expanded": `false` } });
    savedBtn.addEventListener(`click`, () => this.popovers.show(savedBtn, (box) => this.buildSaved(box), 320));
    if (this.host.detach) {
      const d = h(`button`, bar, { cls: `needle-ghost needle-iconbtn`, title: s(`detach`), attrs: { type: `button`, "aria-label": s(`detach`) } });
      icon(d, `popout`, 16);
      d.addEventListener(`click`, () => this.host.detach?.(this.getState()));
    }

    this.filtersEl = h(`div`, this.root, { cls: `needle-filters`, attrs: { role: `toolbar` } });
    for (const kind of FILTERS) {
      const b = h(`button`, this.filtersEl, { cls: `needle-fbtn`, attrs: { type: `button`, "data-kind": kind, "aria-haspopup": `dialog`, "aria-expanded": `false` } });
      h(`span`, b, { text: s(`f_` + kind) });
      icon(b, `chevron`, 12);
      b.addEventListener(`click`, () => {
        this.popovers.show(b, (box) => buildMenu(kind, box, this.menuCtx(), () => this.popovers.close()), MENU_WIDTH[kind] ?? 300);
      });
    }
    const plus = h(`button`, this.filtersEl, { cls: `needle-fbtn needle-plus`, attrs: { type: `button`, "data-kind": `plus`, "aria-pressed": `false` } });
    h(`span`, plus, { text: s(`more`) });
    plus.addEventListener(`click`, () => {
      this.plusOpen = !this.plusOpen;
      this.popovers.close();
      this.renderActive();
      this.renderFilterButtons();
    });

    this.activeEl = h(`div`, this.root, { cls: `needle-active` });
    const body = h(`div`, this.root, { cls: `needle-main` });
    this.listEl = h(`div`, body, { cls: `needle-list`, attrs: { role: `listbox`, "aria-label": s(`results`) } });
    this.previewEl = h(`div`, body, { cls: `needle-preview`, attrs: { "aria-label": s(`preview`) } });
    this.footEl = h(`div`, this.root, { cls: `needle-foot` });
    this.renderActive();
    this.renderFilterButtons();
  }

  private menuCtx() {
    return {
      root: this.root,
      host: this.host,
      state: () => this.state,
      setConditions: (list: Condition[]) => {
        this.state.conditions = list;
        this.renderActive();
        this.renderFilterButtons();
        this.run();
      },
    };
  }

  private setConditions(list: Condition[]): void {
    this.menuCtx().setConditions(list);
  }

  private renderFilterButtons(): void {
    for (const b of Array.from(this.filtersEl.children) as HTMLElement[]) {
      const kind = b.getAttribute(`data-kind`) ?? ``;
      if (kind === `plus`) {
        b.classList.toggle(`is-active`, this.plusOpen);
        b.setAttribute(`aria-pressed`, String(this.plusOpen));
        continue;
      }
      const mine = this.state.conditions.filter((c) => c.field === kind);
      const inc = mine.filter((c) => c.mode !== `NOT`).length;
      const exc = mine.filter((c) => c.mode === `NOT`).length;
      b.classList.toggle(`is-active`, inc > 0);
      b.classList.toggle(`is-excluded`, exc > 0 && inc === 0);
      const label = b.firstElementChild as HTMLElement | null;
      if (label) label.textContent = s(`f_` + kind) + (mine.length > 0 ? ` · ` + mine.length : ``);
    }
  }

  private pillClass(c: Condition, idx: number): { cls: string; text: string } {
    const hasPrev = this.state.conditions.slice(0, idx).some((x) => x.mode !== `NOT`);
    if (c.mode === `NOT`) return { cls: `is-not`, text: s(`not`) };
    if (!hasPrev) return { cls: `is-first`, text: s(`si`) };
    return c.mode === `OR` ? { cls: `is-or`, text: s(`or`) } : { cls: `is-and`, text: s(`and`) };
  }

  private renderActive(): void {
    clear(this.activeEl);
    const list = this.state.conditions;
    this.activeEl.classList.toggle(`is-empty`, list.length === 0 && !this.plusOpen);
    if (list.length === 0) return;
    if (!this.plusOpen) {
      const chips = h(`div`, this.activeEl, { cls: `needle-chips` });
      list.forEach((c, i) => {
        const p = this.pillClass(c, i);
        const chip = h(`span`, chips, { cls: `needle-chip ` + p.cls });
        if (i > 0 || c.mode === `NOT`) h(`strong`, chip, { text: p.text });
        h(`span`, chip, { text: describeShort(c, this.nameOf) });
        const x = h(`button`, chip, { cls: `needle-chip-x`, title: s(`remove`), attrs: { type: `button`, "aria-label": s(`remove`) + ` ` + describeShort(c, this.nameOf) } });
        icon(x, `close`, 11);
        x.addEventListener(`click`, () => this.setConditions(removeCondition(this.state.conditions, c.id)));
      });
      const clr = h(`button`, chips, { cls: `needle-linkbtn`, text: s(`clearAll`), attrs: { type: `button` } });
      clr.addEventListener(`click`, () => this.setConditions([]));
      return;
    }
    const panel = h(`div`, this.activeEl, { cls: `needle-lines` });
    list.forEach((c, i) => {
      const row = h(`div`, panel, { cls: `needle-line` });
      const p = this.pillClass(c, i);
      const pill = h(`button`, row, { cls: `needle-pill ` + p.cls, attrs: { type: `button`, title: s(`clickModeHint`), "aria-label": p.text + ` – ` + s(`clickModeHint`) } });
      h(`span`, pill, { text: p.text });
      if (i > 0 || c.mode === `NOT`) icon(pill, `chevron`, 11);
      pill.addEventListener(`click`, () => this.setConditions(cycleMode(this.state.conditions, c.id)));
      h(`span`, row, { cls: `needle-line-field`, text: fieldLabel(c) });
      this.opSelect(row, c);
      this.valueInput(row, c);
      const x = h(`button`, row, { cls: `needle-line-x`, attrs: { type: `button`, "aria-label": s(`remove`) }, title: s(`remove`) });
      icon(x, `close`, 14);
      x.addEventListener(`click`, () => this.setConditions(removeCondition(this.state.conditions, c.id)));
    });
    const read = h(`div`, panel, { cls: `needle-read` });
    h(`span`, read, { cls: `needle-read-label`, text: s(`reading`) + ` : ` });
    for (const seg of readSentence(list, this.nameOf)) h(`span`, read, { cls: `seg-` + seg.kind, text: seg.text });
    h(`div`, panel, { cls: `needle-read-hint`, text: s(`clickModeHint`) });
    const actions = h(`div`, this.activeEl, { cls: `needle-actions` });
    h(`span`, actions, { cls: `needle-muted`, text: s(`moreHint`) });
    h(`span`, actions, { cls: `needle-grow` });
    const clr = h(`button`, actions, { cls: `needle-linkbtn`, text: s(`clearAll`), attrs: { type: `button` } });
    clr.addEventListener(`click`, () => this.setConditions([]));
    const save = h(`button`, actions, { cls: `needle-linkbtn is-accent`, text: s(`saveSearch`), attrs: { type: `button` } });
    save.addEventListener(`click`, () => this.popovers.show(save, (box) => this.buildSaveForm(box), 300));
    const exp = h(`button`, actions, { cls: `needle-linkbtn is-accent`, text: s(`exportBase`), attrs: { type: `button` } });
    exp.addEventListener(`click`, () => void this.host.exportBase(toBaseFile(this.state.conditions, { name: `Needle in a haystack`, query: this.state.query }), `Needle in a haystack`));
  }

  private opSelect(row: HTMLElement, c: Condition): void {
    const ops = opsFor(c.field);
    if (ops.length < 2) {
      h(`span`, row, { cls: `needle-line-op`, text: c.field === `bookmark` ? `` : s(c.op) });
      return;
    }
    const sel = h(`select`, row, { cls: `needle-line-select`, attrs: { "aria-label": fieldLabel(c) } });
    for (const o of ops) {
      const opt = h(`option`, sel, { text: c.field === `bookmark` ? (o === `isTrue` ? s(`inBookmarks`) : s(`notInBookmarks`)) : opText(c.field, o), attrs: { value: o, title: opTip(c.field, o) } });
      if (o === c.op) opt.selected = true;
    }
    sel.title = opTip(c.field, c.op);
    sel.addEventListener(`change`, () => {
      this.setConditions(this.state.conditions.map((x) => (x.id === c.id ? { ...x, op: sel.value as Op } : x)));
    });
  }

  private valueInput(row: HTMLElement, c: Condition): void {
    const kind = valueKind(c.field, c.op);
    if (kind === `none`) {
      h(`span`, row, { cls: `needle-grow` });
      return;
    }
    if (kind === `path`) {
      h(`span`, row, { cls: `needle-line-value`, text: this.nameOf(c.value ?? ``) });
      return;
    }
    const inp = h(`input`, row, { cls: `needle-line-input`, attrs: { type: kind === `date` ? `date` : kind === `number` || kind === `days` ? `number` : `text`, "aria-label": fieldLabel(c) } });
    inp.value = c.field === `tag` ? (c.value ?? ``).replace(/^#/, ``) : (c.value ?? ``);
    const apply = () => this.setConditions(this.state.conditions.map((x) => (x.id === c.id ? { ...x, value: inp.value } : x)));
    inp.addEventListener(`change`, apply);
    inp.addEventListener(`keydown`, (e) => {
      if ((e as KeyboardEvent).key === `Enter`) apply();
    });
    if (c.op === `between`) {
      h(`span`, row, { cls: `needle-muted`, text: s(`and2`) });
      const i2 = h(`input`, row, { cls: `needle-line-input`, attrs: { type: `date`, "aria-label": fieldLabel(c) } });
      i2.value = c.value2 ?? ``;
      i2.addEventListener(`change`, () => this.setConditions(this.state.conditions.map((x) => (x.id === c.id ? { ...x, value2: i2.value } : x))));
    }
  }

  private buildSaved(box: HTMLElement): void {
    const list = this.host.saved();
    if (list.length === 0) h(`div`, box, { cls: `needle-pop-empty`, text: s(`noSaved`) });
    for (const item of list) {
      const row = h(`div`, box, { cls: `needle-pop-row` });
      const label = h(`button`, row, { cls: `needle-pop-label needle-bare`, text: item.name, attrs: { type: `button` } });
      label.addEventListener(`click`, () => {
        this.popovers.close();
        this.setState({ query: item.query, conditions: item.conditions.map((c) => ({ ...c })), sort: this.state.sort });
        this.renderActive();
        this.renderFilterButtons();
      });
      const del = h(`button`, row, { cls: `needle-line-x`, title: s(`delete`), attrs: { type: `button`, "aria-label": s(`delete`) + ` ` + item.name } });
      icon(del, `close`, 13);
      del.addEventListener(`click`, () => {
        void this.host.setSaved(this.host.saved().filter((x) => x !== item));
        this.popovers.close();
      });
    }
  }

  private buildSaveForm(box: HTMLElement): void {
    const input = h(`input`, box, { cls: `needle-pop-input`, attrs: { type: `text`, placeholder: s(`nameIt`), "aria-label": s(`nameIt`) } });
    input.value = this.state.query;
    const go = () => {
      const name = input.value.trim();
      if (!name) return;
      const entry = { name, query: this.state.query, conditions: this.state.conditions.map((c) => ({ ...c })) };
      void this.host.setSaved([...this.host.saved().filter((x) => x.name !== name), entry]);
      this.popovers.close();
    };
    const btn = h(`button`, box, { cls: `needle-pop-primary`, text: s(`save`), attrs: { type: `button` } });
    btn.addEventListener(`click`, go);
    input.addEventListener(`keydown`, (e) => {
      if ((e as KeyboardEvent).key === `Enter`) go();
    });
    input.focus();
  }

  run(): void {
    const res = this.host.engine.search({ query: this.state.query, conditions: this.state.conditions, limit: this.host.maxResults(), sort: this.state.sort as SortKey });
    this.hits = res.hits;
    this.lastTerms = [...new Set(res.hits.flatMap((x) => x.terms))];
    this.selected = this.hits.length > 0 ? 0 : -1;
    this.renderList();
    this.renderPreview();
    clear(this.footEl);
    const info = h(`span`, this.footEl, { cls: `needle-foot-info` });
    info.textContent = `${res.total} ${res.total > 1 ? s(`results`) : s(`result`)} ${s(`of`)} ${this.host.engine.size} ${s(`files`)} · ${Math.round(res.elapsedMs)} ms`;
    h(`span`, this.footEl, { cls: `needle-grow` });
    const sort = h(`select`, this.footEl, { cls: `needle-line-select`, attrs: { "aria-label": s(`sort`) } });
    for (const k of [`relevance`, `modified`, `created`, `name`]) {
      const o = h(`option`, sort, { text: s(`sort`) + ` : ` + s(`s_` + k), attrs: { value: k } });
      if (k === this.state.sort) o.selected = true;
    }
    sort.addEventListener(`change`, () => {
      this.state.sort = sort.value as SortKey;
      this.run();
    });
    const hints = h(`span`, this.footEl, { cls: `needle-hints` });
    for (const [k, label] of [
      [`↑↓`, s(`hintNav`)],
      [`Entrée`, s(`hintOpen`)],
      [`Ctrl + Entrée`, s(`hintTab`)],
    ]) {
      h(`kbd`, hints, { text: k });
      hints.appendChild(hints.ownerDocument.createTextNode(label + ` `));
    }
  }

  private renderList(): void {
    clear(this.listEl);
    if (this.hits.length === 0) {
      h(`div`, this.listEl, { cls: `needle-empty`, text: s(`noResult`) });
      return;
    }
    this.hits.forEach((hit, i) => {
      const row = h(`div`, this.listEl, { cls: `needle-row` + (i === this.selected ? ` is-selected` : ``), attrs: { role: `option`, "aria-selected": String(i === this.selected), "data-i": String(i) } });
      h(`span`, row, { cls: `needle-badge kind-` + (BADGE_KIND[hit.doc.ext] ?? `other`), text: BADGES[hit.doc.ext] ?? hit.doc.ext.toUpperCase().slice(0, 5) });
      const body = h(`div`, row, { cls: `needle-body` });
      const head = h(`div`, body, { cls: `needle-title-row` });
      h(`span`, head, { cls: `needle-title`, text: hit.doc.name });
      if (hit.doc.bookmarked) {
        const st = h(`span`, head, { cls: `needle-star`, title: s(`bookmark`) });
        icon(st, `star`, 13);
      }
      const meta = h(`div`, body, { cls: `needle-meta` });
      h(`span`, meta, { text: hit.doc.folder || `/` });
      if (hit.doc.tags.length) h(`span`, meta, { cls: `needle-tags`, text: hit.doc.tags.slice(0, 4).map((t) => `#` + t).join(` `) });
      h(`span`, meta, { text: fmtDate(hit.doc.mtime) });
      if (hit.snippet.text) appendHighlighted(h(`div`, body, { cls: `needle-snippet` }), hit.snippet.text, hit.snippet.ranges);
      row.addEventListener(`click`, (e) => {
        this.choose(i);
        if ((e as MouseEvent).detail >= 2) this.openSelected((e as MouseEvent).ctrlKey || (e as MouseEvent).metaKey);
      });
    });
  }

  private choose(i: number, scroll = false): void {
    if (i < 0 || i >= this.hits.length || i === this.selected) return;
    const rows = this.listEl.children;
    rows[this.selected]?.classList.remove(`is-selected`);
    rows[this.selected]?.setAttribute(`aria-selected`, `false`);
    this.selected = i;
    rows[i]?.classList.add(`is-selected`);
    rows[i]?.setAttribute(`aria-selected`, `true`);
    if (scroll) (rows[i] as HTMLElement | undefined)?.scrollIntoView?.({ block: `nearest` });
    this.renderPreview();
  }

  private openSelected(newTab: boolean): void {
    const hit = this.hits[this.selected];
    if (!hit) return;
    this.host.open(hit.doc.path, newTab);
    this.host.close?.();
  }

  private onKey(e: KeyboardEvent): void {
    if (e.key === `ArrowDown`) {
      e.preventDefault();
      this.choose(Math.min(this.selected + 1, this.hits.length - 1), true);
    } else if (e.key === `ArrowUp`) {
      e.preventDefault();
      this.choose(Math.max(this.selected - 1, 0), true);
    } else if (e.key === `Enter`) {
      e.preventDefault();
      this.openSelected(e.ctrlKey || e.metaKey);
    } else if (e.key === `Escape` && this.popovers.isOpen()) {
      e.stopPropagation();
      this.popovers.close();
    }
  }

  private renderPreview(): void {
    clear(this.previewEl);
    const hit = this.hits[this.selected];
    const doc = hit ? this.host.engine.get(hit.doc.path) : undefined;
    if (!hit || !doc) return;
    const head = h(`div`, this.previewEl, { cls: `needle-prev-head` });
    h(`span`, head, { cls: `needle-badge kind-` + (BADGE_KIND[doc.ext] ?? `other`), text: BADGES[doc.ext] ?? doc.ext.toUpperCase().slice(0, 5) });
    const titles = h(`div`, head, { cls: `needle-prev-titles` });
    h(`div`, titles, { cls: `needle-prev-title`, text: doc.name });
    h(`div`, titles, { cls: `needle-meta`, text: doc.path });
    const grid = h(`div`, this.previewEl, { cls: `needle-prev-grid` });
    for (const [k, v] of [
      [s(`created`), fmtDate(doc.ctime)],
      [s(`modified`), fmtDate(doc.mtime)],
      [s(`size`), fmtSize(doc.size)],
      [s(`bookmark`), doc.bookmarked ? s(`yes`) : s(`no`)],
    ]) {
      const cell = h(`div`, grid);
      h(`div`, cell, { cls: `needle-muted`, text: k });
      h(`div`, cell, { text: v });
    }
    const props = Object.entries(doc.properties).slice(0, 8);
    if (props.length) {
      h(`div`, this.previewEl, { cls: `needle-sec`, text: s(`props`) });
      for (const [k, v] of props) {
        const r = h(`div`, this.previewEl, { cls: `needle-prop` });
        h(`span`, r, { cls: `needle-muted`, text: k });
        h(`span`, r, { text: Array.isArray(v) ? v.join(`, `) : String(v ?? ``) });
      }
    }
    const nb = this.host.engine.neighborhood(doc.path, 1);
    const outs = nb.nodes.filter((n) => n.direction === `out` || n.direction === `both`);
    const ins = nb.nodes.filter((n) => n.direction === `in` || n.direction === `both`);
    if (outs.length + ins.length) {
      h(`div`, this.previewEl, { cls: `needle-sec`, text: s(`links`) });
      for (const [label, nodes] of [
        [s(`outgoing`), outs],
        [s(`incoming`), ins],
      ] as const) {
        if (!nodes.length) continue;
        const r = h(`div`, this.previewEl, { cls: `needle-linkrow` });
        h(`span`, r, { cls: `needle-muted`, text: `${label} (${nodes.length}) : ` });
        nodes.slice(0, 6).forEach((n, i) => {
          if (i > 0) r.appendChild(r.ownerDocument.createTextNode(`, `));
          const a = h(`button`, r, { cls: `needle-inline`, text: this.nameOf(n.path), attrs: { type: `button` } });
          a.addEventListener(`click`, () => this.host.open(n.path, false));
        });
      }
    }
    if (doc.content) {
      h(`div`, this.previewEl, { cls: `needle-sec`, text: s(`extract`) });
      const sn = makeSnippet(doc.content, hit.terms.length ? hit.terms : this.lastTerms, 420);
      appendHighlighted(h(`div`, this.previewEl, { cls: `needle-extract` }), sn.text, sn.ranges);
    }
    const acts = h(`div`, this.previewEl, { cls: `needle-prev-actions` });
    const o1 = h(`button`, acts, { cls: `needle-btn is-primary`, text: s(`open`), attrs: { type: `button` } });
    o1.addEventListener(`click`, () => this.openSelected(false));
    const o2 = h(`button`, acts, { cls: `needle-btn`, text: s(`openTab`), attrs: { type: `button` } });
    o2.addEventListener(`click`, () => this.openSelected(true));
    this.renderGraphBlock(doc.path);
  }

  private renderGraphBlock(path: string): void {
    const wrap = h(`div`, this.previewEl, { cls: `needle-gblock` });
    const head = h(`div`, wrap, { cls: `needle-ghead` });
    const toggle = h(`button`, head, { cls: `needle-gtoggle`, attrs: { type: `button`, "aria-expanded": String(this.graphOpen) } });
    icon(toggle, `chevron`, 13).classList.toggle(`is-open`, this.graphOpen);
    h(`span`, toggle, { text: s(`graphTitle`) });
    const nb = this.host.engine.neighborhood(path, this.graphDepth);
    h(`span`, toggle, { cls: `needle-muted`, text: `${s(`level`)} ${this.graphDepth} · ${nb.nodes.length - 1} ${s(`linkedFiles`)}` });
    toggle.addEventListener(`click`, () => {
      this.graphOpen = !this.graphOpen;
      this.renderPreview();
    });
    const open = h(`button`, head, { cls: `needle-linkbtn is-accent`, text: s(`openInTab`), attrs: { type: `button` } });
    open.addEventListener(`click`, () => this.host.openGraph(path, this.graphDepth, this.getState()));
    if (!this.graphOpen) return;
    const seg = h(`div`, wrap, { cls: `needle-seg`, attrs: { role: `group`, "aria-label": s(`levels`) } });
    for (const d of [1, 2, 3]) {
      const b = h(`button`, seg, { cls: d === this.graphDepth ? `is-on` : ``, text: String(d), attrs: { type: `button`, "aria-pressed": String(d === this.graphDepth) } });
      b.addEventListener(`click`, () => {
        this.graphDepth = d;
        this.renderPreview();
      });
    }
    const box = h(`div`, wrap, { cls: `needle-gbox` });
    this.drawGraph(box, nb);
  }

  private drawGraph(box: HTMLElement, nb: Neighborhood): void {
    const matches = this.host.engine.matchingPaths({ query: this.state.query, conditions: this.state.conditions });
    renderGraph(box, nb, {
      width: 480,
      height: 300,
      matches,
      label: this.nameOf,
      onSelect: (p) => {
        const i = this.hits.findIndex((x) => x.doc.path === p);
        if (i >= 0) this.choose(i, true);
      },
      onOpen: (p) => this.host.open(p, false),
    });
  }
}
