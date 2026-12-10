import { Modal, TFile, type App } from "obsidian";
import type { SearchEngine } from "../core/engine";
import type { Hit } from "../core/types";
import { t } from "./i18n";

const BADGES: Record<string, string> = { pdf: `PDF`, docx: `DOCX`, xlsx: `XLSX`, pptx: `PPTX`, md: `MD`, sketchnote: `SKETCH`, canvas: `CANVAS` };

function formatDate(ms: number): string {
  return new Date(ms).toLocaleDateString(undefined, { day: `numeric`, month: `short`, year: `numeric` });
}

/** Version provisoire de la fenetre : champ de recherche et resultats. Les filtres arrivent a l etape suivante. */
export class SearchModal extends Modal {
  private input!: HTMLInputElement;
  private listEl!: HTMLElement;
  private infoEl!: HTMLElement;
  private hits: Hit[] = [];
  private selected = 0;
  private timer: number | null = null;

  constructor(
    app: App,
    private readonly engine: SearchEngine,
    private readonly maxResults: () => number,
  ) {
    super(app);
  }

  onOpen(): void {
    this.modalEl.addClass(`needle-modal`);
    this.contentEl.empty();
    this.contentEl.addClass(`needle-root`);
    const bar = this.contentEl.createDiv({ cls: `needle-bar` });
    this.input = bar.createEl(`input`, { type: `text`, cls: `needle-input`, attr: { placeholder: t(`placeholder`), "aria-label": t(`placeholder`) } });
    this.listEl = this.contentEl.createDiv({ cls: `needle-results`, attr: { role: `listbox` } });
    this.infoEl = this.contentEl.createDiv({ cls: `needle-foot` });

    this.input.addEventListener(`input`, () => {
      if (this.timer !== null) window.clearTimeout(this.timer);
      this.timer = window.setTimeout(() => this.run(), 120);
    });
    this.input.addEventListener(`keydown`, (e) => this.onKey(e));
    this.input.focus();
    this.run();
  }

  onClose(): void {
    if (this.timer !== null) window.clearTimeout(this.timer);
    this.contentEl.empty();
  }

  private run(): void {
    const res = this.engine.search({ query: this.input.value, conditions: [], limit: this.maxResults() });
    this.hits = res.hits;
    this.selected = 0;
    this.render();
    const n = res.total;
    this.infoEl.setText(`${n} ${n > 1 ? t(`results`) : t(`result`)} ${t(`on`)} ${this.engine.size} ${t(`files`)} · ${Math.round(res.elapsedMs)} ms`);
  }

  private render(): void {
    this.listEl.empty();
    if (this.hits.length === 0) {
      this.listEl.createDiv({ cls: `needle-empty`, text: t(`noResult`) });
      return;
    }
    this.hits.forEach((h, i) => {
      const row = this.listEl.createDiv({ cls: `needle-row` + (i === this.selected ? ` is-selected` : ``), attr: { role: `option` } });
      row.createDiv({ cls: `needle-badge`, text: BADGES[h.doc.ext] ?? h.doc.ext.toUpperCase().slice(0, 5) });
      const body = row.createDiv({ cls: `needle-body` });
      body.createDiv({ cls: `needle-title`, text: h.doc.name });
      const meta = body.createDiv({ cls: `needle-meta` });
      meta.createSpan({ text: h.doc.folder || `/` });
      if (h.doc.tags.length) meta.createSpan({ cls: `needle-tags`, text: h.doc.tags.map((x) => `#` + x).join(` `) });
      meta.createSpan({ text: formatDate(h.doc.mtime) });
      if (h.snippet.text) this.renderSnippet(body.createDiv({ cls: `needle-snippet` }), h);
      row.addEventListener(`click`, (e) => this.openHit(i, e.ctrlKey || e.metaKey));
      row.addEventListener(`mousemove`, () => this.select(i, false));
    });
  }

  /** Surlignage fait uniquement avec des noeuds de texte : aucun HTML du coffre n est interprete. */
  private renderSnippet(el: HTMLElement, h: Hit): void {
    const { text, ranges } = h.snippet;
    let pos = 0;
    for (const [a, b] of ranges) {
      if (a > pos) el.appendText(text.slice(pos, a));
      el.createSpan({ cls: `needle-hl`, text: text.slice(a, b) });
      pos = b;
    }
    if (pos < text.length) el.appendText(text.slice(pos));
  }

  private select(i: number, scroll: boolean): void {
    if (i === this.selected || i < 0 || i >= this.hits.length) return;
    const rows = this.listEl.children;
    rows[this.selected]?.removeClass(`is-selected`);
    this.selected = i;
    rows[i]?.addClass(`is-selected`);
    if (scroll) (rows[i] as HTMLElement | undefined)?.scrollIntoView({ block: `nearest` });
  }

  private onKey(e: KeyboardEvent): void {
    if (e.key === `ArrowDown`) {
      e.preventDefault();
      this.select(Math.min(this.selected + 1, this.hits.length - 1), true);
    } else if (e.key === `ArrowUp`) {
      e.preventDefault();
      this.select(Math.max(this.selected - 1, 0), true);
    } else if (e.key === `Enter`) {
      e.preventDefault();
      this.openHit(this.selected, e.ctrlKey || e.metaKey);
    }
  }

  private openHit(i: number, newTab: boolean): void {
    const hit = this.hits[i];
    if (!hit) return;
    const file = this.app.vault.getAbstractFileByPath(hit.doc.path);
    if (file instanceof TFile) {
      void this.app.workspace.getLeaf(newTab ? `tab` : false).openFile(file);
      this.close();
    }
  }
}
