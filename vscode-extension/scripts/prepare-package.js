"use strict";

const fs = require("node:fs");
const path = require("node:path");

const extRoot = path.resolve(__dirname, "..");
const repoDist = path.resolve(extRoot, "..", "dist");
const targetEngine = path.join(extRoot, "engine");
const rootLicense = path.resolve(extRoot, "..", "LICENSE");
const targetLicense = path.join(extRoot, "LICENSE");

if (!fs.existsSync(path.join(repoDist, "index.js"))) {
  console.error('Error: ../dist/index.js not found. Run "npm run build" in the LoadScope root first.');
  process.exit(1);
}

// Recreate engine/ directory cleanly
fs.rmSync(targetEngine, { recursive: true, force: true });
fs.mkdirSync(targetEngine, { recursive: true });

// Copy compiled JS chunks (skip .map and .d.ts to keep .vsix small)
for (const entry of fs.readdirSync(repoDist)) {
  if (entry.endsWith(".js")) {
    fs.copyFileSync(path.join(repoDist, entry), path.join(targetEngine, entry));
  }
}

// Mark engine/ as ESM so Node/Electron imports index.js & worker.js properly
fs.writeFileSync(
  path.join(targetEngine, "package.json"),
  JSON.stringify({ type: "module" }, null, 2) + "\n",
  "utf8"
);

// Ensure LICENSE is present inside extension package
if (fs.existsSync(rootLicense)) {
  fs.copyFileSync(rootLicense, targetLicense);
}

console.log(`Prepared standalone engine in ${targetEngine}`);
