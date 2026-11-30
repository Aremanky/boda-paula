/* Panel de los novios */
(() => {
  "use strict";
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const el = (tag, props = {}, kids = []) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
  const fmt = (iso) => new Date(iso).toLocaleString("es-ES", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim();
  let D = null, firstLoad = true;

  async function call(method, url, body) {
    const r = await fetch(url, { method, headers: body ? { "Content-Type": "application/json" } : {}, body: body ? JSON.stringify(body) : undefined });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || "No se ha podido guardar. Prueba otra vez.");
    return j;
  }
  async function load() { D = await call("GET", "/admin/api/datos"); render(); }
  // si alguien responde varias veces con el mismo nombre, vale la última
  function latest(list) {
    const seen = new Set(), keep = new Set();
    for (let i = list.length - 1; i >= 0; i--) { const k = norm(list[i].nombre); if (!seen.has(k)) { seen.add(k); keep.add(list[i].id); } }
    return keep;
  }
  const pill = (v) => el("span", { className: "pill " + v, textContent: v === "si" ? "Sí" : "No" });
  const when = (r) => el("span", { className: "when", textContent: fmt(r.fecha) });
  function del(kind, r, label) {
    const b = el("button", { className: "danger", type: "button", textContent: "Borrar" });
    b.addEventListener("click", async () => {
      if (!confirm(`¿Borrar ${label}?`)) return;
      try { await call("DELETE", `/admin/api/${kind}/${r.id}`); await load(); } catch (e) { alert(e.message); }
    });
    return b;
  }
  function table(t, cols, rows, empty) {
    if (!rows.length) { t.replaceChildren(el("tbody", {}, [el("tr", {}, [el("td", { className: "empty", colSpan: cols.length, textContent: empty })])])); return; }
    t.replaceChildren(
      el("thead", {}, [el("tr", {}, cols.map((c) => el("th", { textContent: c.l })))]),
      el("tbody", {}, rows.map((r) => el("tr", { className: r._dup ? "dup" : "" }, cols.map((c) => {
        const td = el("td"), v = c.f(r);
        if (c.l) td.dataset.l = c.l;
        td.append(v instanceof Node ? v : String(v ?? ""));
        return td;
      })))));
  }

  function render() {
    stats(); invitados(); preboda(); musica(); fotos();
    if (firstLoad) { ajustes(); firstLoad = false; }
  }
  function stats() {
    const okR = latest(D.rsvp), okP = latest(D.preboda);
    const rs = D.rsvp.filter((r) => okR.has(r.id)), si = rs.filter((r) => r.asiste === "si");
    const acomp = si.filter((r) => r.acompanante).length;
    const pre = D.preboda.filter((r) => okP.has(r.id) && r.asiste === "si").reduce((n, r) => n + (r.personas || 1), 0);
    const items = [
      [si.length + acomp, "personas vienen", `${si.length} confirmaciones y ${acomp} acompañantes`],
      [rs.length - si.length, "no pueden venir"],
      [si.filter((r) => r.alergias).length, "con alergias"],
      [pre, "a la preboda"],
      [D.canciones.length, "canciones"],
      [D.fotos.invitados.length, "fotos de invitados"],
    ];
    $("#stats").replaceChildren(...items.map(([n, l, t]) => el("div", { className: "stat", title: t || "" }, [el("b", { textContent: n }), el("span", { textContent: l })])));
  }
  function invitados() {
    const ok = latest(D.rsvp), q = norm($("#qInv").value), f = $("#fInv").value;
    const rows = D.rsvp.slice().reverse().map((r) => ({ ...r, _dup: !ok.has(r.id) }))
      .filter((r) => (!f || r.asiste === f) && (!q || norm(`${r.nombre} ${r.alergias} ${r.acompanante}`).includes(q)));
    table($("#tInv"), [
      { l: "Nombre", f: (r) => r.nombre }, { l: "¿Viene?", f: (r) => pill(r.asiste) }, { l: "Acompañante", f: (r) => r.acompanante },
      { l: "Alergias", f: (r) => r.alergias }, { l: "Mensaje", f: (r) => r.mensaje }, { l: "Fecha", f: when },
      { l: "", f: (r) => del("rsvp", r, `la confirmación de ${r.nombre}`) },
    ], rows, D.rsvp.length ? "Nadie coincide con la búsqueda." : "Todavía no ha confirmado nadie. Las respuestas irán apareciendo aquí.");
  }
  function preboda() {
    $("#prebodaLink").value = D.enlacePreboda;
    const ok = latest(D.preboda);
    table($("#tPre"), [
      { l: "Nombre", f: (r) => r.nombre }, { l: "¿Viene?", f: (r) => pill(r.asiste) },
      { l: "Personas", f: (r) => (r.asiste === "si" ? r.personas : "") }, { l: "Fecha", f: when },
      { l: "", f: (r) => del("preboda", r, `la respuesta de ${r.nombre}`) },
    ], D.preboda.slice().reverse().map((r) => ({ ...r, _dup: !ok.has(r.id) })), "Todavía no ha respondido nadie a la preboda.");
  }
  async function act(msg, fn) {
    msg.className = "msg"; msg.textContent = "Un momento…";
    try { await fn(); await load(); } catch (e) { msg.className = "msg err"; msg.textContent = e.message; }
  }
  const ESTADOS = { lista: ["En la lista", "si"], pendiente: ["Pendiente", "pend"], error: ["Sin encontrar", "no"] };
  const hora = (t) => new Date(t).toLocaleString("es-ES", { weekday: "long", hour: "2-digit", minute: "2-digit" });
  function musica() {
    const y = D.youtube, msg = el("p", { className: "msg", role: "status" });
    const redirect = el("p", { className: "hint" }, ["En Google Cloud, la URI de redirección autorizada del cliente OAuth tiene que ser exactamente: ", el("code", { textContent: y.redirect })]);
    const kids = [el("h2", { textContent: "Lista de YouTube" })];
    if (!y.configurado) {
      kids.push(el("p", { textContent: "Falta configurar YouTube en el servidor (YOUTUBE_CLIENT_ID y YOUTUBE_CLIENT_SECRET en el archivo .env; los pasos están en el README). Mientras tanto, las canciones se guardan aquí abajo y entrarán solas en la lista cuando la conectéis." }), redirect);
    } else if (!y.conectado) {
      kids.push(el("p", { textContent: y.caducada
          ? "Google ha retirado el permiso. Suele pasar si la app de Google Cloud sigue en modo «Prueba» (caduca a los 7 días): publícala y vuelve a conectar."
          : "Conecta la cuenta de Google con la que tenéis YouTube. Google os pedirá permiso para gestionar vuestras listas." }),
        el("a", { className: "button", href: "/admin/youtube/login", textContent: "Conectar YouTube" }), redirect);
    } else {
      kids.push(el("p", { textContent: `Conectado con ${y.canal ? `el canal «${y.canal}»` : "vuestra cuenta de Google"}.` }));
      if (y.sinCanal) kids.push(el("p", { className: "msg err", textContent: "Esta cuenta aún no tiene canal de YouTube. Créalo en youtube.com (foto de perfil → Crear un canal) antes de crear la lista." }));
      if (y.playlist) {
        kids.push(el("p", {}, ["Las canciones de los invitados van entrando en ", el("a", { href: y.playlist.url, target: "_blank", rel: "noopener", textContent: y.playlist.nombre || "la lista" }), "."]));
        const cola = [];
        if (y.pendientes) cola.push(`${y.pendientes} ${y.pendientes === 1 ? "canción pendiente" : "canciones pendientes"}`);
        if (y.errores) cola.push(`${y.errores} sin encontrar en YouTube (pega su vídeo con «Cambiar vídeo»)`);
        if (y.cuotaHasta) cola.push(`el cupo gratuito de hoy está gastado; seguirá sola a partir del ${hora(y.cuotaHasta)}`);
        kids.push(el("p", { textContent: cola.length ? cola.join(" · ") + "." : "Todas las canciones están ya en la lista." }));
        if (y.aviso && !y.cuotaHasta) kids.push(el("p", { className: "msg err", textContent: y.aviso }));
      } else {
        kids.push(el("p", { textContent: "Falta elegir la lista. Lo más fácil es crear una nueva: será «no listada», solo la ve quien tenga el enlace." }));
      }
      const url = el("input", { placeholder: "Enlace de una lista vuestra (Compartir → Copiar enlace)" });
      const use = el("button", { type: "button", textContent: "Usar esta lista" });
      const crear = el("button", { type: "button", className: y.playlist ? "ghost" : "", textContent: "Crear una lista nueva" });
      const off = el("button", { type: "button", className: "danger", textContent: "Desconectar YouTube" });
      use.addEventListener("click", () => act(msg, () => call("POST", "/admin/api/youtube/lista", { url: url.value.trim() })));
      crear.addEventListener("click", () => act(msg, () => call("POST", "/admin/api/youtube/lista", { crear: true, nombre: "Boda Paula & Enrique" })));
      off.addEventListener("click", () => { if (confirm("¿Desconectar YouTube? Las canciones nuevas se guardarán, pero no entrarán en la lista hasta que lo conectéis otra vez.")) act(msg, () => call("POST", "/admin/api/youtube/desconectar")); });
      kids.push(el("div", { className: "bar" }, [url, use, crear]));
      if (y.playlist && (y.pendientes || y.errores)) {
        const sync = el("button", { type: "button", className: "ghost", textContent: y.errores ? "Reintentar las pendientes y las no encontradas" : "Meter ya las pendientes" });
        sync.addEventListener("click", () => act(msg, async () => {
          const r = await call("POST", "/admin/api/youtube/sincronizar", { errores: true });
          if (r.aviso) throw new Error(r.aviso);
        }));
        kids.push(el("div", { className: "bar" }, [sync]));
      }
      kids.push(msg, el("div", { className: "bar" }, [off]));
    }
    $("#ytBox").replaceChildren(...kids);
    const ul = $("#songs");
    if (!D.canciones.length) { ul.replaceChildren(el("li", { className: "empty", textContent: "Todavía no hay canciones propuestas." })); return; }
    ul.replaceChildren(...D.canciones.map((c) => {
      const [label, cls] = ESTADOS[c.estado] || ESTADOS.pendiente;
      const ver = c.ytVideo ? `https://www.youtube.com/watch?v=${c.ytVideo}` : "https://www.youtube.com/results?search_query=" + encodeURIComponent(`${c.titulo} ${c.artistas || ""}`.trim());
      const cambiar = el("button", { type: "button", className: "ghost small", textContent: "Cambiar vídeo" });
      cambiar.addEventListener("click", async () => {
        const v = prompt(`Pega el enlace del vídeo de YouTube para «${c.titulo}»:`);
        if (!v) return;
        try { await call("PATCH", `/admin/api/canciones/${c.id}`, { video: v.trim() }); await load(); } catch (e) { alert(e.message); }
      });
      return el("li", {}, [
        c.img ? el("img", { src: c.img, alt: "", loading: "lazy" }) : el("span", { className: "cover" }),
        el("div", {}, [el("b", { textContent: c.titulo }),
          el("small", { textContent: [c.artistas, c.nombre && `propuesta de ${c.nombre}`, c.fuente === "manual" && "escrita a mano", fmt(c.fecha)].filter(Boolean).join(" · ") }),
          el("span", { className: "pill " + cls, textContent: label, title: c.error || "" })]),
        el("div", { className: "acts" }, [el("a", { className: "ghost small", href: ver, target: "_blank", rel: "noopener", textContent: c.ytVideo ? "Ver vídeo" : "Buscar en YouTube" }),
          cambiar, del("canciones", c, `«${c.titulo}»${c.ytItem ? " (también se quita de la lista de YouTube)" : ""}`)])]);
    }));
  }
  function ph(f, guest) {
    const tools = [el("span", { textContent: guest ? f.nombre || "Sin nombre" : "" })];
    if (guest) {
      const v = el("button", { type: "button", className: "ghost", textContent: f.visible ? "Ocultar" : "Publicar" });
      v.addEventListener("click", async () => { try { await call("PATCH", `/admin/api/fotos/${f.id}`, { visible: !f.visible }); await load(); } catch (e) { alert(e.message); } });
      tools.push(v);
    }
    tools.push(del("fotos", f, "esta foto"));
    return el("figure", { className: "ph" + (f.visible ? "" : " hidden") }, [
      el("a", { href: f.src, target: "_blank", rel: "noopener" }, [el("img", { src: f.mini, alt: "", loading: "lazy" })]), el("div", {}, tools)]);
  }
  function fotos() {
    $("#optSubida").checked = D.ajustes.subidaFotos;
    $("#optModerar").checked = D.ajustes.moderarFotos;
    $("#gPareja").replaceChildren(...(D.fotos.pareja.length ? D.fotos.pareja.map((f) => ph(f, false))
      : [el("p", { className: "hint", textContent: "Aún no habéis subido ninguna. Mientras tanto, la web enseña cuatro huecos." })]));
    $("#gInv").replaceChildren(...(D.fotos.invitados.length ? D.fotos.invitados.map((f) => ph(f, true))
      : [el("p", { className: "hint", textContent: "Aún no hay fotos de invitados." })]));
  }
  function ajustes() {
    for (const inp of $("#fAjustes").elements) {
      if (!inp.name) continue;
      inp.value = inp.name.startsWith("t.") ? D.ajustes.textos[inp.name.slice(2)] ?? "" : D.ajustes[inp.name] ?? "";
    }
  }

  // fotos de los novios: se reducen en el navegador antes de subirlas
  async function decode(file) {
    try { return await createImageBitmap(file); } catch { /* por <img> */ }
    return new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ko(new Error(`No se ha podido leer ${file.name}. Prueba en JPG.`)); i.src = URL.createObjectURL(file); });
  }
  function toJpeg(src, max, q) {
    const k = Math.min(1, max / Math.max(src.width, src.height));
    const c = el("canvas", { width: Math.round(src.width * k), height: Math.round(src.height * k) });
    c.getContext("2d").drawImage(src, 0, 0, c.width, c.height);
    return { data: c.toDataURL("image/jpeg", q), w: c.width, h: c.height };
  }
  $("#upPareja").addEventListener("change", async (e) => {
    const files = [...e.target.files], msg = $("#upMsg");
    e.target.value = "";
    for (const [i, f] of files.entries()) {
      msg.className = "msg"; msg.textContent = `Subiendo ${i + 1} de ${files.length}…`;
      try {
        const s = await decode(f), big = toJpeg(s, 2048, 0.86), mini = toJpeg(s, 720, 0.8);
        await call("POST", "/admin/api/fotos", { img: big.data, mini: mini.data, w: big.w, h: big.h });
      } catch (err) { msg.className = "msg err"; msg.textContent = err.message; await load(); return; }
    }
    msg.textContent = files.length === 1 ? "Foto subida." : `${files.length} fotos subidas.`;
    await load();
  });
  for (const [id, key] of [["optSubida", "subidaFotos"], ["optModerar", "moderarFotos"]]) {
    $("#" + id).addEventListener("change", async (e) => {
      try { await call("POST", "/admin/api/ajustes", { [key]: e.target.checked }); D.ajustes[key] = e.target.checked; }
      catch (err) { alert(err.message); e.target.checked = !e.target.checked; }
    });
  }
  $("#fAjustes").addEventListener("submit", async (e) => {
    e.preventDefault();
    const msg = $(".msg", e.target), body = { textos: {} };
    for (const inp of e.target.elements) {
      if (!inp.name) continue;
      if (inp.name.startsWith("t.")) body.textos[inp.name.slice(2)] = inp.value; else body[inp.name] = inp.value;
    }
    msg.className = "msg"; msg.textContent = "Guardando…";
    try { await call("POST", "/admin/api/ajustes", body); msg.textContent = "Guardado. Ya se ve en la web."; await load(); }
    catch (err) { msg.className = "msg err"; msg.textContent = err.message; }
  });
  $("#copyPreboda").addEventListener("click", async (e) => {
    try { await navigator.clipboard.writeText($("#prebodaLink").value); e.target.textContent = "Copiado"; setTimeout(() => (e.target.textContent = "Copiar"), 2000); }
    catch { $("#prebodaLink").select(); }
  });
  $("#newPreboda").addEventListener("click", async () => {
    if (!confirm("Se creará un enlace nuevo y el anterior dejará de funcionar. ¿Seguro?")) return;
    try { await call("POST", "/admin/api/clave-preboda"); await load(); } catch (e) { alert(e.message); }
  });
  $("#qInv").addEventListener("input", invitados);
  $("#fInv").addEventListener("change", invitados);

  function tab() {
    const id = location.hash.slice(1);
    const name = ["invitados", "preboda", "musica", "fotos", "ajustes"].includes(id) ? id : "invitados";
    $$(".panel").forEach((p) => p.classList.toggle("on", p.id === "p-" + name));
    $$(".tabs a").forEach((a) => a.setAttribute("aria-selected", String(a.hash === "#" + name)));
  }
  addEventListener("hashchange", tab);
  tab();
  load().catch((e) => $("main").prepend(el("p", { className: "msg err", textContent: e.message })));
})();
