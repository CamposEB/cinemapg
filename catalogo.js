"use strict";
const $ = (s) => document.querySelector(s);
const KEY = "cinemapg-catalogo-v1";
const STATUS = ["Assistindo", "Concluído", "Pausado", "Não Iniciado", "Cancelado"];
const ROTULOS = { "Assistindo": "Continuar assistindo", "Concluído": "Concluídos", "Pausado": "Pausados", "Não Iniciado": "Não iniciados", "Cancelado": "Cancelados" };
let perfil = localStorage.getItem(KEY + "-perfil") || "";
let tipoAtivo = "Todos";
let itens = carregar();

function carregar() {
  const seed = window.CINEMAPG_SEED || [];
  try {
    const salvo = JSON.parse(localStorage.getItem(KEY) || "null");
    if (Array.isArray(salvo)) {
      /* completa pôsteres novos da base em quem já tinha dados salvos no aparelho */
      const posterSeed = new Map(seed.map((i) => [i.id, i.poster]));
      return salvo.map((i) => (i.poster ? i : { ...i, poster: posterSeed.get(i.id) || "" }));
    }
  } catch (e) { /* usa a base inicial */ }
  return seed.slice();
}

/* Pôster via TMDB no servidor (Cloudflare Pages Function /api/poster).
   A chave fica só no secret da Cloudflare; sem Function ou sem chave,
   o card mantém as iniciais como fallback, sem erro na tela. */
let apiPosterIndisponivel = false;
const posterTentado = new Set();
async function completarPosters(lista) {
  if (apiPosterIndisponivel) return;
  const cache = JSON.parse(localStorage.getItem(KEY + "-posters") || "{}");
  let mudou = false;
  for (const i of lista) {
    if (i.poster || posterTentado.has(i.id)) continue;
    if (cache[i.id]) { i.poster = cache[i.id]; mudou = true; continue; }
    posterTentado.add(i.id);
    try {
      const r = await fetch(`api/poster?titulo=${encodeURIComponent(i.titulo)}&tipo=${encodeURIComponent(i.tipo)}`);
      if (!r.ok) { apiPosterIndisponivel = true; break; }
      const d = await r.json();
      if (d.poster) { i.poster = d.poster; cache[i.id] = d.poster; mudou = true; }
    } catch (e) { apiPosterIndisponivel = true; break; }
  }
  if (mudou) {
    localStorage.setItem(KEY + "-posters", JSON.stringify(cache));
    render();
  }
}
function salvar() { localStorage.setItem(KEY, JSON.stringify(itens)); }
function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
function esc(s) { return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
function num(v) { const n = parseFloat(String(v ?? "").replace(",", ".")); return Number.isFinite(n) ? n : null; }
function estrelas(v) {
  const n = num(v); if (n === null) return "sem nota";
  const cheias = Math.max(0, Math.min(5, Math.floor(n)));
  return "⭐".repeat(cheias) + " " + String(v).replace(".", ",");
}
function normalizarStatus(s) {
  const t = String(s || "").toLowerCase();
  if (t.includes("conclu")) return "Concluído";
  if (t.includes("assist")) return "Assistindo";
  if (t.includes("paus")) return "Pausado";
  if (t.includes("cancel")) return "Cancelado";
  return "Não Iniciado";
}
function normalizarTipo(s) {
  const t = String(s || "").toLowerCase();
  if (t.includes("anime")) return "Anime";
  if (t.includes("dorama")) return "Dorama";
  if (t.includes("sér") || t.includes("ser")) return "Série";
  return "Filme";
}

function mostrar(id) {
  document.querySelectorAll(".screen").forEach((el) => el.classList.toggle("active", el.id === id));
  window.scrollTo(0, 0);
}
const semMovimento = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
$("#entrar").onclick = () => {
  const abertura = $("#abertura");
  if (semMovimento || abertura.classList.contains("saindo")) { mostrar("perfis"); return; }
  abertura.classList.add("saindo");
  setTimeout(() => { mostrar("perfis"); abertura.classList.remove("saindo"); }, 380);
};
document.querySelectorAll(".profile").forEach((b) => b.onclick = () => {
  perfil = b.dataset.profile;
  localStorage.setItem(KEY + "-perfil", perfil);
  const foto = perfil === "Pucca" ? "assets/perfil/avatar.jpg" : "assets/perfil/garu.svg";
  $("#mini-profile").innerHTML = `<img src="${foto}" alt="">`;
  $("#mini-profile").title = "Perfil: " + perfil;
  $("#perfil-menu-nome").textContent = perfil;
  fecharMenu();
  render(); mostrar("app");
});
$("#trocar-perfil").onclick = () => { fecharMenu(); mostrar("perfis"); };
$("#logo-inicio").onclick = () => {
  tipoAtivo = "Todos";
  document.querySelectorAll("#tabs button").forEach((x) => x.classList.toggle("on", x.dataset.tipo === "Todos"));
  render(); window.scrollTo({ top: 0, behavior: semMovimento ? "auto" : "smooth" });
};

/* Topo transparente sobre o hero, sólido ao rolar */
const topbar = $("#topbar");
addEventListener("scroll", () => topbar.classList.toggle("rolou", scrollY > 24), { passive: true });

/* Busca que expande a partir do ícone */
const buscaBox = $("#busca-box");
function abrirBusca() {
  buscaBox.classList.add("aberta"); topbar.classList.add("busca-aberta");
  $("#busca-abrir").setAttribute("aria-expanded", "true");
  $("#busca").focus();
}
function fecharBusca() {
  buscaBox.classList.remove("aberta"); topbar.classList.remove("busca-aberta");
  $("#busca-abrir").setAttribute("aria-expanded", "false");
  if ($("#busca").value) { $("#busca").value = ""; render(); }
}
$("#busca-abrir").onclick = () => buscaBox.classList.contains("aberta") ? $("#busca").focus() : abrirBusca();
$("#busca-fechar").onclick = fecharBusca;
$("#busca").addEventListener("keydown", (e) => { if (e.key === "Escape") fecharBusca(); });

/* Menu do perfil: trocar de perfil, importar, exportar, filtro */
function fecharMenu() {
  $("#perfil-menu").hidden = true;
  topbar.classList.remove("menu-aberto");
  $("#mini-profile").setAttribute("aria-expanded", "false");
}
$("#mini-profile").onclick = (e) => {
  e.stopPropagation();
  const abrir = $("#perfil-menu").hidden;
  $("#perfil-menu").hidden = !abrir;
  topbar.classList.toggle("menu-aberto", abrir);
  $("#mini-profile").setAttribute("aria-expanded", String(abrir));
};
document.addEventListener("click", (e) => { if (!e.target.closest(".perfil-menu-box")) fecharMenu(); });

$("#tabs").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-tipo]"); if (!b) return;
  tipoAtivo = b.dataset.tipo;
  document.querySelectorAll("#tabs button").forEach((x) => x.classList.toggle("on", x === b));
  render();
});
$("#busca").oninput = render;
$("#filtro-plataforma").onchange = render;

function filtrados() {
  const q = $("#busca").value.trim().toLowerCase();
  const plat = $("#filtro-plataforma").value;
  return itens.filter((i) =>
    (tipoAtivo === "Todos" || i.tipo === tipoAtivo) &&
    (!plat || i.plataforma === plat) &&
    (!q || i.titulo.toLowerCase().includes(q)));
}

function render() {
  const plats = [...new Set(itens.map((i) => i.plataforma).filter(Boolean))].sort();
  const sel = $("#filtro-plataforma"), atual = sel.value;
  sel.innerHTML = '<option value="">Todas</option>' + plats.map((p) => `<option ${p === atual ? "selected" : ""}>${esc(p)}</option>`).join("");

  const tipos = ["Filme", "Série", "Anime", "Dorama"];
  $("#dashboard").innerHTML =
    tipos.map((t) => `<span class="stat"><b>${itens.filter((i) => i.tipo === t).length}</b>${t === "Filme" ? "Filmes" : t + "s"}</span>`).join("") +
    `<span class="stat"><b>${itens.length}</b>Total</span>` +
    `<span class="stat"><b>${itens.filter((i) => i.status === "Concluído").length}</b>Concluídos</span>`;
  document.body.classList.toggle("buscando", Boolean($("#busca").value.trim()));
  renderHero();

  const lista = filtrados();
  $("#vazio").hidden = lista.length > 0;
  $("#fileiras").innerHTML = STATUS.map((st) => {
    const doStatus = lista.filter((i) => i.status === st);
    if (!doStatus.length) return "";
    return `<section class="fileira"><h3>${ROTULOS[st]}</h3><div class="trilho">${doStatus.map(card).join("")}</div></section>`;
  }).join("");
  document.querySelectorAll(".card").forEach((c) => c.onclick = () => detalhe(c.dataset.id));
  completarPosters(lista);
}

function notaCurta(v) { return num(v) === null ? "sem nota" : "★ " + String(v).replace(".", ","); }
function card(i) {
  const poster = i.poster
    ? `<div class="poster"><img src="${esc(i.poster)}" alt="" loading="lazy" onerror="this.parentNode.textContent='${esc(i.titulo.slice(0, 2).toUpperCase())}'"></div>`
    : `<div class="poster">${esc(i.titulo.slice(0, 2).toUpperCase())}</div>`;
  return `<button class="card" data-id="${i.id}" aria-label="${esc(i.titulo)}">${poster}
    <span class="card-info">
      <b>${esc(i.titulo)}</b>
      <span class="meta">${esc(i.tipo)}${i.plataforma ? " · " + esc(i.plataforma) : ""}${i.temporada ? " · " + esc(i.temporada) : ""}</span>
      <span class="notas"><span class="${perfil === "Pucca" ? "destaque" : ""}">Pucca ${notaCurta(i.notaPucca)}</span> · <span class="${perfil === "Garu" ? "destaque" : ""}">Garu ${notaCurta(i.notaGaru)}</span></span>
    </span></button>`;
}

const ICONE_PLAY = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3.8v16.4c0 .9 1 1.5 1.8 1L21 13a1.2 1.2 0 0 0 0-2L7.8 2.8C7 2.3 6 2.9 6 3.8Z"/></svg>';
const ICONE_INFO = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm-1.2 8h2.4v8h-2.4Zm0-4h2.4v2.4h-2.4Z"/></svg>';

/* Hero estilo Netflix: destaque é o que estão assistindo, senão a melhor nota dos dois */
function destaque() {
  const doTipo = itens.filter((i) => tipoAtivo === "Todos" || i.tipo === tipoAtivo);
  const assistindo = doTipo.find((i) => i.status === "Assistindo" && i.poster);
  if (assistindo) return assistindo;
  const media = (i) => { const a = num(i.notaPucca), b = num(i.notaGaru); return a === null && b === null ? -1 : ((a || 0) + (b || 0)) / ((a !== null) + (b !== null)); };
  return doTipo.filter((i) => i.poster).sort((x, y) => media(y) - media(x))[0] || doTipo[0] || null;
}
function fundoGrande(i) {
  return i && i.poster ? i.poster.replace("/w500/", "/w780/") : "assets/catalogo/capa.jpg";
}
function renderHero() {
  const i = destaque();
  const hero = $("#hero");
  if (!i) {
    hero.innerHTML = `<img class="hero-bg" src="assets/catalogo/capa.jpg" alt="" onerror="this.remove()">
      <div class="hero-text"><p class="hero-kicker"><b>P</b> Pucca &amp; Garu</p>
      <h2>Nosso catálogo</h2>
      <p class="hero-desc">Filmes, séries, animes e doramas, com status e a nota dos dois.</p></div>`;
    return;
  }
  const generos = [i.genero, i.genero2].filter(Boolean).join(" · ");
  hero.innerHTML = `
    <img class="hero-bg" src="${esc(fundoGrande(i))}" alt="" onerror="this.onerror=null;this.src='assets/catalogo/capa.jpg'">
    <div class="hero-text">
      <p class="hero-kicker"><b>P</b> Pucca &amp; Garu</p>
      <h2>${esc(i.titulo)}</h2>
      <p class="hero-meta">
        ${i.status === "Assistindo" ? '<span class="match">Continuar assistindo</span>' : `<span class="match">${esc(ROTULOS[i.status] || i.status)}</span>`}
        <span>${esc(i.tipo)}</span>
        ${i.plataforma ? `<span class="tag">${esc(i.plataforma)}</span>` : ""}
        ${i.temporada ? `<span>${esc(i.temporada)}</span>` : ""}
      </p>
      ${generos ? `<p class="hero-desc">${esc(generos)}. Nota da Pucca ${estrelas(i.notaPucca)} e do Garu ${estrelas(i.notaGaru)}.</p>` : ""}
      <div class="hero-btns">
        <a class="btn btn-play" target="_blank" rel="noopener" href="${linkPlataforma(i)}">${ICONE_PLAY} Assistir</a>
        <button class="btn btn-info" id="hero-info">${ICONE_INFO} Mais informações</button>
      </div>
    </div>`;
  hero.querySelector("#hero-info").onclick = () => detalhe(i.id);
}

function linkPlataforma(i) {
  const q = encodeURIComponent(i.titulo), p = (i.plataforma || "").toLowerCase();
  if (p.includes("netflix")) return "https://www.netflix.com/search?q=" + q;
  if (p.includes("prime")) return "https://www.primevideo.com/search/ref=atv_nb_sr?phrase=" + q;
  if (p.includes("crunchyroll")) return "https://www.crunchyroll.com/search?q=" + q;
  if (p.includes("disney")) return "https://www.disneyplus.com/search?q=" + q;
  if (p.includes("max") || p.includes("hbo")) return "https://play.max.com/search?q=" + q;
  return "https://www.google.com/search?q=" + q + "+assistir";
}

function detalhe(id) {
  const i = itens.find((x) => x.id === id); if (!i) return;
  const d = $("#detalhe");
  d.innerHTML = `
    <div class="modal-scroll">
    <button class="icon-btn detalhe-fechar" id="d-fechar" aria-label="Fechar">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.4 5 12 10.6 17.6 5 19 6.4 13.4 12l5.6 5.6-1.4 1.4L12 13.4 6.4 19 5 17.6 10.6 12 5 6.4Z"/></svg>
    </button>
    <div class="detalhe-topo">
      <img src="${esc(fundoGrande(i))}" alt="" onerror="this.onerror=null;this.src='assets/catalogo/capa.jpg'">
      <div class="detalhe-topo-texto">
        <h3>${esc(i.titulo)}</h3>
        <div class="hero-btns">
          <a class="btn btn-play" target="_blank" rel="noopener" href="${linkPlataforma(i)}">${ICONE_PLAY} Assistir${i.plataforma ? " no " + esc(i.plataforma) : ""}</a>
          <a class="btn btn-info" target="_blank" rel="noopener" href="https://rave.io/">Assistir juntos no Rave</a>
        </div>
      </div>
    </div>
    <div class="modal-corpo">
      <p class="detalhe-meta">
        <span class="match">${esc(ROTULOS[i.status] || i.status)}</span>
        <span>${esc(i.tipo)}</span>
        ${i.plataforma ? `<span class="tag">${esc(i.plataforma)}</span>` : ""}
        ${i.temporada ? `<span>${esc(i.temporada)}</span>` : ""}
        ${i.data ? `<span>Concluído em: ${esc(i.data)}</span>` : ""}
      </p>
      <p class="detalhe-notas">
        <span class="${perfil === "Pucca" ? "destaque" : ""}">Pucca: <b>${estrelas(i.notaPucca)}</b></span><br>
        <span class="${perfil === "Garu" ? "destaque" : ""}">Garu: <b>${estrelas(i.notaGaru)}</b></span>
      </p>
      <div class="chips">
        ${i.genero ? `<span class="chip">${esc(i.genero)}</span>` : ""}${i.genero2 ? `<span class="chip">${esc(i.genero2)}</span>` : ""}
      </div>
      <p class="hint">O botão do Rave abre o app/site; a sala é criada lá dentro, o Rave não permite criar sala por site externo.</p>
      <div class="modal-btns">
        <span class="spacer"></span>
        <button class="btn btn-ghost" id="d-editar">Editar</button>
      </div>
    </div>
    </div>`;
  d.showModal();
  d.querySelector("#d-fechar").onclick = () => d.close();
  d.querySelector("#d-editar").onclick = () => { d.close(); editar(i); };
}

/* Modais: fechar tocando fora (backdrop) e com Esc, sem perder o que foi digitado */
function fecharAoTocarFora(dialogo, aoFechar) {
  dialogo.addEventListener("click", (e) => {
    const r = dialogo.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) aoFechar();
  });
}
let editorInicial = "";
function editorAlterado() {
  return JSON.stringify([...new FormData($("#form")).entries()]) !== editorInicial;
}
function fecharEditor() {
  if (editorAlterado() && !confirm("Você fez alterações sem salvar. Descartar e fechar?")) return;
  $("#editor").close();
}
fecharAoTocarFora($("#editor"), fecharEditor);
fecharAoTocarFora($("#detalhe"), () => $("#detalhe").close());
$("#editor").addEventListener("cancel", (e) => {
  if (editorAlterado() && !confirm("Você fez alterações sem salvar. Descartar e fechar?")) e.preventDefault();
});

function editar(i) {
  fecharMenu();
  const f = $("#form");
  $("#editor-titulo").textContent = i ? "Editar título" : "Novo título";
  $("#excluir").hidden = !i;
  const v = i || { id: "", titulo: "", tipo: "Filme", status: "Não Iniciado", genero: "", genero2: "", temporada: "", plataforma: "", notaPucca: "", notaGaru: "", data: "", poster: "" };
  Object.keys(v).forEach((k) => { if (f.elements[k]) f.elements[k].value = v[k] ?? ""; });
  editorInicial = JSON.stringify([...new FormData(f).entries()]);
  $("#editor .modal-scroll").scrollTop = 0;
  $("#editor").showModal();
}
$("#novo").onclick = () => editar(null);
$("#cancelar").onclick = fecharEditor;
$("#editor-fechar").onclick = fecharEditor;
$("#excluir").onclick = () => {
  const id = $("#form").elements.id.value;
  if (confirm("Excluir este título do catálogo?")) {
    itens = itens.filter((x) => x.id !== id); salvar(); render(); $("#editor").close();
  }
};
$("#form").addEventListener("submit", (e) => {
  e.preventDefault();
  const fd = new FormData(e.target), o = Object.fromEntries(fd.entries());
  o.tipo = normalizarTipo(o.tipo); o.status = normalizarStatus(o.status);
  if (o.id) itens = itens.map((x) => x.id === o.id ? { ...x, ...o } : x);
  else itens.push({ ...o, id: uid() });
  salvar(); render(); $("#editor").close();
});

/* Importação: colar A:L da aba Lista (TSV) ou CSV */
function importarTexto(texto) {
  const linhas = texto.split(/\r?\n/).filter((l) => l.trim());
  let ok = 0;
  for (const linha of linhas) {
    const sep = linha.includes("\t") ? "\t" : (linha.includes(";") ? ";" : ",");
    const c = linha.split(sep).map((x) => x.trim());
    if (!c[0] || /^t[íi]tulo$/i.test(c[0])) continue;
    const item = {
      id: uid(), titulo: c[0], tipo: normalizarTipo(c[1]), genero: c[2] || "", genero2: c[3] || "",
      status: normalizarStatus(c[4]), temporada: c[5] || "", notaPucca: c[6] || "", notaGaru: c[8] || "",
      plataforma: c[10] || "", data: c[11] || "", poster: ""
    };
    const existente = itens.findIndex((x) => x.titulo.toLowerCase() === item.titulo.toLowerCase() && x.tipo === item.tipo);
    if (existente >= 0) itens[existente] = { ...itens[existente], ...item, id: itens[existente].id };
    else itens.push(item);
    ok++;
  }
  salvar(); render();
  return ok;
}
function abrirImportar() { fecharMenu(); $("#importar-msg").textContent = ""; $("#importar .modal-scroll").scrollTop = 0; $("#importar").showModal(); }
function fecharImportar() {
  if ($("#colar").value.trim() && !confirm("Você colou texto sem importar. Descartar e fechar?")) return;
  $("#colar").value = "";
  $("#importar").close();
}
fecharAoTocarFora($("#importar"), fecharImportar);
$("#importar").addEventListener("cancel", (e) => {
  if ($("#colar").value.trim() && !confirm("Você colou texto sem importar. Descartar e fechar?")) e.preventDefault();
  else $("#colar").value = "";
});
document.querySelectorAll('[data-acao="importar"]').forEach((b) => b.onclick = abrirImportar);
document.querySelectorAll('[data-acao="novo"]').forEach((b) => b.onclick = () => editar(null));
$("#importar-cancelar").onclick = fecharImportar;
$("#importar-fechar").onclick = fecharImportar;
$("#importar-confirmar").onclick = () => {
  const n = importarTexto($("#colar").value);
  $("#importar-msg").textContent = n ? `${n} títulos importados. Total no catálogo: ${itens.length}.` : "Nada importado: confira se colou as linhas da aba Lista.";
  if (n) { $("#colar").value = ""; setTimeout(() => $("#importar").close(), 900); }
};
$("#arquivo").onchange = async (e) => {
  const f = e.target.files[0]; if (!f) return;
  const n = importarTexto(await f.text());
  $("#importar-msg").textContent = `${n} títulos importados do arquivo. Total: ${itens.length}.`;
};
function exportarDados() {
  fecharMenu();
  const blob = new Blob([JSON.stringify(itens, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = "cinemapg-catalogo.json"; a.click();
  URL.revokeObjectURL(a.href);
}
document.querySelectorAll('[data-acao="exportar"]').forEach((b) => b.onclick = exportarDados);

if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
