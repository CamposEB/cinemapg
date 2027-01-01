"use strict";
const $ = (s) => document.querySelector(s);
const KEY = "cinemapg-catalogo-v1";
const STATUS = ["Assistindo", "Concluído", "Pausado", "Não Iniciado", "Cancelado"];
const ROTULOS = { "Assistindo": "⌛ Assistindo", "Concluído": "✅ Concluídos", "Pausado": "⏸ Pausados", "Não Iniciado": "❌ Não iniciados", "Cancelado": "Cancelados" };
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
  $("#mini-profile").title = "Perfil: " + perfil + " (toque em CINEMA PG para trocar)";
  render(); mostrar("app");
});
$("#trocar-perfil").onclick = () => mostrar("perfis");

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
  sel.innerHTML = '<option value="">Plataformas</option>' + plats.map((p) => `<option ${p === atual ? "selected" : ""}>${esc(p)}</option>`).join("");

  const tipos = ["Filme", "Série", "Anime", "Dorama"];
  $("#dashboard").innerHTML =
    tipos.map((t) => `<div class="stat"><b>${itens.filter((i) => i.tipo === t).length}</b><span>${t === "Filme" ? "Filmes" : t + "s"}</span></div>`).join("") +
    `<div class="stat"><b>${itens.length}</b><span>Total</span></div>` +
    `<div class="stat"><b>${itens.filter((i) => i.status === "Concluído").length}</b><span>Concluídos</span></div>`;
  $("#hero-resumo").textContent = itens.length
    ? `${itens.length} títulos no catálogo de vocês, com status e a nota dos dois. Perfil atual: ${perfil}.`
    : "Filmes, séries, animes e doramas, com status e a nota dos dois.";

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

function card(i) {
  const poster = i.poster
    ? `<div class="poster"><img src="${esc(i.poster)}" alt="" loading="lazy" onerror="this.parentNode.textContent='${esc(i.titulo.slice(0, 2).toUpperCase())}'"></div>`
    : `<div class="poster">${esc(i.titulo.slice(0, 2).toUpperCase())}</div>`;
  return `<button class="card" data-id="${i.id}">${poster}<div class="card-body">
    <b>${esc(i.titulo)}</b>
    <div class="meta">${esc(i.tipo)}${i.plataforma ? " · " + esc(i.plataforma) : ""}${i.temporada ? " · " + esc(i.temporada) : ""}</div>
    <div class="notas">
      <span class="${perfil === "Pucca" ? "destaque" : ""}">Pucca: ${estrelas(i.notaPucca)}</span><br>
      <span class="${perfil === "Garu" ? "destaque" : ""}">Garu: ${estrelas(i.notaGaru)}</span>
    </div></div></button>`;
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
    ${i.poster ? `<img class="detalhe-poster" src="${esc(i.poster)}" alt="">` : ""}
    <h3 style="font-size:28px;margin:14px 0 4px">${esc(i.titulo)}</h3>
    <div class="chips">
      <span class="chip">${esc(i.tipo)}</span><span class="chip">${ROTULOS[i.status] || esc(i.status)}</span>
      ${i.genero ? `<span class="chip">${esc(i.genero)}</span>` : ""}${i.genero2 ? `<span class="chip">${esc(i.genero2)}</span>` : ""}
      ${i.plataforma ? `<span class="chip">${esc(i.plataforma)}</span>` : ""}
      ${i.temporada ? `<span class="chip">${esc(i.temporada)}</span>` : ""}
      ${i.data ? `<span class="chip">Concluído em: ${esc(i.data)}</span>` : ""}
    </div>
    <p class="${perfil === "Pucca" ? "notas" : ""}">Pucca: <b>${estrelas(i.notaPucca)}</b><br>Garu: <b>${estrelas(i.notaGaru)}</b></p>
    <div class="modal-btns">
      <a class="btn btn-primary" style="text-decoration:none" target="_blank" rel="noopener" href="${linkPlataforma(i)}">▶ Assistir${i.plataforma ? " no " + esc(i.plataforma) : ""}</a>
      <a class="btn btn-ghost" style="text-decoration:none" target="_blank" rel="noopener" href="https://rave.io/">Assistir juntos no Rave</a>
      <span class="spacer"></span>
      <button class="btn btn-ghost" id="d-editar">Editar</button>
      <button class="btn btn-ghost" id="d-fechar">Fechar</button>
    </div>
    <p class="hint">O botão do Rave abre o app/site; a sala é criada lá dentro, o Rave não permite criar sala por site externo.</p>`;
  d.showModal();
  d.querySelector("#d-fechar").onclick = () => d.close();
  d.querySelector("#d-editar").onclick = () => { d.close(); editar(i); };
}

function editar(i) {
  const f = $("#form");
  $("#editor-titulo").textContent = i ? "Editar título" : "Novo título";
  $("#excluir").hidden = !i;
  const v = i || { id: "", titulo: "", tipo: "Filme", status: "Não Iniciado", genero: "", genero2: "", temporada: "", plataforma: "", notaPucca: "", notaGaru: "", data: "", poster: "" };
  Object.keys(v).forEach((k) => { if (f.elements[k]) f.elements[k].value = v[k] ?? ""; });
  $("#editor").showModal();
}
$("#novo").onclick = () => editar(null);
$("#cancelar").onclick = () => $("#editor").close();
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
$("#importar-abrir").onclick = () => { $("#importar-msg").textContent = ""; $("#importar").showModal(); };
$("#importar-cancelar").onclick = () => $("#importar").close();
$("#importar-confirmar").onclick = () => {
  const n = importarTexto($("#colar").value);
  $("#importar-msg").textContent = n ? `${n} títulos importados. Total no catálogo: ${itens.length}.` : "Nada importado: confira se colou as linhas da aba Lista.";
  if (n) setTimeout(() => $("#importar").close(), 900);
};
$("#arquivo").onchange = async (e) => {
  const f = e.target.files[0]; if (!f) return;
  const n = importarTexto(await f.text());
  $("#importar-msg").textContent = `${n} títulos importados do arquivo. Total: ${itens.length}.`;
};
$("#exportar").onclick = () => {
  const blob = new Blob([JSON.stringify(itens, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = "cinemapg-catalogo.json"; a.click();
  URL.revokeObjectURL(a.href);
};

if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
