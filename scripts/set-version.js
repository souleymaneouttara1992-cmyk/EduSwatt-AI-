// Applique versionCode / versionName dans android/app/build.gradle.
const fs = require("fs");
const f = "android/app/build.gradle";
let s = fs.readFileSync(f, "utf8");
const code = process.env.VERSION_CODE || "1", name = process.env.VERSION_NAME || "1.0.0";
s = s.replace(/versionCode\s+\d+/, `versionCode ${code}`).replace(/versionName\s+"[^"]*"/, `versionName "${name}"`);
fs.writeFileSync(f, s);
console.log("Version Android :", name, "(" + code + ")");
