# Needle in a haystack

Moteur de recherche avancé pour Obsidian. Il cherche par nom, contenu, tag, dossier, propriété, signet, date de création et de modification, type de fichier et liens. Il lit aussi le contenu des PDF, des documents Word, Excel et PowerPoint, des dessins Excalidraw et des fichiers Sketchnote.

Advanced search engine for Obsidian: search by name, content, tag, folder, property, bookmark, dates, file type and links, including the text inside PDF, Word, Excel and PowerPoint files, Excalidraw drawings and Sketchnote files.

Licence MIT. Statut : version 0.1.0, moteur de recherche et fenêtre provisoire. Les filtres, les règles ET, OU, exclusion, le panneau compact et le graphique des liens arrivent dans les versions suivantes.

## Installation manuelle (français)

Le plugin n'est pas encore dans le catalogue officiel d'Obsidian. Il s'installe en copiant trois fichiers.

1. Récupérez les trois fichiers du dossier `dist` de ce dépôt : `main.js`, `manifest.json` et `styles.css`.
2. Dans Obsidian, ouvrez Paramètres, Modules communautaires. Si le mode restreint est actif, désactivez-le.
3. Cliquez sur l'icône de dossier à droite de « Modules installés » pour ouvrir le dossier des modules.
4. Dans ce dossier, créez un dossier nommé `needle-in-a-haystack` et copiez-y les trois fichiers.
5. Revenez dans Obsidian, cliquez sur le bouton d'actualisation de la liste des modules, puis activez « Needle in a haystack ».
6. Ouvrez la recherche avec l'icône en forme de loupe de la barre latérale gauche ou avec la commande « Needle in a haystack : Ouvrir la recherche » de la palette de commandes. Vous pouvez lui attribuer un raccourci dans Paramètres, Raccourcis clavier.

À la première ouverture, l'indexation des PDF, Word et Excel peut prendre plusieurs minutes. Une mention de progression s'affiche en bas à droite. Les ouvertures suivantes sont beaucoup plus rapides, car le texte extrait est mémorisé localement.

Pour que les fichiers `.sketchnote` soient indexés, leur plugin doit être actif. Sinon, activez « Détecter toutes les extensions de fichier » dans Paramètres, Fichiers et liens.

## Manual installation (English)

1. Get `main.js`, `manifest.json` and `styles.css` from the `dist` folder of this repository.
2. In Obsidian, open Settings, Community plugins, and turn off Restricted mode if needed.
3. Click the folder icon next to "Installed plugins" to open the plugins folder.
4. Create a folder named `needle-in-a-haystack` there and copy the three files into it.
5. Reload the plugin list in Obsidian and enable "Needle in a haystack".
6. Open the search from the magnifier icon in the left ribbon or from the command palette.

## Confidentialité

Le plugin fonctionne entièrement en local. Il n'effectue aucune connexion réseau et n'envoie aucune donnée. Le texte extrait des documents est mémorisé dans la base IndexedDB locale d'Obsidian, et peut être vidé dans les réglages du plugin.

## Développement

```bash
npm install
npm test
npm run build
```

Le fichier `main.js` produit par la construction est copié dans `dist/` avec `manifest.json` et `styles.css`.
