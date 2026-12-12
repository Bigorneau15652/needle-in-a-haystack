type Dict = Record<string, string>;

const fr: Dict = {
  openSearch: `Ouvrir la recherche`,
  emptyAction: `Rechercher (Needle)`,
  setEmptyBtn: `Bouton de recherche sur les nouveaux onglets`,
  setEmptyBtnDesc: `Ajoute un bouton « Rechercher (Needle) » sur l’écran d’un nouvel onglet vide, à côté de « Nouvelle note » et « Aller au fichier ». Ce bouton n’est pas prévu par Obsidian : il est ajouté en copiant un bouton existant. Désactivez-le s’il s’affiche mal avec votre thème.`,
  openCompact: `Ouvrir le panneau compact dans la barre latérale`,
  exportDone: `Fichier Bases créé`,
  setCompact: `Panneau compact`,
  setCompactDesc: `Place le panneau de recherche simplifié dans la barre latérale gauche. Pour remplacer la recherche d’Obsidian, désactivez aussi le plugin de base « Recherche » dans Paramètres, Modules de base.`,
  btnPlace: `Placer le panneau`,
  reindex: `Reconstruire l’index de recherche`,
  placeholder: `Rechercher dans le titre, le contenu et les propriétés`,
  noResult: `Aucun résultat`,
  results: `résultats`,
  result: `résultat`,
  on: `sur`,
  files: `fichiers`,
  indexing: `Indexation`,
  indexDone: `Index prêt`,
  indexDoneIn: `Index prêt en`,
  hintNavigate: `naviguer`,
  hintOpen: `ouvrir`,
  hintNewTab: `nouvel onglet`,
  setExcluded: `Dossiers exclus`,
  setExcludedDesc: `Un dossier par ligne. Les fichiers de ces dossiers ne sont pas indexés.`,
  setDocs: `Indexer le contenu des documents`,
  setDocsDesc: `PDF, Word, Excel et PowerPoint. Désactivé : seuls les noms de ces fichiers sont recherchés.`,
  setDocsMobile: `Indexer les documents sur mobile`,
  setDocsMobileDesc: `Peut ralentir et consommer de la batterie. Désactivé par défaut.`,
  setNames: `Rechercher aussi les autres fichiers par leur nom`,
  setNamesDesc: `Images et autres pièces jointes : indexés par nom, dossier et date uniquement.`,
  setMaxSize: `Taille maximale d’un document indexé (Mo)`,
  setMaxResults: `Nombre maximal de résultats affichés`,
  setOpenMode: `Où ouvrir la recherche`,
  setOpenModeDesc: `Fenêtre flottante : au centre d’Obsidian, avec un bouton pour la détacher. Fenêtre séparée : dans sa propre fenêtre, que vous pouvez déplacer sur un autre écran. Onglet : comme une note, dans le panneau principal, que vous pouvez déplacer et laisser ouvert. Un seul onglet de recherche est utilisé : l’icône et la commande y ramènent. Sur mobile, la fenêtre séparée n’existe pas.`,
  modeModal: `Fenêtre flottante`,
  modeWindow: `Fenêtre séparée`,
  modeTab: `Onglet du panneau principal`,
  setStartup: `Ouvrir la recherche au démarrage d’Obsidian`,
  setStartupDesc: `La recherche s’ouvre dès que l’espace de travail est prêt, selon le mode choisi ci-dessus. En mode onglet, Obsidian rouvre déjà l’onglet laissé ouvert à la fermeture : cette case l’ouvre aussi si vous l’aviez fermé.`,
  setPointSize: `Taille des points du graphique`,
  setPointSizeDesc: `En pourcentage de la taille de base (100 %). Diminuez pour des points plus fins, par exemple 60 %. Pris en compte au prochain dessin du graphique.`,
  setFavFolder: `Dossier des recherches favorites`,
  setFavFolderDesc: `Dossier du coffre où le plugin crée le fichier Recherches.md qui rassemble vos favoris.`,
  setJoin: `Combinaison par défaut de plusieurs valeurs d’un même filtre`,
  setJoinDesc: `OU : un document qui a l’un des tags choisis est retenu. ET : il doit avoir tous les tags.`,
  setLang: `Langue de l’interface`,
  setLangAuto: `Automatique (langue d’Obsidian)`,
  setRebuild: `Reconstruire l’index`,
  setRebuildDesc: `Relit tous les fichiers. Utile après un changement de réglage.`,
  setClear: `Vider le cache`,
  setClearDesc: `Supprime le texte mémorisé des documents. Il sera relu à la prochaine indexation.`,
  btnRebuild: `Reconstruire`,
  btnClear: `Vider`,
  cacheCleared: `Cache vidé`,
  setReport: `Rapport d’indexation`,
  setReportDesc: `Durée par type de fichier et fichiers les plus lents lors de la dernière indexation qui a réellement lu des fichiers (typiquement la première sur un nouvel ordinateur).`,
  setReportNone: `Aucun rapport pour l’instant : il est créé lors de la première indexation qui lit des fichiers.`,
  btnCopyReport: `Copier le rapport`,
  reportCopied: `Rapport copié`,
};

const en: Dict = {
  openSearch: `Open search`,
  emptyAction: `Search (Needle)`,
  setEmptyBtn: `Search button on new tabs`,
  setEmptyBtnDesc: `Adds a “Search (Needle)” button to the screen of a new empty tab, next to “New note” and “Go to file”. Obsidian has no interface for this: the button is added by copying an existing one. Turn it off if it looks wrong with your theme.`,
  openCompact: `Open the compact panel in the sidebar`,
  exportDone: `Bases file created`,
  setCompact: `Compact panel`,
  setCompactDesc: `Puts the simplified search panel in the left sidebar. To replace Obsidian's search, also turn off the core plugin "Search" in Settings, Core plugins.`,
  btnPlace: `Place the panel`,
  reindex: `Rebuild the search index`,
  placeholder: `Search titles, contents and properties`,
  noResult: `No result`,
  results: `results`,
  result: `result`,
  on: `of`,
  files: `files`,
  indexing: `Indexing`,
  indexDone: `Index ready`,
  indexDoneIn: `Index ready in`,
  hintNavigate: `navigate`,
  hintOpen: `open`,
  hintNewTab: `new tab`,
  setExcluded: `Excluded folders`,
  setExcludedDesc: `One folder per line. Files in these folders are not indexed.`,
  setDocs: `Index the content of documents`,
  setDocsDesc: `PDF, Word, Excel and PowerPoint. Off: only the names of these files are searched.`,
  setDocsMobile: `Index documents on mobile`,
  setDocsMobileDesc: `May slow things down and use battery. Off by default.`,
  setNames: `Also search other files by name`,
  setNamesDesc: `Images and other attachments: indexed by name, folder and date only.`,
  setMaxSize: `Maximum size of an indexed document (MB)`,
  setMaxResults: `Maximum number of results shown`,
  setOpenMode: `Where to open the search`,
  setOpenModeDesc: `Floating window: in the middle of Obsidian, with a button to detach it. Separate window: in its own window, which you can move to another screen. Tab: like a note, in the main pane, which you can move and leave open. A single search tab is used: the icon and the command bring you back to it. On mobile, the separate window does not exist.`,
  modeModal: `Floating window`,
  modeWindow: `Separate window`,
  modeTab: `Main pane tab`,
  setStartup: `Open the search when Obsidian starts`,
  setStartupDesc: `The search opens as soon as the workspace is ready, in the mode chosen above. In tab mode, Obsidian already reopens the tab left open at closing: this box also opens it if you had closed it.`,
  setPointSize: `Graph point size`,
  setPointSizeDesc: `As a percentage of the base size (100%). Lower it for finer points, for example 60%. Applied the next time the graph is drawn.`,
  setFavFolder: `Favorite searches folder`,
  setFavFolderDesc: `Vault folder where the plugin creates the Recherches.md file that gathers your favorites.`,
  setJoin: `Default combination of several values of one filter`,
  setJoinDesc: `OR: a document with any of the chosen tags is kept. AND: it must have all the tags.`,
  setLang: `Interface language`,
  setLangAuto: `Automatic (Obsidian language)`,
  setRebuild: `Rebuild the index`,
  setRebuildDesc: `Reads every file again. Useful after changing a setting.`,
  setClear: `Clear the cache`,
  setClearDesc: `Removes the stored text of documents. It will be read again at the next indexing.`,
  btnRebuild: `Rebuild`,
  btnClear: `Clear`,
  cacheCleared: `Cache cleared`,
  setReport: `Indexing report`,
  setReportDesc: `Time by file type and slowest files during the last indexing that actually read files (typically the first one on a new computer).`,
  setReportNone: `No report yet: it is created by the first indexing that reads files.`,
  btnCopyReport: `Copy the report`,
  reportCopied: `Report copied`,
};

let forced: `auto` | `fr` | `en` = `auto`;

export function setLanguage(lang: `auto` | `fr` | `en`): void {
  forced = lang;
}

export function current(): `fr` | `en` {
  if (forced !== `auto`) return forced;
  let l: string;
  try {
    l = window.localStorage.getItem(`language`) ?? navigator.language ?? ``;
  } catch {
    l = navigator.language ?? ``;
  }
  return l.toLowerCase().startsWith(`fr`) ? `fr` : `en`;
}

export function t(key: string): string {
  const d = current() === `fr` ? fr : en;
  return d[key] ?? en[key] ?? key;
}
