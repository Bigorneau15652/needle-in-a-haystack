/**
 * Ajoute un bouton sur l ecran d un nouvel onglet vide d Obsidian (celui qui propose « Nouvelle note »,
 * « Aller au fichier »...). Obsidian ne fournit pas d interface pour cela : le bouton est cree en copiant une
 * action existante, ce qui reprend sa mise en forme quel que soit le theme.
 */

export const EMPTY_ACTION_ATTR = `data-needle-action`;

export interface EmptyActionOptions {
  label: string;
  icon: string;
  setIcon: (el: HTMLElement, id: string) => void;
  onClick: () => void;
}

/** Ajoute le bouton dans l ecran vide donne. Renvoie false si cet ecran n est pas (encore) construit. */
export function addEmptyStateAction(root: HTMLElement, o: EmptyActionOptions): boolean {
  const list = root.querySelector<HTMLElement>(`.empty-state-action-list`);
  if (!list) return false;
  if (list.querySelector(`[${EMPTY_ACTION_ATTR}]`)) return true;

  const template = list.querySelector<HTMLElement>(`.empty-state-action`);
  const el = template ? (template.cloneNode(true) as HTMLElement) : root.ownerDocument.createElement(`div`);
  if (!template) el.classList.add(`empty-state-action`);
  el.setAttribute(EMPTY_ACTION_ATTR, `1`);
  for (const attr of [`data-command-id`, `data-command`, `id`]) el.removeAttribute(attr);

  // pas de raccourci clavier affiche
  el.querySelectorAll(`.hotkey, kbd, [class*="hotkey"], [class*="shortcut"]`).forEach((n) => n.remove());

  // texte : le premier texte non vide devient notre libelle, les autres sont vides
  const walker = root.ownerDocument.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const texts: Text[] = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) texts.push(n as Text);
  const first = texts.find((n) => (n.nodeValue ?? ``).trim() !== ``);
  if (first) {
    first.nodeValue = o.label;
    for (const n of texts) if (n !== first) n.nodeValue = ``;
  } else {
    el.append(o.label);
  }

  // icone : on remplace celle de l action copiee
  const svg = el.querySelector(`svg`);
  const host = svg?.parentElement ?? null;
  if (svg && host && host !== el && (host.textContent ?? ``).trim() === ``) {
    host.replaceChildren();
    o.setIcon(host, o.icon);
  } else {
    svg?.remove();
    const span = root.ownerDocument.createElement(`span`);
    span.classList.add(`needle-empty-icon`);
    el.prepend(span);
    o.setIcon(span, o.icon);
  }

  el.setAttribute(`role`, `button`);
  el.tabIndex = 0;
  el.addEventListener(`click`, (e) => {
    e.preventDefault();
    e.stopPropagation();
    o.onClick();
  });
  el.addEventListener(`keydown`, (e) => {
    if (e.key !== `Enter` && e.key !== ` `) return;
    e.preventDefault();
    e.stopPropagation();
    o.onClick();
  });
  list.append(el);
  return true;
}

/** Retire les boutons ajoutes (quand le reglage est desactive ou que le plugin est desactive). */
export function removeEmptyStateActions(root: ParentNode): void {
  root.querySelectorAll(`[${EMPTY_ACTION_ATTR}]`).forEach((n) => n.remove());
}
