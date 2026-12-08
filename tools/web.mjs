// Prepara la carpeta que se publica en GitHub Pages: solo los archivos de la app (sin pruebas, herramientas ni notas).
// Uso: node tools/web.mjs _site      (lo usa .github/workflows/publicar.yml; también sirve para probar en local)
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

// Lo que se publica. Si la app necesita otro archivo o carpeta, añadirlo aquí (la prueba de despliegue lo comprueba).
export const ARCHIVOS_WEB = ['index.html', 'manifest.webmanifest', 'sw.js', 'version.json', 'css', 'js', 'icons'];

export function prepararWeb(destino, raiz = resolve(dirname(fileURLToPath(import.meta.url)), '..')) {
  rmSync(destino, { recursive: true, force: true });
  mkdirSync(destino, { recursive: true });
  for (const a of ARCHIVOS_WEB) cpSync(join(raiz, a), join(destino, a), { recursive: true });
  writeFileSync(join(destino, '.nojekyll'), ''); // que GitHub Pages sirva los archivos tal cual
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const destino = process.argv[2];
  if (!destino) { console.error('Uso: node tools/web.mjs <carpeta>'); process.exit(1); }
  prepararWeb(resolve(destino));
  console.log(`Web preparada en ${resolve(destino)}`);
}
