# Audit de performance et de sécurité (version 0.7.0)

Cet audit porte sur la version 0.6.2 du plugin. Il a été réalisé par lecture complète du code source, par recherche systématique des appels risqués, par des essais sur des fichiers piégés et par des mesures chiffrées sur un coffre fictif de 2 000 documents. Les corrections décrites dans la partie « Corrections apportées » sont incluses dans la version 0.7.0.

## Méthode et limites

Les mesures de performance ont été faites avec un jeu de données fabriqué, sans aucun fichier réel : 2 000 documents, dont 286 longs de 200 000 caractères et 1 714 de 8 000 caractères, soit 74 millions de caractères au total, avec un vocabulaire de 30 000 mots réparti comme dans un texte français réel (quelques mots très fréquents, une longue traîne de mots rares). La machine de mesure est un conteneur partagé, probablement plus lent qu'un ordinateur de bureau. Les valeurs sont donc à lire comme des ordres de grandeur. Elles ne couvrent ni la lecture des fichiers par Obsidian, ni l'extraction du texte des PDF, qui dépend du lecteur PDF intégré à Obsidian et que l'on ne peut pas mesurer hors d'Obsidian.

## Performance : résultats

Pour les recherches courantes, le moteur répond en 30 à 70 millisecondes sur ce coffre : un mot entier ou un début de mot, deux mots, une recherche sans texte avec simple filtre de critères (4 à 12 millisecondes). Une faute de frappe est rattrapée en moins de 5 millisecondes.

Avant correction, trois types de recherche étaient nettement plus lents. Les expressions entre guillemets demandaient 140 millisecondes sur du texte sans accent et plus d'une seconde sur du texte accentué. Les niveaux de comparaison « est » et « est = » demandaient de 670 à 960 millisecondes. Dans les trois cas, le moteur renormalisait le texte de tous les documents candidats à chaque frappe. Après correction, ces recherches s'exécutent en 25 à 30 millisecondes.

L'indexation en mémoire de ces 74 millions de caractères prend de 20 à 26 secondes. Elle se fait en arrière plan par lots, en laissant la main à Obsidian entre deux lots. Le plus long blocage provoqué par un seul document est de 90 à 120 millisecondes pour un document de 200 000 caractères. L'indexation complète d'un coffre réel est plus longue la première fois, car le texte des PDF, Word et Excel doit d'abord être extrait. Les ouvertures suivantes réutilisent le texte mémorisé.

## Performance : points qui restent à surveiller

La consommation de mémoire est élevée : environ 400 mégaoctets pour 74 millions de caractères de texte, soit cinq à six fois le volume du texte. Elle vient de la conservation du texte complet de chaque document (nécessaire aujourd'hui pour fabriquer les extraits et vérifier les expressions) en plus de l'index. Un coffre dont le texte extrait dépasserait 300 millions de caractères deviendrait pesant. La réduction de cette consommation est le chantier le plus utile pour la suite : ne plus garder le texte en mémoire, le relire à la demande depuis la base locale pour les seuls résultats affichés.

L'index est reconstruit en mémoire à chaque démarrage d'Obsidian, à partir du texte mémorisé. Le sauvegarder dans la base locale supprimerait cette attente.

La recherche s'exécute sur le fil principal d'Obsidian. Sur un jeu de données artificiel dont le vocabulaire contenait des centaines de milliers de nombres différents, un début de mot courant a demandé plus d'une seconde, ce qui aurait figé l'interface pendant ce temps. Ce cas est peu probable avec un texte réel, mais le déplacement du moteur dans un processus séparé (Web Worker) supprimerait ce risque.

## Sécurité : résultats

Le plugin n'effectue aucun accès réseau. Aucun appel de type `fetch`, `XMLHttpRequest`, `WebSocket` ou `requestUrl` n'existe dans le code source. Les seules occurrences du mot `fetch` dans le fichier final appartiennent à la bibliothèque de recherche, qui l'utilise pour parcourir son arbre interne. Rien ne quitte l'ordinateur.

Le plugin n'exécute aucun code construit dynamiquement. Il n'y a ni `eval`, ni `new Function`, ni insertion de HTML (`innerHTML`, `insertAdjacentHTML`). Tous les textes affichés (titres, extraits, valeurs de propriétés, noms de tags) sont posés comme du texte brut, ce qui neutralise tout contenu malveillant placé dans une note.

Les expressions régulières appliquées au contenu des fichiers ont une complexité linéaire. La seule expression régulière construite dynamiquement utilise des noms de balises XML fixés dans le code. Une réserve mineure concerne le retrait des blocs compressés : un fichier contenant un très grand nombre de blocs `compressed-json` jamais refermés peut ralentir son propre traitement, sans conséquence sur les autres fichiers.

Les fichiers Word, Excel et PowerPoint sont des archives compressées. Un essai avec une archive de 300 mégaoctets décompressés annonçant une taille falsifiée de 1 kilooctet a montré que la bibliothèque de décompression s'arrête à la taille annoncée : aucun gonflement de mémoire. Une archive qui annonce honnêtement une taille supérieure à 40 mégaoctets par entrée, ou 120 mégaoctets au total, est ignorée. Le texte extrait d'un document est limité à 400 000 caractères.

Les dépendances livrées sont au nombre de deux : MiniSearch 7.2.0 et fflate 0.8.4. L'outil d'audit de npm ne signale aucune vulnérabilité pour elles. Trois alertes concernaient l'outil de test (vitest), qui n'est jamais livré avec le plugin. Elles sont closes par la mise à jour de vitest en version 5.1.2 et d'esbuild en version 0.28.2.

Le texte extrait des documents est mémorisé dans la base IndexedDB d'Obsidian, sans chiffrement, comme le coffre lui-même. Toute personne pouvant lire le dossier de données d'Obsidian y accède donc aussi. Un bouton des réglages du plugin permet de vider cette base.

Aucun fichier personnel n'est présent dans le dépôt public. Les tests utilisent exclusivement des fichiers fictifs.

## Corrections apportées dans la version 0.7.0

La recherche d'expressions entre guillemets interroge d'abord l'index pour ne vérifier que les documents qui contiennent tous les mots, puis compare le texte sans le recopier. Elle tolère désormais un retour à la ligne ou plusieurs espaces entre les mots de l'expression. Les niveaux « est » et « est = » utilisent la même méthode. Le texte normalisé est mémorisé dans la limite de 60 millions de caractères, puis recalculé au-delà. La normalisation des accents est environ cinq fois plus rapide (176 millisecondes contre 34 pour 2,4 millions de caractères).

Un fichier plus gros que la taille maximale réglée dans le plugin (50 mégaoctets par défaut) n'est plus jamais chargé en mémoire, quel que soit son type. Auparavant, cette limite ne protégeait que les PDF, Word et Excel. Un très gros fichier texte ou CSV était lu en entier.

Le dossier des favoris saisi dans les réglages ne peut plus sortir du coffre ni viser le dossier technique `.obsidian`. Les séparateurs sont harmonisés et les segments `..` supprimés.

Les valeurs lues dans le fichier des favoris ou dans les réglages (modifiables à la main) sont nettoyées. Une valeur de mauvais type ne peut plus faire échouer une recherche.

L'export vers Bases n'insère plus une valeur libre dans les comparaisons « supérieur à » et « inférieur à » : seules les valeurs numériques sont acceptées, les autres lignes sont signalées comme non exportables.

Le graphique des liens est limité à 300 fichiers, avec une mention affichée lorsqu'il est tronqué. Une note très liée ne peut plus produire un graphique de plusieurs milliers de nœuds.

La procédure de publication ne recopie plus le numéro de version directement dans une commande : il est transmis par une variable d'environnement, ce qui supprime un risque d'injection de commande par un nom d'étiquette malveillant.

## Recommandations pour la suite

Par ordre d'utilité : réduire la mémoire en ne gardant plus le texte complet, enregistrer l'index pour accélérer le démarrage, déplacer la recherche dans un processus séparé, puis retirer le dossier `dist` du suivi Git puisque la publication le reconstruit. La procédure de soumission au catalogue officiel des plugins impose un nom, une description et un fichier de licence qui existent déjà, mais elle suppose aussi une relecture manuelle des règles de nommage d'Obsidian.
