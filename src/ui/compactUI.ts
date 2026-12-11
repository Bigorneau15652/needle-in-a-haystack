import { removeCondition } from "../core/conditions";
import type { Condition, Hit, SearchResponse, SortKey } from "../core/types";
import { describeShort } from "./describe";
import { clear, h, icon } from "./dom";
import type { UiHost, UiState } from "./host";
import { buildMenu, PopoverHost, type FilterKind } from "./menus";
import { appendHighlighted } from "./searchUI";
import { s } from "./strings";

const QUICK: Array<{ kind: FilterKind; label: string }> = [
  { kind: `tag`, label: `f_tag` },
  { kind: `modified`, label: `f_date` },
  { kind: `bookmark`, label: `f_bookmark` },
  { kind: `folder`, label: `f_folder` },
];

/** Panneau compact de la barre laterale : simple, sans apercu, texte seulement. */
export class CompactUI {
  readonly root: HTMLElement;
  private state: UiState = { query: ``, conditions: [], sort: `relevance`, level: `contains` };
  private input!: HTMLInputElement;
  private chipsEl!: HTMLElement;
  private infoEl!: HTMLElement;
  private listEl!: HTMLElement;
  private quickEl!: HTMLElement;
  private popovers: PopoverHost;
  private hits: Hit[] = [];
  private timer: number | null = null;

  constructor(parent: HTMLElement, private readonly host: UiHost) {
    this.root = h(`div`, parent, { cls: `needle-compact` });
    this.popovers = new PopoverHost(this.root);
    this.build();
    this.run();
    // quand l indexation se termine, la liste affichee est recalculee
    this.unsubscribe = host.engine.onSettled(() => this.run());
  }

  destroy(): void {
    this.unsubscribe?.();
    if (this.timer !== null) window.clearTimeout(this.timer);
    this.popovers.close();
    this.root.remove();
  }

  focus(): void {
    this.input.focus();
  }

  refresh(): void {
    this.run();
  }

  private build(): void {
    const top = h(`div`, this.root, { cls: `needle-c-top` });
    h(`span`, top, { cls: `needle-c-title`, text: s(`f_name`) === `Nom` ? `Rechercher` : `Search` });
    const adv = h(`button`, top, { cls: `needle-linkbtn is-accent`, text: s(`advanced`), attrs: { type: `button` } });
    adv.addEventListener(`click`, () => this.host.openAdvanced?.({ query: this.state.query, conditions: [...this.state.conditions], sort: this.state.sort, level: this.state.level }));

    const bar = h(`div`, this.root, { cls: `needle-c-bar` });
    const mag = h(`span`, bar, { cls: `needle-bar-icon` });
    icon(mag, `search`, 16);
    this.input = h(`input`, bar, { cls: `needle-input`, attrs: { type: `text`, placeholder: s(`placeholder`), "aria-label": s(`placeholder`), spellcheck: `false` } });
    this.input.addEventListener(`input`, () => {
      this.state.query = this.input.value;
      if (this.timer !== null) window.clearTimeout(this.timer);
      this.timer = window.setTimeout(() => this.run(), 120);
    });
    this.input.addEventListener(`keydown`, (e) => {
      if (e.key === `Enter` && this.hits[0]) this.host.open(this.hits[0].doc.path, e.ctrlKey || e.metaKey);
    });

    this.quickEl = h(`div`, this.root, { cls: `needle-c-quick` });
    for (const q of QUICK) {
      const b = h(`button`, this.quickEl, { cls: `needle-linkbtn`, text: s(q.label) + ` ▾`, attrs: { type: `button`, "data-kind": q.kind, "aria-haspopup": `dialog`, "aria-expanded": `false` } });
      b.addEventListener(`click`, () =>
        this.popovers.show(
          b,
          (box) =>
            buildMenu(
              q.kind,
              box,
              {
                root: this.root,
                host: this.host,
                state: () => this.state,
                setConditions: (list: Condition[]) => {
                  this.state.conditions = list;
                  this.renderChips();
                  this.run();
                },
              },
              () => this.popovers.close(),
            ),
          280,
        ),
      );
    }
    this.chipsEl = h(`div`, this.root, { cls: `needle-c-chips` });
    this.infoEl = h(`div`, this.root, { cls: `needle-c-info` });
    this.listEl = h(`div`, this.root, { cls: `needle-c-list`, attrs: { role: `list` } });
    h(`div`, this.root, { cls: `needle-c-foot`, text: s(`compactHint`) });
  }

  private renderChips(): void {
    clear(this.chipsEl);
    for (const c of this.state.conditions) {
      const chip = h(`span`, this.chipsEl, { cls: `needle-chip ` + (c.mode === `NOT` ? `is-not` : c.mode === `OR` ? `is-or` : `is-and`) });
      h(`span`, chip, { text: describeShort(c, (p) => this.host.engine.get(p)?.name ?? p) });
      const x = h(`button`, chip, { cls: `needle-chip-x`, attrs: { type: `button`, "aria-label": s(`remove`) } });
      icon(x, `close`, 11);
      x.addEventListener(`click`, () => {
        this.state.conditions = removeCondition(this.state.conditions, c.id);
        this.renderChips();
        this.run();
      });
    }
  }

  private runToken = 0;
  private unsubscribe: (() => void) | null = null;

  private run(): void {
    const token = ++this.runToken;
    const req = { query: this.state.query, conditions: this.state.conditions, limit: Math.min(60, this.host.maxResults()), sort: (this.state.query.trim() ? `relevance` : `modified`) as SortKey };
    void this.host.engine.search(req).then((res) => {
      if (token === this.runToken) this.showResults(res);
    });
  }

  private showResults(res: SearchResponse): void {
    this.hits = res.hits;
    this.infoEl.textContent = `${res.total} ${res.total > 1 ? s(`results`) : s(`result`)}`;
    clear(this.listEl);
    if (res.hits.length === 0) h(`div`, this.listEl, { cls: `needle-empty`, text: s(`noResult`) });
    for (const hit of res.hits) {
      const row = h(`div`, this.listEl, { cls: `needle-c-row`, attrs: { role: `listitem`, tabindex: `0` } });
      h(`div`, row, { cls: `needle-title`, text: hit.doc.name });
      h(`div`, row, { cls: `needle-meta`, text: (hit.doc.folder || `/`) + ` · ` + hit.doc.ext.toUpperCase() });
      if (hit.snippet.text) appendHighlighted(h(`div`, row, { cls: `needle-snippet is-clamped` }), hit.snippet.text, hit.snippet.ranges);
      const go = (e: Event) => this.host.open(hit.doc.path, (e as MouseEvent).ctrlKey || (e as MouseEvent).metaKey);
      row.addEventListener(`click`, go);
      row.addEventListener(`keydown`, (e) => {
        if ((e as KeyboardEvent).key === `Enter`) go(e);
      });
    }
  }
}
