import { addCondition, isCompleteDate, makeCondition, removeCondition, removeFamily } from "../core/conditions";
import { fold, stripHash } from "../core/normalize";
import type { Condition, Field, Op, SearchResponse } from "../core/types";
import { clear, h, icon } from "./dom";
import type { UiHost, UiState } from "./host";
import { opText, opTip } from "./describe";
import { s } from "./strings";

export type FilterKind = Field;

export interface MenuCtx {
  root: HTMLElement;
  host: UiHost;
  state: () => UiState;
  setConditions: (list: Condition[]) => void;
}

export type ValueKind = `none` | `text` | `date` | `number` | `tag` | `path` | `days`;

export function opsFor(field: Field): Op[] {
  switch (field) {
    case `name`:
      return [`isExact`, `is`, `contains`, `startsWith`];
    case `tag`:
      return [`is`, `contains`];
    case `folder`:
      return [`contains`, `is`];
    case `ext`:
      return [`is`];
    case `created`:
    case `modified`:
      return [`lastDays`, `before`, `after`, `between`, `is`];
    case `property`:
      return [`isExact`, `is`, `contains`, `startsWith`, `isEmpty`, `isTrue`, `isFalse`, `gt`, `lt`, `before`, `after`];
    case `bookmark`:
      return [`isTrue`, `isFalse`];
    case `links`:
      return [`linksTo`, `linkedFrom`, `orphan`];
    default:
      return [`is`];
  }
}

/** Liste deroulante d operateurs avec explication au survol et sous le champ. */
export function opSelect(parent: HTMLElement, field: Field, ops: Op[], label: string, selected: Op, onChange?: (op: Op) => void): HTMLSelectElement {
  const sel = h(`select`, parent, { cls: `needle-pop-input`, attrs: { "aria-label": label } });
  for (const o of ops) {
    const opt = h(`option`, sel, { text: opText(field, o), attrs: { value: o, title: opTip(field, o) } });
    if (o === selected) opt.selected = true;
  }
  const hint = h(`div`, parent, { cls: `needle-pop-hint` });
  const sync = () => {
    const tip = opTip(field, sel.value as Op);
    sel.title = tip;
    hint.textContent = tip;
    hint.style.display = tip ? `` : `none`;
    onChange?.(sel.value as Op);
  };
  sel.addEventListener(`change`, sync);
  sync();
  return sel;
}

export function valueKind(field: Field, op: Op): ValueKind {
  if (op === `isEmpty` || op === `isTrue` || op === `isFalse` || op === `orphan`) return `none`;
  if (op === `before` || op === `after` || op === `between` || (op === `is` && (field === `created` || field === `modified`))) return `date`;
  if (op === `lastDays`) return `days`;
  if (op === `gt` || op === `lt`) return `number`;
  if (field === `tag`) return `tag`;
  if (field === `links`) return `path`;
  return `text`;
}

/** Gere une seule fenetre deroulante a la fois, rattachee au conteneur de l interface. */
export class PopoverHost {
  private box: HTMLElement | null = null;
  private anchor: HTMLElement | null = null;
  private onDown = (ev: Event) => {
    const t = ev.target as Node | null;
    if (!this.box || !t) return;
    if (this.box.contains(t) || this.anchor?.contains(t)) return;
    this.close();
  };

  constructor(private readonly root: HTMLElement) {}

  isOpen(): boolean {
    return this.box !== null;
  }

  show(anchor: HTMLElement, build: (box: HTMLElement) => void, width = 300, align: `left` | `right` = `left`): void {
    const same = this.anchor === anchor && this.box !== null;
    this.close();
    if (same) return;
    this.anchor = anchor;
    const box = h(`div`, this.root, { cls: `needle-pop`, attrs: { role: `dialog` } });
    const a = anchor.getBoundingClientRect();
    const r = this.root.getBoundingClientRect();
    box.style.width = width + `px`;
    const wanted = align === `right` ? a.right - r.left - width : a.left - r.left;
    box.style.left = Math.max(8, Math.min(wanted, r.width - width - 8)) + `px`;
    box.style.top = a.bottom - r.top + 6 + `px`;
    this.box = box;
    build(box);
    this.root.ownerDocument.addEventListener(`pointerdown`, this.onDown, true);
    anchor.setAttribute(`aria-expanded`, `true`);
  }

  close(): void {
    if (this.box) this.box.remove();
    this.anchor?.setAttribute(`aria-expanded`, `false`);
    this.box = null;
    this.anchor = null;
    this.root.ownerDocument.removeEventListener(`pointerdown`, this.onDown, true);
  }
}

interface Item {
  value: string;
  label: string;
  count?: number;
}

function textInput(parent: HTMLElement, placeholder: string, type = `text`): HTMLInputElement {
  const i = h(`input`, parent, { cls: `needle-pop-input`, attrs: { type, placeholder, "aria-label": placeholder } });
  return i;
}

function stateOf(list: Condition[], field: Field, value: string, key?: string): `in` | `out` | null {
  const v = field === `tag` ? stripHash(value) : fold(value);
  const c = list.find((x) => x.field === field && x.op !== `contains` && (x.key ?? ``).toLowerCase() === (key ?? ``).toLowerCase() && (field === `tag` ? stripHash(x.value ?? ``) : fold(x.value ?? ``)) === v);
  const c2 = c ?? list.find((x) => x.field === field && (x.key ?? ``).toLowerCase() === (key ?? ``).toLowerCase() && (field === `tag` ? stripHash(x.value ?? ``) : fold(x.value ?? ``)) === v);
  if (!c2) return null;
  return c2.mode === `NOT` ? `out` : `in`;
}

function applyToggle(ctx: MenuCtx, field: Field, op: Op, value: string, next: `in` | `out` | null, key?: string): void {
  let list = ctx.state().conditions;
  const v = field === `tag` ? stripHash(value) : fold(value);
  const same = (x: Condition) => x.field === field && (x.key ?? ``).toLowerCase() === (key ?? ``).toLowerCase() && (field === `tag` ? stripHash(x.value ?? ``) : fold(x.value ?? ``)) === v;
  for (const x of list.filter(same)) list = removeCondition(list, x.id);
  if (next !== null) {
    const c = makeCondition(field, op, { value: field === `tag` ? stripHash(value) : value, ...(key ? { key } : {}) }, next === `out` ? `NOT` : `AND`);
    list = addCondition(list, c, ctx.host.defaultJoin());
  }
  ctx.setConditions(list);
}

function listMenu(box: HTMLElement, ctx: MenuCtx, items: Item[], field: Field, op: Op, key?: string, prefix = ``): void {
  const input = textInput(box, s(`filterList`));
  const listEl = h(`div`, box, { cls: `needle-pop-list`, attrs: { role: `listbox` } });
  h(`div`, box, { cls: `needle-pop-tip`, text: s(`tipToggle`) });
  const render = () => {
    clear(listEl);
    const q = fold(input.value.trim());
    const shown = items.filter((i) => q === `` || fold(i.label).includes(q)).slice(0, 250);
    if (shown.length === 0) h(`div`, listEl, { cls: `needle-pop-empty`, text: s(`noTag`) });
    for (const it of shown) {
      const st = stateOf(ctx.state().conditions, field, it.value, key);
      const row = h(`div`, listEl, { cls: `needle-pop-row` + (st ? ` is-` + st : ``), attrs: { role: `option`, tabindex: `0`, "aria-selected": String(st !== null) } });
      const box2 = h(`span`, row, { cls: `needle-check` });
      if (st === `in`) icon(box2, `check`, 11);
      if (st === `out`) icon(box2, `close`, 11);
      h(`span`, row, { cls: `needle-pop-label`, text: prefix + it.label });
      if (it.count !== undefined) h(`span`, row, { cls: `needle-pop-count`, text: String(it.count) });
      const act = () => {
        const cur = stateOf(ctx.state().conditions, field, it.value, key);
        const next = cur === null ? `in` : null;
        applyToggle(ctx, field, op, it.value, next, key);
        render();
      };
      row.addEventListener(`click`, act);
      row.addEventListener(`keydown`, (e) => {
        if (e.key === `Enter` || e.key === ` `) {
          e.preventDefault();
          act();
        }
      });
    }
  };
  input.addEventListener(`input`, render);
  render();
  input.focus();
}

function toItems(m: Map<string, number>): Item[] {
  return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([value, count]) => ({ value, label: value, count }));
}

function simpleActions(box: HTMLElement, rows: Array<{ label: string; run: () => void }>): void {
  for (const r of rows) {
    const b = h(`button`, box, { cls: `needle-pop-action`, text: r.label, attrs: { type: `button` } });
    b.addEventListener(`click`, r.run);
  }
}

function dateRow(box: HTMLElement, ctx: MenuCtx, field: `created` | `modified`, close: () => void): void {
  const presets: Array<[string, number]> = [
    [s(`today`), 1],
    [s(`days7`), 7],
    [s(`days30`), 30],
    [s(`months6`), 183],
    [s(`months12`), 365],
  ];
  simpleActions(
    box,
    presets.map(([label, days]) => ({
      label,
      run: () => {
        const list = removeFamily(ctx.state().conditions, field);
        ctx.setConditions(addCondition(list, makeCondition(field, `lastDays`, { value: String(days) })));
        close();
      },
    })),
  );
  h(`div`, box, { cls: `needle-pop-sep`, text: s(`custom`) });
  const op = h(`select`, box, { cls: `needle-pop-input`, attrs: { "aria-label": s(`custom`) } });
  for (const o of [`after`, `before`, `between`] as Op[]) h(`option`, op, { text: s(o), attrs: { value: o } });
  const d1 = textInput(box, ``, `date`);
  const d2 = textInput(box, ``, `date`);
  d2.classList.add(`needle-hidden`);
  op.addEventListener(`change`, () => {
    d2.classList.toggle(`needle-hidden`, op.value !== `between`);
  });
  const add = h(`button`, box, { cls: `needle-pop-primary`, text: s(`add`), attrs: { type: `button` } });
  add.addEventListener(`click`, () => {
    if (!isCompleteDate(d1.value)) {
      d1.focus();
      return;
    }
    const list = removeFamily(ctx.state().conditions, field);
    const end = isCompleteDate(d2.value) ? d2.value : d1.value;
    // dates saisies a l envers : on les remet dans l ordre
    const [from, to] = end < d1.value ? [end, d1.value] : [d1.value, end];
    const c = makeCondition(field, op.value as Op, op.value === `between` ? { value: from, value2: to } : { value: d1.value });
    ctx.setConditions(addCondition(list, c));
    close();
  });
}

function propertyMenu(box: HTMLElement, ctx: MenuCtx, close: () => void): void {
  const keys = ctx.host.engine.facets().propertyKeys;
  const showKeys = () => {
    clear(box);
    const input = textInput(box, s(`filterList`));
    const listEl = h(`div`, box, { cls: `needle-pop-list` });
    const render = () => {
      clear(listEl);
      const q = fold(input.value.trim());
      for (const [k, n] of toItems(keys).map((i) => [i.value, i.count ?? 0] as const)) {
        if (q && !fold(k).includes(q)) continue;
        const row = h(`div`, listEl, { cls: `needle-pop-row`, attrs: { tabindex: `0`, role: `option` } });
        h(`span`, row, { cls: `needle-pop-label`, text: k });
        h(`span`, row, { cls: `needle-pop-count`, text: String(n) });
        row.addEventListener(`click`, () => showValue(k));
        row.addEventListener(`keydown`, (e) => {
          if (e.key === `Enter`) showValue(k);
        });
      }
    };
    input.addEventListener(`input`, render);
    render();
    input.focus();
  };
  const showValue = (key: string) => {
    clear(box);
    const back = h(`button`, box, { cls: `needle-pop-link`, text: `‹ ` + s(`back`) + ` · ` + key, attrs: { type: `button` } });
    back.addEventListener(`click`, showKeys);
    let sync = () => {};
    const op = opSelect(box, `property`, opsFor(`property`), key, `contains`, () => sync());
    const val = textInput(box, s(`value`));
    const listId = `needle-dl-` + Math.random().toString(36).slice(2, 8);
    val.setAttribute(`list`, listId);
    const dl = h(`datalist`, box, { attrs: { id: listId } });
    for (const [v] of [...ctx.host.engine.propertyValues(key).entries()].sort((a, b) => b[1] - a[1]).slice(0, 60)) h(`option`, dl, { attrs: { value: v } });
    sync = () => {
      const k = valueKind(`property`, op.value as Op);
      val.style.display = k === `none` ? `none` : ``;
      val.type = k === `date` ? `date` : k === `number` ? `number` : `text`;
    };
    sync();
    const add = h(`button`, box, { cls: `needle-pop-primary`, text: s(`add`), attrs: { type: `button` } });
    const go = () => {
      const k = valueKind(`property`, op.value as Op);
      if (k !== `none` && !val.value.trim()) return;
      const c = makeCondition(`property`, op.value as Op, { key, ...(k !== `none` ? { value: val.value.trim() } : {}) });
      ctx.setConditions(addCondition(ctx.state().conditions, c, ctx.host.defaultJoin()));
      close();
    };
    add.addEventListener(`click`, go);
    val.addEventListener(`keydown`, (e) => {
      if (e.key === `Enter`) go();
    });
    val.focus();
  };
  showKeys();
}

function notePicker(box: HTMLElement, ctx: MenuCtx, op: `linksTo` | `linkedFrom`, close: () => void): void {
  const input = textInput(box, s(`searchNote`));
  const listEl = h(`div`, box, { cls: `needle-pop-list` });
  let token = 0;
  const render = () => {
    const mine = ++token;
    void ctx.host.engine.search({ query: input.value, conditions: [], limit: 20, sort: input.value.trim() ? `relevance` : `modified` }).then((res) => {
      if (mine === token) fill(res);
    });
  };
  const fill = (res: SearchResponse) => {
    clear(listEl);
    for (const hit of res.hits) {
      const row = h(`div`, listEl, { cls: `needle-pop-row`, attrs: { tabindex: `0`, role: `option` } });
      h(`span`, row, { cls: `needle-pop-label`, text: hit.doc.name });
      h(`span`, row, { cls: `needle-pop-count`, text: hit.doc.ext });
      const pick = () => {
        ctx.setConditions(addCondition(ctx.state().conditions, makeCondition(`links`, op, { value: hit.doc.path }), ctx.host.defaultJoin()));
        close();
      };
      row.addEventListener(`click`, pick);
      row.addEventListener(`keydown`, (e) => {
        if (e.key === `Enter`) pick();
      });
    }
  };
  input.addEventListener(`input`, render);
  render();
  input.focus();
}

/** Construit le contenu de la fenetre deroulante d un filtre. */
export function buildMenu(kind: FilterKind, box: HTMLElement, ctx: MenuCtx, close: () => void): void {
  const facets = ctx.host.engine.facets();
  switch (kind) {
    case `name`: {
      const op = opSelect(box, `name`, opsFor(`name`), s(`f_name`), `contains`);
      const val = textInput(box, s(`f_name`));
      const add = h(`button`, box, { cls: `needle-pop-primary`, text: s(`add`), attrs: { type: `button` } });
      const go = () => {
        if (!val.value.trim()) return;
        ctx.setConditions(addCondition(ctx.state().conditions, makeCondition(`name`, op.value as Op, { value: val.value.trim() }), ctx.host.defaultJoin()));
        close();
      };
      add.addEventListener(`click`, go);
      val.addEventListener(`keydown`, (e) => {
        if (e.key === `Enter`) go();
      });
      val.focus();
      break;
    }
    case `tag`:
      listMenu(box, ctx, toItems(facets.tags), `tag`, `is`, undefined, `#`);
      break;
    case `folder`:
      listMenu(box, ctx, toItems(facets.folders), `folder`, `contains`);
      break;
    case `ext`:
      listMenu(box, ctx, toItems(facets.exts), `ext`, `is`);
      break;
    case `bookmark`:
      simpleActions(box, [
        {
          label: s(`inBookmarks`),
          run: () => {
            ctx.setConditions(addCondition(removeFamily(ctx.state().conditions, `bookmark`), makeCondition(`bookmark`, `isTrue`)));
            close();
          },
        },
        {
          label: s(`notInBookmarks`),
          run: () => {
            ctx.setConditions(addCondition(removeFamily(ctx.state().conditions, `bookmark`), makeCondition(`bookmark`, `isFalse`)));
            close();
          },
        },
      ]);
      break;
    case `created`:
    case `modified`:
      dateRow(box, ctx, kind, close);
      break;
    case `property`:
      propertyMenu(box, ctx, close);
      break;
    case `links`:
      simpleActions(box, [
        {
          label: s(`orphanNotes`),
          run: () => {
            ctx.setConditions(addCondition(ctx.state().conditions, makeCondition(`links`, `orphan`)));
            close();
          },
        },
        {
          label: s(`linksToNote`),
          run: () => {
            clear(box);
            notePicker(box, ctx, `linksTo`, close);
          },
        },
        {
          label: s(`linkedFromNote`),
          run: () => {
            clear(box);
            notePicker(box, ctx, `linkedFrom`, close);
          },
        },
      ]);
      break;
  }
}

export const MENU_WIDTH: Partial<Record<FilterKind, number>> = { tag: 300, folder: 340, property: 320, links: 320 };
