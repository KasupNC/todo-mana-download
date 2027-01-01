# Todo Mana pour Android

L'écran est écrit en React (`src/mobile`), affiché dans la « WebView » d'Android par Capacitor. Tout ce qui doit marcher sans cet écran est en Kotlin : base de données, rappels, widgets, fichiers. Les règles viennent de `src/coeur`, commun à Windows.

## Qui fait quoi
- `src/mobile/natif.ts` décrit ce que l'écran demande au téléphone ; `NatifPlugin.kt` y répond. Un seul module, pas d'autre extension de Capacitor, ni sa ligne de commande.
- `src/mobile/pont.ts` tient le rôle de `src/windows/main.ts` : enregistrer, sauvegarder, restaurer, joindre des fichiers.
- `src/mobile/nuage.ts` donne au compte (`src/coeur/nuage.ts`) ce qu'il lui faut : coffre du téléphone, fichiers, copie du cloud. Les fonctions en ligne de Supabase n'acceptent pas les demandes d'une page : `Appel.kt` les fait.
- `Donnees.kt` : la base SQLite, avec les tables de `src/coeur/schema.ts` (lues dans `schema.json`) et la file d'envoi. `Regles.kt` reprend en Kotlin les règles dont les widgets et les rappels ont besoin.
- `Rappels.kt`, `Suites.kt` : alarmes à la minute, « Répéter », « Arrêter », redémarrage du téléphone. `Widgets.kt` : un pense-bête, et « Ma journée ». `Fichiers.kt` : choisir, garder, ouvrir, enregistrer. `Coffre.kt` : la session, chiffrée par une clé que le téléphone ne donne pas.

- `MiseAJour.kt` (version publique seulement) : télécharge Todo-Mana.apk depuis GitHub, contrôle son empreinte, son nom et son numéro, puis demande à Android de l'installer. `src/coeur/majandroid.ts` lit la liste des versions publiées.
- `Verification.kt` : le captcha du « Support technique », dans une page à part, cachée tant que personne n'a rien à cocher.
- `Langue.kt` : les rappels et les widgets dans la langue choisie. Pour l'écran, les textes propres au téléphone sont dans `src/langues/mobile-en.json` et `mobile-es.json` ; ceux qu'il partage avec Windows restent dans `en.json` et `es.json`. `node scripts/langues.mjs --mobile --liste` dit ce qui manque.

## Deux façons de changer les données
L'écran et les widgets écrivent dans la même base. `Donnees.rev` compte chaque changement. L'écran compte ceux qu'il a faits ou dont il a été prévenu : au retour, si les deux nombres diffèrent, il relit tout.
La file d'envoi aussi est donnée avec ce nombre : une tâche ajoutée par un widget ne doit jamais passer pour une tâche supprimée.

## Règles écrites deux fois
Toute règle changée dans `src/coeur` et reprise dans `Regles.kt` doit l'être aux deux endroits. `tests/coeur/android.test.ts` écrit des exemples et leur résultat dans `app/src/test/resources/regles.json` ; `RegleTest` les rejoue en Kotlin. Après un changement voulu : `npx vitest run --root . tests/coeur/android.test.ts -u`, puis les essais Kotlin.

## Fabriquer
Il faut Java 21, et le SDK d'Android indiqué par `ANDROID_HOME`.
- `node scripts/android.mjs` prépare l'écran dans `dist-android`. Avec `--public` : sans l'adresse du serveur d'essai. Gradle refuse de mélanger les deux.
- `node scripts/android.mjs --apk` fabrique aussi le fichier `.apk`, dans `android/app/build/outputs/apk`.
- Signature : la variable `TODO_MANA_SIGNATURE` donne le chemin d'un fichier `signature.properties` (`storeFile`, `storePassword`, `keyAlias`, `keyPassword`), rangé hors du dépôt. Une application déjà installée n'accepte une mise à jour que signée par la même clé : **la perdre oblige tout le monde à désinstaller**.
- Sans cette variable, `--apk` fabrique une version « Debug », signée par la clé d'essai du poste : bonne pour essayer sur son téléphone, pas pour la donner.
- Version d'essai : `com.todomana.app.essai`, « Todo Mana Essai ». Version publique : `com.todomana.app`. Les deux peuvent être installées ensemble et ne partagent rien.
- `node scripts/images-tutoriel-android.mjs [en|es]` refait les images du tutoriel (`src/mobile/images`), une langue à la fois, quand un de ces écrans change.
- Numéro : le premier titre de `NOTES-ANDROID.md`, à part de celui de Windows.
- `fabrication.txt` : combientième fichier de ce numéro, et son jour. À augmenter à chaque fichier donné à essayer. On le lit dans « Paramètres », « Mises à jour », et Android refuse de remettre un fichier plus ancien par-dessus.

## Publier
Même dépôt que Windows, `todo-mana-download`, avec deux différences à ne jamais oublier :
- La « Release » s'appelle `android-v0.5` et contient un seul fichier, `Todo-Mana.apk`. Ce nom ne change jamais : l'application et le site le cherchent.
- Elle est publiée comme « pre-release », **jamais « latest »** : Windows et le site prennent leur installateur dans la dernière version ordinaire.
Le texte de la « Release » a trois parties, `**Français** :`, `**English**:`, `**Español**:`, chacune suivie de ses tirets : l'application montre celle de la personne avant d'installer.
Signature publique : une autre clé que celle des essais, gardée hors du dépôt.

## Essayer
- `cd android && ./gradlew :app:testEssaiDebugUnitTest` : la partie Kotlin, sans téléphone (Robolectric).
- `npm run test:mobile` : l'écran dans Chromium, avec un faux téléphone (`tests/mobile/outils.mjs`).
- « finger », dans ces outils, joue un vrai doigt : posé, tenu, déplacé.
- `tests/cloud/telephone.test.mjs` : deux téléphones, puis un téléphone et un PC, avec Supabase et PowerSync sur ce poste. Voir « Essayer le cloud sur ce poste » dans `LISEZMOI.md`.
- À vérifier sur un vrai téléphone : l'aspect des widgets selon l'écran d'accueil, l'heure exacte des rappels selon la marque (économie de batterie), le clavier et les gestes.

## Limites voulues par Android
- L'échange avec le cloud n'a lieu que quand l'application est ouverte. Un widget garde ses changements jusque-là.
- Poser un widget demande l'accord de la personne. « Retirer » l'enlève de l'écran d'accueil en quittant Todo Mana ; un lanceur qui n'écoute pas Android peut garder le cadre, qui explique alors comment l'enlever.
