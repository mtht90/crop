// PC版を作る。先に npm run build:site で dist-site/ を作っておく。 node build.mjs win32|linux
import { packager } from '@electron/packager';
import { cpSync, rmSync, readFileSync, writeFileSync, readdirSync } from 'node:fs';
const os = process.argv[2] ?? 'win32', here = new URL('.', import.meta.url).pathname;
const { version } = JSON.parse(readFileSync(here + '../package.json')), own = JSON.parse(readFileSync(here + 'package.json'));
if (own.version !== version) { own.version = version; writeFileSync(here + 'package.json', JSON.stringify(own, null, 2) + '\n'); }
rmSync(here + 'game', { recursive: true, force: true }); cpSync(here + '../dist-site', here + 'game', { recursive: true });
const [out] = await packager({ dir: here, out: here + 'out', overwrite: true, platform: os, arch: 'x64', name: 'Crop Til You Drop', executableName: 'CropTilYouDrop', appVersion: version, icon: here + 'icon.ico', prune: true, asar: true, ignore: [/^\/out/, /^\/build\.mjs$/, /^\/package-lock\.json$/, /^\/icon\.ico$/], win32metadata: { CompanyName: '', FileDescription: "Crop 'Til You Drop", ProductName: "Crop 'Til You Drop" } });
for (const f of readdirSync(out + '/locales')) if (!/^(ja|en-US)\.pak$/.test(f)) rmSync(`${out}/locales/${f}`);
console.log(out);
