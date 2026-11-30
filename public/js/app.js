/* Boda de Paula y Enrique — interacción de la web */
(() => {
  "use strict";
  document.documentElement.classList.add("js");
  const $ = (s, root = document) => root.querySelector(s);
  const $$ = (s, root = document) => [...root.querySelectorAll(s)];
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const BODA = new Date("2027-06-05T18:30:00+02:00");
  const first = (n) => String(n).trim().split(/\s+/)[0];
  const el = (tag, props = {}, kids = []) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
  const store = (k, v) => {
    try {
      if (v === undefined) return localStorage.getItem(k);
      if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v);
    } catch { return null; }
  };
  async function api(url, body) {
    let r;
    try { r = await fetch(url, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}); }
    catch { throw new Error("No hay conexión. Revisa internet y prueba otra vez."); }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(j.error || "No se ha podido enviar. Prueba otra vez en un momento."), { campo: j.campo, status: r.status });
    return j;
  }

  /* ───────── música de fondo ───────── */
  const music = (() => {
    const audio = new Audio();
    audio.loop = true; audio.preload = "none"; audio.volume = 0;
    const btns = [$("#songBtn"), $("#musicFab")];
    let on = false, fadeId = 0, resume = false, ready = false;
    const ui = (v) => btns.forEach((b) => { b.classList.toggle("playing", v); b.setAttribute("aria-pressed", String(v)); });
    function fade(to, ms) {
      const id = ++fadeId, from = audio.volume, t0 = performance.now();
      return new Promise((done) => (function step(now) {
        if (id !== fadeId) return done();
        const k = Math.min(1, (now - t0) / ms);
        audio.volume = from + (to - from) * k;
        if (k < 1) requestAnimationFrame(step); else done();
      })(t0));
    }
    function play() { // tiene que llamarse dentro del toque del usuario
      on = true; ui(true);
      if (!audio.src) audio.src = "musica/cancion.mp3";
      audio.play().then(() => fade(0.55, 1800)).catch(() => { on = false; ui(false); });
    }
    async function pause() { on = false; ui(false); await fade(0, 450); if (!on) audio.pause(); }
    btns.forEach((b) => b.addEventListener("click", () => { if (on) pause(); else play(); store("musica", on ? "si" : "no"); }));
    document.addEventListener("visibilitychange", () => {
      if (document.hidden && on) { resume = true; audio.pause(); }
      else if (!document.hidden && resume) { resume = false; audio.play().catch(() => {}); }
    });
    return { enable() { ready = true; btns.forEach((b) => (b.hidden = false)); }, start() { if (ready && store("musica") !== "no") play(); },
      pause() { if (on) pause(); } }; // al escuchar un fragmento de canción
  })();

  /* ───────── entrada: la carta ───────── */
  const intro = $("#intro"), env = $("#env"), envWrap = $("#envWrap"), carrier = $("#carrier");
  let opened = false;
  const ease = "cubic-bezier(.45,.05,.2,1)";

  function finish() { document.body.classList.remove("intro-on", "handoff"); intro.remove(); startHero(); }
  function skip() {
    if (opened) return; opened = true;
    document.body.classList.remove("intro-on");
    intro.animate([{ opacity: 1 }, { opacity: 0 }], { duration: reduce ? 1 : 500, fill: "forwards" }).finished.then(finish);
  }
  function centerEnvelope() { // escala y desplazamiento para dejar el sobre de pie en el centro
    const wr = envWrap.getBoundingClientRect();
    const s = Math.min(innerHeight * 0.6, innerWidth * 0.6 * 1.65) / env.offsetHeight;
    return `translate(${innerWidth / 2 - wr.left}px, ${innerHeight / 2 - wr.top}px) scale(${s})`;
  }
  async function openLetter() {
    if (opened) return; opened = true;
    music.start();
    intro.classList.add("opening");
    if (reduce) return skipAfterOpen();
    carrier.style.animation = "none";
    $$(".arm, .tray", carrier).forEach((n) => n.animate([{ transform: "none", opacity: 1 }, { transform: "translateY(45vh)", opacity: 0 }],
      { duration: 1000, easing: "cubic-bezier(.5,0,.75,0)", fill: "forwards" }));
    envWrap.animate([{ transform: "none" }, { transform: centerEnvelope() }], { duration: 1300, easing: ease, fill: "forwards" });
    await env.animate([{ transform: "translate(-50%, -58%) rotateX(56deg) rotateZ(-9deg)" }, { transform: "translate(-50%, -50%) rotateX(0deg) rotateZ(0deg)" }],
      { duration: 1300, easing: ease, fill: "forwards" }).finished;
    await openEnvelope();
  }
  function skipAfterOpen() { opened = false; skip(); }
  async function openEnvelope() {
    const flap = $(".env-flap", env), card = $(".env-card", env);
    $(".env-seal", env).animate([{ opacity: 1 }, { opacity: 0, transform: "scale(1.3)" }], { duration: 350, fill: "forwards" });
    const anim = flap.animate([{ transform: "perspective(700px) rotateX(0deg)" }, { transform: "perspective(700px) rotateX(180deg)" }],
      { duration: 750, easing: "cubic-bezier(.4,0,.2,1)", fill: "forwards" });
    setTimeout(() => (flap.style.zIndex = 1), 380); // la solapa abierta pasa por detrás de la tarjeta
    await anim.finished;
    await card.animate([{ transform: "none" }, { transform: "translateY(-62%)" }], { duration: 950, easing: "cubic-bezier(.3,.1,.2,1)", fill: "forwards" }).finished;
    await handoff(card);
  }
  async function handoff(card) { // la tarjeta vuela hasta la portada de la web
    const from = $("img", card).getBoundingClientRect();
    const heroCard = $("#heroCard"), heroImg = $("img", heroCard);
    document.body.classList.add("handoff");
    document.body.classList.remove("intro-on");
    const to = heroCard.getBoundingClientRect();
    const ghost = el("img", { src: heroImg.complete && heroImg.naturalWidth ? heroImg.currentSrc : "img/portada-600.jpg", alt: "" });
    Object.assign(ghost.style, { position: "fixed", left: from.left + "px", top: from.top + "px", width: from.width + "px", height: from.height + "px",
      zIndex: 60, borderRadius: "4px", transformOrigin: "0 0", boxShadow: "0 30px 60px -20px rgb(0 0 0 / .45)" });
    document.body.append(ghost);
    card.style.visibility = "hidden";
    env.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 500, fill: "forwards" });
    intro.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 1100, delay: 150, easing: "ease", fill: "forwards" });
    await ghost.animate([{ transform: "none" }, { transform: `translate(${to.left - from.left}px, ${to.top - from.top}px) scale(${to.width / from.width}, ${to.height / from.height})` }],
      { duration: 1250, easing: "cubic-bezier(.5,0,.15,1)", fill: "forwards" }).finished;
    finish();
    ghost.remove();
  }

  // Vídeo del mayordomo (cuando exista intro/intro.json). Formato en intro/LEEME.txt
  async function setupVideo() {
    let cfg;
    try { const r = await fetch("intro/intro.json", { cache: "no-cache" }); if (!r.ok) return; cfg = await r.json(); } catch { return; }
    const v = (innerHeight >= innerWidth ? cfg.vertical : cfg.horizontal) || cfg.vertical || cfg.horizontal;
    if (!v || !v.src || opened) return;
    const video = $("#introVideo"), hot = $("#introHotspot"), hint = $("#introHint");
    intro.classList.add("video");
    video.src = v.src;
    if (v.poster) video.poster = v.poster;
    video.hidden = false;
    const place = () => { // la carta en % del fotograma; el vídeo va recortado como object-fit: cover
      const vw = video.videoWidth || v.ancho || 1080, vh = video.videoHeight || v.alto || 1920, c = v.carta;
      const k = Math.max(innerWidth / vw, innerHeight / vh), ox = (innerWidth - vw * k) / 2, oy = (innerHeight - vh * k) / 2;
      Object.assign(hot.style, { left: ox + ((c.x - c.w / 2) / 100) * vw * k + "px", top: oy + ((c.y - c.h / 2) / 100) * vh * k + "px",
        width: (c.w / 100) * vw * k + "px", height: (c.h / 100) * vh * k + "px" });
    };
    let ready = false;
    const showHot = () => {
      if (ready || opened) return; ready = true;
      place(); hot.hidden = false; intro.classList.add("ready");
      hint.textContent = "Toca la carta para abrirla";
      addEventListener("resize", place);
    };
    video.addEventListener("ended", showHot, { once: true });
    if (v.tiempoCarta) video.addEventListener("timeupdate", () => { if (video.currentTime >= v.tiempoCarta) showHot(); });
    hot.addEventListener("click", openFromVideo);
    try { await video.play(); } catch {
      // sin reproducción automática (p. ej. ahorro de batería): el primer toque arranca el vídeo
      hint.textContent = "Toca para empezar"; intro.classList.add("ready");
      intro.addEventListener("click", function start(e) {
        if (e.target.closest(".intro-skip")) return;
        intro.removeEventListener("click", start); intro.classList.remove("ready"); hint.textContent = "";
        video.play().catch(showHot);
      });
    }
  }
  async function openFromVideo() {
    if (opened) return; opened = true;
    music.start();
    carrier.style.animation = "none";
    $$(".arm, .tray", carrier).forEach((n) => (n.style.display = "none"));
    intro.classList.add("opening");
    $("#introHotspot").hidden = true;
    $("#introVideo").animate([{ opacity: 1 }, { opacity: 0.2 }], { duration: 700, fill: "forwards" });
    if (reduce) return skipAfterOpen();
    envWrap.style.transform = centerEnvelope();
    env.style.transform = "translate(-50%, -50%)";
    await env.animate([{ opacity: 0, transform: "translate(-50%, -50%) scale(.6)" }, { opacity: 1, transform: "translate(-50%, -50%) scale(1)" }],
      { duration: 700, easing: "cubic-bezier(.2,.8,.2,1)" }).finished;
    await openEnvelope();
  }
  function initIntro() {
    const target = location.hash.length > 1 && document.getElementById(location.hash.slice(1));
    if (target) { intro.remove(); document.body.classList.remove("intro-on"); startHero(); return; } // enlaces directos a una sección
    if ("scrollRestoration" in history) history.scrollRestoration = "manual";
    scrollTo(0, 0);
    if (reduce) intro.classList.add("reduced");
    const open = (e) => { if (e.type === "keydown" && e.key !== "Enter" && e.key !== " ") return; e.preventDefault(); openLetter(); };
    env.addEventListener("click", open);
    env.addEventListener("keydown", open);
    $("#introSkip").addEventListener("click", skip);
    setupVideo();
  }

  /* ───────── portada ───────── */
  let heroOn = false;
  function startHero() {
    if (heroOn) return; heroOn = true;
    if (reduce) return;
    const box = $("#petals"), n = innerWidth < 600 ? 10 : 16;
    for (let i = 0; i < n; i++) {
      const p = el("span", { className: "petal" });
      p.style.cssText = `--x:${Math.random() * 100}%;--s:${10 + Math.random() * 10}px;--d:${10 + Math.random() * 8}s;` +
        `--dl:${-Math.random() * 16}s;--sw:${Math.round((Math.random() - 0.5) * 130)}px`;
      box.append(p);
    }
    new IntersectionObserver(([e]) => box.classList.toggle("paused", !e.isIntersecting)).observe(box);
  }
  function countdown() {
    const box = $("#countdown"), u = Object.fromEntries($$("b", box).map((b) => [b.dataset.u, b]));
    const pad = (n) => String(n).padStart(2, "0");
    (function tick() {
      let s = Math.floor((BODA - Date.now()) / 1000);
      if (s <= 0) {
        box.replaceWith(el("p", { className: "lead", textContent: s > -86400 ? "¡Hoy es el gran día!" : "¡Gracias por celebrarlo con nosotros!" }));
        return;
      }
      u.d.textContent = Math.floor(s / 86400); s %= 86400;
      u.h.textContent = pad(Math.floor(s / 3600)); u.m.textContent = pad(Math.floor((s % 3600) / 60)); u.s.textContent = pad(s % 60);
      setTimeout(tick, 1000 - (Date.now() % 1000));
    })();
  }
  function reveal() { // las acuarelas se pintan y los adornos se dibujan al llegar a ellos
    const items = $$(".bloom, .orn, .timeline, .tl, .gift");
    if (!("IntersectionObserver" in window)) { items.forEach((n) => n.classList.add("is-in")); return null; }
    const io = new IntersectionObserver((es) => es.forEach((e) => {
      if (e.isIntersecting) { e.target.classList.add("is-in"); io.unobserve(e.target); }
    }), { rootMargin: "0px 0px -12% 0px" });
    items.forEach((n) => io.observe(n));
    return io;
  }

  /* ───────── formularios ───────── */
  function bindForm(form, url, opts = {}) {
    if (!form) return;
    const msg = $(".form-msg", form), btn = $("button[type=submit]", form);
    form.addEventListener("change", (e) => {
      if (e.target.name === "asiste") form.dataset.asiste = e.target.value;
      e.target.closest(".invalid")?.classList.remove("invalid");
      e.target.removeAttribute("aria-invalid");
    });
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const d = Object.fromEntries(new FormData(form));
      msg.className = "form-msg"; msg.textContent = "";
      btn.disabled = true;
      try {
        await api(url, opts.extra ? opts.extra(d) : d);
        if (opts.keep) { form.reset(); msg.className = "form-msg ok"; msg.textContent = opts.thanks(d); return; }
        form.replaceChildren(el("div", { className: "thanks", role: "status" }, [
          el("img", { src: "img/claveles.webp", alt: "", width: 120, height: 131 }),
          el("p", { className: "big", textContent: "¡Gracias!" }), el("p", { textContent: opts.thanks(d) })]));
      } catch (err) {
        msg.textContent = err.message;
        const f = err.campo && form.elements[err.campo];
        if (f instanceof RadioNodeList) f[0].closest(".choice").classList.add("invalid");
        else if (f) { f.setAttribute("aria-invalid", "true"); f.focus(); }
      } finally { btn.disabled = false; }
    });
  }

  /* ───────── preboda (solo con el enlace especial) ───────── */
  async function preboda(io) {
    const qs = new URLSearchParams(location.search);
    let k = qs.get("p");
    if (k) { store("preboda", k); history.replaceState(null, "", location.pathname + location.hash); } else k = store("preboda");
    if (!k) return;
    let j;
    try { j = await api("api/preboda?k=" + encodeURIComponent(k)); } catch (e) { if (e.status === 404) store("preboda", null); return; }
    const sec = $("#preboda");
    sec.innerHTML = j.html;
    sec.hidden = false;
    if (io) $$(".bloom", sec).forEach((n) => io.observe(n)); else $$(".bloom", sec).forEach((n) => n.classList.add("is-in"));
    bindForm($("#prebodaForm"), "api/preboda/rsvp", {
      extra: (d) => ({ ...d, k }),
      thanks: (d) => (d.asiste === "si" ? `Nos vemos en la preboda, ${first(d.nombre)}.` : `Gracias por avisarnos, ${first(d.nombre)}.`),
    });
  }

  /* ───────── fotos ───────── */
  const fotos = { list: [], shown: 0 };
  const lightbox = (() => {
    const dlg = $("#lightbox"), cap = $("#lbCap"), img = el("img", { alt: "" });
    dlg.prepend(img);
    let list = [], i = 0;
    const show = () => { const f = list[i]; img.src = f.src; img.alt = f.nombre ? `Foto de ${f.nombre}` : "Foto"; cap.textContent = f.nombre ? `Foto de ${f.nombre}` : ""; };
    const go = (d) => { i = (i + d + list.length) % list.length; show(); };
    $("#lbPrev").addEventListener("click", () => go(-1));
    $("#lbNext").addEventListener("click", () => go(1));
    $("#lbClose").addEventListener("click", () => dlg.close());
    dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });
    dlg.addEventListener("keydown", (e) => { if (e.key === "ArrowLeft") go(-1); if (e.key === "ArrowRight") go(1); });
    let x0 = null;
    dlg.addEventListener("touchstart", (e) => { x0 = e.touches[0].clientX; }, { passive: true });
    dlg.addEventListener("touchend", (e) => { if (x0 === null) return; const dx = e.changedTouches[0].clientX - x0; if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1); x0 = null; });
    return { open(l, idx) { list = l; i = Math.max(0, idx); show(); $("#lbPrev").hidden = $("#lbNext").hidden = list.length < 2; dlg.showModal(); } };
  })();
  function renderPareja(list) {
    const g = $("#galPareja");
    if (!list.length) { g.replaceChildren(...Array.from({ length: 4 }, () => el("div", { className: "print print-empty" }, [el("span", { textContent: "Muy pronto" })]))); return; }
    g.replaceChildren(...list.map((f, i) => {
      const b = el("button", { className: "print", type: "button" }, [el("img", { src: f.mini, alt: "Foto de Paula y Enrique", loading: "lazy" })]);
      b.addEventListener("click", () => lightbox.open(list, i));
      return b;
    }));
  }
  function shot(f, fresh) {
    const b = el("button", { className: "shot" + (fresh ? " fresh" : ""), type: "button" },
      [el("img", { src: f.mini, alt: f.nombre ? `Foto de ${f.nombre}` : "Foto de un invitado", loading: "lazy", width: f.w, height: f.h })]);
    b.addEventListener("click", () => lightbox.open(fotos.list, fotos.list.indexOf(f)));
    return b;
  }
  function moreFotos() {
    const next = fotos.list.slice(fotos.shown, fotos.shown + 24);
    $("#galInvitados").append(...next.map((f) => shot(f)));
    fotos.shown += next.length;
    $("#masFotos").hidden = fotos.shown >= fotos.list.length;
  }
  async function loadFotos() {
    let j = { pareja: [], invitados: [] };
    try { j = await api("api/fotos"); } catch { /* sin conexión: se quedan los huecos */ }
    renderPareja(j.pareja);
    fotos.list = j.invitados; fotos.shown = 0;
    $("#galInvitados").replaceChildren();
    moreFotos();
  }
  async function decode(file) {
    try { return await createImageBitmap(file); } catch { /* Safari antiguo: por <img> */ }
    return new Promise((ok, ko) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = () => ko(new Error("No hemos podido leer una de las fotos (si es HEIC, envíala como JPG)."));
      i.src = URL.createObjectURL(file);
    });
  }
  function toJpeg(src, max, q) {
    const k = Math.min(1, max / Math.max(src.width, src.height));
    const c = el("canvas", { width: Math.round(src.width * k), height: Math.round(src.height * k) });
    c.getContext("2d").drawImage(src, 0, 0, c.width, c.height);
    return { data: c.toDataURL("image/jpeg", q), w: c.width, h: c.height };
  }
  async function upload(files) {
    const msg = $("#fotoMsg"), nombre = $("#fotoNombre").value.trim(), list = [...files];
    let ok = 0, hidden = 0, lastErr = "";
    for (const [i, f] of list.entries()) {
      msg.className = "form-msg ok";
      msg.textContent = list.length > 1 ? `Subiendo ${i + 1} de ${list.length}…` : "Subiendo…";
      try {
        const src = await decode(f), big = toJpeg(src, 2048, 0.85), mini = toJpeg(src, 520, 0.78);
        const r = await api("api/fotos", { img: big.data, mini: mini.data, w: big.w, h: big.h, nombre });
        if (r.foto.visible) { fotos.list.unshift(r.foto); fotos.shown++; $("#galInvitados").prepend(shot(r.foto, true)); } else hidden++;
        ok++;
      } catch (e) { lastErr = e.message; }
    }
    const fail = list.length - ok;
    msg.className = fail ? "form-msg" : "form-msg ok";
    msg.textContent = (ok ? `${ok === 1 ? "Foto subida" : ok + " fotos subidas"}. ¡Gracias!` : "") +
      (hidden ? " Aparecerán cuando los novios las revisen." : "") + (fail ? ` ${fail === 1 ? "Una foto no se ha podido subir" : fail + " fotos no se han podido subir"}: ${lastErr}` : "");
  }

  /* ───────── canciones (buscador + lista de YouTube) ───────── */
  const preview = new Audio(); preview.preload = "none";
  let previewBtn = null;
  const stopPreview = () => { preview.pause(); if (previewBtn) { previewBtn.classList.remove("playing"); previewBtn.setAttribute("aria-pressed", "false"); } previewBtn = null; };
  preview.addEventListener("ended", stopPreview);
  function cover(t, size) {
    const img = t.img ? el("img", { src: t.img, alt: "", loading: "lazy", width: size, height: size }) : el("span", { className: "cover" });
    if (!t.preview) return img;
    const b = el("button", { type: "button", className: "cover-btn" }, [img]);
    b.setAttribute("aria-label", `Escuchar un fragmento de ${t.titulo}`); b.setAttribute("aria-pressed", "false");
    b.addEventListener("click", () => {
      if (previewBtn === b) return stopPreview();
      stopPreview(); music.pause();
      preview.src = t.preview; previewBtn = b; b.classList.add("playing"); b.setAttribute("aria-pressed", "true");
      preview.play().catch(stopPreview);
    });
    return b;
  }
  const FUENTE = { deezer: ["Canciones y fragmentos de ", "Deezer", "https://www.deezer.com"],
    itunes: ["Canciones y fragmentos de ", "Apple Music", "https://music.apple.com"], youtube: ["Vídeo de ", "YouTube", "https://www.youtube.com"] };
  function source(f) {
    const p = $("#songSource"), d = FUENTE[f];
    p.hidden = !d;
    if (d) p.replaceChildren(d[0], el("a", { href: d[2], target: "_blank", rel: "noopener", textContent: d[1] }));
  }
  async function recent() {
    try {
      const j = await api("api/musica/lista"), box = $("#playlistBox");
      if (!j.canciones.length) { box.hidden = true; return; }
      $("#recentList").replaceChildren(...j.canciones.map((t) => {
        const info = [el("b", { textContent: t.titulo }), el("small", { textContent: [t.artistas, t.nombre && `propuesta de ${t.nombre}`].filter(Boolean).join(", ") })];
        return el("li", { className: "track" }, [t.img ? el("img", { src: t.img, alt: "", loading: "lazy", width: 40, height: 40 }) : el("span", { className: "cover" }),
          t.url ? el("a", { href: t.url, target: "_blank", rel: "noopener" }, info) : el("span", {}, info)]);
      }));
      const link = $("#playlistLink");
      link.hidden = !j.playlist;
      if (j.playlist) link.href = j.playlist;
      box.hidden = false;
    } catch { /* la lista es un extra */ }
  }
  function musicUI(cfg) {
    const box = $("#musicBox"), form = $("#songForm");
    const gracias = (titulo, estado, repetida) => repetida ? `«${titulo}» ya estaba en la lista. ¡Buena elección!`
      : estado === "lista" ? `«${titulo}» ya está en la lista. ¡Gracias!` : `Apuntada «${titulo}». ¡Gracias!${cfg.youtube ? " Entrará en la lista en un rato." : ""}`;
    bindForm(form, "api/musica/propuesta", { keep: true, thanks: (d) => `Apuntada «${d.titulo}». ¿Alguna más?` });
    box.hidden = false; form.hidden = true;
    $("#manualOpen").addEventListener("click", () => { form.hidden = false; $("input", form).focus(); });
    const q = $("#songQ"), results = $("#songResults"), msg = $("#songMsg");
    let timer, seq = 0;
    function row(t) {
      const btn = el("button", { className: "add", type: "button", textContent: t.enLista ? "En la lista" : "Añadir" });
      btn.setAttribute("aria-pressed", String(Boolean(t.enLista)));
      btn.setAttribute("aria-label", `${t.enLista ? "Ya está en la lista" : "Añadir a la lista"}: ${t.titulo}`);
      btn.addEventListener("click", () => addSong(t, btn));
      return el("li", { className: "track" }, [cover(t, 48), el("div", { className: "track-info" }, [el("b", { textContent: t.titulo }), el("small", { textContent: t.artistas })]), btn]);
    }
    async function search() {
      const term = q.value.trim(), my = ++seq;
      if (term.length < 2) { results.replaceChildren(); return; }
      try {
        const j = await api("api/musica/buscar?q=" + encodeURIComponent(term));
        if (my !== seq) return;
        source(j.canciones.length ? j.fuente : "");
        results.replaceChildren(...(j.canciones.length ? j.canciones.map(row)
          : [el("li", { className: "empty", textContent: "No encontramos nada con eso. Prueba con otro nombre o escríbela a mano." })]));
      } catch (e) { if (my === seq) results.replaceChildren(el("li", { className: "empty", textContent: e.message })); }
    }
    async function suggest(seed) {
      const sbox = $("#songSuggest");
      try {
        const j = await api("api/musica/sugerencias" + (seed ? "?seed=" + encodeURIComponent(seed.id) : ""));
        if (!j.canciones.length) { sbox.hidden = true; return; }
        $("#suggestTitle").textContent = seed ? `Si te gusta «${seed.titulo}», quizá también…` : "Ideas para la pista";
        $("#suggestList").replaceChildren(...j.canciones.map(row));
        sbox.hidden = false;
      } catch { sbox.hidden = true; }
    }
    async function addSong(t, btn) {
      if (btn.getAttribute("aria-pressed") === "true") return;
      btn.disabled = true; btn.textContent = "Añadiendo…";
      try {
        const j = await api("api/musica/anadir", { id: t.id, nombre: $("#songNombre").value.trim() });
        btn.textContent = "En la lista"; btn.setAttribute("aria-pressed", "true");
        msg.className = "form-msg ok"; msg.textContent = gracias(t.titulo, j.estado, j.repetida);
        suggest(t.id.startsWith("dz:") ? t : null); recent();
      } catch (e) { btn.textContent = "Añadir"; msg.className = "form-msg"; msg.textContent = e.message; }
      finally { btn.disabled = false; }
    }
    q.addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(search, 320); });
    suggest(); recent();
  }

  /* ───────── regalo y textos que se cambian desde el panel ───────── */
  function applyConfig(cfg) {
    for (const p of $$("[data-t]")) { const v = cfg.textos && cfg.textos[p.dataset.t]; if (v) p.textContent = v; }
    if (cfg.musica) music.enable();
    $("#uploadBox").hidden = !cfg.subidaFotos;
    if (!cfg.iban) return;
    const iban = $("#iban"), btn = $("#copyIban"), msg = $("#ibanMsg");
    iban.textContent = cfg.iban;
    if (cfg.titular) { $("#titular").textContent = cfg.titular; $("#titular").hidden = false; }
    btn.hidden = false;
    btn.addEventListener("click", async () => {
      try { await navigator.clipboard.writeText(cfg.iban.replace(/\s+/g, "")); }
      catch { const r = document.createRange(); r.selectNodeContents(iban); getSelection().removeAllRanges(); getSelection().addRange(r); document.execCommand("copy"); }
      msg.className = "form-msg ok"; msg.textContent = "Número de cuenta copiado.";
    });
  }

  initIntro();
  const io = reveal();
  countdown();
  preboda(io);
  loadFotos();
  bindForm($("#rsvpForm"), "api/rsvp", {
    thanks: (d) => (d.asiste === "si" ? `Hemos recibido tu confirmación, ${first(d.nombre)}. ¡Qué ganas de verte!` : `Gracias por avisarnos, ${first(d.nombre)}. Te echaremos de menos.`),
  });
  $("#fotoInput").addEventListener("change", (e) => { if (e.target.files.length) upload(e.target.files); e.target.value = ""; });
  $("#masFotos").addEventListener("click", moreFotos);
  api("api/config").then((cfg) => { applyConfig(cfg); musicUI(cfg); }).catch(() => musicUI({}));
})();
