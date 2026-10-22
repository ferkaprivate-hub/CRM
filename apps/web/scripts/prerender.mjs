// Writes the public pages as finished HTML, after `vite build` (the app) and
// `vite build --ssr src/prerender.tsx` (the renderer, in dist-ssr/).
//
//   dist/index.html, dist/ru/index.html, …  one file per public page, with its
//                                           text, <head> and structured data
//   dist/app.html                           the empty shell nginx serves for
//                                           every other address (noindex)
//   dist/sitemap.xml
//
// See src/prerender.tsx for why, and apps/web/nginx.conf for how they are served.
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const ssrDir = path.join(root, 'dist-ssr');

const { renderPage, MARKETING_ROUTES, headTags, pageTitle, sitemapXml } = await import(
  pathToFileURL(path.join(ssrDir, 'prerender.js')).href
);

const template = await readFile(path.join(dist, 'index.html'), 'utf8');
const MARKERS = ['<html lang="uz">', '<title>EduWay</title>', '<!--seo-->', '<!--app-->'];
for (const marker of MARKERS) {
  if (!template.includes(marker)) throw new Error(`apps/web/index.html no longer contains ${marker}`);
}

const text = (value) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;');

// Replacements are functions so a `$` in the page is never read as a pattern.
await writeFile(
  path.join(dist, 'app.html'),
  template.replace('<!--seo-->', () => '<meta name="robots" content="noindex" />').replace('<!--app-->', () => ''),
);

for (const route of MARKETING_ROUTES) {
  const html = template
    .replace('<html lang="uz">', () => `<html lang="${route.lang}">`)
    .replace('<title>EduWay</title>', () => `<title>${text(pageTitle(route.page, route.lang))}</title>`)
    .replace('<!--seo-->', () => headTags(route))
    .replace('<!--app-->', () => renderPage(route));
  const file =
    route.path === '/' ? path.join(dist, 'index.html') : path.join(dist, ...route.path.split('/').filter(Boolean), 'index.html');
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, html);
  console.log(`prerendered ${route.path} (${route.lang}, ${(html.length / 1024).toFixed(1)} kB)`);
}

await writeFile(path.join(dist, 'sitemap.xml'), sitemapXml());
await rm(ssrDir, { recursive: true, force: true });
