// The Android app is the same code as the website: copy it into the app.
import { cpSync, rmSync, mkdirSync } from 'node:fs';
rmSync('www', { recursive: true, force: true }); mkdirSync('www');
for (const f of ['index.html', 'manifest.webmanifest', 'css', 'js', 'icons']) cpSync(`../${f}`, `www/${f}`, { recursive: true });
