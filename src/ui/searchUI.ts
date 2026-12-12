import { cycleMode, isCompleteDate, moveCondition, removeCondition, setMode, shiftCondition } from "../core/conditions";
import { toBaseFile } from "../core/base";
import { makeSnippet } from "../core/snippet";
import { searchKey, type SavedSearch } from "../core/favorites";
import type { Condition, Hit, Mode, Neighborhood, SearchResponse, SortDir, SortKey, TextLevel } from "../core/types";
import { describeShort, describeParts, fieldLabel, readSentence } from "./describe";
import { clear, h, icon } from "./dom";
import { renderGraph } from "./graph";
import type { UiHost, UiState } from "./host";
import { buildMenu, MENU_WIDTH, opSelect, opsFor, PopoverHost, valueKind, type FilterKind } from "./menus";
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
  private dragId: string | null = null;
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
    // quand l indexation se termine, la liste affichee est recalculee (la selection est conservee si possible)
    this.unsubscribe = host.engine.onSettled(() => this.run());
  }

  focus(): void {
    this.input.focus();
    this.input.select();
  }

  destroy(): void {
    this.unsubscribe?.();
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

    this.starBtn = h(`button`, bar, { cls: `needle-ghost needle-iconbtn needle-star`, title: s(`favAdd`), attrs: { type: `button`, "aria-label": s(`favAdd`) } });
    this.starBtn.addEventListener(`click`, () => void this.toggleFavorite());
    const listBtn = h(`button`, bar, { cls: `needle-ghost needle-iconbtn`, title: s(`favList`), attrs: { type: `button`, "aria-label": s(`favList`), "aria-haspopup": `dialog`, "aria-expanded": `false` } });
    icon(listBtn, `list`, 15);
    listBtn.addEventListener(`click`, () => this.popovers.show(listBtn, (box) => this.buildFavForm(box), 420, `right`));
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

  /** Ligne de criteres : pastilles, Trier, Nouveau, Criteres avances. */
  private renderCrit(): void {
    clear(this.critEl);
    const chips = h(`div`, this.critEl, { cls: `needle-chips` });
    for (const c of this.state.conditions) {
      const label = describeShort(c, this.nameOf);
      const chip = h(`span`, chips, { cls: `needle-chip mode-` + c.mode.toLowerCase() + (c.off ? ` is-off` : ``), attrs: { draggable: `true`, "data-id": c.id } });
      const mode = h(`button`, chip, { cls: `needle-chip-mode`, title: s(`clickModeHint`), attrs: { type: `button`, "aria-label": (c.mode === `NOT` ? s(`not`) : c.mode === `OR` ? s(`or`) : s(`and`)) + ` : ` + s(`clickModeHint`) } });
      mode.textContent = c.mode === `NOT` ? s(`not`) : c.mode === `OR` ? s(`or`) : s(`and`);
      mode.addEventListener(`click`, () => this.setConditions(cycleMode(this.state.conditions, c.id)));
      const body = h(`button`, chip, { cls: `needle-chip-body`, title: c.off ? s(`chipOn`) : s(`chipOff`), attrs: { type: `button`, "aria-pressed": String(!c.off) } });
      const parts = describeParts(c, this.nameOf);
      if (parts.field) h(`span`, body, { cls: `needle-cp-field`, text: parts.field });
      if (parts.op) h(`span`, body, { cls: `needle-cp-op`, text: parts.op });
      if (parts.value) h(`span`, body, { cls: `needle-cp-value`, text: parts.value });
      body.addEventListener(`click`, () => this.setConditions(this.state.conditions.map((x) => (x.id === c.id ? { ...x, off: !x.off } : x))));
      const more = h(`button`, chip, { cls: `needle-chip-more`, title: s(`moreTitle`), attrs: { type: `button`, "aria-label": s(`moreTitle`) + ` ` + label, "aria-haspopup": `dialog`, "aria-expanded": `false` } });
      icon(more, `more`, 14);
      more.addEventListener(`click`, () => this.popovers.show(more, (box) => this.buildEdit(box, c.id), 300));
      const x = h(`button`, chip, { cls: `needle-chip-x`, title: s(`remove`), attrs: { type: `button`, "aria-label": s(`remove`) + ` ` + label } });
      icon(x, `close`, 9);
      x.addEventListener(`click`, () => this.setConditions(removeCondition(this.state.conditions, c.id)));
      this.bindDrag(chip, c.id, chips);
    }
    this.bindChipsDrag(chips);
    const right = h(`div`, this.critEl, { cls: `needle-crit-actions` });
    const tri = h(`button`, right, { cls: `needle-fbtn`, attrs: { type: `button`, "aria-haspopup": `dialog`, "aria-expanded": `false` } });
    icon(tri, `sort`, 15);
    h(`span`, tri, { text: s(`sortBtn`) });
    tri.addEventListener(`click`, () => this.popovers.show(tri, (box) => this.buildSort(box), 230, `right`));
    const nouv = h(`button`, right, { cls: `needle-fbtn needle-plus`, attrs: { type: `button`, "aria-haspopup": `dialog`, "aria-expanded": `false` } });
    icon(nouv, `plus`, 13);
    h(`span`, nouv, { text: s(`newCrit`) });
    nouv.addEventListener(`click`, () => this.popovers.show(nouv, (box) => this.buildNew(box), 220, `right`));
  }

  /** Menu « Nouveau » : liste des types de criteres, avec un sous-menu qui s ouvre a gauche. */
  private buildNew(box: HTMLElement): void {
    box.classList.add(`needle-cascade`);
    const sub = h(`div`, box, { cls: `needle-sub`, attrs: { role: `dialog` } });
    sub.classList.add(`needle-hidden`);
    const rows: HTMLElement[] = [];
    for (const kind of FILTERS) {
      const row = h(`button`, box, { cls: `needle-pop-action needle-pop-cascade`, attrs: { type: `button`, "data-kind": kind, "aria-haspopup": `dialog` } });
      h(`span`, row, { text: s(`f_` + kind) });
      icon(row, `chevron`, 11).classList.add(`is-right`);
      rows.push(row);
      row.addEventListener(`click`, () => {
        for (const r of rows) r.classList.toggle(`is-selected`, r === row);
        clear(sub);
        sub.classList.remove(`needle-hidden`);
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
    this.activeEl.classList.toggle(`is-empty`, list.length === 0);
    if (list.length === 0) return;
    const row = h(`div`, this.activeEl, { cls: `needle-read-row` });
    const read = h(`div`, row, { cls: `needle-read needle-read-line` });
    h(`span`, read, { cls: `needle-read-label`, text: s(`reading`) + ` : ` });
    for (const seg of readSentence(list, this.nameOf)) h(`span`, read, { cls: `seg-` + seg.kind, text: seg.text });
    const clr = h(`button`, row, { cls: `needle-linkbtn`, text: s(`clearAll`), attrs: { type: `button` } });
    clr.addEventListener(`click`, () => this.setConditions([]));
    const exp = h(`button`, row, { cls: `needle-linkbtn is-accent`, text: s(`exportBase`), attrs: { type: `button` } });
    exp.addEventListener(`click`, () => void this.host.exportBase(toBaseFile(this.state.conditions, { name: `Needle in a haystack`, query: this.state.query }), `Needle in a haystack`));
    h(`div`, this.activeEl, { cls: `needle-read-hint`, text: s(`chipHint`) });
  }

  /** Glisser-deposer d une pastille : elle se place avant ou apres celle qu elle survole. */
  /** Glisser-deposer : la pastille saisie est retiree de la ligne et les autres s ecartent pour laisser un espace. */
  private snapshot: Array<{ id: string; el: HTMLElement; rect: DOMRect }> = [];
  private gapEl: HTMLElement | null = null;
  private gapIndex = -1;

  private bindDrag(chip: HTMLElement, id: string, chips: HTMLElement): void {
    chip.addEventListener(`dragstart`, (e) => {
      this.dragId = id;
      e.dataTransfer?.setData(`text/plain`, id);
      if (e.dataTransfer) e.dataTransfer.effectAllowed = `move`;
      const width = chip.getBoundingClientRect().width;
      chips.style.setProperty(`--needle-gap`, width + `px`);
      // Le retrait de la pastille doit se faire apres la prise en compte du glisser par le navigateur.
      window.setTimeout(() => {
        if (this.dragId !== id) return;
        chip.classList.add(`is-lifted`);
        this.snapshot = Array.from(chips.querySelectorAll<HTMLElement>(`.needle-chip`))
          .filter((el) => el !== chip)
          .map((el) => ({ id: el.dataset.id ?? ``, el, rect: el.getBoundingClientRect() }));
      }, 0);
    });
    chip.addEventListener(`dragend`, () => {
      this.dragId = null;
      this.removeGap();
      chip.classList.remove(`is-lifted`);
    });
  }

  private removeGap(): void {
    this.gapEl?.remove();
    this.gapEl = null;
    this.gapIndex = -1;
    this.snapshot = [];
  }

  /** Position d insertion d apres les positions des pastilles au debut du deplacement. */
  private insertIndex(x: number, y: number): number {
    for (let k = 0; k < this.snapshot.length; k++) {
      const r = this.snapshot[k].rect;
      if (y < r.top || (y <= r.bottom && x < r.left + r.width / 2)) return k;
    }
    return this.snapshot.length;
  }

  private bindChipsDrag(chips: HTMLElement): void {
    chips.addEventListener(`dragover`, (e) => {
      if (this.dragId === null || this.snapshot.length === 0) return;
      e.preventDefault();
      const k = this.insertIndex(e.clientX, e.clientY);
      if (k === this.gapIndex && this.gapEl) return;
      this.gapIndex = k;
      const before = k < this.snapshot.length ? this.snapshot[k].el : null;
      if (!this.gapEl) this.gapEl = h(`span`, null, { cls: `needle-chip-gap` });
      chips.insertBefore(this.gapEl, before);
      const gap = this.gapEl;
      gap.classList.remove(`is-open`);
      void gap.offsetWidth;
      gap.classList.add(`is-open`);
    });
    chips.addEventListener(`dragleave`, (e) => {
      // On ne retire l espace que si le pointeur est reellement sorti de la ligne (les dragleave internes sont ignores).
      const r = chips.getBoundingClientRect();
      if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) return;
      this.gapEl?.remove();
      this.gapEl = null;
      this.gapIndex = -1;
    });
    chips.addEventListener(`drop`, (e) => {
      e.preventDefault();
      const from = this.dragId;
      const k = this.gapIndex >= 0 ? this.gapIndex : this.insertIndex(e.clientX, e.clientY);
      const snap = this.snapshot;
      this.dragId = null;
      this.removeGap();
      if (from === null || snap.length === 0) return;
      const target = k < snap.length ? snap[k] : snap[snap.length - 1];
      this.setConditions(moveCondition(this.state.conditions, from, target.id, k >= snap.length));
    });
  }

  /** Fenetre « Modifier le critere » : combinaison, comparaison, valeur, deplacement. */
  private buildEdit(box: HTMLElement, id: string): void {
    const render = () => {
      clear(box);
      const list = this.state.conditions;
      const idx = list.findIndex((x) => x.id === id);
      const c = list[idx];
      if (!c) {
        this.popovers.close();
        return;
      }
      // redraw = false pour une saisie de valeur : reconstruire la fenetre a chaque chiffre ferait perdre la saisie en cours.
      const update = (patch: Partial<Condition>, redraw = true) => {
        this.setConditions(this.state.conditions.map((x) => (x.id === id ? { ...x, ...patch } : x)));
        if (redraw) render();
      };
      h(`div`, box, { cls: `needle-pop-title`, text: s(`editCrit`) + ` : ` + fieldLabel(c) });

      h(`div`, box, { cls: `needle-pop-sep`, text: s(`combination`) });
      const seg = h(`div`, box, { cls: `needle-seg needle-modeseg`, attrs: { role: `group`, "aria-label": s(`combination`) } });
      const firstPositive = list.findIndex((x) => x.mode !== `NOT`) === idx;
      for (const m of [`AND`, `OR`, `NOT`] as Mode[]) {
        const blocked = m === `OR` && firstPositive;
        const b = h(`button`, seg, { cls: `mode-` + m.toLowerCase() + (c.mode === m ? ` is-on` : ``), text: m === `AND` ? s(`and`) : m === `OR` ? s(`or`) : s(`not`), title: blocked ? s(`modeTip_firstOr`) : s(`modeTip_` + m), attrs: { type: `button`, "aria-pressed": String(c.mode === m) } });
        if (blocked) b.setAttribute(`disabled`, `true`);
        b.addEventListener(`click`, () => {
          this.setConditions(setMode(this.state.conditions, id, m));
          render();
        });
      }
      h(`div`, box, { cls: `needle-pop-hint`, text: c.mode === `OR` && firstPositive ? s(`modeTip_firstOr`) : s(`modeTip_` + c.mode) });

      const ops = opsFor(c.field);
      if (ops.length > 1) {
        h(`div`, box, { cls: `needle-pop-sep`, text: s(`comparison`) });
        opSelect(box, c.field, ops, s(`comparison`), c.op, (op) => {
          if (op === c.op) return;
          const reset = valueKind(c.field, op) !== valueKind(c.field, c.op);
          update({ op, ...(reset ? { value: ``, value2: `` } : {}) });
        });
      }

      const kind = valueKind(c.field, c.op);
      if (kind !== `none`) {
        h(`div`, box, { cls: `needle-pop-sep`, text: s(`valueLbl`) });
        if (kind === `path`) {
          h(`div`, box, { cls: `needle-line-value`, text: this.nameOf(c.value ?? ``) });
        } else {
          const type = kind === `date` ? `date` : kind === `number` || kind === `days` ? `number` : `text`;
          const inp = h(`input`, box, { cls: `needle-pop-input`, attrs: { type, "aria-label": s(`valueLbl`) } });
          inp.value = c.field === `tag` ? (c.value ?? ``).replace(/^#/, ``) : (c.value ?? ``);
          const apply = () => {
            const v = inp.value.trim();
            if (kind === `date` && !isCompleteDate(v)) return;
            update({ value: v }, false);
          };
          inp.addEventListener(`change`, apply);
          inp.addEventListener(`keydown`, (e) => {
            if (e.key === `Enter`) apply();
          });
          if (c.op === `between`) {
            h(`div`, box, { cls: `needle-pop-hint`, text: s(`and2`) });
            const i2 = h(`input`, box, { cls: `needle-pop-input`, attrs: { type: `date`, "aria-label": s(`valueLbl`) } });
            i2.value = c.value2 ?? ``;
            i2.addEventListener(`change`, () => {
              if (isCompleteDate(i2.value)) update({ value2: i2.value }, false);
            });
          }
        }
      }

      h(`div`, box, { cls: `needle-pop-sep` });
      const moves = h(`div`, box, { cls: `needle-modeseg-row` });
      const earlier = h(`button`, moves, { cls: `needle-btn`, text: `← ` + s(`moveEarlier`), attrs: { type: `button` } });
      const later = h(`button`, moves, { cls: `needle-btn`, text: s(`moveLater`) + ` →`, attrs: { type: `button` } });
      if (idx === 0) earlier.setAttribute(`disabled`, `true`);
      if (idx === list.length - 1) later.setAttribute(`disabled`, `true`);
      earlier.addEventListener(`click`, () => {
        this.setConditions(shiftCondition(this.state.conditions, id, -1));
        render();
      });
      later.addEventListener(`click`, () => {
        this.setConditions(shiftCondition(this.state.conditions, id, 1));
        render();
      });
    };
    render();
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

  /** Nom automatique d un favori : la recherche puis ses premiers criteres. */
  private autoName(entry: SavedSearch = this.current()): string {
    const base = entry.query.trim() || s(`allFiles`);
    const crit = entry.conditions.slice(0, 3).map((c) => describeShort(c, this.nameOf)).join(`, `);
    let name = crit ? base + ` : ` + crit : base;
    if (name.length > 70) name = name.slice(0, 69).trimEnd() + `…`;
    const taken = new Set(this.favs.map((f) => f.name));
    let out = name;
    for (let i = 2; taken.has(out); i++) out = name + ` (` + i + `)`;
    return out;
  }

  /** Etoile : un clic ajoute la recherche en cours aux favoris, un second clic la retire. */
  private async toggleFavorite(): Promise<void> {
    await this.refreshFavs();
    const existing = this.favOf(this.current());
    if (existing) await this.host.removeFavorite(existing.name);
    else await this.host.saveFavorite(this.current(this.autoName()));
    await this.refreshFavs();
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
    this.starBtn.setAttribute(`aria-pressed`, String(on));
  }

  private apply(item: SavedSearch): void {
    this.popovers.close();
    this.setState({ query: item.query, conditions: item.conditions.map((c) => ({ ...c })), sort: item.sort, sortDir: item.sortDir, level: item.level });
  }

  /** Texte d une ligne de liste : le nom ou la recherche en gras, les criteres en plus clair, sur une ligne (deux au maximum). */
  private entryLabel(row: HTMLElement, it: SavedSearch, bold: string, lightExtra: string): HTMLElement {
    const label = h(`button`, row, { cls: `needle-hist-label needle-bare`, attrs: { type: `button` } });
    const outer = h(`span`, label, { cls: `needle-hist-text` });
    // Un seul enfant : dans une boite a coupure de lignes, chaque enfant serait sinon empile comme un bloc.
    const text = h(`span`, outer, { cls: `needle-hist-in` });
    h(`strong`, text, { text: bold });
    const crit = it.conditions.length > 0 ? it.conditions.map((c) => describeShort(c, this.nameOf)).join(` · `) : ``;
    const lvl = it.level !== `contains` ? s(it.level) : ``;
    const light = [lightExtra, lvl, crit].filter((x) => x !== ``).join(` · `);
    if (light) h(`span`, text, { cls: `needle-hist-crit`, text: `  ` + light });
    return label;
  }

  private iconBtn(parent: HTMLElement, name: `edit` | `trash`, tip: string): HTMLButtonElement {
    const b = h(`button`, parent, { cls: `needle-hist-star needle-bare`, title: tip, attrs: { type: `button`, "aria-label": tip } });
    icon(b, name, 14);
    return b;
  }

  /** Liste des favoris : ouvrir, renommer, supprimer. */
  private buildFavForm(box: HTMLElement): void {
    box.classList.add(`needle-pop-hist`);
    const render = () => {
      clear(box);
      h(`div`, box, { cls: `needle-pop-title`, text: s(`favMine`) });
      if (this.favs.length === 0) h(`div`, box, { cls: `needle-pop-empty`, text: s(`favNone`) });
      for (const fav of this.favs) this.favRow(box, fav, render);
      if (this.favs.length > 0) h(`div`, box, { cls: `needle-pop-tip`, text: s(`favManageHint`) });
    };
    render();
    // Relit le fichier a l ouverture : il a pu etre modifie depuis Obsidian.
    void this.refreshFavs().then(() => {
      if (box.isConnected && !box.querySelector(`.needle-hist-row input`)) render();
    });
  }

  /** Une ligne de favori : ouvrir, renommer, supprimer (avec confirmation). */
  private favRow(box: HTMLElement, fav: SavedSearch, render: () => void): void {
    const row = h(`div`, box, { cls: `needle-hist-row` });
    const label = this.entryLabel(row, fav, fav.name, fav.query.trim() || s(`allFiles`));
    label.addEventListener(`click`, () => this.apply(fav));
    const edit = this.iconBtn(row, `edit`, s(`favRename`));
    const del = this.iconBtn(row, `trash`, s(`favDelete`));
    edit.addEventListener(`click`, () => {
      clear(row);
      const input = h(`input`, row, { cls: `needle-pop-input`, attrs: { type: `text`, "aria-label": s(`favName`) } });
      input.value = fav.name;
      const ok = h(`button`, row, { cls: `needle-pop-primary needle-hist-ok`, text: s(`save`), attrs: { type: `button` } });
      const go = async () => {
        const name = input.value.trim();
        if (!name) return;
        if (name !== fav.name && this.favs.some((f) => f.name === name)) {
          input.title = s(`favExists`);
          input.classList.add(`is-invalid`);
          return;
        }
        if (name !== fav.name) await this.host.renameFavorite(fav.name, name);
        await this.refreshFavs();
        render();
      };
      ok.addEventListener(`click`, () => void go());
      input.addEventListener(`keydown`, (e) => {
        const k = e.key;
        if (k === `Enter`) void go();
        if (k === `Escape`) {
          e.stopPropagation();
          render();
        }
      });
      input.focus();
      input.select();
    });
    del.addEventListener(`click`, () => {
      clear(row);
      h(`span`, row, { cls: `needle-hist-ask`, text: s(`favDeleteAsk`) + ` ` + fav.name });
      const yes = h(`button`, row, { cls: `needle-pop-primary needle-hist-ok`, text: s(`favYes`), attrs: { type: `button` } });
      const no = h(`button`, row, { cls: `needle-pop-action needle-hist-ok`, text: s(`favNo`), attrs: { type: `button` } });
      yes.addEventListener(`click`, () => {
        void (async () => {
          await this.host.removeFavorite(fav.name);
          await this.refreshFavs();
          render();
        })();
      });
      no.addEventListener(`click`, () => render());
      no.focus();
    });
  }

  /** Triangle du champ : les dix dernieres recherches, de la plus recente a la plus ancienne. */
  private buildHistory(box: HTMLElement): void {
    box.classList.add(`needle-pop-hist`);
    const render = () => {
      clear(box);
      const items = this.host.history();
      if (items.length === 0) h(`div`, box, { cls: `needle-pop-empty`, text: s(`histEmpty`) });
      for (const it of items) {
        const fav = this.favOf(it);
        const row = h(`div`, box, { cls: `needle-hist-row` });
        const star = h(`button`, row, { cls: `needle-hist-star needle-bare` + (fav ? ` is-fav` : ``), title: fav ? s(`favRemove`) : s(`favAdd`), attrs: { type: `button`, "aria-label": fav ? s(`favRemove`) : s(`favAdd`) } });
        icon(star, fav ? `star` : `starOutline`, 14);
        star.addEventListener(`click`, (ev) => {
          ev.stopPropagation();
          void (async () => {
          if (fav) {
            await this.host.removeFavorite(fav.name);
            await this.refreshFavs();
            render();
          } else {
            await this.host.saveFavorite({ ...it, name: this.autoName(it) });
            await this.refreshFavs();
            render();
          }
          })();
        });
        const label = this.entryLabel(row, it, it.query.trim() || `(` + s(`allFiles`) + `)`, ``);
        label.addEventListener(`click`, () => this.apply(it));
      }
      if (items.length > 0) h(`div`, box, { cls: `needle-pop-tip`, text: s(`histHint`) });
    };
    render();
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

  private runToken = 0;
  private unsubscribe: (() => void) | null = null;

  run(): void {
    const token = ++this.runToken;
    const req = { query: this.state.query, conditions: this.state.conditions, limit: this.host.maxResults(), sort: this.state.sort, sortDir: this.state.sortDir, textLevel: this.state.level };
    void this.host.engine.search(req).then((res) => {
      // une reponse arrivee apres une recherche plus recente est ignoree
      if (token === this.runToken) this.showResults(res);
    });
  }

  private showResults(res: SearchResponse): void {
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

  private listToken = 0;
  private rendered = 0;
  private static readonly FIRST_ROWS = 25;
  private static readonly CHUNK_ROWS = 25;

  /** Affiche les premieres lignes tout de suite, puis le reste par petits lots pour ne pas bloquer l interface. */
  private renderList(): void {
    clear(this.listEl);
    this.rendered = 0;
    const token = ++this.listToken;
    if (this.hits.length === 0) {
      h(`div`, this.listEl, { cls: `needle-empty`, text: s(`noResult`) });
      return;
    }
    this.renderUpTo(SearchUI.FIRST_ROWS);
    const win = this.root.ownerDocument.defaultView;
    const later = (fn: () => void) => (win?.requestAnimationFrame ? win.requestAnimationFrame(() => fn()) : void window.setTimeout(fn, 16));
    const next = () => {
      if (token !== this.listToken || this.rendered >= this.hits.length) return;
      this.renderUpTo(this.rendered + SearchUI.CHUNK_ROWS);
      later(next);
    };
    if (this.rendered < this.hits.length) later(next);
  }

  /** Construit les lignes manquantes jusqu a la ligne n (exclue). */
  private renderUpTo(n: number): void {
    const end = Math.min(n, this.hits.length);
    for (let i = this.rendered; i < end; i++) this.renderRow(this.hits[i], i);
    this.rendered = Math.max(this.rendered, end);
  }

  private renderRow(hit: Hit, i: number): void {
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
  }

  private choose(i: number, scroll = false): void {
    if (i < 0 || i >= this.hits.length || i === this.selected) return;
    this.renderUpTo(i + 1);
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
    const extractBox = h(`div`, this.previewEl, { cls: `needle-extract-box` });
    void this.host.engine.contentOf(doc.path).then((full) => {
      if (!full || !extractBox.isConnected) return;
      h(`div`, extractBox, { cls: `needle-sec`, text: s(`extract`) });
      const sn = makeSnippet(full, hit.terms.length ? hit.terms : this.lastTerms, 420);
      appendHighlighted(h(`div`, extractBox, { cls: `needle-extract` }), sn.text, sn.ranges);
    });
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
    void this.host.engine.matchingPaths({ query: this.state.query, conditions: this.state.conditions }).then((matches) => {
      if (!box.isConnected) return;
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
    });
  }
}
