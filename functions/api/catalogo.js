/* Cinema PG — sincronização do catálogo entre aparelhos (Cloudflare Pages
   Function + KV). Para ativar: no painel da Cloudflare, projeto Pages
   "cinemapg" > Settings > Bindings > Add > KV namespace, nome da variável
   CATALOGO, criando um namespace novo (ex.: cinemapg-catalogo). Depois,
   redeploy. Sem o binding, responde 501 e o site segue só com dados locais.
   Sem login: é o catálogo pessoal da Pucca e do Garu; quem tem o link do
   site pode ler e gravar o catálogo. Nenhum dado sensível fica aqui. */

const CHAVE = "catalogo-v1";
const LIMITE_BYTES = 2 * 1024 * 1024;

const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    },
  });

export async function onRequestGet({ env }) {
  if (!env.CATALOGO) return json({ erro: "KV CATALOGO nao vinculado" }, 501);
  const salvo = await env.CATALOGO.get(CHAVE, "json");
  if (!salvo) return json({ itens: null, atualizadoEm: 0 });
  return json(salvo);
}

export async function onRequestPut({ request, env }) {
  if (!env.CATALOGO) return json({ erro: "KV CATALOGO nao vinculado" }, 501);

  const texto = await request.text();
  if (texto.length > LIMITE_BYTES) return json({ erro: "catalogo grande demais" }, 413);

  let corpo;
  try { corpo = JSON.parse(texto); } catch { return json({ erro: "json invalido" }, 400); }
  const itens = corpo && corpo.itens;
  if (!Array.isArray(itens) || itens.length > 2000) return json({ erro: "itens invalidos" }, 400);
  for (const i of itens) {
    if (!i || typeof i.id !== "string" || typeof i.titulo !== "string" || !i.titulo.trim()) {
      return json({ erro: "item sem id ou titulo" }, 400);
    }
  }

  const atual = await env.CATALOGO.get(CHAVE, "json");
  const base = Number(corpo.baseAtualizadoEm || 0);
  if (atual && atual.atualizadoEm > base) {
    /* outro aparelho salvou depois da base deste: devolve a versão nova */
    return json(atual, 409);
  }

  const registro = { itens, atualizadoEm: Date.now() };
  await env.CATALOGO.put(CHAVE, JSON.stringify(registro));
  return json({ ok: true, atualizadoEm: registro.atualizadoEm, total: itens.length });
}
