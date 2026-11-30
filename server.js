/*
 * Boda de Paula y Enrique — servidor (Node 18+, sin dependencias)
 * Sirve la web, guarda confirmaciones, fotos y canciones, y va metiendo las canciones en una lista de YouTube.
 *
 *   PORT=8081 ADMIN_PASSWORD='…' PUBLIC_URL=https://boda3.are-server.com node server.js
 */
"use strict";
const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const zlib = require("zlib");

const env = process.env;
const PORT = Number(env.PORT || 8081);
const HOST = env.HOST || "0.0.0.0";
const PUB = path.join(__dirname, "public");
const ADMIN_DIR = path.join(__dirname, "admin");
const DATA = env.DATA_DIR || path.join(__dirname, "data");
const FOTOS = path.join(DATA, "fotos");
const ADMIN_USER = env.ADMIN_USER || "novios";
const ADMIN_PASSWORD = env.ADMIN_PASSWORD || "";
const PUBLIC_URL = (env.PUBLIC_URL || "").replace(/\/+$/, "");
const YT = { // cliente OAuth de Google (tipo «Aplicación web»); las direcciones se pueden cambiar para las pruebas
  id: env.YOUTUBE_CLIENT_ID || "",
  secret: env.YOUTUBE_CLIENT_SECRET || "",
  api: env.YOUTUBE_API || "https://www.googleapis.com/youtube/v3",
  auth: env.GOOGLE_AUTH_URL || "https://accounts.google.com/o/oauth2/v2/auth",
  token: env.GOOGLE_TOKEN_URL || "https://oauth2.googleapis.com/token",
  oembed: env.YOUTUBE_OEMBED || "https://www.youtube.com/oembed",
};
const DEEZER = env.DEEZER_API || "https://api.deezer.com";
const ITUNES = env.ITUNES_API || "https://itunes.apple.com";

for (const d of ["pareja", "invitados"]) fs.mkdirSync(path.join(FOTOS, d), { recursive: true });
if (!ADMIN_PASSWORD) console.warn("Aviso: falta ADMIN_PASSWORD, el panel /admin queda cerrado.");

/* ───────── almacenamiento: un .jsonl por tipo y los ajustes en .json ───────── */
const FILES = { rsvp: "confirmaciones.jsonl", preboda: "preboda.jsonl", canciones: "canciones.jsonl", fotos: "fotos.jsonl" };
const file = (n) => path.join(DATA, n);
function readJsonl(n) {
  try {
    return fs.readFileSync(file(n), "utf8").split("\n").filter(Boolean)
      .map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
  } catch { return []; }
}
const db = Object.fromEntries(Object.entries(FILES).map(([k, n]) => [k, readJsonl(n)]));
function add(kind, rec) { db[kind].push(rec); fs.appendFileSync(file(FILES[kind]), JSON.stringify(rec) + "\n"); return rec; }
function rewrite(kind) {
  const tmp = file(FILES[kind] + ".tmp");
  fs.writeFileSync(tmp, db[kind].map((r) => JSON.stringify(r) + "\n").join(""));
  fs.renameSync(tmp, file(FILES[kind]));
}
function readJson(n, def) { try { return JSON.parse(fs.readFileSync(file(n), "utf8")); } catch { return def; } }
function writeJson(n, obj) { const tmp = file(n + ".tmp"); fs.writeFileSync(tmp, JSON.stringify(obj, null, 2)); fs.renameSync(tmp, file(n)); }

const DEFAULTS = {
  iban: "", titular: "", subidaFotos: true, moderarFotos: false,
  textos: {
    dressCode: "Elegante / de cóctel.",
    ninos: "Información pendiente de concretar.",
    autobus: "Detalles pendientes de confirmar.",
    regalo: "Vuestra presencia es lo más importante. Más abajo tenéis la información del regalo.",
    prebodaHora: "21:00 h",
    prebodaLugar: "Bar céntrico",
    prebodaZona: "Sevilla",
    prebodaNota: "El punto de encuentro y los detalles definitivos se concretarán en esta sección.",
    prebodaMapa: "",
  },
};
const saved = readJson("ajustes.json", {});
const ajustes = { ...DEFAULTS, ...saved, textos: { ...DEFAULTS.textos, ...(saved.textos || {}) } };
if (env.PREBODA_CLAVE) ajustes.clavePreboda = env.PREBODA_CLAVE;
if (!ajustes.clavePreboda) ajustes.clavePreboda = crypto.randomBytes(6).toString("base64url");
const saveAj = () => writeJson("ajustes.json", ajustes);
saveAj();
let yt = readJson("youtube.json", {}); // refresh, access, expires, canal, playlist, playlistName, cuotaHasta, error

/* ───────── utilidades ───────── */
const MIME = {
  ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg", ".webp": "image/webp", ".woff2": "font/woff2", ".mp3": "audio/mpeg", ".m4a": "audio/mp4",
  ".mp4": "video/mp4", ".webm": "video/webm", ".txt": "text/plain; charset=utf-8", ".ics": "text/calendar; charset=utf-8", ".ico": "image/x-icon",
};
const CSP = "default-src 'self'; img-src 'self' data: blob: https://*.dzcdn.net https://*.mzstatic.com https://i.ytimg.com; " +
  "media-src 'self' https://*.dzcdn.net https://*.apple.com https://*.mzstatic.com; " +
  "style-src 'self' 'unsafe-inline'; font-src 'self'; connect-src 'self'; " +
  "object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'";
const headers = (extra) => ({ "X-Content-Type-Options": "nosniff", "Referrer-Policy": "strict-origin-when-cross-origin", "Content-Security-Policy": CSP, ...extra });
function json(res, code, obj) {
  res.writeHead(code, headers({ "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }));
  res.end(JSON.stringify(obj));
}
function page(res, code, msg) {
  res.writeHead(code, headers({ "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" }));
  res.end(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Boda</title>` +
    `<body style="font:18px Georgia,serif;max-width:32rem;margin:15vh auto;padding:0 1.5rem;color:#3B2B2D;background:#F8F3EC">` +
    `<p>${msg}</p><p><a href="/admin" style="color:#762B38">Volver al panel</a></p>`);
}
const redirect = (res, to) => { res.writeHead(302, { Location: to }); res.end(); };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const txt = (v, max = 200) => String(v ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
const newId = () => Date.now().toString(36) + crypto.randomBytes(4).toString("hex");
const sha = (s) => crypto.createHash("sha256").update(String(s)).digest();
const same = (a, b) => crypto.timingSafeEqual(sha(a), sha(b));
const ip = (req) => req.headers["cf-connecting-ip"] || String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || req.socket.remoteAddress || "";
const err = (code, message) => Object.assign(new Error(message), { code, expose: true });
function baseUrl(req) {
  if (PUBLIC_URL) return PUBLIC_URL;
  const proto = req.headers["x-forwarded-proto"] || (req.headers["cf-visitor"] ? "https" : "http");
  return `${proto}://${req.headers.host}`;
}

const hits = new Map();
function limited(req, key, max, ms) {
  const k = key + "|" + ip(req), now = Date.now();
  const list = (hits.get(k) || []).filter((t) => now - t < ms);
  list.push(now); hits.set(k, list);
  return list.length > max;
}
setInterval(() => { const now = Date.now(); for (const [k, l] of hits) if (now - l[l.length - 1] > 3600e3) hits.delete(k); }, 600e3).unref();

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    if (Number(req.headers["content-length"] || 0) > limit) { req.resume(); return reject(err(413, "El envío es demasiado grande.")); }
    const chunks = []; let size = 0, over = false;
    req.on("data", (c) => {
      if (over) return;
      size += c.length;
      if (size > limit) { over = true; chunks.length = 0; reject(err(413, "El envío es demasiado grande.")); } else chunks.push(c);
    });
    req.on("end", () => { if (!over) resolve(Buffer.concat(chunks)); });
    req.on("error", reject);
  });
}
async function jsonBody(req, limit = 20000) {
  const b = await readBody(req, limit);
  try { return JSON.parse(b.toString("utf8") || "{}"); } catch { throw err(400, "No hemos entendido el envío. Recarga la página y prueba otra vez."); }
}

function safePath(base, rel) {
  let p;
  try { p = decodeURIComponent(rel); } catch { return null; }
  const fp = path.join(base, path.normalize("/" + p));
  return fp.startsWith(base + path.sep) ? fp : null;
}
function serveFile(req, res, fp, cache = "no-cache") {
  fs.stat(fp, (e, st) => {
    if (e || !st.isFile()) return json(res, 404, { error: "No encontrado" });
    const etag = `W/"${st.size.toString(16)}-${Math.floor(st.mtimeMs).toString(16)}"`;
    const h = headers({ "Content-Type": MIME[path.extname(fp).toLowerCase()] || "application/octet-stream", ETag: etag,
      "Last-Modified": st.mtime.toUTCString(), "Cache-Control": cache, "Accept-Ranges": "bytes" });
    if (req.headers["if-none-match"] === etag) { res.writeHead(304, h); return res.end(); }
    const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || ""); // iOS necesita rangos para audio y vídeo
    if (m && (m[1] || m[2])) {
      const start = m[1] ? +m[1] : Math.max(0, st.size - +m[2]);
      const end = m[1] && m[2] ? Math.min(+m[2], st.size - 1) : st.size - 1;
      if (start > end || start >= st.size) { res.writeHead(416, headers({ "Content-Range": `bytes */${st.size}` })); return res.end(); }
      res.writeHead(206, { ...h, "Content-Range": `bytes ${start}-${end}/${st.size}`, "Content-Length": end - start + 1 });
      return req.method === "HEAD" ? res.end() : fs.createReadStream(fp, { start, end }).pipe(res);
    }
    res.writeHead(200, { ...h, "Content-Length": st.size });
    return req.method === "HEAD" ? res.end() : fs.createReadStream(fp).pipe(res);
  });
}
function serveIndex(req, res) {
  const html = fs.readFileSync(path.join(PUB, "index.html"), "utf8").replaceAll("__URL__", baseUrl(req));
  const etag = `"${sha(html).toString("hex").slice(0, 20)}"`;
  const h = headers({ "Content-Type": MIME[".html"], ETag: etag, "Cache-Control": "no-cache" });
  if (req.headers["if-none-match"] === etag) { res.writeHead(304, h); return res.end(); }
  res.writeHead(200, h); res.end(req.method === "HEAD" ? undefined : html);
}

function isAdmin(req) {
  if (!ADMIN_PASSWORD) return false;
  const m = /^Basic (.+)$/.exec(req.headers.authorization || "");
  if (!m) return false;
  const [u, ...rest] = Buffer.from(m[1], "base64").toString("utf8").split(":");
  return same(u, ADMIN_USER) & same(rest.join(":"), ADMIN_PASSWORD); // & a propósito: sin atajos
}

/* ───────── confirmaciones ───────── */
async function postRsvp(req, res) {
  if (limited(req, "rsvp", 20, 3600e3)) throw err(429, "Demasiados envíos seguidos. Prueba en un rato.");
  const b = await jsonBody(req);
  if (b.web) return json(res, 200, { ok: true }); // campo trampa para robots
  const nombre = txt(b.nombre, 120), asiste = b.asiste === "si" || b.asiste === "no" ? b.asiste : "";
  if (nombre.length < 3) return json(res, 400, { error: "Escribe tu nombre y apellidos.", campo: "nombre" });
  if (!asiste) return json(res, 400, { error: "Dinos si vendrás a la boda.", campo: "asiste" });
  const si = asiste === "si";
  add("rsvp", { id: newId(), fecha: new Date().toISOString(), nombre, asiste,
    acompanante: si ? txt(b.acompanante, 160) : "", alergias: si ? txt(b.alergias, 300) : "", mensaje: txt(b.mensaje, 600) });
  json(res, 200, { ok: true });
}

/* ───────── preboda: solo con el enlace que mandan los novios ───────── */
const prebodaOk = (k) => typeof k === "string" && k.length >= 4 && same(k, ajustes.clavePreboda);
const prebodaLink = (req) => `${baseUrl(req)}/?p=${ajustes.clavePreboda}`;
function getPreboda(req, res, url) {
  if (limited(req, "clave", 60, 600e3)) throw err(429, "Demasiados intentos.");
  if (!prebodaOk(url.searchParams.get("k"))) return json(res, 404, { error: "Enlace no válido." });
  const t = ajustes.textos;
  const html = fs.readFileSync(path.join(__dirname, "privado", "preboda.html"), "utf8")
    .replace(/<!--si:(\w+)-->([\s\S]*?)<!--\/si-->/g, (_, k, inner) => (t[k] ? inner : ""))
    .replace(/\{\{(\w+)\}\}/g, (_, k) => esc(t[k] ?? ""));
  json(res, 200, { html });
}
async function postPrebodaRsvp(req, res) {
  if (limited(req, "rsvp", 20, 3600e3)) throw err(429, "Demasiados envíos seguidos. Prueba en un rato.");
  const b = await jsonBody(req);
  if (!prebodaOk(b.k)) return json(res, 403, { error: "Este enlace de la preboda ya no vale. Pedid uno nuevo a los novios." });
  if (b.web) return json(res, 200, { ok: true });
  const nombre = txt(b.nombre, 120), asiste = b.asiste === "si" || b.asiste === "no" ? b.asiste : "";
  if (nombre.length < 3) return json(res, 400, { error: "Escribe tu nombre y apellidos.", campo: "nombre" });
  if (!asiste) return json(res, 400, { error: "Dinos si vendrás a la preboda.", campo: "asiste" });
  const personas = asiste === "si" ? Math.max(1, Math.min(12, parseInt(b.personas, 10) || 1)) : 0;
  add("preboda", { id: newId(), fecha: new Date().toISOString(), nombre, asiste, personas });
  json(res, 200, { ok: true });
}

/* ───────── fotos ───────── */
const fotoOut = (f) => ({ id: f.id, tipo: f.tipo, src: `/fotos/${f.tipo}/${f.id}.jpg`, mini: `/fotos/${f.tipo}/${f.id}-m.jpg`,
  w: f.w, h: f.h, nombre: f.nombre || "", visible: f.visible !== false, fecha: f.fecha });
function listFotos(all) {
  const v = db.fotos.filter((f) => all || f.visible !== false).map(fotoOut);
  return { pareja: v.filter((f) => f.tipo === "pareja"), invitados: v.filter((f) => f.tipo === "invitados").reverse() };
}
function jpeg(s) {
  if (typeof s !== "string" || !s.startsWith("data:image/jpeg;base64,")) return null;
  const b = Buffer.from(s.slice(23), "base64");
  return b.length > 200 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff ? b : null;
}
async function postFoto(req, res, tipo) {
  if (tipo === "invitados") {
    if (!ajustes.subidaFotos) throw err(403, "La subida de fotos está cerrada por ahora.");
    if (limited(req, "fotos", 100, 3600e3)) throw err(429, "Has subido muchas fotos seguidas. Espera un poco y sigue.");
  }
  const b = await jsonBody(req, 16 * 1024 * 1024);
  const img = jpeg(b.img), mini = jpeg(b.mini);
  if (!img || !mini) return json(res, 400, { error: "No hemos podido leer esa imagen. Prueba con una foto en JPG o PNG." });
  const id = newId(), dir = path.join(FOTOS, tipo);
  fs.writeFileSync(path.join(dir, id + ".jpg"), img);
  fs.writeFileSync(path.join(dir, id + "-m.jpg"), mini);
  const rec = add("fotos", { id, tipo, fecha: new Date().toISOString(), nombre: txt(b.nombre, 60),
    w: Math.max(1, Math.min(9999, b.w | 0)), h: Math.max(1, Math.min(9999, b.h | 0)), visible: tipo === "pareja" || !ajustes.moderarFotos });
  json(res, 200, { ok: true, foto: fotoOut(rec) });
}

/* ───────── canciones: buscador (Deezer, con iTunes de reserva) y lista de YouTube ───────── */
// Buscar no cuesta nada (Deezer e iTunes son públicos y sin clave). La lista de YouTube se rellena aparte:
// cada canción gasta 1 búsqueda (cupo diario de unas 100) y 50 unidades al meterla (cupo de 10.000 al día).
// Lo que no cabe hoy se queda «pendiente» y entra solo cuando Google renueva el cupo.
const ytOn = () => Boolean(YT.id && YT.secret);
const ytReady = () => ytOn() && Boolean(yt.refresh && yt.playlist);
const ytPlaylistUrl = () => (yt.playlist ? `https://www.youtube.com/playlist?list=${yt.playlist}` : "");
const ytWatch = (v) => `https://www.youtube.com/watch?v=${v}`;
const ytSearchLink = (c) => "https://www.youtube.com/results?search_query=" + encodeURIComponent(`${c.titulo} ${c.artistas || ""}`.trim());
const saveYt = () => writeJson("youtube.json", yt);

const cache = new Map();
async function cached(key, ms, fn) {
  const c = cache.get(key);
  if (c && c.t > Date.now()) return c.v;
  const v = await fn();
  cache.set(key, { v, t: Date.now() + ms });
  if (cache.size > 3000) cache.delete(cache.keys().next().value);
  return v;
}
const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
  .replace(/\(.*?\)|\[.*?\]/g, " ").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
const clave = (titulo, artistas) => norm(titulo) + "|" + norm(String(artistas || "").split(/,|&| y | feat\.? | ft\.? | x /i)[0]);
const claveDe = (c) => c.clave || clave(c.titulo, c.artistas);
const inList = (t) => { const k = clave(t.titulo, t.artistas); return db.canciones.some((c) => claveDe(c) === k); };
const mark = (list) => list.map((t) => ({ id: t.id, titulo: t.titulo, artistas: t.artistas, img: t.img, preview: t.preview || "", enLista: inList(t) }));

async function getJson(url, ms = 8000) {
  const r = await fetch(url, { headers: { Accept: "application/json", "User-Agent": "boda-paula/1.0" }, signal: AbortSignal.timeout(ms) });
  if (!r.ok) throw new Error(`${new URL(url).host} respondió ${r.status}`);
  return r.json();
}
async function deezer(p) {
  const j = await getJson(DEEZER + p);
  if (j && j.error) throw new Error("Deezer: " + (j.error.message || j.error.type || "error"));
  return j;
}
const art = (u) => String(u || "").replace(/\/\d+x\d+(bb)?\.(jpg|png|webp)$/, "/200x200bb.jpg");
const fromDeezer = (t) => t && t.id && t.title ? { id: "dz:" + t.id, titulo: t.title, artistas: t.artist?.name || "", artistaId: t.artist?.id || 0,
  img: t.album?.cover_medium || t.album?.cover || "", preview: t.preview || "", fuente: "deezer" } : null;
const fromItunes = (t) => t && t.trackId && t.trackName ? { id: "it:" + t.trackId, titulo: t.trackName, artistas: t.artistName || "", artistaId: t.artistId || 0,
  img: art(t.artworkUrl100), preview: t.previewUrl || "", fuente: "itunes" } : null;
const remember = (t) => { if (t) cache.set("t:" + t.id, { v: t, t: Date.now() + 864e5 }); return t; };
const ytIdFrom = (s) => (/(?:youtube\.com\/(?:watch\?(?:[^#\s]*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([\w-]{11})/.exec(String(s || "")) || [])[1] || "";
async function ytOembed(v) {
  const r = await fetch(`${YT.oembed}?format=json&url=${encodeURIComponent(ytWatch(v))}`, { signal: AbortSignal.timeout(8000) });
  if (!r.ok) return null; // vídeo privado, borrado o que no existe
  const j = await r.json().catch(() => null);
  if (!j || !j.title) return null;
  return { id: "yt:" + v, titulo: txt(j.title, 160), artistas: txt(String(j.author_name || "").replace(/\s*-\s*Topic$/i, "").replace(/VEVO$/i, ""), 120),
    img: `https://i.ytimg.com/vi/${v}/mqdefault.jpg`, preview: "", fuente: "youtube", ytVideo: v };
}
const VALID_ID = /^(dz|it):\d{1,15}$|^yt:[\w-]{11}$/;
async function getTrack(id) {
  const c = cache.get("t:" + id);
  if (c && c.t > Date.now()) return c.v;
  let t = null;
  if (id.startsWith("dz:")) t = fromDeezer(await deezer(`/track/${id.slice(3)}`));
  else if (id.startsWith("it:")) t = fromItunes((await getJson(`${ITUNES}/lookup?country=ES&id=${id.slice(3)}`)).results?.[0]);
  else if (id.startsWith("yt:")) t = await ytOembed(id.slice(3));
  return remember(t);
}
async function searchSongs(q) {
  const v = ytIdFrom(q);
  if (v) return cached("yt:" + v, 3600e3, async () => { const t = remember(await ytOembed(v)); return { fuente: "youtube", canciones: t ? [t] : [] }; });
  return cached("s:" + q.toLowerCase(), 600e3, async () => {
    let fallo = null;
    try {
      const l = ((await deezer(`/search?limit=10&q=${encodeURIComponent(q)}`)).data || []).map(fromDeezer).filter(Boolean);
      if (l.length) return { fuente: "deezer", canciones: l.map(remember) };
    } catch (e) { fallo = e; console.warn("Buscador Deezer:", e.message); }
    try {
      const j = await getJson(`${ITUNES}/search?entity=song&limit=10&country=ES&term=${encodeURIComponent(q)}`);
      return { fuente: "itunes", canciones: (j.results || []).map(fromItunes).filter(Boolean).map(remember) };
    } catch (e) {
      console.warn("Buscador iTunes:", e.message);
      if (fallo) throw err(503, "El buscador de canciones no responde ahora mismo. Prueba en un momento o escríbela a mano.");
      return { fuente: "deezer", canciones: [] };
    }
  });
}
async function buscar(req, res, url) {
  const q = txt(url.searchParams.get("q"), 200);
  if (q.length < 2) return json(res, 200, { canciones: [], fuente: "" });
  if (limited(req, "buscar", 150, 600e3)) throw err(429, "Demasiadas búsquedas seguidas. Espera un momento.");
  const r = await searchSongs(q);
  json(res, 200, { fuente: r.fuente, canciones: mark(r.canciones) });
}

// Sugerencias: canciones conocidas de artistas parecidos (Deezer); si no hay pistas, clásicos de boda
const CLASICOS = ["Vivir mi vida Marc Anthony", "September Earth Wind Fire", "Dancing Queen ABBA", "La Bicicleta Carlos Vives Shakira",
  "Sevilla tiene un color especial Los del Rio", "Uptown Funk Bruno Mars", "I Gotta Feeling Black Eyed Peas", "Bailando Enrique Iglesias"];
async function relacionadas(artistId) {
  return cached("rel:" + artistId, 3600e3, async () => {
    const rel = ((await deezer(`/artist/${artistId}/related?limit=8`)).data || []).slice(0, 6);
    const tops = await Promise.allSettled(rel.map((a) => deezer(`/artist/${a.id}/top?limit=2`)));
    const lists = tops.map((r) => (r.value?.data || []).map(fromDeezer).filter(Boolean));
    return [0, 1].flatMap((i) => lists.map((l) => l[i]).filter(Boolean)).map(remember); // una por artista primero
  });
}
const clasicos = () => cached("clasicos", 864e5, async () =>
  (await Promise.allSettled(CLASICOS.map((q) => searchSongs(q)))).map((r) => r.value?.canciones?.[0]).filter(Boolean));
async function sugerencias(req, res, url) {
  if (limited(req, "sugerencias", 60, 600e3)) throw err(429, "Demasiadas peticiones seguidas.");
  const seed = String(url.searchParams.get("seed") || "");
  let artistId = 0;
  try {
    if (seed.startsWith("dz:") && VALID_ID.test(seed)) artistId = (await getTrack(seed))?.artistaId || 0;
    else if (!seed) artistId = db.canciones.slice().reverse().find((c) => c.fuente === "deezer" && c.artistaId)?.artistaId || 0;
  } catch { /* sin pista: van los clásicos */ }
  let list = [];
  try { list = artistId ? await relacionadas(artistId) : []; } catch (e) { console.warn("Sugerencias:", e.message); }
  if (list.length < 3) { try { list = list.concat(await clasicos()); } catch { /* sin conexión */ } }
  const seen = new Set();
  json(res, 200, { canciones: mark(list).filter((t) => !t.enLista && !seen.has(t.id) && seen.add(t.id)).slice(0, 6) });
}

function nuevaCancion(t, nombre, extra = {}) {
  return add("canciones", { id: newId(), fecha: new Date().toISOString(), titulo: txt(t.titulo, 160), artistas: txt(t.artistas, 160), img: t.img || "",
    fuente: t.fuente, origen: t.id || "", artistaId: t.artistaId || 0, clave: clave(t.titulo, t.artistas), ytVideo: t.ytVideo || "",
    estado: "pendiente", nombre: txt(nombre, 60), ...extra });
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const estadoDe = (id) => db.canciones.find((c) => c.id === id)?.estado || "pendiente";
async function anadir(req, res) {
  const b = await jsonBody(req);
  const id = String(b.id || "");
  if (!VALID_ID.test(id)) throw err(400, "Esa canción no es válida.");
  if (limited(req, "anadir", 30, 3600e3)) throw err(429, "Ya has propuesto muchas canciones. ¡Deja alguna para los demás!");
  let t;
  try { t = await getTrack(id); } catch { throw err(503, "No hemos podido comprobar esa canción. Prueba otra vez en un momento."); }
  if (!t) throw err(404, "No encontramos esa canción.");
  if (inList(t)) return json(res, 200, { ok: true, repetida: true });
  const rec = nuevaCancion(t, b.nombre);
  await Promise.race([syncPending().catch(() => {}), sleep(9000)]); // si YouTube responde rápido, ya sale «en la lista»
  json(res, 200, { ok: true, estado: estadoDe(rec.id), cancion: { titulo: rec.titulo, artistas: rec.artistas } });
}
async function propuesta(req, res) {
  if (limited(req, "anadir", 30, 3600e3)) throw err(429, "Ya has propuesto muchas canciones. ¡Deja alguna para los demás!");
  const b = await jsonBody(req);
  const titulo = txt(b.titulo, 120), artistas = txt(b.artista, 120);
  if (titulo.length < 2) return json(res, 400, { error: "Escribe el nombre de la canción.", campo: "titulo" });
  if (inList({ titulo, artistas })) return json(res, 200, { ok: true, repetida: true });
  const v = ytIdFrom(titulo);
  const rec = nuevaCancion({ titulo: v ? "Vídeo de YouTube" : titulo, artistas, fuente: "manual", ytVideo: v }, b.nombre);
  syncPending().catch(() => {});
  json(res, 200, { ok: true, estado: rec.estado });
}
function lista() {
  const vis = db.canciones.filter((c) => c.estado !== "error");
  return { youtube: ytReady(), playlist: ytReady() ? ytPlaylistUrl() : "", total: vis.length,
    canciones: vis.slice(-8).reverse().map((c) => ({ titulo: c.titulo, artistas: c.artistas, img: c.img || "", nombre: c.nombre || "",
      url: c.ytVideo && c.estado === "lista" ? ytWatch(c.ytVideo) : "" })) };
}

/* ───────── YouTube: conexión de la cuenta de los novios y cola de canciones ───────── */
let ytRefreshing = null;
async function ytToken() {
  if (yt.access && Date.now() < yt.expires - 60e3) return yt.access;
  if (!yt.refresh) throw err(503, "La lista de YouTube aún no está conectada.");
  ytRefreshing ||= (async () => {
    const r = await fetch(YT.token, { method: "POST", signal: AbortSignal.timeout(10000), headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: yt.refresh, client_id: YT.id, client_secret: YT.secret }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      if (j.error === "invalid_grant") { yt.refresh = ""; yt.access = ""; yt.caducada = true; saveYt(); }
      throw err(503, "Google ha retirado el permiso de YouTube. Hay que volver a conectarlo desde el panel.");
    }
    Object.assign(yt, { access: j.access_token, expires: Date.now() + (j.expires_in || 3600) * 1000 }, j.refresh_token ? { refresh: j.refresh_token } : {});
    saveYt();
    return yt.access;
  })().finally(() => { ytRefreshing = null; });
  return ytRefreshing;
}
const AMIGABLE = {
  youtubeSignupRequired: "Esta cuenta de Google todavía no tiene canal de YouTube. Créalo en youtube.com (foto de perfil → Crear un canal) y vuelve a intentarlo.",
  channelNotFound: "Esta cuenta de Google todavía no tiene canal de YouTube. Créalo en youtube.com (foto de perfil → Crear un canal) y vuelve a intentarlo.",
  playlistNotFound: "La lista de YouTube ya no existe o no es de la cuenta conectada. Elige o crea otra en el panel.",
  quotaExceeded: "Por hoy se ha gastado el cupo gratuito de YouTube. Las canciones pendientes entrarán solas mañana.",
};
async function ytCall(method, p, body, retry = true) {
  const r = await fetch(YT.api + p, { method, signal: AbortSignal.timeout(12000),
    headers: { Authorization: "Bearer " + (await ytToken()), Accept: "application/json", ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined });
  if (r.status === 401 && retry) { yt.access = ""; return ytCall(method, p, body, false); }
  const t = await r.text(); let j = {};
  try { j = t ? JSON.parse(t) : {}; } catch { /* respuesta vacía (al borrar) */ }
  if (!r.ok) {
    const reason = j.error?.errors?.[0]?.reason || "";
    throw Object.assign(err(r.status === 404 ? 404 : 502, AMIGABLE[reason] || "YouTube: " + (j.error?.message || "error " + r.status)), { status: r.status, reason });
  }
  return j;
}
const esCupo = (e) => /quotaExceeded|dailyLimitExceeded|rateLimitExceeded/.test(e.reason || "");
function finDeCupo() { // Google renueva el cupo a medianoche, hora del Pacífico
  const now = new Date(), p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", hourCycle: "h23",
    hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(now).map((x) => [x.type, +x.value || 0]));
  return now.getTime() + (86400 - (p.hour * 3600 + p.minute * 60 + p.second)) * 1000 + 120e3;
}
async function buscarVideo(c) {
  const q = encodeURIComponent(`${c.titulo} ${c.artistas || ""}`.trim());
  for (const extra of ["&videoCategoryId=10", ""]) { // primero en la categoría Música
    const j = await ytCall("GET", `/search?part=id&type=video&maxResults=1${extra}&q=${q}`);
    const v = j.items?.[0]?.id?.videoId;
    if (v) return v;
  }
  return "";
}
async function syncOne(c) {
  if (!c.ytVideo) {
    c.ytVideo = await buscarVideo(c);
    if (!c.ytVideo) { c.estado = "error"; c.error = "No hemos encontrado esta canción en YouTube. Pega a mano el enlace del vídeo."; return; }
  }
  if (!c.img || c.img.startsWith("https://i.ytimg.com/")) c.img = `https://i.ytimg.com/vi/${c.ytVideo}/mqdefault.jpg`; // las escritas a mano no traen portada
  try {
    const it = await ytCall("POST", "/playlistItems?part=snippet", { snippet: { playlistId: yt.playlist, resourceId: { kind: "youtube#video", videoId: c.ytVideo } } });
    Object.assign(c, { ytItem: it.id, estado: "lista" }); delete c.error;
  } catch (e) {
    if (esCupo(e) || e.reason === "playlistNotFound" || e.status === 401 || e.status >= 500) throw e;
    Object.assign(c, { estado: "error", error: e.message.replace(/^YouTube: /, "") }); // vídeo bloqueado, privado…
  }
}
let syncing = null;
function syncPending() {
  if (!ytReady() || (yt.cuotaHasta && Date.now() < yt.cuotaHasta)) return Promise.resolve({ hechas: 0, pendientes: pendientes() });
  syncing ||= (async () => {
    let hechas = 0;
    try {
      for (const id of db.canciones.filter((c) => c.estado === "pendiente" || !c.estado).map((c) => c.id)) {
        const c = db.canciones.find((x) => x.id === id);
        if (!c) continue; // la han borrado mientras tanto
        await syncOne(c);
        if (c.estado === "lista") hechas++;
        rewrite("canciones");
      }
      yt.error = ""; saveYt();
    } catch (e) {
      if (esCupo(e)) { yt.cuotaHasta = finDeCupo(); yt.error = AMIGABLE.quotaExceeded; }
      else yt.error = e.message;
      saveYt(); console.warn("YouTube:", e.message);
    }
    return { hechas, pendientes: pendientes() };
  })().finally(() => { syncing = null; });
  return syncing;
}
const pendientes = () => db.canciones.filter((c) => c.estado === "pendiente" || !c.estado).length;
setTimeout(() => syncPending().catch(() => {}), 5000).unref();
setInterval(() => syncPending().catch(() => {}), 20 * 60e3).unref();

const oauth = new Map();
const ytRedirect = (req) => baseUrl(req) + "/admin/youtube/callback";
function ytLogin(req, res) {
  if (!ytOn()) return page(res, 400, "Faltan YOUTUBE_CLIENT_ID y YOUTUBE_CLIENT_SECRET en la configuración del servidor (archivo .env).");
  const state = crypto.randomBytes(16).toString("hex");
  oauth.set(state, { t: Date.now(), redirect: ytRedirect(req) });
  for (const [k, v] of oauth) if (Date.now() - v.t > 600e3) oauth.delete(k);
  const q = new URLSearchParams({ client_id: YT.id, redirect_uri: ytRedirect(req), response_type: "code", access_type: "offline", prompt: "consent",
    scope: "https://www.googleapis.com/auth/youtube", state });
  redirect(res, `${YT.auth}?${q}`);
}
async function ytCallback(req, res, url) {
  const key = url.searchParams.get("state") || "", st = oauth.get(key);
  oauth.delete(key);
  if (!st || Date.now() - st.t > 600e3) return page(res, 400, "La conexión con YouTube ha caducado. Vuelve al panel y pulsa otra vez «Conectar YouTube».");
  if (url.searchParams.get("error")) return redirect(res, "/admin#musica");
  const r = await fetch(YT.token, { method: "POST", signal: AbortSignal.timeout(10000), headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "authorization_code", code: url.searchParams.get("code") || "", redirect_uri: st.redirect, client_id: YT.id, client_secret: YT.secret }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) return page(res, 502, "Google no ha aceptado la conexión: " + esc(j.error_description || j.error || r.status));
  if (!j.refresh_token) return page(res, 502, "Google no ha dado el permiso permanente. Vuelve al panel y pulsa otra vez «Conectar YouTube».");
  yt = { ...yt, refresh: j.refresh_token, access: j.access_token, expires: Date.now() + (j.expires_in || 3600) * 1000, cuotaHasta: 0, caducada: false, error: "" };
  try { const ch = await ytCall("GET", "/channels?part=snippet&mine=true"); yt.canal = ch.items?.[0]?.snippet?.title || ""; yt.sinCanal = !ch.items?.length; }
  catch { /* no es imprescindible */ }
  saveYt();
  syncPending().catch(() => {});
  redirect(res, "/admin#musica");
}
async function ytLista(req, res) {
  if (!yt.refresh) throw err(400, "Primero conecta la cuenta de YouTube.");
  const b = await jsonBody(req);
  let pl;
  if (b.crear) {
    pl = await ytCall("POST", "/playlists?part=snippet,status", { snippet: { title: txt(b.nombre, 100) || "Boda Paula & Enrique",
      description: "Las canciones que proponen los invitados para la fiesta." }, status: { privacyStatus: "unlisted" } });
  } else {
    const m = /[?&]list=([\w-]{10,64})/.exec(b.url || "");
    const id = m ? m[1] : /^[\w-]{10,64}$/.test(b.url || "") ? b.url : "";
    if (!id) throw err(400, "Pega el enlace de la lista (en YouTube: Compartir → Copiar enlace).");
    pl = (await ytCall("GET", `/playlists?part=snippet&id=${encodeURIComponent(id)}`)).items?.[0];
    if (!pl) throw err(404, "No encontramos esa lista. Comprueba que el enlace es de una lista de la cuenta conectada.");
  }
  Object.assign(yt, { playlist: pl.id, playlistName: pl.snippet?.title || "", error: "" }); saveYt();
  syncPending().catch(() => {});
  json(res, 200, { ok: true });
}
async function ytSincronizar(req, res) {
  const b = await jsonBody(req);
  if (!ytReady()) throw err(400, "Primero conecta YouTube y elige la lista.");
  if (b.errores) for (const c of db.canciones) if (c.estado === "error") { c.estado = "pendiente"; delete c.error; }
  rewrite("canciones");
  if (b.forzar) yt.cuotaHasta = 0;
  const r = await syncPending();
  json(res, 200, { ok: true, ...r, aviso: yt.error || "" });
}
async function cambiarVideo(req, res, id) {
  const c = db.canciones.find((x) => x.id === id);
  if (!c) throw err(404, "Ya no existe.");
  const v = ytIdFrom((await jsonBody(req)).video);
  if (!v) throw err(400, "Pega el enlace del vídeo de YouTube (Compartir → Copiar enlace).");
  if (c.ytItem && ytReady()) { try { await ytCall("DELETE", `/playlistItems?id=${encodeURIComponent(c.ytItem)}`); } catch (e) { console.warn("YouTube al quitar:", e.message); } }
  Object.assign(c, { ytVideo: v, estado: "pendiente" }); delete c.ytItem; delete c.error;
  rewrite("canciones");
  await Promise.race([syncPending().catch(() => {}), sleep(9000)]);
  json(res, 200, { ok: true, estado: estadoDe(c.id) });
}

/* ───────── panel ───────── */
function adminData(req) {
  return { rsvp: db.rsvp, preboda: db.preboda, canciones: db.canciones.slice().reverse(), fotos: listFotos(true), ajustes,
    enlacePreboda: prebodaLink(req),
    youtube: { configurado: ytOn(), conectado: Boolean(yt.refresh), caducada: Boolean(yt.caducada), canal: yt.canal || "", sinCanal: Boolean(yt.sinCanal),
      redirect: ytRedirect(req), playlist: yt.playlist ? { nombre: yt.playlistName || "", url: ytPlaylistUrl() } : null,
      pendientes: pendientes(), errores: db.canciones.filter((c) => c.estado === "error").length,
      cuotaHasta: yt.cuotaHasta && yt.cuotaHasta > Date.now() ? yt.cuotaHasta : 0, aviso: yt.error || "" } };
}
async function saveAjustes(req, res) {
  const b = await jsonBody(req, 50000);
  const t = b.textos || {};
  if (t.prebodaMapa && !/^https:\/\//i.test(t.prebodaMapa)) throw err(400, "El enlace del mapa tiene que empezar por https://");
  if ("iban" in b) ajustes.iban = txt(b.iban, 60);
  if ("titular" in b) ajustes.titular = txt(b.titular, 120);
  if ("subidaFotos" in b) ajustes.subidaFotos = Boolean(b.subidaFotos);
  if ("moderarFotos" in b) ajustes.moderarFotos = Boolean(b.moderarFotos);
  for (const k of Object.keys(DEFAULTS.textos)) if (k in t) ajustes.textos[k] = txt(t[k], 600);
  saveAj();
  json(res, 200, { ok: true });
}
async function borrar(res, kind, id) {
  const r = db[kind].find((x) => x.id === id);
  if (!r) throw err(404, "Ya no existe.");
  if (kind === "canciones" && r.ytItem && ytReady()) {
    try { await ytCall("DELETE", `/playlistItems?id=${encodeURIComponent(r.ytItem)}`); } catch (e) { console.warn("YouTube al quitar:", e.message); }
  }
  if (kind === "fotos") for (const s of ["", "-m"]) fs.rm(path.join(FOTOS, r.tipo, r.id + s + ".jpg"), { force: true }, () => {});
  db[kind] = db[kind].filter((x) => x.id !== id);
  rewrite(kind);
  json(res, 200, { ok: true });
}
const fecha = (iso) => new Date(iso).toLocaleString("es-ES", { timeZone: "Europe/Madrid" });
function csv(res, kind) {
  const cols = {
    rsvp: [["fecha", "Fecha"], ["nombre", "Nombre"], ["asiste", "Asiste"], ["acompanante", "Acompañante"], ["alergias", "Alergias"], ["mensaje", "Mensaje"]],
    preboda: [["fecha", "Fecha"], ["nombre", "Nombre"], ["asiste", "Asiste"], ["personas", "Personas"]],
    canciones: [["fecha", "Fecha"], ["titulo", "Canción"], ["artistas", "Artista"], ["nombre", "Propuesta por"], ["estado", "En la lista de YouTube"], ["url", "Enlace"]],
  }[kind];
  const cell = (v) => {
    let s = String(v ?? "");
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // que Excel no lo tome por fórmula
    return /[";\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const ESTADO = { lista: "Sí", pendiente: "Pendiente", error: "No encontrada" };
  const val = (r, k) => (k === "fecha" ? fecha(r[k]) : k === "asiste" ? (r.asiste === "si" ? "Sí" : "No")
    : k === "estado" ? ESTADO[r.estado] || "Pendiente" : k === "url" && kind === "canciones" ? (r.ytVideo ? ytWatch(r.ytVideo) : ytSearchLink(r)) : r[k]);
  const rows = [cols.map((c) => c[1]), ...db[kind].map((r) => cols.map(([k]) => val(r, k)))];
  res.writeHead(200, headers({ "Content-Type": "text/csv; charset=utf-8", "Cache-Control": "no-store",
    "Content-Disposition": `attachment; filename="boda-${kind}.csv"` }));
  res.end("﻿" + rows.map((r) => r.map(cell).join(";")).join("\r\n"));
}

// zip sin compresión (las fotos ya van comprimidas), escrito a mano para no depender de nada
const CRC = Int32Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
const crc32 = zlib.crc32 || ((buf) => { let c = -1; for (const x of buf) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; });
const slug = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^\w]+/g, "-").replace(/^-|-$/g, "").slice(0, 30).toLowerCase();
async function zipFotos(res, tipo) {
  const list = db.fotos.filter((f) => tipo === "todas" || f.tipo === (tipo === "pareja" ? "pareja" : "invitados"));
  const entries = list.map((f, i) => ({ name: `${f.tipo}/${String(i + 1).padStart(3, "0")}${f.nombre ? "-" + slug(f.nombre) : ""}.jpg`,
    file: path.join(FOTOS, f.tipo, f.id + ".jpg"), date: new Date(f.fecha) })).filter((e) => fs.existsSync(e.file));
  res.writeHead(200, headers({ "Content-Type": "application/zip", "Cache-Control": "no-store",
    "Content-Disposition": `attachment; filename="fotos-boda-${tipo === "pareja" || tipo === "todas" ? tipo : "invitados"}.zip"` }));
  const w = (b) => (res.write(b) ? null : new Promise((r) => res.once("drain", r)));
  const cen = []; let off = 0;
  for (const e of entries) {
    const data = await fs.promises.readFile(e.file), name = Buffer.from(e.name), crc = crc32(data), d = e.date;
    const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
    const day = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    const lh = Buffer.alloc(30), ch = Buffer.alloc(46);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x0800, 6); lh.writeUInt16LE(time, 10); lh.writeUInt16LE(day, 12);
    lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(data.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(name.length, 26);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0x0800, 8); ch.writeUInt16LE(time, 12); ch.writeUInt16LE(day, 14);
    ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(data.length, 20); ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(name.length, 28); ch.writeUInt32LE(off, 42);
    await w(Buffer.concat([lh, name])); await w(data);
    cen.push(ch, name); off += 30 + name.length + data.length;
  }
  const cd = Buffer.concat(cen), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  await w(cd); res.end(end);
}

/* ───────── rutas ───────── */
function publicConfig() {
  const textos = Object.fromEntries(Object.entries(ajustes.textos).filter(([k]) => !k.startsWith("preboda")));
  return { iban: ajustes.iban, titular: ajustes.titular, subidaFotos: ajustes.subidaFotos, textos,
    youtube: ytReady(), playlist: ytReady() ? ytPlaylistUrl() : "", musica: fs.existsSync(path.join(PUB, "musica", "cancion.mp3")) };
}
async function api(req, res, url) {
  const r = `${req.method} ${url.pathname}`;
  if (r === "GET /api/config") return json(res, 200, publicConfig());
  if (r === "POST /api/rsvp") return postRsvp(req, res);
  if (r === "GET /api/preboda") return getPreboda(req, res, url);
  if (r === "POST /api/preboda/rsvp") return postPrebodaRsvp(req, res);
  if (r === "GET /api/fotos") return json(res, 200, listFotos(false));
  if (r === "POST /api/fotos") return postFoto(req, res, "invitados");
  if (r === "GET /api/musica/buscar") return buscar(req, res, url);
  if (r === "GET /api/musica/sugerencias") return sugerencias(req, res, url);
  if (r === "GET /api/musica/lista") return json(res, 200, lista());
  if (r === "POST /api/musica/anadir") return anadir(req, res);
  if (r === "POST /api/musica/propuesta") return propuesta(req, res);
  json(res, 404, { error: "No existe" });
}
async function admin(req, res, url) {
  const p = url.pathname, m = req.method;
  let mm;
  if (m === "GET" && (p === "/admin" || p === "/admin/")) return serveFile(req, res, path.join(ADMIN_DIR, "index.html"));
  if (m === "GET" && /^\/admin\/[\w-]+\.(css|js)$/.test(p)) return serveFile(req, res, path.join(ADMIN_DIR, path.basename(p)));
  if (m === "GET" && p === "/admin/api/datos") return json(res, 200, adminData(req));
  if (m === "POST" && p === "/admin/api/ajustes") return saveAjustes(req, res);
  if (m === "POST" && p === "/admin/api/clave-preboda") {
    ajustes.clavePreboda = crypto.randomBytes(6).toString("base64url"); saveAj();
    return json(res, 200, { ok: true, enlace: prebodaLink(req) });
  }
  if (m === "POST" && p === "/admin/api/fotos") return postFoto(req, res, "pareja");
  if ((mm = /^\/admin\/api\/(rsvp|preboda|canciones|fotos)\/([\w-]+)$/.exec(p))) {
    if (m === "DELETE") return borrar(res, mm[1], mm[2]);
    if (m === "PATCH" && mm[1] === "canciones") return cambiarVideo(req, res, mm[2]);
    if (m === "PATCH" && mm[1] === "fotos") {
      const f = db.fotos.find((x) => x.id === mm[2]);
      if (!f) throw err(404, "Ya no existe.");
      f.visible = Boolean((await jsonBody(req)).visible); rewrite("fotos");
      return json(res, 200, { ok: true });
    }
  }
  if (m === "GET" && (mm = /^\/admin\/api\/csv\/(rsvp|preboda|canciones)$/.exec(p))) return csv(res, mm[1]);
  if (m === "GET" && p === "/admin/api/fotos.zip") return zipFotos(res, url.searchParams.get("tipo"));
  if (m === "GET" && p === "/admin/youtube/login") return ytLogin(req, res);
  if (m === "POST" && p === "/admin/api/youtube/lista") return ytLista(req, res);
  if (m === "POST" && p === "/admin/api/youtube/sincronizar") return ytSincronizar(req, res);
  if (m === "POST" && p === "/admin/api/youtube/desconectar") { yt = {}; saveYt(); return json(res, 200, { ok: true }); }
  json(res, 404, { error: "No existe" });
}
async function route(req, res) {
  const url = new URL(req.url, "http://boda");
  const p = url.pathname;
  if (p.startsWith("/api/")) return api(req, res, url);
  if (p === "/admin/youtube/callback") return ytCallback(req, res, url); // protegido por el «state»
  if (p === "/admin" || p.startsWith("/admin/")) return isAdmin(req) ? admin(req, res, url) : (res.writeHead(401, headers({
    "WWW-Authenticate": 'Basic realm="Panel de los novios", charset="UTF-8"', "Content-Type": "text/plain; charset=utf-8" })), res.end("Hace falta la contraseña del panel."));
  if (req.method !== "GET" && req.method !== "HEAD") return json(res, 405, { error: "Método no permitido" });
  if (p === "/" || p === "/index.html") return serveIndex(req, res);
  if (p.startsWith("/fotos/")) {
    const fp = safePath(FOTOS, p.slice(7));
    return fp ? serveFile(req, res, fp, "public, max-age=31536000, immutable") : json(res, 404, { error: "No encontrado" });
  }
  const fp = safePath(PUB, p);
  if (!fp) return json(res, 404, { error: "No encontrado" });
  serveFile(req, res, fp, /\.(woff2|webp|jpg|png)$/.test(fp) ? "public, max-age=86400" : "no-cache");
}

const server = http.createServer((req, res) => {
  route(req, res).catch((e) => {
    const code = Number.isInteger(e.code) && e.code >= 400 && e.code < 600 ? e.code : 500;
    if (code >= 500 && !e.expose) console.error(e);
    if (res.headersSent) return res.destroy();
    json(res, code, { error: e.expose ? e.message : "Algo ha fallado en el servidor. Prueba de nuevo en un momento." });
  });
});
server.listen(PORT, HOST, () => console.log(`Boda de Paula y Enrique en http://${HOST}:${PORT} (panel en /admin)`));
process.on("SIGTERM", () => server.close(() => process.exit(0)));
