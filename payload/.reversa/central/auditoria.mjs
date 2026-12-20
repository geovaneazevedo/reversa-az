import { readFileSync } from "node:fs";
import { candidato, identidade, idPattern, lerJson, limiteAuditoria, text } from "./rito.mjs";

const pesos = { eficacia: 25, praticidade: 20, clareza: 15, acessibilidade: 15, design: 10, fluidez: 10, coerencia: 5 };
const gravidades = ["critico", "alto", "medio", "baixo"];
const objeto = x => x !== null && typeof x === "object" && !Array.isArray(x);
const escala = 10n ** 18n;

function exigir(ok, mensagem) {
  if (!ok) throw Error(mensagem);
}

// Usar o decimal original do JSON antes de qualquer arredondamento binário.
function decimal(chave, valor, contexto) {
  if (chave !== "nota" && chave !== "meta") return valor;
  const partes = /^(10|[0-9])(?:\.(\d{1,18}))?$/.exec(contexto?.source);
  exigir(partes, "Informe nota e meta como decimais de 0 a 10 (Node 22+)");
  const n = BigInt(partes[1] + (partes[2] ?? "").padEnd(18, "0"));
  exigir(n <= 10n * escala, "Nota ou meta acima de 10");
  return n;
}

function conferirPareceres(d, r, criterios) {
  exigir(Array.isArray(r.autores) && r.autores.length && r.autores.every(text) &&
    Array.isArray(r.auditores) && r.auditores.length >= 1 && r.auditores.length <= 3 &&
    r.auditores.every(text) && Array.isArray(r.pareceres), "Confira autores, auditores e pareceres");
  const impedidos = new Set([d.coordenador, ...r.autores].map(identidade));
  const esperados = new Set(r.auditores.map(identidade));
  exigir(esperados.size === r.auditores.length && r.auditores.every(a => !impedidos.has(identidade(a))),
    "Exija auditores distintos e independentes");
  for (const p of r.pareceres) {
    exigir(text(p.auditor) && esperados.delete(identidade(p.auditor)) && p.avaliacao === d.avaliacao &&
      p.rodada === r.numero && p.sha === r.sha, "Parecer duplicado ou fora da rodada");
    exigir(Array.isArray(p.achados) && objeto(p.notas) && Object.keys(p.notas).length === criterios.length,
      "Confira achados e critérios aplicáveis");
    for (const k of criterios) {
      exigir(typeof p.notas[k]?.nota === "bigint" && text(p.notas[k].prova), "Falta nota ou prova de " + k);
    }
  }
  exigir(!esperados.size, "Aguarde os pareceres restantes");
}

function pontuar(pareceres, criterios, meta) {
  let soma = 0n, total = 0n;
  const medianas = {};
  for (const k of criterios) {
    const notas = pareceres.map(p => p.notas[k].nota).sort((a, b) => Number(a - b));
    // Trabalhar com o dobro da mediana conserva a meia unidade de dois pareceres.
    const dobro = notas.length === 2 ? notas[0] + notas[1] : 2n * notas[notas.length >> 1];
    soma += dobro * BigInt(pesos[k]);
    total += 2n * BigInt(pesos[k]);
    medianas[k] = Number(dobro) / Number(2n * escala);
  }
  return { medianas, nota: Number(soma) / Number(total * escala), atingiuMeta: soma >= meta * total };
}

function consolidar(d) {
  const { avaliacao, tipo, exclusoes, meta = 95n * escala / 10n, rodadas } = d;
  exigir([avaliacao, d.alvo, d.tarefa, d.perfil, d.coordenador].every(text) &&
    ["tela", "funcao", "fluxo"].includes(tipo) && objeto(exclusoes), "Confira alvo, perfil e exclusões");
  for (const [k, motivo] of Object.entries(exclusoes)) {
    exigir(tipo !== "tela" && ["design", "acessibilidade"].includes(k) && text(motivo),
      "Exclusão indevida ou sem justificativa");
  }
  const criterios = Object.keys(pesos).filter(k => !Object.hasOwn(exclusoes, k));
  exigir(Array.isArray(rodadas) && rodadas.length, "Informe as rodadas da avaliação");
  // A V5 não registrava o início. Antes de ampliar, reconciliar essa origem.
  const limite = d.inicio === undefined && d.extensoes === undefined ? 3 :
    limiteAuditoria(d.inicio, d.extensoes, rodadas.length);
  exigir(rodadas.length <= limite, "Rodada sem autorização de Operador");
  const versoes = new Set(), abertos = new Map(), ids = new Set();
  let resultado;
  for (const [i, r] of rodadas.entries()) {
    exigir(!resultado?.aprovado && r.numero === i + 1 && candidato(r.sha) && !versoes.has(r.sha),
      "Confira a sequência, a nova versão e a parada na meta");
    versoes.add(r.sha);
    conferirPareceres(d, r, criterios);
    exigir(Array.isArray(r.resolucoes), "Informe as resoluções da rodada");
    for (const { id, prova } of r.resolucoes) {
      exigir(abertos.has(id) && text(prova) && prova.trim() !== abertos.get(id).prova.trim(),
        "Resolução sem vínculo ou sem nova prova");
      abertos.delete(id);
    }
    for (const p of r.pareceres) {
      for (const a of p.achados) {
        exigir(text(a.id) && idPattern.test(a.id) && !ids.has(identidade(a.id)) && gravidades.includes(a.gravidade) &&
          text(a.prova) && text(a.recomendacao), "Confira identificador único, gravidade, prova e recomendação");
        ids.add(identidade(a.id));
        abertos.set(a.id, { id: a.id, gravidade: a.gravidade, prova: a.prova, recomendacao: a.recomendacao,
          auditor: p.auditor, rodada: r.numero });
      }
    }
    const achados = [...abertos.values()].sort((a, b) =>
      gravidades.indexOf(a.gravidade) - gravidades.indexOf(b.gravidade) || (a.id < b.id ? -1 : 1));
    const bloqueadores = achados.filter(a => a.gravidade === "critico").map(a => a.id);
    const pontos = pontuar(r.pareceres, criterios, meta);
    const aprovado = pontos.atingiuMeta && !bloqueadores.length;
    exigir(!aprovado || d.extensoes?.at(-1)?.apos !== r.numero, "Extensão após aprovação");
    const aguardaAutorizacao = !aprovado && r.numero === limite;
    resultado = { avaliacao, rodada: r.numero, sha: r.sha, meta: Number(meta) / Number(escala),
      exclusoes, ...pontos, achados, bloqueadores, aprovado, encerrado: aprovado, limite, aguardaAutorizacao,
      encaminhamento: aprovado ? "Encerrar a auditoria de produto" : aguardaAutorizacao ?
        "Mostrar notas e pendências, justificar quantas rodadas extras recomenda e pedir autorização explícita de Operador" :
        "Conferir escopo e aceites antes de corrigir e reavaliar outra versão" };
  }
  return resultado;
}

try {
  const resultado = consolidar(lerJson(readFileSync(0, "utf8"), decimal));
  console.log(JSON.stringify(resultado, null, 2));
  if (!resultado.aprovado) process.exitCode = 2;
} catch (erro) {
  console.error(erro.constructor === Error ? erro.message : "Entrada JSON inválida ou incompleta");
  process.exitCode = 1;
}
