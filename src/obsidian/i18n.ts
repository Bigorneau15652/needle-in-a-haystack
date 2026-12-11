type Dict = Record<string, string>;

const fr: Dict = {
  openSearch: `Ouvrir la recherche`,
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
  setOpenWin: `Ouvrir la recherche dans une fenêtre séparée`,
  setOpenWinDesc: `Activé : la recherche s’ouvre dans sa propre fenêtre, que vous pouvez déplacer sur un autre écran. Désactivé : elle s’ouvre en fenêtre flottante au centre d’Obsidian, avec un bouton pour la détacher. Sur mobile, la fenêtre flottante est toujours utilisée.`,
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
  setOpenWin: `Open the search in a separate window`,
  setOpenWinDesc: `On: the search opens in its own window, which you can move to another screen. Off: it opens as a floating window in the middle of Obsidian, with a button to detach it. On mobile, the floating window is always used.`,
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
