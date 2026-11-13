# EduSwatt AI

Assistant pédagogique multidomaine : résolution de problèmes (texte, captures d’écran, fichiers), historique, services, groupes WhatsApp officiels gérés par l’administrateur, mode sombre.
Application web empaquetée en Android avec **Capacitor** ; un petit **serveur** protège la clé IA et gère les comptes.

```
eduswatt-ai/
├── www/                      Application (HTML/CSS/JS) — servie telle quelle dans l’APK
│   ├── index.html
│   ├── config.js             Adresse du serveur (écrasée par le workflow via API_URL)
│   ├── css/app.css
│   └── js/ app.js            Logique de l’application
│        └ platform.js        Connexion au serveur : comptes, IA, groupes WhatsApp
├── server/                   Back-end Node (auth, administrateur, WhatsApp, proxy IA)
├── scripts/                  Config, version et signature Android
├── resources/                icon.png / splash.png (générateur d’icônes Capacitor)
├── capacitor.config.json     appId com.eduswatt.ai
└── .github/workflows/        android-debug.yml · android-release.yml
```

## Pourquoi un serveur ?
Une clé d’API ne doit jamais être dans une application installée sur des téléphones. De même, le statut d’administrateur doit être décidé côté serveur.
- **Connexion unique** : tout le monde utilise le même écran (e-mail + mot de passe). Il n’y a pas de bouton administrateur.
- **Administrateur principal** : défini par `ADMIN_EMAIL` / `ADMIN_PASSWORD` sur le serveur, identifiant permanent `EDU-ADMIN-0001`. Le rôle est relu dans la base à chaque requête ; l’inscription ne peut jamais créer un administrateur et l’e-mail administrateur est réservé.
- **Groupes WhatsApp** : liens stockés côté serveur, modifiables uniquement par l’administrateur ; les utilisateurs ne voient que les groupes actifs.

## 1. Déployer le serveur (HTTPS obligatoire)
Hébergeurs possibles : Render, Railway, Fly.io (un `Dockerfile` est fourni dans `server/`).
Variables à définir (voir `server/.env.example`) : `JWT_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ANTHROPIC_API_KEY`, `CORS_ORIGINS`, `DATA_DIR`.
Montez un **volume persistant** sur `DATA_DIR`, sinon comptes et groupes sont perdus à chaque redéploiement.
Test local : `cd server && npm install && cp .env.example .env && npm run dev`.

## 2. Dépôt GitHub privé
```bash
git init && git add . && git commit -m "EduSwatt AI"
git branch -M main
git remote add origin git@github.com:VOTRE_COMPTE/eduswatt-ai.git
git push -u origin main
```

## 3. Variables et secrets GitHub
*Settings → Secrets and variables → Actions*
- **Variable** `API_URL` : `https://votre-serveur.exemple.com`
- **Secrets** (signature, pour l’AAB/APK de production) :

| Secret | Contenu |
|---|---|
| `ANDROID_KEYSTORE_BASE64` | clé de signature encodée en base64 |
| `ANDROID_KEYSTORE_PASSWORD` | mot de passe du keystore |
| `ANDROID_KEY_ALIAS` | alias de la clé |
| `ANDROID_KEY_PASSWORD` | mot de passe de la clé |

Créer la clé (une seule fois, **sauvegardez-la** : sans elle vous ne pourrez plus mettre à jour l’application sur le Play Store) :
```bash
keytool -genkeypair -v -keystore eduswatt-release.jks -alias eduswatt -keyalg RSA -keysize 2048 -validity 10000
base64 -w0 eduswatt-release.jks      # macOS : base64 -i eduswatt-release.jks
```

## 4. Générer les applications
- **APK debug** (tests) : onglet *Actions → Android — APK debug → Run workflow* (se lance aussi à chaque push sur `main`). Récupérez l’APK dans *Artifacts*.
- **APK + AAB signés** : *Actions → Android — APK + AAB signés → Run workflow*, ou poussez un tag :
  ```bash
  git tag v1.0.0 && git push origin v1.0.0
  ```
  Le fichier `.aab` est à envoyer sur Google Play Console ; l’APK sert à une installation directe. Les fichiers sont aussi attachés à une *Release* GitHub lors d’un tag.

Le dossier `android/` n’est pas versionné : il est généré par `npx cap add android` à chaque build (versionCode = numéro d’exécution).

## Développement local
```bash
npm install
node scripts/write-config.js          # avec API_URL=https://... défini
npm run serve                         # aperçu navigateur sur http://localhost:5173
npx cap add android && npx cap sync android && npx cap open android
```

## Limites connues
- Compilation Android non testée dans cet environnement (pas d’accès réseau) : au premier lancement, consultez les journaux du workflow. Les versions Capacitor 7 / Java 21 sont épinglées.
- Pas de `package-lock.json` : lancez `npm install` une fois et validez-le dans Git pour des builds reproductibles.
- Stockage serveur en fichier JSON : suffisant pour démarrer (une instance) ; passez à PostgreSQL pour la montée en charge.
- Polices Google chargées en ligne (repli système hors connexion). Réponses IA non diffusées en continu.
- Les services, historique et réglages restent locaux à l’appareil.
