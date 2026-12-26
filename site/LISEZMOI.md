# Site de Todo Mana

Le site public, à l'adresse https://todomana.kasup.nc. Cloudflare publie ce dossier à chaque envoi sur `main` (projet `todo-mana-site`, dossier racine `site`, commande `npx wrangler deploy`).

- `construire.py` : tous les textes et la mise en page. Après un changement : `python3 construire.py`, puis envoyer aussi `public/`.
- `public/` : les fichiers mis en ligne, tels quels. Aucun script, aucun cookie, aucune adresse extérieure.
- `worker.js` : `/telecharger` mène au dernier installateur publié sur GitHub. Rien à changer à une nouvelle version, sauf la taille (`TAILLE`) dans `construire.py`.
- La page Confidentialité doit dire la même chose que `CONFIDENTIALITE.md`, à la racine du dépôt.
