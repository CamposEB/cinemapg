/* Cinema PG — busca de pôster no TMDB pelo servidor (Cloudflare Pages Function).
   A chave fica SOMENTE no secret TMDB_API_KEY da Cloudflare (Settings >
   Environment variables / Secrets do projeto Pages). Nunca coloque a chave
   neste arquivo nem no repositório: ele é público.
   Sem a chave configurada, responde 501 e o site usa o fallback de iniciais. */

const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": status === 200 ? "public, max-age=604800" : "no-store",
    },
  });

export async function onRequestGet({ request, env }) {
  const chave = env.TMDB_API_KEY;
  if (!chave) return json({ erro: "TMDB_API_KEY nao configurada" }, 501);

  const url = new URL(request.url);
  const titulo = (url.searchParams.get("titulo") || "").trim();
  const tipo = (url.searchParams.get("tipo") || "").trim();
  if (!titulo) return json({ erro: "titulo obrigatorio" }, 400);

  const busca = tipo === "Filme" ? "movie" : tipo === "Anime" ? "tv" : "multi";
  const api = new URL(`https://api.themoviedb.org/3/search/${busca}`);
  api.searchParams.set("query", titulo);
  api.searchParams.set("language", "pt-BR");
  api.searchParams.set("include_adult", "false");

  const headers = { accept: "application/json" };
  if (chave.split(".").length === 3) headers.authorization = `Bearer ${chave}`;
  else api.searchParams.set("api_key", chave);

  const resp = await fetch(api, { headers });
  if (!resp.ok) return json({ erro: "TMDB respondeu " + resp.status }, 502);
  const dados = await resp.json();

  const norm = (s) =>
    String(s || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9 ]+/g, " ").trim();
  const alvo = norm(titulo);
  const resultados = (dados.results || []).filter((r) => r.poster_path);
  const exato = resultados.find(
    (r) => norm(r.title || r.name) === alvo || norm(r.original_title || r.original_name) === alvo
  );
  const escolhido = exato || resultados[0];
  if (!escolhido) return json({ poster: null });

  return json({
    poster: "https://image.tmdb.org/t/p/w500" + escolhido.poster_path,
    backdrop: escolhido.backdrop_path
      ? "https://image.tmdb.org/t/p/w780" + escolhido.backdrop_path
      : null,
    titulo: escolhido.title || escolhido.name || titulo,
  });
}
