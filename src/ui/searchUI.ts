import { cycleMode, removeCondition } from "../core/conditions";
import { toBaseFile } from "../core/base";
import { makeSnippet } from "../core/snippet";
import { searchKey, type SavedSearch } from "../core/favorites";
import type { Condition, Hit, Neighborhood, Op, SortDir, SortKey, TextLevel } from "../core/types";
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
  private critEl!: HTMLElement;
  private starBtn!: HTMLElement;
  private favs: SavedSearch[] = [];
  private histTimer: number | null = null;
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
    this.state = initial ? { ...initial, conditions: [...initial.conditions] } : { query: ``, conditions: [], sort: `relevance`, level: `contains` };
    this.root = h(`div`, parent, { cls: `needle-ui` });
    this.popovers = new PopoverHost(this.root);
    this.build();
    void this.refreshFavs();
    this.run();
  }

  focus(): void {
    this.input.focus();
    this.input.select();
  }

  destroy(): void {
    if (this.timer !== null) window.clearTimeout(this.timer);
    this.flushHistory();
    this.popovers.close();
    this.root.remove();
  }

  getState(): UiState {
    return { query: this.state.query, conditions: [...this.state.conditions], sort: this.state.sort, sortDir: this.state.sortDir, level: this.state.level };
  }

  setState(next: UiState): void {
    this.state = { ...next, conditions: [...next.conditions] };
    this.input.value = this.state.query;
    this.levelSel.value = this.state.level;
    this.renderActive();
    this.run();
  }

  private levelSel!: HTMLSelectElement;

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

    this.levelSel = h(`select`, bar, { cls: `needle-level`, attrs: { "aria-label": s(`levelLabel`) } });
    for (const lv of [`contains`, `is`, `isExact`] as TextLevel[]) {
      const o = h(`option`, this.levelSel, { text: s(lv), attrs: { value: lv, title: s(`tip_lvl_` + lv) } });
      if (lv === this.state.level) o.selected = true;
    }
    this.levelSel.title = s(`tip_lvl_` + this.state.level);
    this.levelSel.addEventListener(`change`, () => {
      this.state.level = this.levelSel.value as TextLevel;
      this.levelSel.title = s(`tip_lvl_` + this.state.level);
      this.run();
      this.renderStar();
    });

    this.starBtn = h(`button`, bar, { cls: `needle-ghost needle-iconbtn needle-star`, title: s(`favAdd`), attrs: { type: `button`, "aria-label": s(`favAdd`), "aria-haspopup": `dialog`, "aria-expanded": `false` } });
    this.starBtn.addEventListener(`click`, () => this.popovers.show(this.starBtn, (box) => this.buildFavForm(box), 280, `right`));
    const histBtn = h(`button`, bar, { cls: `needle-ghost needle-iconbtn`, title: s(`histTitle`), attrs: { type: `button`, "aria-label": s(`histTitle`), "aria-haspopup": `dialog`, "aria-expanded": `false` } });
    icon(histBtn, `chevron`, 14);
    histBtn.addEventListener(`click`, () => this.popovers.show(histBtn, (box) => this.buildHistory(box), 520, `right`));
    if (this.host.detach) {
      const d = h(`button`, bar, { cls: `needle-ghost needle-iconbtn`, title: s(`detach`), attrs: { type: `button`, "aria-label": s(`detach`) } });
      icon(d, `popout`, 16);
      d.addEventListener(`click`, () => this.host.detach?.(this.getState()));
    }

    this.critEl = h(`div`, this.root, { cls: `needle-crit`, attrs: { role: `toolbar` } });
    this.activeEl = h(`div`, this.root, { cls: `needle-active` });
    const body = h(`div`, this.root, { cls: `needle-main` });
    this.listEl = h(`div`, body, { cls: `needle-list`, attrs: { role: `listbox`, "aria-label": s(`results`) } });
    this.previewEl = h(`div`, body, { cls: `needle-preview`, attrs: { "aria-label": s(`preview`) } });
    this.footEl = h(`div`, this.root, { cls: `needle-foot` });
    this.renderActive();
    this.renderStar();
  }

  private menuCtx() {
    return {
      root: this.root,
      host: this.host,
      state: () => this.state,
      setConditions: (list: Condition[]) => {
        this.state.conditions = list;
        this.renderActive();
        this.run();
      },
    };
  }

  private setConditions(list: Condition[]): void {
    this.menuCtx().setConditions(list);
  }

  private pillClass(c: Condition, idx: number): { cls: string; text: string } {
    const hasPrev = this.state.conditions.slice(0, idx).some((x) => x.mode !== `NOT`);
    if (c.mode === `NOT`) return { cls: `is-not`, text: s(`not`) };
    if (!hasPrev) return { cls: `is-first`, text: s(`si`) };
    return c.mode === `OR` ? { cls: `is-or`, text: s(`or`) } : { cls: `is-and`, text: s(`and`) };
  }

  /** Ligne de criteres : pastilles, Trier, Nouveau, Criteres avances. */
  private renderCrit(): void {
    clear(this.critEl);
    const chips = h(`div`, this.critEl, { cls: `needle-chips` });
    for (const c of this.state.conditions) {
      const label = describeShort(c, this.nameOf);
      const chip = h(`span`, chips, { cls: `needle-chip mode-` + c.mode.toLowerCase() + (c.off ? ` is-off` : ``) });
      const mode = h(`button`, chip, { cls: `needle-chip-mode`, title: s(`clickModeHint`), attrs: { type: `button`, "aria-label": (c.mode === `NOT` ? s(`not`) : c.mode === `OR` ? s(`or`) : s(`and`)) + ` : ` + s(`clickModeHint`) } });
      mode.textContent = c.mode === `NOT` ? s(`not`) : c.mode === `OR` ? s(`or`) : s(`and`);
      mode.addEventListener(`click`, () => this.setConditions(cycleMode(this.state.conditions, c.id)));
      const body = h(`button`, chip, { cls: `needle-chip-body`, text: label, title: c.off ? s(`chipOn`) : s(`chipOff`), attrs: { type: `button`, "aria-pressed": String(!c.off) } });
      body.addEventListener(`click`, () => this.setConditions(this.state.conditions.map((x) => (x.id === c.id ? { ...x, off: !x.off } : x))));
      const x = h(`button`, chip, { cls: `needle-chip-x`, title: s(`remove`), attrs: { type: `button`, "aria-label": s(`remove`) + ` ` + label } });
      icon(x, `close`, 9);
      x.addEventListener(`click`, () => this.setConditions(removeCondition(this.state.conditions, c.id)));
    }
    const right = h(`div`, this.critEl, { cls: `needle-crit-actions` });
    const tri = h(`button`, right, { cls: `needle-fbtn`, attrs: { type: `button`, "aria-haspopup": `dialog`, "aria-expanded": `false` } });
    icon(tri, `sort`, 15);
    h(`span`, tri, { text: s(`sortBtn`) });
    tri.addEventListener(`click`, () => this.popovers.show(tri, (box) => this.buildSort(box), 230, `right`));
    const nouv = h(`button`, right, { cls: `needle-fbtn needle-plus`, attrs: { type: `button`, "aria-haspopup": `dialog`, "aria-expanded": `false` } });
    icon(nouv, `plus`, 13);
    h(`span`, nouv, { text: s(`newCrit`) });
    nouv.addEventListener(`click`, () => this.popovers.show(nouv, (box) => this.buildNew(box), 220, `right`));
    const adv = h(`button`, right, { cls: `needle-fbtn` + (this.plusOpen ? ` is-active` : ``), attrs: { type: `button`, "aria-pressed": String(this.plusOpen) } });
    h(`span`, adv, { text: s(`advCrit`) });
    icon(adv, `chevron`, 12).classList.toggle(`is-open`, this.plusOpen);
    adv.addEventListener(`click`, () => {
      this.plusOpen = !this.plusOpen;
      this.popovers.close();
      this.renderActive();
    });
  }

  /** Menu « Nouveau » : liste des types de criteres, avec un sous-menu qui s ouvre a gauche. */
  private buildNew(box: HTMLElement): void {
    box.classList.add(`needle-cascade`);
    const sub = h(`div`, box, { cls: `needle-sub`, attrs: { role: `dialog` } });
    sub.style.display = `none`;
    const rows: HTMLElement[] = [];
    for (const kind of FILTERS) {
      const row = h(`button`, box, { cls: `needle-pop-action needle-pop-cascade`, attrs: { type: `button`, "data-kind": kind, "aria-haspopup": `dialog` } });
      h(`span`, row, { text: s(`f_` + kind) });
      icon(row, `chevron`, 11).classList.add(`is-right`);
      rows.push(row);
      row.addEventListener(`click`, () => {
        for (const r of rows) r.classList.toggle(`is-selected`, r === row);
        clear(sub);
        sub.style.display = ``;
        sub.style.width = (MENU_WIDTH[kind] ?? 300) + `px`;
        buildMenu(kind, sub, this.menuCtx(), () => this.popovers.close());
      });
    }
  }

  private buildSort(box: HTMLElement): void {
    const keys: SortKey[] = [`relevance`, `name`, `modified`, `created`, `size`, `ext`];
    const render = () => {
      clear(box);
      for (const k of keys) {
        const b = h(`button`, box, { cls: `needle-pop-action needle-pop-check` + (k === this.state.sort ? ` is-selected` : ``), attrs: { type: `button`, "aria-pressed": String(k === this.state.sort) } });
        const c = h(`span`, b, { cls: `needle-check-slot` });
        if (k === this.state.sort) icon(c, `check`, 12);
        h(`span`, b, { text: s(`s_` + k).replace(/^./, (m) => m.toUpperCase()) });
        b.addEventListener(`click`, () => {
          this.state.sort = k;
          this.state.sortDir = undefined;
          this.run();
          render();
        });
      }
      h(`div`, box, { cls: `needle-pop-sep` });
      const cur: SortDir = this.state.sortDir ?? (this.state.sort === `name` || this.state.sort === `ext` ? `asc` : `desc`);
      for (const d of [`desc`, `asc`] as SortDir[]) {
        const b = h(`button`, box, { cls: `needle-pop-action needle-pop-check` + (d === cur ? ` is-selected` : ``), attrs: { type: `button`, "aria-pressed": String(d === cur) } });
        const c = h(`span`, b, { cls: `needle-check-slot` });
        if (d === cur) icon(c, `check`, 12);
        h(`span`, b, { text: d === `desc` ? s(`dirDesc`) : s(`dirAsc`) });
        b.addEventListener(`click`, () => {
          this.state.sortDir = d;
          this.run();
          render();
        });
      }
    };
    render();
  }

  private renderActive(): void {
    this.renderCrit();
    clear(this.activeEl);
    const list = this.state.conditions;
    this.activeEl.classList.toggle(`is-empty`, list.length === 0 && !this.plusOpen);
    if (list.length === 0 && !this.plusOpen) return;
    if (!this.plusOpen) {
      const read = h(`div`, this.activeEl, { cls: `needle-read needle-read-line` });
      h(`span`, read, { cls: `needle-read-label`, text: s(`reading`) + ` : ` });
      for (const seg of readSentence(list, this.nameOf)) h(`span`, read, { cls: `seg-` + seg.kind, text: seg.text });
      h(`div`, this.activeEl, { cls: `needle-read-hint`, text: s(`chipHint`) });
      return;
    }
    const panel = h(`div`, this.activeEl, { cls: `needle-lines` });
    if (list.length === 0) h(`div`, panel, { cls: `needle-pop-empty`, text: s(`advancedEmpty`) });
    list.forEach((c, i) => {
      const row = h(`div`, panel, { cls: `needle-line` + (c.off ? ` is-off` : ``) });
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
    if (list.length > 0) {
      const read = h(`div`, panel, { cls: `needle-read` });
      h(`span`, read, { cls: `needle-read-label`, text: s(`reading`) + ` : ` });
      for (const seg of readSentence(list, this.nameOf)) h(`span`, read, { cls: `seg-` + seg.kind, text: seg.text });
      h(`div`, panel, { cls: `needle-read-hint`, text: s(`clickModeHint`) });
    }
    const actions = h(`div`, this.activeEl, { cls: `needle-actions` });
    h(`span`, actions, { cls: `needle-muted`, text: s(`moreHint`) });
    h(`span`, actions, { cls: `needle-grow` });
    const clr = h(`button`, actions, { cls: `needle-linkbtn`, text: s(`clearAll`), attrs: { type: `button` } });
    clr.addEventListener(`click`, () => this.setConditions([]));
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

  private async refreshFavs(): Promise<void> {
    try {
      this.favs = await this.host.favorites();
    } catch {
      this.favs = [];
    }
    this.renderStar();
  }

  private current(name = ``): SavedSearch {
    return { name, query: this.state.query, conditions: this.state.conditions.map((c) => ({ ...c })), level: this.state.level, sort: this.state.sort, ...(this.state.sortDir ? { sortDir: this.state.sortDir } : {}) };
  }

  private favOf(entry: SavedSearch): SavedSearch | undefined {
    const key = searchKey(entry);
    return this.favs.find((f) => searchKey(f) === key);
  }

  private renderStar(): void {
    if (!this.starBtn) return;
    clear(this.starBtn);
    const on = this.favOf(this.current()) !== undefined;
    icon(this.starBtn, on ? `star` : `starOutline`, 16);
    this.starBtn.classList.toggle(`is-fav`, on);
    this.starBtn.title = on ? s(`favRemove`) : s(`favAdd`);
  }

  private apply(item: SavedSearch): void {
    this.popovers.close();
    this.setState({ query: item.query, conditions: item.conditions.map((c) => ({ ...c })), sort: item.sort, sortDir: item.sortDir, level: item.level });
  }

  /** Etoile du champ : nommer la recherche courante ou la retirer des favoris. */
  private buildFavForm(box: HTMLElement): void {
    const existing = this.favOf(this.current());
    h(`div`, box, { cls: `needle-pop-title`, text: existing ? s(`favRemove`) : s(`favAdd`) });
    const input = h(`input`, box, { cls: `needle-pop-input`, attrs: { type: `text`, placeholder: s(`favName`), "aria-label": s(`favName`) } });
    input.value = existing ? existing.name : this.state.query.trim();
    const go = async () => {
      const name = input.value.trim();
      if (!name) return;
      await this.host.saveFavorite(this.current(name));
      this.popovers.close();
      await this.refreshFavs();
    };
    const btn = h(`button`, box, { cls: `needle-pop-primary`, text: s(`save`), attrs: { type: `button` } });
    btn.addEventListener(`click`, () => void go());
    input.addEventListener(`keydown`, (e) => {
      if ((e as KeyboardEvent).key === `Enter`) void go();
    });
    if (existing) {
      const rm = h(`button`, box, { cls: `needle-pop-action`, text: s(`favRemove`), attrs: { type: `button` } });
      rm.addEventListener(`click`, async () => {
        await this.host.removeFavorite(existing.name);
        this.popovers.close();
        await this.refreshFavs();
      });
    }
    input.focus();
    input.select();
  }

  /** Triangle du champ : favoris puis dix dernieres recherches. */
  private buildHistory(box: HTMLElement): void {
    const render = () => {
      clear(box);
      const section = (title: string, items: SavedSearch[], empty?: string) => {
        h(`div`, box, { cls: `needle-pop-title`, text: title });
        if (items.length === 0 && empty) h(`div`, box, { cls: `needle-pop-empty`, text: empty });
        for (const it of items) {
          const fav = it.name ? it : this.favOf(it);
          const row = h(`div`, box, { cls: `needle-hist-row` });
          const star = h(`button`, row, { cls: `needle-hist-star` + (fav ? ` is-fav` : ``), title: fav ? s(`favRemove`) : s(`favAdd`), attrs: { type: `button`, "aria-label": fav ? s(`favRemove`) : s(`favAdd`) } });
          icon(star, fav ? `star` : `starOutline`, 15);
          star.addEventListener(`click`, async (ev) => {
            ev.stopPropagation();
            if (fav) {
              await this.host.removeFavorite(fav.name);
              await this.refreshFavs();
              render();
            } else {
              this.popoverName(row, it, render);
            }
          });
          const label = h(`button`, row, { cls: `needle-hist-label needle-bare`, attrs: { type: `button` } });
          const top = h(`span`, label, { cls: `needle-hist-top` });
          if (fav) h(`strong`, top, { text: fav.name + ` : ` });
          h(`span`, top, { text: it.query.trim() || `(` + s(`allFiles`) + `)` });
          const crit = it.conditions.length > 0 ? it.conditions.map((c) => describeShort(c, this.nameOf)).join(` · `) : ``;
          const lvl = it.level !== `contains` ? s(it.level) + (crit ? ` · ` : ``) : ``;
          if (crit || lvl) h(`span`, label, { cls: `needle-hist-crit`, text: lvl + crit });
          label.addEventListener(`click`, () => this.apply(it));
        }
      };
      section(s(`favTitle`), this.favs, undefined);
      section(s(`histTitle`), this.host.history(), s(`histEmpty`));
      h(`div`, box, { cls: `needle-pop-tip`, text: s(`histHint`) });
    };
    render();
  }

  /** Remplace une ligne de l historique par un champ de nom pour en faire un favori. */
  private popoverName(row: HTMLElement, it: SavedSearch, done: () => void): void {
    clear(row);
    const input = h(`input`, row, { cls: `needle-pop-input`, attrs: { type: `text`, placeholder: s(`favName`), "aria-label": s(`favName`) } });
    input.value = it.query.trim();
    const go = async () => {
      const name = input.value.trim();
      if (!name) return;
      await this.host.saveFavorite({ ...it, name });
      await this.refreshFavs();
      done();
    };
    const ok = h(`button`, row, { cls: `needle-pop-primary needle-hist-ok`, text: s(`save`), attrs: { type: `button` } });
    ok.addEventListener(`click`, () => void go());
    input.addEventListener(`keydown`, (e) => {
      if ((e as KeyboardEvent).key === `Enter`) void go();
    });
    input.focus();
    input.select();
  }

  private scheduleHistory(): void {
    if (this.histTimer !== null) window.clearTimeout(this.histTimer);
    this.histTimer = window.setTimeout(() => this.flushHistory(), 1500);
  }

  private flushHistory(): void {
    if (this.histTimer !== null) window.clearTimeout(this.histTimer);
    this.histTimer = null;
    if (this.state.query.trim() === `` && this.state.conditions.length === 0) return;
    this.host.pushHistory(this.current());
  }

  run(): void {
    const res = this.host.engine.search({ query: this.state.query, conditions: this.state.conditions, limit: this.host.maxResults(), sort: this.state.sort as SortKey, sortDir: this.state.sortDir, textLevel: this.state.level });
    this.hits = res.hits;
    this.lastTerms = [...new Set(res.hits.flatMap((x) => x.terms))];
    this.selected = this.hits.length > 0 ? 0 : -1;
    this.renderList();
    this.renderPreview();
    this.renderStar();
    this.scheduleHistory();
    clear(this.footEl);
    const info = h(`span`, this.footEl, { cls: `needle-foot-info` });
    info.textContent = `${res.total} ${res.total > 1 ? s(`results`) : s(`result`)} ${s(`of`)} ${this.host.engine.size} ${s(`files`)} · ${Math.round(res.elapsedMs)} ms`;
    h(`span`, this.footEl, { cls: `needle-grow` });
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
