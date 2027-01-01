"use strict";
const $ = (s) => document.querySelector(s);
const KEY = "cinemapg-catalogo-v1";
const STATUS = ["Assistindo", "Concluído", "Pausado", "Não Iniciado", "Cancelado"];
const ROTULOS = { "Assistindo": "Continuar assistindo", "Concluído": "Concluídos", "Pausado": "Pausados", "Não Iniciado": "Não iniciados", "Cancelado": "Cancelados" };
let perfil = localStorage.getItem(KEY + "-perfil") || "";
let tipoAtivo = "Todos";
let grade = null; /* null = home; {titulo, itens()} = grade completa de uma fileira */
let nvTipo = "", nvPlataforma = "", nvOrdem = "padrao";
let itens = carregar();

function carregar() {
  const seed = window.CINEMAPG_SEED || [];
  try {
    const salvo = JSON.parse(localStorage.getItem(KEY) || "null");
    if (Array.isArray(salvo)) {
      /* pôster e metadados da base vencem o salvo, para correções chegarem a quem já abriu */
      const seedPorId = new Map(seed.map((i) => [i.id, i]));
      return salvo.map((i) => {
        const s = seedPorId.get(i.id) || {};
        return { ...i, poster: s.poster || i.poster || "",
          ano: s.ano ?? i.ano, sinopse: s.sinopse || i.sinopse || "",
          duracao: s.duracao || i.duracao || "", episodios: s.episodios ?? i.episodios,
          temporadas: s.temporadas ?? i.temporadas, duracaoEpisodio: s.duracaoEpisodio || i.duracaoEpisodio || "" };
      });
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
function salvarLocal() { localStorage.setItem(KEY, JSON.stringify(itens)); }

/* Sincronização entre aparelhos via Cloudflare Pages Function /api/catalogo
   (KV vinculado como CATALOGO). Sem o KV vinculado a Function responde 501
   e o site segue só com os dados locais, sem erro na tela. */
let syncDisponivel = null; /* null = ainda não sabe */
let syncBase = Number(localStorage.getItem(KEY + "-sync-ts") || 0);
let syncTimer = null, syncEnviando = false;
function syncStatus(txt) { const el = $("#sync-status"); if (el) el.textContent = txt; }
function salvar() {
  salvarLocal();
  if (syncDisponivel === false) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(enviarSync, 700);
}
async function enviarSync() {
  if (syncEnviando || syncDisponivel === false) return;
  syncEnviando = true;
  try {
    const r = await fetch("api/catalogo", {
      method: "PUT", headers: { "content-type": "application/json" },
      body: JSON.stringify({ itens, baseAtualizadoEm: syncBase }),
    });
    if (r.status === 501 || r.status === 404) { syncDisponivel = false; return; }
    if (r.status === 409) { /* outro aparelho salvou antes: puxa a versão nova */
      const d = await r.json().catch(() => null);
      if (d && Array.isArray(d.itens)) aplicarRemoto(d);
      return;
    }
    if (!r.ok) return;
    const d = await r.json().catch(() => null);
    syncDisponivel = true;
    if (d && d.atualizadoEm) { syncBase = d.atualizadoEm; localStorage.setItem(KEY + "-sync-ts", String(syncBase)); }
    syncStatus("Catálogo sincronizado entre aparelhos. Editar aqui aparece no outro aparelho ao abrir ou voltar para a página.");
  } catch (e) { /* sem internet: fica local e tenta no próximo salvar */ }
  finally { syncEnviando = false; }
}
function aplicarRemoto(d) {
  const seed = window.CINEMAPG_SEED || [];
  const seedPorId = new Map(seed.map((i) => [i.id, i]));
  itens = d.itens.map((i) => {
    const s = seedPorId.get(i.id) || {};
    return { ...i, poster: s.poster || i.poster || "", ano: s.ano ?? i.ano,
      sinopse: s.sinopse || i.sinopse || "", duracao: s.duracao || i.duracao || "",
      episodios: s.episodios ?? i.episodios, temporadas: s.temporadas ?? i.temporadas,
      duracaoEpisodio: s.duracaoEpisodio || i.duracaoEpisodio || "" };
  });
  syncBase = d.atualizadoEm || syncBase;
  localStorage.setItem(KEY + "-sync-ts", String(syncBase));
  salvarLocal(); render();
}
async function puxarSync() {
  if (syncDisponivel === false) return;
  try {
    const r = await fetch("api/catalogo", { headers: { accept: "application/json" } });
    if (r.status === 501 || r.status === 404) { syncDisponivel = false; return; }
    if (!r.ok) return;
    syncDisponivel = true;
    const d = await r.json().catch(() => null);
    if (d && Array.isArray(d.itens) && d.atualizadoEm > syncBase) {
      if (!syncBase && localStorage.getItem(KEY)) {
        /* primeira sincronização neste aparelho com edições locais: junta os dois, local vence por id */
        const porId = new Map(d.itens.map((i) => [i.id, i]));
        itens.forEach((i) => porId.set(i.id, i));
        itens = [...porId.values()];
        syncBase = d.atualizadoEm; salvarLocal(); render(); enviarSync();
      } else aplicarRemoto(d);
    }
    else if (d && !d.itens) enviarSync(); /* nuvem vazia: semeia com o catálogo atual */
    if (syncDisponivel) syncStatus("Catálogo sincronizado entre aparelhos. Editar aqui aparece no outro aparelho ao abrir ou voltar para a página.");
  } catch (e) { /* offline */ }
}
document.addEventListener("visibilitychange", () => { if (!document.hidden) puxarSync(); });
addEventListener("focus", puxarSync);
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
  tipoAtivo = "Todos"; grade = null;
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
  tipoAtivo = b.dataset.tipo; grade = null;
  document.querySelectorAll("#tabs button").forEach((x) => x.classList.toggle("on", x === b));
  render();
});
$("#busca").oninput = render;
$("#filtro-plataforma").onchange = render;

function filtrados() {
  const q = $("#busca").value.trim().toLowerCase();
  const plat = $("#filtro-plataforma").value;
  return itens.filter((i) =>
    (tipoAtivo === "Todos" || tipoAtivo === "NaoVimos" || i.tipo === tipoAtivo) &&
    (!plat || i.plataforma === plat) &&
    (!q || i.titulo.toLowerCase().includes(q)));
}
function notaMedia(i) {
  const a = num(i.notaPucca), b = num(i.notaGaru);
  if (a === null && b === null) return null;
  const cap = (n) => Math.max(0, Math.min(5, n));
  return ((a === null ? 0 : cap(a)) + (b === null ? 0 : cap(b))) / ((a !== null) + (b !== null));
}
function topCasal(lista) {
  return lista.filter((i) => i.status === "Concluído" && notaMedia(i) !== null)
    .sort((x, y) => notaMedia(y) - notaMedia(x))
    .slice(0, 20);
}
function divergencia(lista) {
  return lista.filter((i) => num(i.notaPucca) !== null && num(i.notaGaru) !== null)
    .map((i) => ({ i, dif: Math.abs(num(i.notaPucca) - num(i.notaGaru)) }))
    .filter((x) => x.dif > 0)
    .sort((a, b) => b.dif - a.dif).slice(0, 20).map((x) => x.i);
}
/* Nota esperada: média dos gêneros nos concluídos, com as notas dos dois */
function notasEsperadas() {
  const soma = {}, conta = {};
  let total = 0, n = 0;
  itens.filter((i) => i.status === "Concluído").forEach((i) => {
    const m = notaMedia(i); if (m === null) return;
    total += m; n++;
    [i.genero, i.genero2].filter(Boolean).forEach((g) => { soma[g] = (soma[g] || 0) + m; conta[g] = (conta[g] || 0) + 1; });
  });
  const geral = n ? total / n : 0;
  return (i) => {
    const gs = [i.genero, i.genero2].filter((g) => g && conta[g]);
    if (!gs.length) return geral;
    return gs.reduce((acc, g) => acc + soma[g] / conta[g], 0) / gs.length;
  };
}
function naoVimos() {
  const q = $("#busca").value.trim().toLowerCase();
  let lista = itens.filter((i) => i.status === "Não Iniciado" &&
    (!nvTipo || i.tipo === nvTipo) &&
    (!nvPlataforma || i.plataforma === nvPlataforma) &&
    (!q || i.titulo.toLowerCase().includes(q)));
  if (nvOrdem === "esperada") { const esp = notasEsperadas(); lista = lista.slice().sort((a, b) => esp(b) - esp(a)); }
  else if (nvOrdem === "titulo") lista = lista.slice().sort((a, b) => a.titulo.localeCompare(b.titulo, "pt-BR"));
  return lista;
}

function render() {
  const plats = [...new Set(itens.map((i) => i.plataforma).filter(Boolean))].sort();
  const sel = $("#filtro-plataforma"), atual = sel.value;
  sel.innerHTML = '<option value="">Todas</option>' + plats.map((p) => `<option ${p === atual ? "selected" : ""}>${esc(p)}</option>`).join("");

  const tipos = ["Filme", "Série", "Anime", "Dorama"];
  $("#dashboard").innerHTML =
    tipos.map((t) => `<span class="stat"><b>${itens.filter((i) => i.tipo === t).length}</b>${t === "Filme" ? "Filmes" : t + "s"}</span>`).join("") +
    `<span class="stat"><b>${itens.length}</b>Total</span>` +
    `<span class="stat"><b>${itens.filter((i) => i.status === "Concluído").length}</b>Concluídos</span>` +
    `<span class="stat"><b>${itens.filter((i) => i.status === "Não Iniciado").length}</b>Não vimos</span>`;
  const buscando = Boolean($("#busca").value.trim());
  document.body.classList.toggle("buscando", buscando);
  const emGrade = tipoAtivo === "NaoVimos" || Boolean(grade);
  document.body.classList.toggle("em-grade", emGrade && !buscando);
  renderHero();

  if (tipoAtivo === "NaoVimos" && !grade) { renderNaoVimos(plats); return; }
  if (grade) { renderGrade(); return; }

  const lista = filtrados();
  $("#vazio").hidden = lista.length > 0;
  const fileira = (titulo, chave, doGrupo, extra) => !doGrupo.length ? "" :
    `<section class="fileira"><h3><button class="fileira-titulo" data-grade="${esc(chave)}">${esc(titulo)} <span class="ver-todos">Ver todos ›</span></button></h3><div class="trilho">${doGrupo.map((i) => card(i, extra && extra(i))).join("")}</div></section>`;
  $("#fileiras").innerHTML =
    STATUS.map((st) => fileira(ROTULOS[st], st, lista.filter((i) => i.status === st))).join("") +
    fileira("Top do casal", "__top", topCasal(lista), (i) => "Média ★ " + notaMedia(i).toFixed(1).replace(".", ",")) +
    fileira("Divergência", "__div", divergencia(lista), (i) => "Diferença de " + String(Math.abs(num(i.notaPucca) - num(i.notaGaru))).replace(".", ","));
  ligarCards();
  document.querySelectorAll("[data-grade]").forEach((b) => b.onclick = () => abrirGrade(b.dataset.grade));
  completarPosters(lista);
}

function abrirGrade(chave) {
  const lista = filtrados();
  if (chave === "__top") grade = { titulo: "Top do casal", lista: topCasal(lista), extra: (i) => "Média ★ " + notaMedia(i).toFixed(1).replace(".", ",") };
  else if (chave === "__div") grade = { titulo: "Divergência", lista: divergencia(lista), extra: (i) => "Diferença de " + String(Math.abs(num(i.notaPucca) - num(i.notaGaru))).replace(".", ",") };
  else grade = { titulo: ROTULOS[chave] || chave, lista: lista.filter((i) => i.status === chave) };
  render(); window.scrollTo(0, 0);
}
function renderGrade() {
  $("#vazio").hidden = grade.lista.length > 0;
  $("#fileiras").innerHTML = `
    <section class="grade-secao">
      <div class="grade-topo">
        <button class="btn btn-ghost grade-voltar" id="grade-voltar">‹ Voltar</button>
        <h3>${esc(grade.titulo)} <span class="grade-conta">${grade.lista.length}</span></h3>
      </div>
      <div class="grade">${grade.lista.map((i) => card(i, grade.extra && grade.extra(i))).join("")}</div>
    </section>`;
  $("#grade-voltar").onclick = () => { grade = null; render(); };
  ligarCards();
  completarPosters(grade.lista);
}
function renderNaoVimos(plats) {
  const lista = naoVimos();
  const esp = notasEsperadas();
  $("#vazio").hidden = lista.length > 0;
  const opcoes = (valores, atual, rotulo) =>
    `<option value="">${rotulo}</option>` + valores.map((v) => `<option value="${esc(v)}" ${v === atual ? "selected" : ""}>${esc(v)}</option>`).join("");
  $("#fileiras").innerHTML = `
    <section class="grade-secao">
      <div class="grade-topo">
        <h3>Não vimos <span class="grade-conta">${lista.length}</span></h3>
        <button class="btn btn-play sortear" id="sortear" ${lista.length ? "" : "disabled"}>Sortear um</button>
      </div>
      <div class="nv-filtros">
        <label>Tipo <select id="nv-tipo">${opcoes(["Filme", "Série", "Anime", "Dorama"], nvTipo, "Todos")}</select></label>
        <label>Plataforma <select id="nv-plataforma">${opcoes(plats, nvPlataforma, "Todas")}</select></label>
        <label>Ordenar <select id="nv-ordem">
          <option value="padrao" ${nvOrdem === "padrao" ? "selected" : ""}>Ordem da lista</option>
          <option value="esperada" ${nvOrdem === "esperada" ? "selected" : ""}>Nota esperada</option>
          <option value="titulo" ${nvOrdem === "titulo" ? "selected" : ""}>Título A–Z</option>
        </select></label>
      </div>
      <div class="grade">${lista.map((i) => card(i, "Nota esperada ★ " + esp(i).toFixed(1).replace(".", ","))).join("")}</div>
    </section>`;
  $("#nv-tipo").onchange = (e) => { nvTipo = e.target.value; render(); };
  $("#nv-plataforma").onchange = (e) => { nvPlataforma = e.target.value; render(); };
  $("#nv-ordem").onchange = (e) => { nvOrdem = e.target.value; render(); };
  const btn = $("#sortear");
  if (btn) btn.onclick = () => {
    const sorteado = lista[Math.floor(Math.random() * lista.length)];
    if (sorteado) detalhe(sorteado.id, { sorteio: true });
  };
  ligarCards();
  completarPosters(lista);
}

function ligarCards() {
  document.querySelectorAll(".card-main").forEach((c) => c.onclick = () => detalhe(c.dataset.id));
  document.querySelectorAll(".card-ep").forEach((b) => b.onclick = (e) => { e.stopPropagation(); avancarEpisodio(b.dataset.id); });
}
function avancarEpisodio(id) {
  const i = itens.find((x) => x.id === id); if (!i) return;
  const atual = String(i.temporada || "");
  const m = atual.match(/EP\s*(\d+)/i);
  i.temporada = m ? atual.replace(/EP\s*\d+/i, "EP " + (Number(m[1]) + 1)) : (atual && atual !== "Filme" ? atual + " EP 1" : "EP 1");
  if (i.status !== "Assistindo") i.status = "Assistindo";
  salvar(); render();
}

function notaCurta(v) { return num(v) === null ? "sem nota" : "★ " + String(v).replace(".", ","); }
function card(i, extra) {
  const poster = i.poster
    ? `<span class="poster"><img src="${esc(i.poster)}" alt="" loading="lazy" onerror="this.parentNode.textContent='${esc(i.titulo.slice(0, 2).toUpperCase())}'"></span>`
    : `<span class="poster">${esc(i.titulo.slice(0, 2).toUpperCase())}</span>`;
  const ep = i.status === "Assistindo" && i.tipo !== "Filme"
    ? `<button class="card-ep" data-id="${i.id}" aria-label="Marcar próximo episódio de ${esc(i.titulo)}" title="Marcar +1 episódio">+1 EP</button>` : "";
  return `<div class="card">
    <button class="card-main" data-id="${i.id}" aria-label="${esc(i.titulo)}">${poster}
    <span class="card-info">
      <b>${esc(i.titulo)}</b>
      <span class="meta">${esc(i.tipo)}${i.ano ? " · " + esc(i.ano) : ""}${i.plataforma ? " · " + esc(i.plataforma) : ""}${i.temporada ? " · " + esc(i.temporada) : ""}</span>
      <span class="notas"><span class="${perfil === "Pucca" ? "destaque" : ""}">Pucca ${notaCurta(i.notaPucca)}</span> · <span class="${perfil === "Garu" ? "destaque" : ""}">Garu ${notaCurta(i.notaGaru)}</span></span>
      ${extra ? `<span class="card-extra">${esc(extra)}</span>` : ""}
    </span></button>${ep}</div>`;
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

function detalhe(id, opcoes = {}) {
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
          ${opcoes.sorteio ? '<button class="btn btn-info" id="d-sortear">Sortear outro</button>' : ""}
          ${i.status === "Assistindo" && i.tipo !== "Filme" ? '<button class="btn btn-info" id="d-ep">+1 episódio</button>' : ""}
        </div>
      </div>
    </div>
    <div class="modal-corpo">
      <p class="detalhe-meta">
        <span class="match">${esc(ROTULOS[i.status] || i.status)}</span>
        <span>${esc(i.tipo)}</span>
        ${i.ano ? `<span>${esc(i.ano)}</span>` : ""}
        ${i.duracao ? `<span>${esc(i.duracao)}</span>` : ""}
        ${i.episodios ? `<span>${esc(i.episodios)} episódios${i.temporadas ? " · " + esc(i.temporadas) + (i.temporadas > 1 ? " temporadas" : " temporada") : ""}${i.duracaoEpisodio ? " · " + esc(i.duracaoEpisodio) + " por episódio" : ""}</span>` : ""}
        ${i.plataforma ? `<span class="tag">${esc(i.plataforma)}</span>` : ""}
        ${i.temporada ? `<span>${esc(i.temporada)}</span>` : ""}
        ${i.data ? `<span>Concluído em: ${esc(i.data)}</span>` : ""}
      </p>
      ${i.sinopse ? `<p class="detalhe-sinopse">${esc(i.sinopse)}</p>` : ""}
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
  if (!d.open) d.showModal();
  d.querySelector(".modal-scroll").scrollTop = 0;
  d.querySelector("#d-fechar").onclick = () => d.close();
  d.querySelector("#d-editar").onclick = () => { d.close(); editar(i); };
  const btnSortear = d.querySelector("#d-sortear");
  if (btnSortear) btnSortear.onclick = () => {
    const lista = naoVimos().filter((x) => x.id !== i.id);
    const outro = lista[Math.floor(Math.random() * lista.length)];
    if (outro) detalhe(outro.id, { sorteio: true });
  };
  const btnEp = d.querySelector("#d-ep");
  if (btnEp) btnEp.onclick = () => { avancarEpisodio(i.id); detalhe(i.id, opcoes); };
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
    if (existente >= 0) itens[existente] = { ...itens[existente], ...item, id: itens[existente].id, poster: itens[existente].poster || "" };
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

/* Instalar como aplicativo: botão visível só quando o navegador permite */
let promptInstalar = null;
addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  promptInstalar = e;
  $("#instalar").hidden = false;
  $("#instalar-menu").hidden = false;
});
async function instalarApp() {
  fecharMenu();
  if (!promptInstalar) return;
  promptInstalar.prompt();
  await promptInstalar.userChoice.catch(() => {});
  promptInstalar = null;
  $("#instalar").hidden = true;
  $("#instalar-menu").hidden = true;
}
$("#instalar").onclick = instalarApp;
$("#instalar-menu").onclick = instalarApp;
addEventListener("appinstalled", () => {
  promptInstalar = null;
  $("#instalar").hidden = true;
  $("#instalar-menu").hidden = true;
});

if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
puxarSync();
