// Resultados en barras. Fuente: ficha del artículo de Wikipedia (API pública). No es una fuente oficial.
const RES = (() => {
  const TITLE = "Elecciones generales de España de 2026";
  const API = "https://es.wikipedia.org/w/api.php?action=query&prop=revisions&rvprop=content%7Ctimestamp&rvslots=main&format=json&formatversion=2&redirects=1&origin=*&titles=";
  const OPEN = Date.UTC(2026, 10, 29, 19, 0);   // 20:00 hora peninsular: antes no puede haber escrutinio
  const KEY = "pe-resultados";
  const ALIAS = { vox: "VOX", sumar: "FA", frenteamplio: "FA", esquerrarepublicana: "ERC", podemos: "POD", compromis: "CFV", adelanteandalucia: "AA", junts: "JXC", juntsxcat: "JXC", ehbildu: "BIL", bildu: "BIL", eajpnv: "PNV", coalicioncanaria: "CC", cca: "CC" };
  const norm = s => s.toLowerCase().normalize("NFD").replace(/[^a-z0-9]/g, "");

  const clean = s => (s || "")
    .replace(/<!--[\s\S]*?-->/g, "").replace(/<ref[^>]*\/>/g, "").replace(/<ref[\s\S]*?<\/ref>/g, "")
    .replace(/\{\{\s*(?:formatnum:|nts\|)\s*([^{}|]+)[^{}]*\}\}/gi, "$1")
    .replace(/\{\{[^{}]*\}\}/g, "").replace(/\[\[(?:[^\]|]*\|)?([^\]|]*)\]\]/g, "$1")
    .replace(/<[^>]+>/g, " ").replace(/'{2,}/g, "").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
  const int = s => { const m = clean(s).match(/^\d[\d. ]*/); return m ? +m[0].replace(/\D/g, "") : null; };
  const dec = s => { const m = clean(s).match(/^(\d{1,3})(?:[.,](\d+))?\s*%?/); return m && +m[1] <= 100 ? +(m[1] + "." + (m[2] || 0)) : null; };

  // Parámetros de primer nivel de {{Ficha de elección ...}}
  function params(wiki) {
    const start = wiki.search(/\{\{\s*Ficha de elecci/i); if (start < 0) return null;
    const out = {}; let depth = 0, link = 0, cur = "";
    const push = () => { const i = cur.indexOf("="); if (i > 0) out[cur.slice(0, i).trim()] = cur.slice(i + 1).trim(); cur = ""; };
    for (let i = start; i < wiki.length; i++) {
      if (wiki.startsWith("<!--", i)) { const e = wiki.indexOf("-->", i); i = e < 0 ? wiki.length : e + 2; continue; }
      const two = wiki.substr(i, 2);
      if (two === "{{") { depth++; if (depth > 1) cur += two; i++; continue; }
      if (two === "}}") { depth--; if (!depth) { push(); return out; } cur += two; i++; continue; }
      if (two === "[[") { link++; cur += two; i++; continue; }
      if (two === "]]") { link--; cur += two; i++; continue; }
      if (wiki[i] === "|" && depth === 1 && !link) { push(); continue; }
      cur += wiki[i];
    }
    return null;
  }

  function parse(wiki) {
    const p = params(wiki); if (!p) throw new Error("no encuentro la ficha de resultados");
    const validos = int(p.validos), list = [];
    for (let n = 1; n <= 40; n++) {
      const name = clean(p["partido" + n]); if (!name) continue;
      const votos = int(p["votos" + n]), esc = int(p["diputados" + n]);
      let pct = dec(p["porcentaje" + n]);
      if (pct === null && votos !== null && validos) pct = Math.round(votos / validos * 10000) / 100;
      if (votos === null && esc === null && pct === null) continue;
      list.push({ name, votos, esc, pct });
    }
    // el artículo lo puede editar cualquiera: se descartan cifras imposibles
    const sum = k => list.reduce((a, x) => a + (x[k] || 0), 0);
    if (sum("esc") > 350 || sum("pct") > 101) throw new Error("las cifras de la fuente no cuadran; prueba en unos minutos");
    list.sort((a, b) => (b.esc ?? -1) - (a.esc ?? -1) || (b.pct ?? b.votos ?? 0) - (a.pct ?? a.votos ?? 0));
    return { list, participacion: dec(p["participación"]) };
  }

  function colorOf(name) {
    const k = norm(name), parties = typeof PARTIES !== "undefined" ? PARTIES : [];
    const p = parties.find(x => norm(x.id) === k || x.id === ALIAS[k] || norm(x.name) === k);
    return p ? p.color : "#78909c";
  }

  async function fetchResults() {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 20000);
    try {
      const r = await fetch(API + encodeURIComponent(TITLE) + "&_=" + Date.now(), { cache: "no-store", signal: ctl.signal });
      if (!r.ok) throw new Error("la fuente respondió " + r.status);
      const rev = (await r.json()).query.pages[0].revisions[0];
      return Object.assign(parse(rev.slots.main.content), { edited: rev.timestamp, read: new Date().toISOString() });
    } finally { clearTimeout(t); }
  }

  const el = (tag, css, text) => { const e = document.createElement(tag); if (css) e.style.cssText = css; if (text !== undefined) e.textContent = text; return e; };
  const num = (x, d) => x.toLocaleString("es-ES", { minimumFractionDigits: d, maximumFractionDigits: d, useGrouping: "always" });
  const hora = iso => new Date(iso).toLocaleString("es-ES", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

  function render(box, d) {
    box.textContent = "";
    if (!d.list.length) { box.appendChild(el("p", "margin:8px 0 0", "Todavía no hay resultados publicados. Vuelve a pulsar en unos minutos.")); return; }
    if (d.participacion !== null) box.appendChild(el("p", "margin:10px 0 0;font-weight:700", "Participación: " + num(d.participacion, 2) + " %"));
    const hasPct = d.list.some(x => x.pct !== null), key = hasPct ? "pct" : "esc";
    const max = Math.max(...d.list.map(x => x[key] || 0)) || 1;
    for (const x of d.list) {
      const row = el("div", "margin-top:10px"), head = el("div", "display:flex;justify-content:space-between;gap:8px;font-size:.9rem");
      head.appendChild(el("b", "", x.name));
      head.appendChild(el("span", "text-align:right", [x.pct !== null ? num(x.pct, 2) + " %" : null, x.esc !== null ? x.esc + (x.esc === 1 ? " escaño" : " escaños") : null].filter(Boolean).join(" · ")));
      const track = el("div", "height:16px;border-radius:8px;background:rgba(127,127,127,.22);margin-top:4px;overflow:hidden");
      const bar = el("div", "height:100%;width:0;border-radius:8px;transition:width .9s ease;background:" + colorOf(x.name));
      track.appendChild(bar); row.appendChild(head); row.appendChild(track);
      if (x.votos !== null) row.appendChild(el("div", "font-size:.72rem;opacity:.65", num(x.votos, 0) + " votos"));
      box.appendChild(row);
      setTimeout(() => { bar.style.width = Math.max(1, (x[key] || 0) / max * 100) + "%"; }, 30);
    }
    box.appendChild(el("p", "font-size:.75rem;opacity:.7;margin:12px 0 0", "Fuente: Wikipedia (no oficial, la edita cualquiera). Última edición: " + hora(d.edited) + " · Consultado: " + hora(d.read) + ". Mayoría absoluta: 176 escaños."));
  }

  function init() {
    const btn = document.getElementById("resbtn"), box = document.getElementById("resbox"), msg = document.getElementById("resmsg");
    try { const old = JSON.parse(localStorage.getItem(KEY)); if (old) render(box, old); } catch (e) {}
    btn.onclick = async () => {
      if (Date.now() < OPEN) { msg.textContent = "Aún no hay escrutinio: empieza al cerrar los colegios (datos a partir de las 21:00 del 29-N, hora peninsular)."; return; }
      btn.disabled = true; msg.textContent = "Sincronizando…";
      try {
        const d = await fetchResults(); render(box, d); msg.textContent = "";
        if (d.list.length) { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch (e) {} }
      } catch (e) { msg.textContent = "No se pudo sincronizar: " + (e.name === "AbortError" || e.name === "TypeError" ? "sin conexión" : e.message) + "."; }
      btn.disabled = false;
    };
  }
  return { parse, fetchResults, render, init };
})();
if (typeof document !== "undefined" && document.getElementById("resbtn")) RES.init();
