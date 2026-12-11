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

## Suivi : version 0.8.0 (recherche dans un processus séparé)

La version 0.8.0 déplace l'index et le texte des fichiers dans un processus séparé (un Web Worker). Le fil principal d'Obsidian ne garde que les informations légères : titres, tags, propriétés, liens. Les menus, les compteurs et le graphique des liens restent donc instantanés, tandis que l'indexation et chaque recherche se font sans occuper l'interface.

Mesure dans un navigateur, en indexant 1 200 documents (dont 171 de 200 000 caractères) tout en lançant une recherche toutes les 100 insertions. Avec le moteur sur le fil principal, l'interface a subi 85 gels de plus de 50 millisecondes, le plus long de 154 millisecondes, sur une durée totale de 9,6 secondes. Avec le processus séparé, il n'y a eu aucun gel de plus de 50 millisecondes, le plus long retard étant de 18 millisecondes, et l'envoi des 1 200 documents a pris 2,1 secondes côté interface. Le texte de ces documents reste ensuite indexé en arrière plan par le processus séparé.

Pendant l'indexation, une recherche est traitée entre deux tranches de travail de 12 millisecondes au plus, avec un délai de 30 millisecondes au maximum pour intégrer les modifications déjà reçues. Les résultats peuvent donc être partiels tant que l'index n'est pas complet. L'interface recalcule automatiquement la liste affichée dès que le processus signale qu'il a terminé.

Deux essais de réduction de mémoire ont été mesurés puis abandonnés : la compression du texte en mémoire (6 % de gain pour des recherches quatre à cinq fois plus lentes) et la réduction du cache de texte normalisé (aucun gain). La mémoire reste dominée par l'index (environ 230 mégaoctets pour 71 millions de caractères). Elle se trouve désormais dans le processus séparé, donc hors du fil principal. L'enregistrement de l'index sur disque a été écarté : relire un index de cette taille au démarrage bloquerait Obsidian plus longtemps que sa reconstruction en arrière plan.

Sécurité du processus séparé : il n'a accès ni au coffre ni au réseau du plugin, il reçoit uniquement les messages décrits dans `src/core/protocol.ts` et ne peut pas lire de fichier par lui-même. S'il ne démarre pas (par exemple si Obsidian refuse d'exécuter le code) ou s'il s'arrête, le plugin le détecte en moins de huit secondes, bascule sur le fil principal et reconstruit l'index à partir du texte mémorisé. Sur mobile, le processus séparé n'est pas utilisé.

## Mesures en conditions réelles (versions 0.9.0 et 0.10.0)

Ces mesures proviennent d'un coffre réel de 746 fichiers sur un Mac équipé d'une puce M2 (555 notes, 28 PDF pour 63,7 Mo, 5 documents Word pour 14,9 Mo, 5 fichiers Sketchnote, 6 canevas, 1 classeur Excel).

Avec le cache de texte rempli, l'index est prêt en 0,4 seconde au démarrage. Avec le cache vidé, la reconstruction complète lit et extrait 600 fichiers en 2,9 secondes. L'extraction de l'ensemble des PDF représente 7,7 secondes cumulées, réparties sur plusieurs fichiers lus en parallèle. Le PDF le plus lent (un plan de masse de 8,5 Mo) demande 2,3 secondes. Aucun fichier ne pose de problème de durée.

Une première indexation sur ce Mac avait pourtant pris plus de 10 minutes. La cause n'était pas l'indexation : le coffre est stocké dans OneDrive avec le mode « fichiers à la demande », et chaque fichier non encore présent sur le disque devait être téléchargé au moment de sa lecture. Une fois les fichiers rapatriés, la même opération dure quelques secondes. Le rapport d'indexation (réglages du plugin) permet de vérifier ce type de situation : un temps élevé sans fichier lent ni volume important évoque une attente sur le stockage plutôt qu'un calcul.

## Conformité aux règles du catalogue officiel (version 0.11.0)

Le code a été relu avec l'outil d'analyse employé par l'équipe d'Obsidian pour les soumissions au catalogue (`eslint-plugin-obsidianmd`), désormais intégré au dépôt (`npm run lint`) et exécuté à chaque vérification automatique. La première passe a relevé 84 erreurs et 15 avertissements, corrigés dans cette version : conversions de type inutiles, accès non typés au lecteur PDF, minuteries compatibles avec les fenêtres détachées, styles écrits en ligne remplacés par une classe, promesses non traitées dans des gestionnaires d'événements, expressions régulières avec caractères de contrôle, dossier de configuration écrit en dur. Le plugin exige désormais Obsidian 1.5.7, car il utilise `Vault.getFileByPath`. Un seul avertissement subsiste : l'API déclarative de recherche dans les réglages, réservée aux versions les plus récentes d'Obsidian, n'est pas adoptée.

Les outils d'analyse ajoutés au développement comportent quatre alertes de sévérité modérée signalées par `npm audit` (une dépendance de l'outil, `minimatch`, exposée à un déni de service sur des motifs de fichiers). Elles concernent uniquement l'environnement de développement, exécuté sur le code du dépôt, et n'entrent pas dans les fichiers livrés. Les dépendances livrées avec le plugin n'ont aucune alerte.
