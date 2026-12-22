// Cambia la dirección del sitio en todas las páginas: `node scripts/dominio.mjs https://murolaroca.com.ar`
// Correrlo una sola vez, cuando el dominio ya abra el sitio. Después hay que publicar.
//
// Los buscadores usan estas direcciones (canonical, og:, datos de schema.org, robots.txt y sitemap.xml) para saber
// cuál es el sitio verdadero. También deja una redirección desde la dirección vieja, para que no compitan entre sí.

import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const raiz = new URL('..', import.meta.url);
const archivos = ['index.html', 'preguntas.html', 'anterior.html', 'robots.txt', 'sitemap.xml'];
const leer = (archivo) => readFile(new URL(archivo, raiz), 'utf8');
const guardar = (archivo, texto) => writeFile(new URL(archivo, raiz), texto);

let nueva;
try {
  nueva = new URL(process.argv[2]);
  if (nueva.protocol !== 'https:' || nueva.pathname !== '/') throw new Error();
} catch {
  console.error('Falta la dirección nueva. Ejemplo: node scripts/dominio.mjs https://murolaroca.com.ar');
  process.exit(1);
}

const canonica = (await leer('index.html')).match(/<link rel="canonical" href="([^"]+)">/)?.[1];
if (!canonica) throw new Error('index.html no tiene canonical');
const vieja = new URL(canonica);
if (vieja.origin === nueva.origin) {
  console.log(`El sitio ya usa ${nueva.origin}. No hay nada que cambiar.`);
  process.exit(0);
}

for (const archivo of archivos) {
  const texto = await leer(archivo);
  const veces = texto.split(vieja.origin).length - 1;
  await guardar(archivo, texto.replaceAll(vieja.origin, nueva.origin));
  console.log(`${archivo}: ${veces} direcciones`);
}

const vercel = JSON.parse(await leer('vercel.json'));
vercel.redirects.push({
  source: '/:ruta*',
  has: [{ type: 'host', value: vieja.host }],
  destination: `${nueva.origin}/:ruta*`,
  permanent: true,
});
await guardar('vercel.json', `${JSON.stringify(vercel, null, 2)}\n`);
console.log(`vercel.json: ${vieja.host} redirige a ${nueva.host}`);
console.log(`Listo. Revisá los cambios con git diff en ${fileURLToPath(raiz)} y publicá.`);
