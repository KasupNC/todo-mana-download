# Todo Mana, code source

[English below](#english)

Tâches, notes et pense-bêtes pour Windows et Android, gratuits. Tout marche sans compte et sans Internet ; la sauvegarde en ligne est un choix de chacun. Pour installer l'application : [todomana.kasup.nc](https://todomana.kasup.nc).

- **Licence** : GNU AGPL, version 3 ou suivante (fichier `LICENSE`). Vous pouvez lire ce code, le modifier et le partager. Si vous donnez votre version, ou si vous en faites un service en ligne, donnez aussi son code, sous la même licence.
- **Nom et logo** : la licence du code ne les couvre pas. Donnez un autre nom et un autre logo à votre version.
- **Mode d'emploi** : `LISEZMOI.md` explique l'organisation du code et ses règles, `android/LISEZMOI.md` la partie Android.

## Fabriquer
Il faut Node.js 22.18 ou plus récent. Pour Android : aussi Java 21 et le SDK d'Android, dont le dossier est donné par `ANDROID_HOME`.

| Commande | Résultat |
| --- | --- |
| `npm ci`, puis `npx install-electron` | installe les bibliothèques et Electron |
| `npm run types`, `npm test` | contrôle les types et les règles |
| `npm start` | ouvre l'application, en version d'essai, avec ses propres données |
| `npm run installateur` | l'installateur Windows, dans `sortie` (sous Linux, avec Wine) |
| `node scripts/android.mjs --apk` | l'application Android d'essai, dans `android/app/build/outputs/apk` |
| `npx playwright-core install chromium`, puis `npm run test:mobile` | les essais des écrans du téléphone |

Une version d'essai fabriquée ici n'a ni compte ni sauvegarde en ligne : `scripts/essai.mjs` dit comment la relier à votre propre serveur, et `LISEZMOI.md` comment l'installer.

## Distribuer votre propre version
À changer avant de donner une version à d'autres personnes, pour qu'elle ne se mélange pas avec la nôtre :
- le nom, les numéros d'application et le logo : `src/coeur/identite.ts`, `electron-builder.yml`, `installateur/installateur.nsh`, `android/app/build.gradle.kts` et `images` ;
- les adresses du serveur et du captcha : `src/coeur/cloud.ts`. Le nôtre est réservé à Todo Mana. Sa clé `sb_publishable_…` est publique par nature ; elle n'ouvre aucune donnée ;
- le dépôt des mises à jour : `electron-builder.yml`, `src/coeur/majandroid.ts` et `MiseAJour.kt` ;
- l'adresse du support et de la page des dons.

Les bibliothèques utilisées gardent chacune leur licence. La fabrication les réunit dans `LICENCES.txt`, à côté du programme.

## English
Tasks, notes and sticky notes for Windows and Android, free of charge. Everything works without an account and offline; online backup is optional. To install the app, go to [todomana.kasup.nc/en](https://todomana.kasup.nc/en).

- **Licence**: GNU AGPL, version 3 or later (`LICENSE`). You may read, change and share this code. If you distribute your version, or run it as an online service, you must also share its source code under the same licence.
- **Name and logo**: not covered by the code licence. Give your version its own name and logo.
- **Documentation**: comments and guides are written in French. `LISEZMOI.md` explains how the code is organised, `android/LISEZMOI.md` covers Android. You can write to us in English.

**Build**: Node.js 22.18 or later, then `npm ci`, `npx install-electron`, `npm run types`, `npm test` and `npm start`. `npm run installateur` builds the Windows installer (Wine is needed on Linux). For Android, you also need Java 21 and the Android SDK (`ANDROID_HOME`), then `node scripts/android.mjs --apk`. Trial builds made from this code have no account and no online backup; `scripts/essai.mjs` shows how to connect them to your own server.

**Before distributing your own version**, change the name, application identifiers and logo, the server and captcha addresses (`src/coeur/cloud.ts`), the update repository (`electron-builder.yml`, `src/coeur/majandroid.ts`, `MiseAJour.kt`) and the support and donation addresses. Our server is for Todo Mana only.

Third-party libraries keep their own licences. The build lists them in `LICENCES.txt`, next to the program.
