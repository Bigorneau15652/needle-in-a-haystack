# Needle in a haystack

Moteur de recherche avancé pour Obsidian. Il cherche par nom, contenu, tag, dossier, propriété, signet, date de création et de modification, type de fichier et liens. Il lit aussi le contenu des PDF, des documents Word, Excel et PowerPoint, des dessins Excalidraw et des fichiers Sketchnote.

Advanced search engine for Obsidian: search by name, content, tag, folder, property, bookmark, dates, file type and links, including the text inside PDF, Word, Excel and PowerPoint files, Excalidraw drawings and Sketchnote files.

<p align="center"><img src="assets/logo.svg" alt="Logo Needle in a haystack" width="96"></p>

Licence MIT. Statut : version 0.2.0 (bêta), interface complète disponible.

## Installation avec BRAT (français)

BRAT est un plugin qui installe et met à jour les plugins depuis GitHub.

1. Dans Obsidian, installez et activez le plugin « Obsidian42 - BRAT » (Paramètres, Modules communautaires, Parcourir).
2. Dans les réglages de BRAT, cliquez sur « Add beta plugin » et saisissez `Bigorneau15652/needle-in-a-haystack`, puis validez.
3. Activez « Needle in a haystack » dans Paramètres, Modules communautaires.
4. Pour les mises à jour suivantes, utilisez la commande « BRAT : Check for updates to all beta plugins ».

## Utilisation

La recherche s'ouvre avec l'icône de loupe à chapeau de la barre latérale gauche ou avec la commande « Ouvrir la recherche ». Elle propose une rangée de menus déroulants (Nom, Tag, Signet, Dossier, Type de fichier, Créée, Modifiée, Propriété, Liens). Dans chaque menu, un premier clic inclut une valeur, un second l'exclut et un troisième la retire. Le bouton « Plus » détaille les filtres sous forme de lignes, chacune avec un connecteur coloré : ET en bleu, OU en ambre, EXCLURE en rouge. Une phrase de lecture traduit la règle en français courant. Les recherches peuvent être enregistrées ou exportées en fichier `.base` pour le plugin Bases.

Sous l'aperçu d'un résultat, le graphique des liens montre les notes liées (niveau 1, 2 ou 3), même si elles ne contiennent pas le mot recherché. Il peut s'ouvrir dans un onglet. Le bouton d'icône en haut à droite détache la recherche dans une fenêtre indépendante, que vous pouvez déplacer sur un autre écran.

Le panneau compact remplace la recherche de base : lancez la commande « Ouvrir le panneau compact » (ou le bouton dans les réglages du plugin) et, si vous le souhaitez, désactivez le plugin de base « Recherche » dans Paramètres, Plugins de base.

Pour que les fichiers `.sketchnote` soient indexés, leur plugin doit être actif. Sinon, activez « Détecter toutes les extensions de fichier » dans Paramètres, Fichiers et liens. À la première ouverture, l'indexation des PDF, Word et Excel peut prendre plusieurs minutes. Les ouvertures suivantes sont beaucoup plus rapides, car le texte extrait est mémorisé localement.

## Installation with BRAT (English)

1. Install and enable the community plugin "Obsidian42 - BRAT".
2. In BRAT settings, click "Add beta plugin" and enter `Bigorneau15652/needle-in-a-haystack`.
3. Enable "Needle in a haystack" in Settings, Community plugins.

Features: filter dropdowns with include/exclude, AND/OR/EXCLUDE rule lines, saved searches, `.base` export, link graph (1 to 3 levels), detachable window and compact sidebar panel. The interface follows the Obsidian language (French or English).

## Installation manuelle

Copiez `main.js`, `manifest.json` et `styles.css` (dossier `dist` ou page « Releases ») dans un dossier `needle-in-a-haystack` du dossier des modules de votre coffre, puis activez le plugin.

## Confidentialité

Le plugin fonctionne entièrement en local. Il n'effectue aucune connexion réseau et n'envoie aucune donnée. Le texte extrait des documents est mémorisé dans la base IndexedDB locale d'Obsidian, et peut être vidé dans les réglages du plugin.

## Développement

```bash
npm install
npm test
npm run build
```

Le fichier `main.js` produit par la construction est copié dans `dist/` avec `manifest.json` et `styles.css`.
