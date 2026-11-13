// Écrit www/config.js avec l’adresse HTTPS de votre serveur (variable d’environnement API_URL).
const fs = require("fs");
const url = (process.env.API_URL || "").trim().replace(/\/$/, "");
if (url && !/^https:\/\//.test(url)) { console.error("API_URL doit commencer par https://"); process.exit(1); }
fs.writeFileSync("www/config.js", `window.EDUSWATT_API=${JSON.stringify(url)};\n`);
console.log("config.js écrit :", url || "(vide : moteur IA indisponible)");
