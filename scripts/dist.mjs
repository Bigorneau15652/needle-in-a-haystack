import { copyFileSync, mkdirSync } from "fs";

// Copie les trois fichiers a installer dans Obsidian vers le dossier dist/
mkdirSync(`dist`, { recursive: true });
for (const f of [`main.js`, `manifest.json`, `styles.css`]) copyFileSync(f, `dist/` + f);
console.log(`Fichiers copies dans dist/`);
