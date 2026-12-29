# La Chaumière aux Livres

Une app web qui s'installe sur l'iPhone et répond à une question : « ce livre, je l'ai déjà ? »

## Mise en ligne (GitHub Pages, gratuit)

1. Sur github.com, crée un dépôt **public** nommé par exemple `chaumiere`.
2. « Add file », puis « Upload files » : glisse **tous les fichiers de ce dossier** (pas le dossier lui-même), puis « Commit changes ».
3. « Settings », puis « Pages » : source « Deploy from a branch », branche `main`, dossier `/ (root)`, « Save ».
4. Après une ou deux minutes, l'adresse est `https://TON-PSEUDO.github.io/chaumiere/`.

Le dépôt ne contient que le code. Les livres restent sur le téléphone et ne sont jamais envoyés en ligne.

## Installation sur l'iPhone

1. Ouvre l'adresse dans **Safari**.
2. Bouton Partager, puis « Sur l'écran d'accueil ».
3. **Ouvre l'app depuis son icône avant de scanner le premier livre** : les livres rangés dans Safari n'apparaissent pas dans l'app installée.
4. Accepte l'accès à l'appareil photo.

Ne supprime pas l'icône sans avoir fait une sauvegarde (onglet Carnet) : les livres partiraient avec elle.

## Modifier l'app

- `index.html` : la page et l'illustration. `style.css` : l'apparence. `app.js` : tout le fonctionnement.
- `sw.js` : le mode hors connexion. **Augmente `VERSION` à chaque modification**, sinon le téléphone garde l'ancienne version. La nouvelle apparaît au deuxième lancement.
- L'appareil photo exige une adresse en `https://` (ou `localhost`). Pour essayer sur ton ordinateur : `python -m http.server` dans ce dossier, puis `http://localhost:8000`.

## Sources

Fiches et couvertures : catalogue général de la BnF et Open Library, sans clé ni compte.
Lecture des codes-barres : zxing-wasm (licence MIT). Polices : Almendra et Alegreya Sans (licence OFL).
