// Packs everything into one page that works offline: dist/index.html
// It also writes a compressed copy for the ESP32: firmware/robonexus_telemetry/data/index.html.gz
import { build } from 'esbuild';
import { readFileSync as read, writeFileSync as write, mkdirSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
const f = p => new URL('../' + p, import.meta.url), text = p => read(f(p), 'utf8'), tag = s => s.replace(/<\//g, '<\\/');
const js = (await build({ entryPoints: [f('src/main.js').pathname], bundle: true, minify: true, format: 'iife', target: 'es2022', write: false })).outputFiles[0].text;
const fonts = [400, 500, 600].map(w => `@font-face{font-family:"Barlow SC";font-weight:${w};src:url(data:font/woff2;base64,${read(f(`fonts/barlow-semi-condensed-latin-${w}-normal.woff2`)).toString('base64')}) format("woff2")}`).join('');
const parts = { '/*FONTS*/': fonts, '/*CSS*/': text('src/style.css'), '/*MODEL*/': tag(text('src/model.json')), '/*SHEETS*/': tag(text('src/schematics.json')), '/*FIGHTS*/': tag(text('src/fights.json')), '/*APP*/': tag(js) };
let page = text('src/index.html'); for (const k in parts) page = page.replace(k, () => parts[k]);
mkdirSync(f('dist/'), { recursive: true }); mkdirSync(f('firmware/robonexus_telemetry/data/'), { recursive: true });
const zipped = gzipSync(page, { level: 9 }); write(f('dist/index.html'), page); write(f('firmware/robonexus_telemetry/data/index.html.gz'), zipped);
console.log(`dist/index.html ${(page.length / 1e6).toFixed(2)} MB, for the ESP32 ${(zipped.length / 1e6).toFixed(2)} MB`);
