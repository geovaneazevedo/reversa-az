import { readFileSync, realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { check, identidade } from "./check.mjs";
import { exigirV8, lerFila, lerJson, titularLegada } from "./rito.mjs";

const normalizar = s => String(s ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const decisao = ["escopo", "aceite-tela", "drenagem"];

function resumir({ tarefa: t, atual }, conversa) {
  const v = atual.colaboracao, etapa = atual.seguinte ?? t.etapa;
  const titular = v?.titular ?? titularLegada(t);
  const dono = typeof conversa === "string" ? conversa : titular?.autor;
  const datas = [...t.eventos, ...(t.colaboracao ?? []), ...(t.continuidade?.historico ?? [])].map(e => e.at);
  const h = t.continuidade?.historico.at(-1), substituta = h?.evento === "substituicao" ? h.por : undefined;
  const situacao = atual.estado === "concluida" ? "concluida" : substituta ? "substituida"
    : decisao.includes(etapa) || atual.espera === "Aguardar resposta" || atual.espera === "Pausa do operador" ? "aguardando"
    : atual.pendentes.length ? "andamento" : titular && !v?.saida ? "parada" : "livre";
  return { id: t.id, substituta, objetivo: t.objetivo, pedido: t.pedidos?.findLast(p => !p.aviso && (!dono || identidade(p.conversa) === identidade(dono)))?.resumo, etapa, situacao, conversa: titular?.autor,
    ultima: datas.sort().at(-1), ponto: t.eventos.findLast(e => e.ponto)?.ponto, pendencias: t.pendencias, proxima: t.proxima };
}

export function minhas(fila, autor) {
  const eu = identidade(autor);
  const tarefas = [], pendencias = [];
  for (const item of fila.itens.values()) {
    const v = item.atual.colaboracao;
    if (v?.saida && identidade(v.titular.autor) === eu) continue;
    const r = resumir(item, autor);
    // Quem passou a tarefa adiante não responde mais por ela.
    if (!r.conversa ? !item.tarefa.pedidos?.some(p => !p.aviso && identidade(p.conversa) === eu) : identidade(r.conversa) !== eu) continue;
    tarefas.push(r);
    if (r.substituta && fila.itens.get(r.substituta)?.atual.estado !== "concluida")
      pendencias.push({ id: r.id, descricao: "Substituída por outra tarefa em aberto", sucessora: r.substituta });
    for (const p of r.pendencias ?? []) pendencias.push({ id: r.id, ...p });
  }
  return { tarefas, pendencias, terminado: tarefas.length > 0 && tarefas.every(t => ["concluida", "substituida"].includes(t.situacao)) };
}

export function projeto(fila) {
  const r = { andamento: [], paradas: [], livres: [], aguardando: [] };
  const grupo = { andamento: "andamento", parada: "paradas", livre: "livres", aguardando: "aguardando" };
  for (const item of fila.itens.values()) {
    const t = resumir(item);
    if (grupo[t.situacao]) r[grupo[t.situacao]].push(t);
  }
  return r;
}

// Tudo o que outra conversa precisa ver antes de pedir a troca ao operador.
function detalhar(fila, item) {
  const { tarefa: t, atual } = item, titular = atual.colaboracao?.titular ?? titularLegada(t);
  // Um ponto anterior à última mudança de titular descreve a pasta de outra conversa.
  const mudancas = (t.colaboracao ?? []).filter(e => ["retomar", "confirmar", "assumir"].includes(e.evento));
  const trocas = [0, ...mudancas.map(e => e.posicao)];
  const pontoEntre = (inicio, fim) => t.eventos.findLast((e, i) => e.ponto && i >= inicio && i < fim)?.ponto;
  // O último ponto de quem tinha a tarefa sabe melhor onde ela estava do que a pasta de abertura.
  const veioDe = n => mudancas.at(n)?.copia && (pontoEntre(trocas.at(n - 1), trocas.at(n))?.pasta ?? mudancas.at(n).copia.dePasta);
  // O ponto da origem serve para repetir uma cópia que falhou depois da troca.
  return { ...resumir(item), pontoVigente: pontoEntre(trocas.at(-1), Infinity),
    pontoDaOrigem: trocas.length > 1 ? pontoEntre(trocas.at(-2), trocas.at(-1)) : undefined, versao: item.versao, plataforma: titular?.plataforma, pasta: t.refs.worktree, ramo: t.refs.branch, sha: t.refs.sha,
    acoes: atual.retomada.map(r => ({ etapa: r.etapa, acao: r.acao, executor: r.executor, situacao: r.situacao, desde: r.at })),
    decisoes: t.decisoes, copia: mudancas.at(-1)?.copia, veioDe: veioDe(-1), origemVeioDe: veioDe(-2), saiu: atual.colaboracao?.saida ? true : undefined, plano: atual.continuidade?.plano, versaoPlano: atual.continuidade?.versao,
    espera: atual.estado === "concluida" ? undefined : exigirV8().esperaDaTroca(t, atual, fila.revisoes) };
}

export function buscar(fila, assunto) {
  const termos = normalizar(assunto).split(/[^\p{L}\p{N}]+/u).filter(s => s.length > 1);
  if (!termos.length) throw Error("Informe o assunto");
  return [...fila.itens.values()].filter(({ tarefa: t, atual }) => {
    const texto = normalizar([t.id, t.objetivo, t.continuidade?.plano, ...(t.pedidos ?? []).filter(p => !p.aviso).map(p => p.resumo),
      ...(atual.colaboracao?.arquivos ?? []), ...(atual.colaboracao?.modulos ?? [])].join(" "));
    return termos.every(s => texto.includes(s));
  }).map(i => detalhar(fila, i)).sort((a, b) => (a.situacao === "concluida") - (b.situacao === "concluida") || (a.ultima < b.ultima ? 1 : -1));
}

if (process.argv[1] && realpathSync.native(process.argv[1]) === realpathSync.native(fileURLToPath(import.meta.url))) {
  const [modo, valor, extra] = process.argv.slice(2);
  try {
    if (extra !== undefined || (modo === "--projeto" ? valor !== undefined : !valor?.trim())) throw Error("Confira a consulta");
    const { fila: lista } = lerJson(readFileSync(0, "utf8"));
    const fila = Object.assign(lerFila(lista, check), { revisoes: lista.revisoes });
    const consulta = { "--minhas": () => minhas(fila, valor), "--projeto": () => projeto(fila), "--buscar": () => buscar(fila, valor),
      "--tarefa": () => fila.itens.has(valor) ? detalhar(fila, fila.itens.get(valor)) : null }[modo];
    if (!consulta) throw Error("Use --minhas CONVERSA, --projeto, --buscar ASSUNTO ou --tarefa ID");
    console.log(JSON.stringify(consulta(), null, 2));
  } catch (erro) {
    console.error(erro.constructor === Error && !erro.code ? erro.message : "Fila ausente ou inválida.");
    process.exitCode = 1;
  }
}
