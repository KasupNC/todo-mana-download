# Todo Mana pour Windows et Android

Tâches, notes et pense-bêtes. Tout est gratuit et marche sans compte et sans Internet. Un compte, facultatif, permet d'activer deux choix séparés : « Sauvegarde en ligne », qui synchronise les appareils, et « Fonds d'écran et pièces jointes en ligne » (Supabase, PowerSync).

## Organisation du code
- `src/coeur` : données, règles, vues, couleurs, fonds, formats de sauvegarde. Aucune dépendance à Windows : Android le reprend tel quel, compte et synchronisation compris.
- `src/interface` : les écrans (React). Ils parlent au système par `src/coeur/bridge.ts`. Android a ses propres écrans, dans `src/mobile`, et sa version de ce pont.
- `src/windows` : programme Electron (fenêtres, pense-bêtes, icône près de l'horloge, rappels, fichiers, base SQLite).
- `src/mobile` et `android` : l'application Android. Voir `android/LISEZMOI.md`.
- `cloud` : la base Supabase, ses fonctions (compte, e-mails, support technique) et les règles PowerSync.
- `installateur` et `electron-builder.yml` : installateur NSIS et entrée de désinstallation.
- `tests/coeur` (vitest), `tests/app` (la vraie application, pilotée par Playwright, sans cloud) et `tests/cloud` (plusieurs appareils, avec Supabase et PowerSync sur ce poste).

## Commandes
- `npm ci`, puis `npx install-electron` si `node_modules/electron/dist` est absent
- `npm run types`, `npm test`, `npm run build`
- `xvfb-run -a npm run test:app` (sous Linux, après `npm run build`). Un seul fichier à la fois par écran : la palette de couleurs se ferme dès qu'une autre application passe devant.
- `npm run test:mobile` : les écrans du téléphone, dans Chromium. Comme les deux commandes d'images plus bas, il prend celui de la variable `CHROMIUM`, ou celui de `npx playwright-core install chromium`.
- `npm run test:cloud` : voir « Essayer le cloud sur ce poste »
- `npm run installateur -- --essai` : crée l'installateur d'essai, `sortie/Todo-Mana-Installation-<version>-essai.exe`, y compris depuis Linux (2 à 4 minutes). Sans `--essai` : l'installateur public, voir « Version d'essai et version publique »
- `node scripts/cote-installateur.mjs` : redessine l'image du dernier écran de l'installateur (Playwright et ImageMagick)
- `node scripts/icons.mjs` : redessine le logo

## Les deux types d'installation
- Le premier écran de l'installateur propose « Pour tous les utilisateurs de ce PC » (Program Files, Registre HKLM, accord d'un administrateur) ou « Pour moi uniquement » (dossier personnel, HKCU). Chaque choix a son info-bulle. Tout est dans `installateur/installateur.nsh`.
- Une seule installation à la fois : choisir l'autre type retire la première. Les données restent dans `%APPDATA%\Todo Mana`, le démarrage avec Windows suit le nouveau dossier.
- Avec « Pour tous », l'installateur se relance en administrateur, et la première fenêtre attend, cachée. Le compte administrateur peut être celui d'une autre personne : ce qui touche au profil de la personne connectée passe par `UAC_AsUser_Call`.
- L'installateur pose alors le fichier `resources/pour-tous`. L'application le lit : elle n'installe plus de mise à jour à la fermeture, seulement sur demande, car Windows réclame un administrateur. Si l'accord est refusé, elle se rouvre dans sa version actuelle.
- `scripts/alleger.cjs` retire du moteur `dxcompiler.dll`, qui sert seulement à WebGPU.
- Installation sans écran : `/S` seul pour la personne connectée, `/S /allusers` pour tous.
- Désinstallation (2026-12-27) : une page demande de conserver ou de supprimer ses données et ses réglages (`customUnWelcomePage`). « Conserver » est choisi au départ, « Supprimer » demande une confirmation. Sans écran ou pendant une mise à jour, tout est gardé. Seul le dossier de la personne connectée est effacé. Rien ne part vers le compte : la file d'envoi est effacée avec le reste. La phrase sur la synchronisation dépend de `AVEC_COMPTE`.

## Essais dans Wine (Linux)
- electron-builder a besoin de Wine pour fabriquer le désinstallateur. Lancer Wine avec un environnement vide (`env -i`), en mode Windows 10.
- Pour essayer l'installateur (`/S` : sans écran), renommer d'abord le faux `powershell.exe` de Wine : il répond toujours que l'application est ouverte.
- Wine 9 ne sait pas afficher les fenêtres d'Electron 45, même celles d'une application vide. Avec `--demarrage`, le programme tourne sans fenêtre : on peut vérifier la base, le Registre et `--quitter` (fermeture propre).
- Wine n'a pas de notifications. `tests/notifications/faux-centre.cpp` en imite le service : compilé en DLL avec mingw (`x86_64-w64-mingw32-g++ -shared -static … -lole32 -luuid`) et inscrit dans `HKLM\Software\Microsoft\WindowsRuntime\ActivatableClassId` (valeur `DllPath`, `/reg:64`) pour `Windows.UI.Notifications.ToastNotificationManager`, `Windows.UI.Notifications.ToastNotification` et `Windows.Data.Xml.Dom.XmlDocument`. Il écrit le contenu reçu dans `C:\toast.log` et rejoue le clic lu dans `C:\clic.txt` (`com|type=action&action=0&tag=<tâche>|selection0|3`).
- Wine donne toujours les droits d'administrateur. Pour essayer l'accord et le refus : mettre `EnableLUA` à 1 dans le Registre, compiler `tests/installateur` avec mingw (`compte-limite.c` lance un programme en compte ordinaire ; `fakead32.c`, en 32 bits, va dans `syswow64`), puis fabriquer un installateur d'essai avec une copie de l'extension `UAC.dll` où `ADVAPI32.DLL` est remplacé par `FAKEAD32.DLL`. Le fichier `/tmp/essai/refus` simule le refus. Ne jamais livrer cet installateur, et remettre ensuite l'extension d'origine.
- L'affichage, les notifications, l'icône près de l'horloge et la vraie demande d'accord de Windows restent à vérifier sur un vrai Windows.

## Versions et mises à jour
- `NOTES-DE-VERSION.md` est la seule source du menu « Release Notes ». `node scripts/nouvelle-version.mjs 0.4.1.2` change le numéro partout et y ajoute une section à remplir. Les tests refusent un installateur dont la version n'est pas décrite, ou qui contient encore « À compléter ».
- Numéros (règle : monter lentement) : 0.4.1.1 → 0.4.1.2 à chaque version d'essai, 0.4.1.12 → 0.4.2 quand les essais sont validés, 0.4.2 → 0.5 pour une grande étape. La première version publique est la 0.4.3 (une 0.4.2 a été fabriquée, puis gardée privée). Ne jamais republier un numéro déjà sorti.
- electron-updater refuse quatre chiffres. Le numéro technique (`package.json`, `latest.yml`) range les deux derniers ensemble : 0.4.1.11 devient 0.4.1011, 0.4.2 devient 0.4.2000. L'écran, les notes, le nom de l'installateur et Windows montrent toujours le numéro à quatre chiffres (`shownVersion`, dans `src/coeur/versions.ts`, et le début de `installateur/installateur.nsh`).
- Dépôt public : `KasupNC/todo-mana-download`. Ses « Releases » contiennent les installateurs, son dossier `code` le code de la dernière version publiée, sous licence GNU AGPL.
- L'adresse des mises à jour est `publish`, dans `electron-builder.yml`. Avec `null`, l'application ne cherche rien et le dit dans Paramètres.
- Versions d'essai : fabriquées avec `--essai`, elles cherchent leurs mises à jour dans un dépôt GitHub privé (`src/windows/essai.ts`), donné par `prive/essai.json` avec l'adresse du serveur d'essai. Ce fichier n'est pas publié : `scripts/essai.mjs` dit comment faire le vôtre. Déposer une version : mettre `latest.yml` et l'installateur (Git LFS) sur la branche `main` de ce dépôt, retirer l'ancien installateur, envoyer. La personne donne dans Paramètres une clé GitHub en lecture seule limitée à ce dépôt, chiffrée sur son PC (`cle-mises-a-jour.bin`). Seul `private: true`, dans `app-update.yml`, sépare une version d'essai d'une version publique : ne jamais mettre un installateur « -essai » dans le dépôt public.
- La version d'essai et la version publique s'installent côte à côte depuis la 0.4.4.2 (voir « Version d'essai et version publique »). Avant, elles se remplaçaient : un PC resté sur un essai jusqu'à la 0.4.4.1 garde cet essai sous le nom « Todo Mana », à remplacer en installant la version publique par-dessus.
- Publier : dans le dépôt public des téléchargements, créer une « Release » avec l'étiquette du numéro technique (`v0.4.3000` pour la 0.4.3) et y joindre trois fichiers du dossier `sortie` : l'installateur `.exe`, son `.exe.blockmap` (téléchargement des seules parties changées) et `latest.yml`. Sans `latest.yml`, personne ne reçoit la mise à jour. Garder les anciennes versions en ligne, leur `.blockmap` sert encore. Depuis la 0.4.3.1, l'installateur public s'appelle toujours `Todo-Mana-Installation.exe`, sans numéro : electron-updater cherche l'ancien `.blockmap` à la même adresse, en changeant seulement l'étiquette.
- `src/windows/updates.ts` s'appuie sur electron-updater : empreinte SHA-512 vérifiée, installation silencieuse, journal dans `%APPDATA%\Todo Mana\mises-a-jour.log`. L'installateur n'étant pas signé, la sécurité repose sur le compte GitHub : validation en deux étapes indispensable, et aucun jeton dans le code ni dans l'installateur.
- Rythme des recherches (`look`, dans `src/windows/main.ts`) : la durée choisie dans Paramètres, 6 heures au départ, et chaque ouverture de la fenêtre si la case est cochée. « Tous les jours » et « Une fois par semaine » (`planned`, `nextLook` dans `src/coeur/versions.ts`) : seulement à l'heure choisie, à 5 minutes près ; une heure manquée n'est pas rattrapée, même à l'ouverture (2026-12-30). Jamais deux recherches à moins de 10 minutes. En mode manuel : toutes les 6 heures et à chaque ouverture, sans rien télécharger.
- `tests/app/mises-a-jour.test.mjs` imite GitHub. Pour un essai complet dans Wine : fabriquer deux versions avec `-c.publish.provider=generic -c.publish.url=http://127.0.0.1:8099/` et servir la seconde sur ce port.

## Où sont les données
`%APPDATA%\Todo Mana`, ou `%APPDATA%\Todo Mana Essai` pour la version d'essai : base `todomana.db` (SQLite) et dossier `fichiers` (images et fichiers joints). Une restauration avec remplacement garde l'ancien contenu dans `Documents\Todo Mana`, ou dans `%USERPROFILE%\Todo Mana` si « Documents » refuse l'écriture.

Une sauvegarde `.todomana` peut être protégée par un mot de passe, facultatif (2026-12-27) : `src/coeur/coffre.ts`, AES-256-GCM, avec une clé tirée du mot de passe par PBKDF2-SHA-256 (600 000 tours, conseil de l'OWASP). Le nombre de tours est écrit dans le fichier, on peut donc l'augmenter plus tard. Le mot de passe n'est gardé nulle part. Les copies faites avant une restauration ou une synchronisation ne sont pas protégées.

## Version d'essai et version publique
- Demandé le 2026-12-27 : les deux sur le même PC, avec un logo d'une autre couleur pour l'essai. Nom, dossier, numéros Windows et couleurs du logo sont dans `src/coeur/identite.ts` (`ME` : l'application en cours) ; `scripts/installateur.mjs` les donne à l'installateur, et `images/essai` contient les images violettes. Ne jamais changer l'identité publique : les mises à jour ne retrouveraient plus l'application. Ne pas écrire « Todo Mana » en dur pour un dossier, une clé du Registre ou un titre de fenêtre.
- Rien n'est partagé entre les deux. La version d'essai commence vide : jusqu'à la 0.4.5.1, elle copiait au premier lancement les données de la version publique, qui réapparaissaient donc après une désinstallation avec suppression (défaut trouvé le 2026-12-27). Pour y retrouver ses données : « Sauvegarder » dans l'une, restaurer dans l'autre.
- Une seule base de code. `__ESSAI__` (`src/canal.d.ts`) est remplacé à la fabrication : vrai avec `--essai`, en développement et dans les tests, faux dans l'installateur public. `src/coeur/cloud.ts` s'en sert pour choisir ses adresses.
- Tant que `cloud.open` est à faux, la version publique n'a ni page « Gestion du compte », ni « Données », ni fichiers en ligne. Le nom se change alors dans Paramètres. `cloud.feedback` dit si les messages peuvent partir ; sinon, leur menu est absent. Tout nouvel écran qui parle du compte regarde `cloud.open` : `tests/app/publique.test.mjs` parcourt les pages.
- Textes du compte : `src/interface/compte.ts`, communs à Windows et à Android. Les limites (place, poids par fichier, appareils) viennent du serveur, jamais d'un nombre écrit dans un écran. Dons et code source : `src/coeur/dons.ts`, montrés seulement si `DON` et `CODE` (`cloud.ts`) sont remplis.
- L'installateur public accepte seulement un numéro public (0.4.3, 0.5…), à trois chiffres au plus. Il ne contient que les notes des versions publiques, et `scripts/installateur.mjs` s'arrête si l'adresse du serveur d'essai s'y trouve encore.
- `LICENCES.txt`, à côté du programme, cite les bibliothèques libres utilisées. `scripts/build.mjs` l'écrit d'après ce qui entre vraiment dans l'application. Il commence par la licence de Todo Mana.

## Langues
- Le code reste écrit en français. À la fabrication, `scripts/langues.mjs` remplace chaque texte présent dans `src/langues/en.json` et `es.json` par un appel qui choisit la langue. La clé est le texte français, avec `{0}`, `{1}` pour ce qui change ; `Fichier.tsx|texte` traduit autrement un même texte dans un seul fichier.
- Nouveau texte : `node scripts/langues.mjs --liste` le montre, puis l'ajouter dans les deux fichiers. Un texte à ne pas traduire va dans `ignores.json`, ou s'écrit `fr('…')`. `tests/coeur/langues.test.ts` échoue s'il en manque un, ou si une traduction ne sert plus.
- Restent neutres ou en français : ce qui est enregistré, envoyé au serveur et écrit dans les sauvegardes. Dates, nombres et pluriels : `src/langues/langue.ts`.
- La langue est dans le fichier `langue` des données (`src/windows/langue.ts`), écrit par l'installateur à la première installation. Sans lui : le français s'il y a déjà des données, sinon la langue de Windows, sinon l'anglais. Rien n'est redemandé à la première ouverture ; elle se change dans « Paramètres », partie « Langues » (`Language.tsx`, drapeaux dessinés : Windows n'affiche pas les émojis de drapeaux). En changer relance l'application.
- « Release Notes » : lignes `en:` et `es:` sous chaque point de `NOTES-DE-VERSION.md`. Images du tutoriel : `node scripts/images-tutoriel.mjs en` et `es`.
- Android suit la même règle, avec ses propres textes dans `mobile-en.json` et `mobile-es.json` : voir `android/LISEZMOI.md`.

## Répétition des tâches (refaite dans la 0.4.6.1)
- Tout est dans `src/coeur/repetition.ts`, l'écran dans `src/interface/Repeat.tsx`. Une tâche répétée a toujours une échéance ; la cocher garde la terminée et crée la suivante (`toggleTask`), sauf la dernière.
- `repeat` garde l'écriture d'avant quand elle suffit : `jour`, `ouvres`, `mois`, `an`, `jours:1,4` (1 = lundi). Sinon : `semaine;n=2;jours=1,4`, `mois;le=1,1` (premier lundi ; `-1` : le dernier), `fini` (compté depuis le jour où elle est terminée), `fin=2027-06-30`, `fois=5` (restantes), `prevu=…` (date d'origine d'une tâche déplacée pour cette fois). `repeat_day` : jour du mois, pour que le 31 reste le 31.
- Aucune colonne nouvelle : ni Supabase ni PowerSync ne changent. Une version plus ancienne garde un rythme inconnu tel quel, mais ne sait pas calculer la suivante : elle recrée la tâche à la même date.
- `dated` donne une date aux tâches répétées d'avant qui n'en avaient pas. `comeBack`, `returnDay`, `nextDue`, `setRepeat` et `setDue` servent encore à l'application Android, qui n'a pas ces nouveaux réglages, et à ces anciennes tâches. À retirer quand Android les aura (aussi `Regles.kt`).

## Plusieurs lignes à la fois
- `src/interface/Several.tsx` : Ctrl ou Maj + clic, clic droit et Suppr sur plusieurs tâches ou étapes. Rien d'autre ne s'affiche.

## Changer l'ordre, importer (0.4.5.3)
- Ordre (2026-12-28 : « Seulement changer l'ordre ») : `src/interface/sort.ts` (souris et clavier) et `reorder` dans `src/coeur/actions.ts`. Seule la colonne `position` change. Une ligne ne se range qu'avec celles de sa zone : même groupe, même étoile si les importantes sont en premier, même échéance dans « Planifié ». Les terminées et les résultats d'une recherche ne se déplacent pas.
- Import : `src/coeur/importer.ts` reconnaît l'application au contenu, sans Windows, et `src/interface/Import.tsx` est la partie de « Sauvegarder ». L'ajout passe par `restoreOps` en mode « add » avec `foreign` : listes et groupes retrouvés par leur nom, tâches déjà présentes ignorées. « Annuler » retire tout.
- Ce qui n'existe pas dans Todo Mana (section, répétition particulière, détails d'une sous-tâche) est écrit dans la note de la tâche. Depuis la 0.4.5.4, les étiquettes deviennent des catégories et les priorités une criticité, sans étoile.
- Pas de connexion à Microsoft To Do (écartée). Les essais utilisent des fichiers fabriqués : AUCUN vrai export n'a encore été essayé.

## Éditeur des notes, catégories, criticité (0.4.5.4)
- Demandé le 2026-12-28. Éditeur Tiptap dans `src/interface/Editor.tsx`, chargé dans la page « Notes » et dans la fenêtre d'une note (`NoteWindow.tsx`, `openNote` dans `src/windows/main.ts`).
- `notes.body` garde toujours le texte seul : recherche, pense-bêtes, exports et versions plus anciennes ne lisent que lui. `notes.rich` garde les mêmes lignes avec leur mise en forme (JSON), et reste vide pour une note simple. `src/coeur/notes.ts` passe de l'un à l'autre. Si `body` a changé ailleurs (pense-bête, ancienne version), `linesOf` garde la mise en forme des lignes identiques et prend le texte de `body` pour les autres.
- Jamais de HTML enregistré. Le bouton « Modifier en HTML » (0.4.6.1) écrit les lignes de la note en HTML (`htmlOf`), puis les relit (`fromHtml`) quand toutes les balises sont fermées (`htmlProblem`) : seul ce que l'éditeur connaît survit. Un collage ne garde que ce que l'éditeur connaît. Un lien n'accepte que http, https et mailto, vérifié par `linkOf` dans l'interface et de nouveau dans `main.ts` avant d'ouvrir le navigateur.
- Fichiers d'une note : table `files`, `kind` = `note`, `task_id` = l'identifiant de la note. Mêmes limites et même chemin que ceux d'une tâche (`filesOf`, `ownerOf`, `isJoined` dans `actions.ts`).
- Catégories : table `categories` (nom, couleur, ordre). Une tâche ou une étape garde les identifiants, séparés par des virgules, dans `categories`. Un identifiant inconnu est ignoré à l'affichage. Sur une étape, elles ne se choisissent que par clic droit. Criticité : `tasks.level`, `haute`, `moyenne` ou `basse`.
- Dans le « Tableau de bord », le groupe de modules « Catégories » s'appelle maintenant « Menu », pour ne pas confondre.
- Serveur : installer `20261228000002_editeur_categories.sql`, puis `sync-config.yaml`, AVANT l'application. Sans la table dans PowerSync, un appareil croirait ses catégories supprimées ailleurs.

## Corbeille, sauvegarde automatique, raccourcis, impression, agendas (0.5.1.1)

- Corbeille : `src/coeur/corbeille.ts` et `src/interface/trash.ts`. Un élément supprimé y garde de quoi le refaire (table locale `bin`, colonne `ops`), pendant 30 jours. Elle ne contient que ce qui est supprimé sur cet appareil, n'est ni synchronisée ni sauvegardée, et un pense-bête vide n'y va pas. Le ménage se fait dans `remind()` (`main.ts`). `phraseBin` : la phrase de la personne (`askText`) est demandée avant de vider toute la Corbeille. Les fichiers joints d'un élément de la Corbeille restent sur le disque jusqu'à la fin.
- Sauvegarde automatique : `src/coeur/copies.ts` (quand, quel nom, lesquelles effacer) et `autoCopy()` dans `main.ts`. Une copie par jour ou tous les 7 jours, rattrapée si le PC était éteint, faite après une minute sans geste. Protégée par le mot de passe choisi par la personne (`autoLock`, gardé dans `motsCopies`, chiffré par Windows), sinon par le code de secours quand les données sont chiffrées. Quand ce mot de passe change, `autoTurn()` réécrit les copies déjà faites ; s'il ne se lit plus, aucune copie ne se fait en clair. Seuls les fichiers au nom d'une copie automatique sont effacés. `TODOMANA_CALME` raccourcit l'attente pour les essais. Dossier de départ : `%USERPROFILE%\Todo Mana\Sauvegardes automatiques`, hors de « Documents » : l'« Accès contrôlé aux dossiers » de Windows y bloque Todo Mana et répond ENOENT. Pour les autres enregistrements, `near()` essaie vraiment d'écrire dans « Documents », une fois par ouverture.
- Raccourcis : `src/coeur/raccourcis.ts`. Celui de Windows (Ctrl + Alt + T au départ) ouvre la fenêtre `role=quick` (`src/interface/Quick.tsx`), ou demande le code si Todo Mana est verrouillé. Même fenêtre depuis l'icône près de l'horloge et avec `--nouvelle-tache`.
- Imprimer et PDF : `src/interface/Print.tsx` dessine la feuille dans la fenêtre, `@media print` ne montre qu'elle, toujours claire.
- Agendas : `src/coeur/ics.ts` lit et écrit le format .ics ; `agenda()` dans `importer.ts` en fait des tâches. L'export contient les tâches datées à faire, en heure locale avec son fuseau (`VTIMEZONE`). L'identité `<id>@todo-mana` est stable : un agenda peut mettre à jour ses événements. Une répétition comptée « après la fin » ne s'écrit pas dans un agenda : seule la prochaine fois est exportée. À l'import, une série reprend à sa prochaine date, une règle inconnue est écrite dans la note, et ce qui est passé n'est repris que si la personne le demande.

## Calendrier, début et fin d'une tâche (0.4.9.2)
- Demandé le 2026-12-30, maquette validée le 2026-12-31. Réglage `useCalendar`, allumé au départ.
- `tasks.start_at` et `tasks.end_at` : un jour (`AAAA-MM-JJ`) ou un jour et une heure (`AAAA-MM-JJTHH:MM`), facultatifs. `tasks.due` reste la référence : c'est le jour de la fin. `spanOf` (`src/coeur/horaire.ts`) relit toujours l'horaire à partir de l'échéance : une version plus ancienne, ou Android, peut changer `due` seul sans rien casser. Sans échéance, pas d'horaire.
- Début, durée et fin sont liés : changer le début garde la durée, changer la durée déplace la fin, changer la fin recalcule la durée. Une tâche qui finit à minuit a pour échéance le jour d'avant.
- `src/coeur/calendrier.ts` calcule les places (bandes, tâches qui se chevauchent, prochaines fois), `src/interface/Calendar.tsx` dessine et gère les gestes : rien n'est enregistré avant de lâcher la souris. `src/interface/Schedule.tsx` : les lignes « Début », « Durée » et « Fin » du détail.
- Déplacer une tâche répétée vaut pour cette fois seulement, comme changer son échéance dans le détail.
- Serveur : installer `20261231000001_debut_et_fin.sql` AVANT l'application, sinon les tâches ne s'envoient plus. `sync-config.yaml` ne change pas.

## Première ouverture, tutoriel et exemples
- Demandé le 2026-12-27. Réglage `welcome` (`src/interface/Welcome.tsx`) : `tutoriel`, puis `questions`, puis vide. `src/windows/main.ts` le pose seulement quand il n'y a aucune donnée, jamais après une mise à jour ni après la copie des données de l'autre version.
- Depuis la 0.4.5.3 (2026-12-28), une première question demande s'il faut montrer le tutoriel. « Non » passe directement aux questions sur les exemples.
- Le tutoriel se rouvre depuis « Premiers pas », dans le manuel. La version d'essai y ajoute un bouton pour revoir toute la première ouverture, questions comprises.
- Ses images sont de vraies captures avec des exemples inventés, claires et sombres : `scripts/images-tutoriel.mjs` les refait. À relancer quand un des écrans montrés change.
- `src/coeur/exemples.ts` : les exemples, ajoutés après deux « oui ». Leurs identifiants sont fixes et leurs dates anciennes : deux appareils du même compte n'ont pas de doublon, et ce que la personne a modifié gagne.

## Menus, info-bulles et calendrier
- Info-bulle : écrire `data-tip="…"` sur l'élément, jamais `title`. `src/interface/Tip.tsx` l'affiche.
- Liste déroulante : un `<select>` ordinaire. Le style vient de `appearance: base-select`, dans `styles.css` ; un navigateur plus ancien montre la sienne.
- Jour et heure : `DayField` et `HourField` (`When.tsx`). Clic droit dans un texte : `EditMenu.tsx`, ouvert par `src/windows/main.ts`.
- Fermer la fenêtre (0.4.8.1) : le réglage `keepOpen` décide seul si Todo Mana reste ouvert ; `tray` ne fait qu'afficher l'icône. Sans icône, le raccourci rouvre la fenêtre. Au démarrage de Windows (`--demarrage`), aucune fenêtre ne s'ouvre ; les pense-bêtes reviennent, verrouillés s'il y a un code. À la mise à jour, chacun garde ce qui se passait chez lui (`enter`).
- La barre des pense-bêtes ne porte aucun texte (2026-12-30). Le réglage `pinHead` ne sert plus qu'à Android.
- Menu de l'icône près de l'horloge : sous Windows, une petite fenêtre (`openTray`, page `role=tray`), qui se ferme dès qu'elle perd le clavier. Ailleurs, le menu du système.

- Menu du clic droit : `ContextMenu` (`Menu.tsx`), avec le nom de ce qu'il concerne. `red` marque une suppression.

## Options et manuel d'utilisation
- `src/interface/Options.tsx` : l'espace en bas à gauche. Réglages `optOrder` (ordre), `optLayout` (`tuiles` ou `lignes`), `optTiles` et `optLines` (rangées visibles dans chaque présentation), propres à chaque appareil. Dans une petite fenêtre, moins de rangées s'affichent sans changer le réglage. Une nouvelle option s'ajoute à `ALL` : elle arrive à la fin chez ceux qui ont choisi leur ordre.
- `src/interface/Manual.tsx` : les chapitres du manuel et leur recherche. Le texte suit les fonctions allumées et la version (`useNotes`, `usePins`, `cloud.open`, `cloud.feedback`). Son dernier chapitre, l'aide des icônes, est dans `Help.tsx`. Quand une fonction change, relire son chapitre.
- `src/interface/Support.tsx` : la page du support. `announceReplies` (`src/windows/main.ts`) affiche la notification d'une réponse, sauf quand la fenêtre a déjà le clavier : la marque près de « Options » suffit alors. `tests/app/support.test.mjs` imite le serveur.

## Tableau de bord
- `src/coeur/board.ts` décide des modules possibles, de leur ordre et de leur contenu ; `src/interface/Board.tsx` les affiche. Un module porte le nom de la page qu'il montre (`day`, `l:<liste>`, `notes`…).
- Le choix est le réglage `board`, propre à chaque appareil. Null tant que la personne n'a rien changé : toutes ses listes s'affichent, les nouvelles aussi. Ensuite, elle ajoute elle-même.
- Une liste supprimée garde sa place dans le réglage, pour « Annuler », jusqu'au prochain changement de module.

## Notes et pense-bêtes désactivés
- Réglages `useNotes` et `usePins` (`src/coeur/settings.ts`), propres à chaque appareil. Éteints, ils cachent seulement : rien n'est effacé, la sauvegarde et la synchronisation continuent.
- `pinOn` (`src/coeur/actions.ts`) dit si un pense-bête peut être montré. Celui d'une note suit aussi les notes. `pin_windows.shown` ne change pas, donc chaque pense-bête reprend sa place.

## Rappels
- `src/coeur/actions.ts` décide quand un rappel sonne et quand il revient ; `src/windows/main.ts` l'affiche avec les boutons « Rappeler » et « Arrêter » de Windows. La table `alarms` (rythme et prochain retour) reste sur l'appareil.
- Le contenu de la notification est écrit par `src/windows/toast.ts`.
- Son (0.4.8.1) : réglage `sound`, un seul pour tous les rappels. `src/coeur/sons.ts` donne les sons que Windows accepte dans une notification (`ms-winsoundevent:`). Windows ne joue pas le fichier d'une personne : la notification est alors muette et `playFile` (`src/windows/sons.ts`) le lit dans une fenêtre cachée, 30 secondes au plus.
- Ce fichier est une ligne de `files` avec `kind` = `sound`, MP3 ou WAV, 1 Mo au plus, en ligne si les fichiers en ligne sont activés et si la place le permet. Le ménage ne l'efface pas ; seule la personne le supprime.
- « Ne pas déranger » : Windows fait taire ses propres sons. Pour le fichier de la personne, `doNotDisturb` lit une valeur du Registre qui n'est pas documentée et peut changer : dans le doute, le rappel sonne. Pas encore vu sur un vrai Windows.
- Les boutons passent par un identifiant fixe inscrit au Registre (`setToastActivatorCLSID`), retiré à la désinstallation. Il est écrit dans `src/windows/main.ts` et `installateur/installateur.nsh` : ne pas le changer.

## Synchronisation
- `src/coeur/schema.ts` : une ligne par élément, identifiants créés sur l'appareil, dates de modification. Les tables marquées « local » ne partent jamais (position des pense-bêtes, réglages, rappels déjà affichés, répétition des notifications).
- L'application garde sa base `todomana.db`, seule source de l'écran. Chaque changement attend dans la table `outbox`, passe dans la copie du cloud (`cloud.db`, tenue par PowerSync), puis part vers Supabase. Quand la file est vide, l'appareil est mis à l'identique de la copie. Voir `src/coeur/engine.ts` et `src/coeur/sync.ts`.
- Première liaison : les données sont réunies, la version la plus récente d'une ligne gagne.
- Sécurités : une grande suppression venue du cloud est d'abord comparée avec le serveur, puis une sauvegarde est faite. Une ligne refusée par le serveur reste sur l'appareil.
- Tout est gratuit. Écrire en ligne demande seulement que la personne ait allumé « Sauvegarde en ligne » (règles de la base, fonction `prive.rights`). Lire et supprimer ses données reste possible après.
- L'identifiant d'un fichier nomme un dossier : `FILE_ID` (`src/coeur/sync.ts`) est le seul contrôle, et une ligne qui n'y répond pas est ignorée. Seuls les types de `PLAIN` (`src/windows/main.ts`) s'ouvrent d'un clic, les autres se montrent dans leur dossier. La marque « vient d'Internet » de Windows suit le fichier (`ZONE`, `src/windows/files.ts`).
- Images et fichiers joints : espace privé `fichiers` de Supabase, seulement avec le second choix, « Fonds d'écran et pièces jointes en ligne ». 5 Mo par compte et 1 Mo par fichier (lignes `space` et `file_max` de `app_config`, `file_size_limit` de l'espace). Jusqu'à 1 Mo, un fichier part d'un coup ; au-delà, si l'administrateur permet plus, par morceaux, et l'envoi reprend après une coupure (`src/coeur/envoi.ts`). Le nombre de fichiers et le total de tous les comptes (`files_total_max`) sont limités aussi.
- Colonne `place` d'un fichier : vide, il est en ligne et chaque appareil en garde une copie ; sinon, c'est l'identifiant de l'appareil qui le garde, et les autres n'en voient que le nom.
- Textes : 5 Mo par compte (`text_max`), comptés à part dans `accounts.text_bytes`. Des fichiers trop nombreux ne bloquent jamais une tâche ni une note.
- Un choix éteint n'efface rien sur les appareils. Trente jours après, le serveur efface ce qui est en ligne : tout pour « Sauvegarde en ligne », les fichiers seulement pour l'autre. Rallumé, chaque appareil renvoie ce qu'il a gardé.
- Licences : table `licenses`. Une clé donne plus de place pour les fichiers, rien d'autre. Dans l'éditeur SQL : `select create_license('Pour qui', p_space => 26214400, p_months => 12)`, ou sans `p_months` pour une clé à vie. La clé n'est affichée qu'à ce moment. Une clé terminée n'efface rien : les nouveaux fichiers attendent sur l'appareil.
- Données effacées en ligne : le serveur change le numéro `epoch` du compte, rendu par `cloud_status`. Un appareil qui connaît un autre numéro oublie sa copie du cloud et refait une première réunion (`reunite` dans `nuage.ts`), sinon ce vide effacerait ses données. Aucun échange ne s'ouvre, et aucune suppression reçue n'est suivie, sans une réponse du serveur (`known`). Une ligne supprimée hors ligne pendant ce temps peut revenir : rien n'est perdu. Essais : `tests/cloud/retour.test.mjs` et `tests/coeur/moteur.test.ts`.
- Appareils : table `devices` de Supabase, lue directement et non par PowerSync. Trois par compte ; ce nombre est la ligne `devices_max` de `app_config`, lue par l'application, donc sans nouvelle version : `update app_config set value = '4' where key = 'devices_max'`. `device_join` donne une place avant tout échange ; sans place, l'état est `full` et l'appareil garde ses données. Un appareil retiré n'envoie plus rien aussitôt et se déconnecte à son prochain signal, cinq minutes au plus. `remove_other_devices` retire tous les autres d'un coup.
- Repos de la connexion : PowerSync compte les appareils connectés en même temps. `Engine.attend` reçoit ce que fait la personne : `near` (une fenêtre est devant), `seen` (la fenêtre principale est seulement affichée), `none`. Dans les deux derniers cas, la connexion se ferme après dix ou deux minutes, puis revient toutes les cinq ou quinze minutes prendre les nouveautés (`REST`). Un changement fait ici la rouvre aussitôt. Hors connexion, ou avec un envoi en attente, elle reste ouverte.
- `src/coeur/cloud.ts` contient l'adresse et la clé publique du projet Supabase, qui ne sont pas secrètes : celles de `prive/essai.json` si `__ESSAI__` est vrai, sinon le vrai projet « Todo Mana » (Paris). Avec `open: false`, comptes et synchronisation sont fermés, et seuls les messages de la personne partent, sans compte ; la session laissée par une autre version n'est ni lue ni effacée. Avec `url` vide, rien ne part. Dans une version non installée, la variable `TODO_MANA_CLOUD` remplace ces réglages.

## Mot de passe et code du téléphone
- Changer le mot de passe : l'application vérifie l'ancien par une connexion à part, puis appelle `updateUser`. Aucun e-mail. Supabase ferme aussitôt toutes les autres sessions.
- Double authentification (TOTP) facultative, dans `cloud/supabase/migrations/20261227000007_securite_du_compte.sql`. Un compte qui a un téléphone vérifié doit donner son code à chaque connexion (jeton « aal2 »). Sans téléphone, rien ne change.
- Avec le mot de passe seul, `prive.me()` refuse tout : tables, fichiers et fonctions répondent par l'erreur `PT401`, message `code_requis`. C'est toujours une erreur, jamais une réponse vide : un appareil croirait que tout a été supprimé ailleurs. Toute nouvelle règle ou fonction ouverte à l'application passe par `prive.me()`, jamais par `auth.uid()`.
- PowerSync ne voit que le jeton. La fonction `jeton_de_connexion` change le destinataire du jeton d'un compte protégé tant que le code n'est pas donné : PowerSync refuse alors la connexion (PSYNC_S2105) au lieu de rendre une base vide.
- Un jeton délivré avant que le téléphone soit relié vaut encore une heure au plus pour PowerSync, en lecture. Supabase, lui, le refuse aussitôt.
- La fonction en ligne `support` traite la personne comme sans compte : elle peut donc écrire même si son téléphone est perdu.
- Code de secours (`20261229000001_code_de_secours.sql`). Après la vérification du premier code du téléphone, `two_step_rescue` tire seize signes au hasard et les rend une seule fois. Le serveur n'en garde que l'empreinte. L'appeler de nouveau remplace le code.
- Téléphone perdu : avec son mot de passe seul, la personne appelle `two_step_rescue_use`. Le bon code retire les téléphones et ferme les autres sessions. L'application doit ensuite renouveler son jeton (`refreshSession`), sinon PowerSync la refuse encore. Aucun compte des essais : 79 bits ne se devinent pas.
- Plus de téléphone ni de code : l'administrateur appelle `admin_two_step_off` avec son propre mot de passe. Cinq mots de passe faux : une heure d'attente (séquence `prive.password_tries`, fonction `prive.password_check`). Un essai faux rend un mot et ne lève jamais d'erreur, qui effacerait la ligne du journal. L'appelant peut quand même annuler sa requête après la fonction, avec une conversion dans l'adresse (`?select=pgrst_scalar::int`). Un compteur qui protège un secret facile à deviner se garde donc dans une séquence, que rien n'annule, et se met à jour avant la comparaison.
- `cloud_status` donne `rescue` (un code valable existe ; null sans double authentification), `two_step_off_at` (retrait par l'administrateur) et `two_step_rescued_at` (retrait avec le code), tant que la protection n'est pas remise. Un code plus ancien que le téléphone ne compte plus. Le compte administrateur n'a jamais de code de secours : il garde sa propre procédure.
- Les versions Windows 0.4.4.3 à 0.4.5.4 et Android 0.4.9.4 et 0.4.9.5 demandaient une phrase secrète. Elles la cachent d'elles-mêmes, puisque `cloud_status` ne donne plus `proof`.
- À l'écran (`Security.tsx`, `Account.tsx`) : `PhoneRescue` montre le code puis le fait retaper, sans repasser par le serveur ; `NewRescue` le refait avec un code du téléphone ; `LostPhone`, sous « J'ai perdu mon téléphone », l'utilise à la connexion ; `TwoStepGone` montre l'avis de retrait. Si le serveur ne répond pas juste après l'activation, « Gestion du compte » propose de créer le code.

## Paramètres, Gestion du compte et fenêtres de saisie
- « Paramètres » (`Pages.tsx`) a deux présentations, réglage `optionsView` (2026-12-27) : « Simple » réunit l'essentiel sur une page (`SimpleSettings`), « Expert » montre une partie à la fois (`PARTS`), avec le même sommaire que le manuel (`Contents`). Une option cachée garde son réglage. Une nouvelle personne commence en « Simple » ; celle qui avait déjà Todo Mana garde « Expert ». La vue « settings:lock » ouvre directement une partie, dans les deux.
- « Gestion du compte » est la vue « sync » (`Sync.tsx`) : état, compte et sa protection, nom, appareils, espace. « Se déconnecter » n'existe que là. Sans compte, le formulaire de connexion (`SignIn`) y est aussi.
- Une saisie importante s'ouvre dans une fenêtre (`Dialog.tsx`) : la page derrière ne répond plus, Échap et « Annuler » la ferment, un clic à côté ne fait rien.
- Pense-bêtes : `PinLines.tsx` écrit les lignes d'une tâche ou d'une liste, sur le bureau et dans la page. Entrée passe toujours à la ligne à ajouter.

## Sécurité
- Règles : `src/coeur/securite.ts`. Écrans : `src/interface/Security.tsx` (`OpeningSettings` dans Paramètres, `AccountSecurity` dans Gestion du compte, écran verrouillé). Essais : `tests/coeur/securite.test.ts`, `tests/app/securite.test.mjs`, `tests/cloud/compte.test.mjs`.
- Code à l'ouverture : `src/windows/verrou.ts`. Il ferme les écrans et chiffre les données (voir « Données chiffrées »). Ni sauvegarde, ni cloud.
- Il est demandé au lancement, puis selon trois réglages (0.4.8.1) : `lockOnClose`, quand la fenêtre a été fermée (pas réduite) ; `lockIdle` et `lockMinutes`, après ce temps sans geste dans une fenêtre de Todo Mana, pense-bêtes compris ; `lockButton`, le cadenas sur les initiales. Les deux derniers passent par `lockNow` (`main.ts`), qui ferme les notes ouvertes et verrouille les pense-bêtes. Ces réglages ne sont pas dans les sauvegardes. Une fenêtre qui attend ne reçoit aucune donnée et ses demandes sont refusées (`shutFor`, `FREE` dans `src/windows/main.ts`) : toute nouvelle fonction de `bridge.ts` est donc fermée par défaut.
- Avant le premier code depuis le lancement ou depuis `lockNow`, les rappels ne montrent pas leur texte, et les pense-bêtes restent à leur place sans leur contenu (2026-12-31). Leur fenêtre se recharge (`loadPin`) et ne reçoit que la couleur du papier. Un clic ouvre une petite fenêtre (`openCode`, page `role=code`) ; le bon code déverrouille tout. Code oublié : la suite est dans la fenêtre principale. La fermeture de la fenêtre avec `lockOnClose` ne verrouille pas les pense-bêtes.
- Cinq essais ratés font attendre 30 secondes, puis de plus en plus, 15 minutes au plus, même après un redémarrage. Le code de secours ouvre Todo Mana, puis fait choisir un nouveau code.
- Mot de passe du compte et double authentification : `Cloud` appelle les fonctions de `securite.ts`. Un autre appareil dont la session a été fermée s'en aperçoit à son prochain envoi, ou en cinq minutes au plus (`beat`), et garde ses données.

## Données chiffrées
- Choix (2026-12-27) : un code de secours obligatoire, retapé avant d'activer. Les deux codes perdus, personne ne peut lire les données de ce PC : il faut une sauvegarde ou la synchronisation. Sans code à l'ouverture, rien n'est chiffré.
- Une clé au hasard de 32 octets chiffre `todomana.db`, `cloud.db` et `fichiers` (`contenu.scelle`). Elle est gardée fermée dans `cle-des-donnees.json` et sa copie `.double` : une fois par le code (scrypt) puis par Windows (`safeStorage`), une fois par le code de secours seul. Windows réinstallé ou son mot de passe réinitialisé de force : seul le code de secours ouvre.
- `chiffre.ts` : clés et fichiers. `base.ts` : ouvrir une base. `conversion.ts` : passer d'une clé à l'autre sur une copie, comparée ligne à ligne avant de remplacer l'original ; coupée à n'importe quel moment, elle se termine au lancement suivant (`repair`). `avant.ts` : `avant-le-code.json`, le peu qu'il faut avant le code (couleurs, icône, heures des rappels et places des pense-bêtes, chiffrées), jamais un texte.
- SQLite vient partout de `better-sqlite3-multiple-ciphers`, y compris dans PowerSync (alias dans `scripts/build.mjs`). La clé de `cloud.db` se donne dans le constructeur de `sync-worker.ts` : `initializeConnection` arrive trop tard à la réouverture.
- Un fichier joint ouvert dans un autre programme est copié en clair dans `ouverts/`, puis repris et effacé : au verrouillage (une demi-minute est laissée à l'autre programme pour démarrer, et une copie qu'il tient part quand il la lâche), en quittant, et à la fin de la session Windows (`session-end`). Après une coupure, `sweep` l'efface au lancement, avant le code, si elle a gardé la date de son original ; sinon `leftovers` reprend le changement après le code. La copie faite avant une restauration est protégée par le code de secours. Une sauvegarde ordinaire reste lisible sans mot de passe.
- Un code choisi avant la 0.4.5.2 ouvre encore, puis Todo Mana propose de chiffrer (`SealLock`).
- Essais : `tests/coeur/chiffrement.test.ts` (coupure à chaque opération sur le disque), `tests/app/chiffrement.test.mjs`. `TODOMANA_COFFRE=perdu` imite un Windows réinstallé.

## Support technique
- Un échange supprimé par l'administrateur reste lisible sur l'appareil, avec un avis (`removed`), jusqu'à « Supprimer ma copie ». Un appareil qui ne l'avait pas reçu ne montre que l'avis (`bare`).
- La personne écrit, revoit ses messages, lit les réponses et peut écrire à nouveau, avec ou sans compte. Tables locales `feedback` et `feedback_replies`, règles dans `src/coeur/support.ts`, échanges dans `src/coeur/nuage.ts`, serveur dans `cloud/supabase/migrations/20261227000006_support_technique.sql` et la fonction en ligne `support`.
- Chaque message a sa clé secrète, tirée au sort sur l'appareil avant l'envoi. Le serveur n'en garde que l'empreinte. Avec un compte, les autres appareils retrouvent aussi les messages écrits connecté, sans leur clé.
- Seul l'administrateur supprime. Les textes s'effacent aussitôt du serveur ; il y reste une trace sans contenu, montrée comme un avis que la personne peut retirer.
- `prive.support_clean()`, chaque nuit, efface les échanges sans message depuis 12 mois, et les avis jamais retirés.
- Depuis le site : la page « Support technique » de `https://todomana.kasup.nc` appelle la même fonction. La réponse s'y lit, et part aussi par e-mail (`courrier`) si la personne a laissé une adresse.
- Captcha, avec Turnstile de Cloudflare, pour un message et pour une suite, jamais pour lire. L'application envoie `captcha: ''` ; le serveur répond 403 `{ error: 'captcha', site }` s'il a les secrets `TURNSTILE_SITE` et `TURNSTILE_SECRET` (`_shared/captcha.ts`) ; l'application ouvre alors `https://todomana.kasup.nc/verification/?cle=…` dans une fenêtre à part (`src/windows/verification.ts`), lit `#jeton=…` à la fin de l'adresse et renvoie le message. La source de cette page est `cloud/verification/index.html`, le dépôt du site en a une copie. Sans les secrets, rien n'est demandé.
- La fenêtre du captcha reste cachée 8 secondes au plus, et ne s'ouvre que si la personne vient de demander l'envoi. Ne pas changer son « user agent » : Turnstile échoue alors (600010). WebRTC, que cette page peut essayer, ne doit pas ouvrir le port mDNS (5353), sinon le pare-feu de Windows demande un administrateur au premier envoi : voir `disable-features` dans `main.ts`. Le vrai Turnstile refuse les navigateurs pilotés : les essais l'imitent (`tests/app/captcha.test.mjs`, `tests/cloud/captcha.test.mjs`).
- Une version sans captcha (0.4.6 publique, Android) n'envoie pas ce champ et reste acceptée. Un robot peut donc encore s'en passer : la protection est complète avec la ligne `captcha` = `toujours` dans `app_config`, qui refuse ces versions. À poser quand ces versions auront disparu. Android n'a qu'à fournir `verify` dans `CloudHost`.
- Limites : 6 messages et 12 suites par heure et par adresse Internet, 2 000 messages par jour pour tout le monde. Le serveur ne garde qu'une empreinte de l'adresse.

## Compte gratuit (serveur : 20270102000001_gratuit.sql et 20270102000002_avant_publication.sql)
- Une adresse et un mot de passe, puis deux choix, éteints au départ et valables pour tout le compte : `set_online('data', true)`, puis `set_online('files', true)`, qui demande le premier. `cloud_status` rend l'état du compte, `service()` ce qui est ouvert à tous, sans compte ; l'application le demande quand une page s'ouvre, jamais au démarrage.
- Le hook `jeton_de_connexion` met `aud` à `sans_droit` tant que la sauvegarde est éteinte ; `engine.ts` redemande un jeton dès qu'elle est allumée.
- Réglages dans `app_config`, changés depuis l'administration :

  | Ligne | Au départ | Effet |
  | --- | --- | --- |
  | `signup_open`, `data_open`, `files_open` | `false` | Nouveaux comptes, nouvelles activations. Fermer n'arrête rien de ce qui marche déjà |
  | `paused_at` | absente | Toute la sauvegarde en pause, sans rien effacer |
  | `places` | 25 | Nombre de sauvegardes activées au plus |
  | `space`, `file_max`, `text_max` | 5 Mo, 1 Mo, 5 Mo | Place par compte, en octets |
  | `devices_max` | 3 | Appareils par compte |
  | `files_total_max` | 800 Mo | Fichiers de tous les comptes, à garder sous la limite de l'offre de Supabase |
  | `mail_on`, `mail_from` | absentes | Envoi des e-mails |
  | `captcha` | absente | `toujours` refuse les versions qui ne savent pas répondre au captcha |
  | `allow_test` | absente | Essais seulement : compte créé sans captcha ni e-mail |

- Chaque heure, `prive.accounts_hourly` efface ce qui est éteint depuis trente jours, prévient par e-mail les comptes sans connexion depuis deux ans, les supprime trente jours après si la personne n'est pas revenue, et appelle `courrier` si `mail_on` = `true`. Sans e-mail envoyé, aucun compte oublié n'est supprimé.
- E-mails : `compte` (lien de confirmation, code de huit chiffres pour le mot de passe) et `courrier` (compte oublié, réponse du support, double authentification retirée), textes dans `_shared/courrier.ts`, en trois langues. Secret `RESEND_API_KEY`.
- Créer un compte et « mot de passe oublié » passent par la fonction `compte`, avec le captcha Turnstile et des limites (10 par heure et par appareil, 4 par boîte). Éteindre « Allow new users to sign up » dans Supabase, sinon un robot peut s'en passer.
- Supprimer son compte : `account_delete` n'accepte qu'une connexion de moins de dix minutes ; l'application redemande donc le mot de passe, et le code du téléphone. C'est immédiat, et les appareils gardent leurs données.
- Se déconnecter en effaçant (`signOut(true)`) s'arrête si des données n'existent que sur cet appareil ; il faut alors `signOut(true, true)`.
- Session fermée (appareil retiré, mot de passe changé) : `prive.me()` refuse tout aussitôt, par l'erreur `PT401`, même si le jeton vaut encore une heure. L'application demande alors pourquoi (`lost` dans `nuage.ts`).
- Essais : `base`, `vie-du-compte`, `inscription` et `parcours` dans `tests/cloud`.

## Serveur du programme d'administration
- Le programme lui-même n'est pas publié. Ici : `cloud/supabase/migrations/20261227000002_administration.sql` (fonctions `admin_…`) et la fonction en ligne `administration` (consommation de Supabase, visites du site).
- Un seul administrateur, table `administrateur`. À la première ouverture, `admin_code()` prépare un code valable une heure dans la table `activation`, lisible seulement dans le tableau de bord Supabase. `admin_claim` demande ce code et un téléphone relié (TOTP).
- Chaque fonction vérifie le compte, le code du téléphone et que la session est encore ouverte. Téléphone perdu ou compte à changer : effacer la ligne de `administrateur` dans Supabase, puis refaire la première ouverture.
- Consommation officielle de Supabase : secret `JETON_USAGE_SUPABASE`, un jeton limité à « Organization Billing And Invoices », lecture seule, et la ligne `supabase_org` (identifiant de l'organisation) dans `app_config`. Sans eux, le programme montre ce que la base sait compter.
- « Statistiques » (`20261230000001_statistiques.sql`) : des totaux par jour de Nouméa dans `prive.stat_days`, jamais une adresse Internet, un navigateur ni une empreinte. `admin_stats_github` garde les compteurs que le programme lit dans GitHub, `admin_health` montre les tâches de nuit, la place et le dernier signe d'un utilisateur.
- Visites du site (`functions/_shared/site.ts`, demande `site`, et chaque nuit par `menage`) : Cloudflare les compte déjà, sans script ni cookie, et les oublie après trente jours. Secret `CLOUDFLARE_STATISTIQUES` (jeton « Zone, Analytics, Read » limité à kasup.nc) et ligne `cloudflare_zone` dans `app_config`. RIEN n'est lu avant le jour de la ligne `site_since` (AAAA-MM-JJ) : ne la mettre que lorsque la page Confidentialité du site l'annonce. Un jour par demande, sinon Cloudflare répond avec un échantillon faux. La liste des champs est fixe : ni `clientIP`, ni `userAgent`.

## Mettre en place un projet
1. Supabase : appliquer `cloud/supabase/migrations`, puis installer les fonctions `administration`, `compte`, `courrier`, `menage` et `support`, sans vérification automatique du jeton (`verify_jwt: false`, chaque fonction vérifie elle-même qui l'appelle). Ajouter dans `app_config` la ligne `functions_url` (`https://….supabase.co/functions/v1`) : sans elle, le ménage de la nuit ne fait rien.
   Puis choisir la fonction `jeton_de_connexion` : Authentication, Hooks, « Customize Access Token (JWT) Claims ». Sans ce réglage, PowerSync laisse lire un compte protégé avec le mot de passe seul. À faire avant de proposer la double authentification.
   Demander aussi le mot de passe actuel pour en choisir un autre : Authentication, Sign In / Providers, Email, « Require current password when updating » (`require_current_password` dans `config.jsonc`). Sans ce réglage, une session ouverte suffit pour remplacer le mot de passe, donc pour passer outre celui que demande `admin_two_step_off`. Tout programme doit alors envoyer `current_password` avec `updateUser`.
2. PowerSync : relier Supabase, ne cocher que les 8 tables de la publication, déployer `cloud/powersync/sync-config.yaml`. Dans « Client Auth », l'audience `authenticated` doit être acceptée, sinon PowerSync refuse tout le monde (erreur PSYNC_S2105).
3. Compte : dans Authentication, « Confirm email » allumé, « Allow new users to sign up » éteint, mot de passe de 8 signes au moins, code par e-mail de 8 chiffres. Ajouter les trois pages `compte-confirme` du site aux adresses acceptées (« URL Configuration »).
4. E-mails à chaque message du support : secrets `RESEND_API_KEY` et `FEEDBACK_EMAIL` (facultatifs). Pour les e-mails aux personnes : `mail_from` et `mail_on` dans `app_config`, voir plus haut.
5. Captcha : secrets `TURNSTILE_SITE` et `TURNSTILE_SECRET`. Sans eux, aucun compte ne peut être créé, sauf avec `allow_test`.
6. Ouvrir, quand tout est vérifié : `signup_open`, `data_open` et `files_open` à `true`.

## Essayer le cloud sur ce poste
- `ln -s ../node_modules cloud/node_modules`, puis dans `cloud/` : `npx supabase start -x studio,logflare,vector,imgproxy,realtime,supavisor,postgres-meta`. Si public.ecr.aws est bloqué : `SUPABASE_INTERNAL_IMAGE_REGISTRY=docker.io`.
- PowerSync : image `journeyapps/powersync-service` avec `tests/cloud/powersync/service.yaml` et `cloud/powersync/sync-config.yaml`, sur le port 54390. Créer avant le rôle `powersync_role` et la base `powersync_storage`. `supabase db reset` les efface : les recréer, puis relancer l'image.
- Deno (paquet npm `deno`), indiqué par la variable `DENO` ; derrière un proxy, ajouter `DENO_CERT`.
- Resend et Turnstile sont imités : aucun compte réel n'est utilisé, et aucun e-mail ne part.
