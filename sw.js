'use strict';
// The page and its files from the network if they all arrive within 3 s, else the page and files kept from last time
// (offline too). A new page is used and kept only once all its files are in hand, so it can't come up without them.
// The deploy addresses the CSS and JS by commit (?v=…): a page asks only for its own files.
const WAIT = 3000;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (e) => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  if (req.mode === 'navigate') e.respondWith(page(e, url.origin + url.pathname));   // …/scales/?2 is …/scales/
  else e.respondWith(file(url.origin + url.pathname + url.search));
});

const get = (key) => fetch(key, { cache: 'no-cache' }).then((res) => { if (!res.ok) throw new Error(`${key}: ${res.status}`); return res; });

// the files a page names, and those its CSS names (the fonts: once left out, the cleanup took them each time)
const named = (text, base, re) => [...text.matchAll(re)].map((m) => new URL(m[1], base).href);
const PAGE_FILES = /(?:src|href)="([^":#]+\.(?:js|css|woff2)(?:\?[^"#]*)?)"/g, CSS_FILES = /url\(\s*["']?([^"')#:]+)["']?\s*\)/g;
// every file the kept page needs, from the cache: what it names and what its CSS names
async function keptFiles(cache, key, copy) {
  const urls = named(await copy.text(), key, PAGE_FILES);
  for (const u of urls.filter((x) => /\.css(\?|$)/.test(x))) { const r = await cache.match(u); if (r) urls.push(...named(await r.text(), u, CSS_FILES)); }
  return urls;
}

async function page(e, key) {
  const cache = await caches.open('scales');
  const kept = await cache.match(key), keptCopy = kept && kept.clone();   // copied before it goes out: its body is read once
  let servedKept = false;   // the kept page went out (the network was slow): its files stay until the next load
  // the page, then every CSS and JS file it names; kept all together (files first, then the page, then older copies go)
  const fresh = (async () => {
    const res = await get(key), html = await res.clone().text();
    const urls = named(html, key, PAGE_FILES);
    const files = await Promise.all(urls.map(async (u) => [u, await get(u)]));
    for (const [u, r] of files.filter(([u]) => /\.css(\?|$)/.test(u))) {
      const more = named(await r.clone().text(), u, CSS_FILES).filter((x) => !urls.includes(x));
      urls.push(...more);
      files.push(...(await Promise.all(more.map(async (x) => [x, await get(x)]))));
    }
    const all = [...files, [key, res]];
    for (const [k, r] of all) await cache.put(k, r.clone());
    // older copies, and files this page no longer names, in its own folder only (scales_beta keeps its own); not those
    // of a kept page just served, which may still be asking for them (it read old files that were already gone)
    const keys = new Set(all.map(([k]) => k)), dir = key.replace(/[^/]*$/, '');
    if (servedKept) for (const u of await keptFiles(cache, key, keptCopy)) keys.add(u);
    for (const r of await cache.keys()) if (!keys.has(r.url) && r.url.startsWith(dir)) await cache.delete(r);
    return res;
  })();
  e.waitUntil(fresh.catch(() => {}));   // a late answer is still kept, for the next load
  if (!kept) return fresh.catch(() => fetch(key));
  const late = () => { servedKept = true; return kept; };
  return Promise.race([fresh.catch(late), new Promise((ok) => setTimeout(() => ok(late()), WAIT))]);
}

// a file of the page: the copy kept with it (fetched just before), else the network
async function file(key) {
  const cache = await caches.open('scales');
  const kept = await cache.match(key);
  if (kept) return kept;
  const res = await fetch(key);
  if (res.ok) await cache.put(key, res.clone());
  return res;
}
