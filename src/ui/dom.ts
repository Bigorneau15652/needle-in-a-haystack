/** Petits outils DOM independants d Obsidian (fonctionnent aussi dans les fenetres detachees). */
export interface HOpts {
  cls?: string;
  text?: string;
  attrs?: Record<string, string>;
  title?: string;
}

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, parent: Element | null, opts: HOpts = {}): HTMLElementTagNameMap[K] {
  const doc = parent?.ownerDocument ?? activeDocument;
  const e = doc.createElement(tag);
  if (opts.cls) e.className = opts.cls;
  if (opts.text !== undefined) e.textContent = opts.text;
  if (opts.title) e.title = opts.title;
  if (opts.attrs) {
    for (const [k, v] of Object.entries(opts.attrs)) {
      // Obsidian transforme aria-label en infobulle : on evite le doublon avec title,
      // et les infobulles parasites sur les conteneurs (div).
      if (k === `aria-label` && (opts.title || tag === `div`)) continue;
      e.setAttribute(k, v);
    }
  }
  parent?.appendChild(e);
  return e;
}

export function clear(e: Element): void {
  while (e.firstChild) e.removeChild(e.firstChild);
}

export function icon(parent: Element, name: `search` | `chevron` | `close` | `more` | `star` | `starOutline` | `sort` | `check` | `plus` | `popout` | `graph` | `bookmark` | `edit` | `trash` | `list`, size = 14): SVGElement {
  const doc = parent.ownerDocument;
  const svg = doc.createElementNS(`http://www.w3.org/2000/svg`, `svg`);
  svg.setAttribute(`width`, String(size));
  svg.setAttribute(`height`, String(size));
  svg.setAttribute(`viewBox`, `0 0 24 24`);
  svg.setAttribute(`fill`, name === `star` ? `currentColor` : `none`);
  svg.setAttribute(`stroke`, `currentColor`);
  svg.setAttribute(`stroke-width`, `2.2`);
  svg.setAttribute(`stroke-linecap`, `round`);
  svg.setAttribute(`stroke-linejoin`, `round`);
  svg.setAttribute(`aria-hidden`, `true`);
  const paths: Record<string, string> = {
    search: `M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4`,
    chevron: `M6 9l6 6 6-6`,
    close: `M6 6l12 12M18 6L6 18`,
    star: `M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z`,
    starOutline: `M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z`,
    more: `M12 5h.01M12 12h.01M12 19h.01`,
    sort: `M7 20V4M3 8l4-4 4 4M17 4v16M13 16l4 4 4-4`,
    check: `M5 12l5 5 9-10`,
    plus: `M12 5v14M5 12h14`,
    popout: `M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5`,
    graph: `M6 6m-2 0a2 2 0 1 0 4 0a2 2 0 1 0-4 0M18 8m-2 0a2 2 0 1 0 4 0a2 2 0 1 0-4 0M12 18m-2 0a2 2 0 1 0 4 0a2 2 0 1 0-4 0M7.5 7.5l3 8M16.5 9.5l-3 6.5`,
    bookmark: `M6 4h12v17l-6-4-6 4z`,
    list: `M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01`,
    edit: `M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4`,
    trash: `M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3`,
  };
  const p = doc.createElementNS(`http://www.w3.org/2000/svg`, `path`);
  p.setAttribute(`d`, paths[name]);
  svg.appendChild(p);
  parent.appendChild(svg);
  return svg;
}
