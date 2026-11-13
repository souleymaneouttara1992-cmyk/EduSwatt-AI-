// Ajoute la configuration de signature (clé lue dans l’environnement) à android/app/build.gradle.
const fs = require("fs");
const f = "android/app/build.gradle";
let s = fs.readFileSync(f, "utf8");
if (!s.includes("signingConfigs {")) {
  s = s.replace(/android\s*\{/, m => m + `
    signingConfigs {
        release {
            storeFile file(System.getenv("KEYSTORE_PATH"))
            storePassword System.getenv("KEYSTORE_PASSWORD")
            keyAlias System.getenv("KEY_ALIAS")
            keyPassword System.getenv("KEY_PASSWORD")
        }
    }`);
}
if (!s.includes("signingConfig signingConfigs.release")) {
  s = s.replace(/(buildTypes\s*\{\s*release\s*\{)/, "$1\n            signingConfig signingConfigs.release");
}
if (!s.includes("signingConfig signingConfigs.release")) { console.error("Échec : bloc release introuvable dans build.gradle"); process.exit(1); }
fs.writeFileSync(f, s);
console.log("Signature release configurée.");
