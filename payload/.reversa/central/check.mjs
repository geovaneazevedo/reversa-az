import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { isDeepStrictEqual } from "node:util";

export const versao = bytes => createHash("sha256").update(bytes).digest("hex");
import { conferirModo, plataformaValida, exigirV8, candidato, limiteDesenvolvimento, conferirAuditoria, conferirFormato, conferirRito, conferirSelecao, identidade, idPattern, lerFila, lerJson, comPedido, pedidoServe, pedidoValido, restricaoFila, temPedido, viaCLI, text, titularLegada } from "./rito.mjs";
export { candidato, identidade, idPattern, text };

export const impedimento = "Acesso da sessão pendente";

const orientacoes = {
  turno: "confirmar as permissões do turno atual",
  area: "anexar a área de trabalho indicada na tarefa",
  escrita: "autorizar escrita só nos arquivos da etapa na cópia indicada",
  git: "autorizar só a operação Git necessária",
  testes: "permitir testes com cache temporário isolado",
  prova: "registrar prova nova da conferência de acesso",
};

export function solicitarAcesso(evento) {
  if (!evento?.escopo) return {
    pedido: "Reconciliar a ação, etapa e executor com o histórico. Conferir turno, área, escrita, Git e testes aplicáveis. Registrar as faltas e a prova antes de retomar.",
  };
  const { acao, faltas } = evento;
  if (!text(acao) || !idPattern.test(acao) || !Array.isArray(faltas) || !faltas.length ||
      !faltas.every(f => typeof f === "string" && Object.hasOwn(orientacoes, f)))
    throw Error("Diagnóstico de acesso inválido");
  if (evento.historico) return { acao, faltas, pedido: "Conferir o acesso atual da mesma ação e registrar uma prova nova." };
  const externas = faltas.filter(f => ["escrita", "git", "testes"].includes(f));
  const listar = itens => itens.map(f => orientacoes[f]).join(", ");
  const pedido = "Para liberar esta etapa, " + listar(faltas) + ". Conferir o acesso e retomar a mesma ação.";
  const operador = externas.length ? "Pode " + listar(externas) + "? Depois confiro o acesso e retomo esta ação." : undefined;
  return { acao, faltas, pedido, operador };
}

export function conferirPlano(c, op) {
  if (op.plano !== c.plano || op.versao !== c.versao || op.pausa !== false)
    throw Error("Confirme o plano vigente e as ordens atuais");
}

// O rótulo existe só no cartão. O valor original identifica a decisão.
export function cartao({ opcoes, recomendada, motivo, padrao }) {
  if (!Array.isArray(opcoes) || opcoes.length < 2 || !text(motivo) ||
      !opcoes.every(o => text(o) && o === o.trim() && !/[\r\n]|\brecomm?end(?:ed|ad[ao])\b/i.test(o)) ||
      new Set(opcoes.map(o => o.toLowerCase())).size !== opcoes.length ||
      !opcoes.includes(recomendada) || (padrao !== undefined && padrao !== recomendada))
    throw Error("Confira alternativas, recomendação, padrão e justificativa");
  return { opcoes: opcoes.map(o => o === recomendada ? o + " (recomendado)" : o), motivo };
}

// O histórico auxiliar não pode conceder um aceite ou avançar o rito.
function conferirContinuidade(t, canceladas) {
  const c = t.continuidade;
  if (c === undefined) return {};
  if (![c?.plano, c?.versao, c?.prova].every(text) || !Number.isSafeInteger(c.prioridade) ||
      c.prioridade < 0 || !Array.isArray(c.historico)) throw Error("Confira autorização, plano e prioridade");
  if (c.auditoriaProduto !== undefined)
    conferirAuditoria(t, { autor: "", executor: t.responsavel, etapa: "resultado", auditoriaProduto: c.auditoriaProduto });
  for (const e of t.eventos) {
    if ((e.tipo === "reserva" || e.tipo === "impedimento") &&
        !isDeepStrictEqual((e.tipo === "reserva" ? e : e.escopo)?.auditoriaProduto, c.auditoriaProduto))
      throw Error("Categoria divergente do plano");
  }
  const provas = new Set([c.prova.trim()]);
  const perguntas = new Set();
  const trocas = new Set(), indicadas = new Set();
  let pendente, substituida, troca, pausa = false, anterior = 0;
  function conferirProva(ref) {
    if (!text(ref) || provas.has(ref.trim())) throw Error("Exija prova inédita da decisão");
    provas.add(ref.trim());
  }
  for (const e of c.historico) {
    const at = Date.parse(e.at);
    if (substituida || !Number.isFinite(at) || at < anterior || at > Date.now() ||
        ![e.autor, e.motivo, e.proxima, e.etapa].every(text) || e.versao !== c.versao ||
        !(e.sha === null || candidato(e.sha))) throw Error("Histórico de continuidade inválido");
    anterior = at;
    conferirProva(e.prova);
    if (e.evento === "substituicao") {
      if (!text(e.por) || e.por === t.id) throw Error("Identifique a substituta");
      substituida = e.por;
    } else if (e.evento === "pausa" || e.evento === "recusa") {
      if (e.origem !== "Operador") throw Error("Confira a ordem do operador");
      pausa = true;
      if (pendente?.padrao) pendente = undefined;
    } else if (e.evento === "retomada") {
      if (!pausa || e.origem !== "Operador") throw Error("Exija a retomada expressa");
      pausa = false;
    } else if (pausa) throw Error("Tarefa pausada");
    else if (e.evento === "pergunta") {
      if (pendente || !text(e.pergunta) || perguntas.has(e.pergunta) || !text(e.assunto))
        throw Error("Confira a pergunta pendente");
      if (e.opcoes !== undefined || e.recomendada !== undefined) cartao(e);
      if (e.padrao !== undefined) {
        if (e.assunto !== "tecnica" || !text(e.padrao) || e.opcional !== true || e.reversivel !== true ||
            e.baixoRisco !== true) throw Error("Decisão exige resposta explícita");
        conferirProva(e.delegacao);
      }
      perguntas.add(e.pergunta);
      pendente = { ...e, envio: undefined };
    } else if (e.evento === "tecnica" && e.envioDe !== undefined) {
      if (!pendente?.padrao || pendente.envio || e.envioDe !== pendente.pergunta ||
          e.autor !== pendente.autor || e.etapa !== pendente.etapa || e.sha !== pendente.sha)
        throw Error("Confira a prova de envio da pergunta");
      pendente.envio = e.at;
    } else if (e.evento === "resposta" || e.evento === "padrao") {
      if (!pendente || e.pergunta !== pendente.pergunta || e.etapa !== pendente.etapa || e.sha !== pendente.sha)
        throw Error("Confira pergunta e versão");
      if (e.evento === "resposta") {
        if (!text(e.resposta) || e.origem !== "Operador") throw Error("Confira a resposta");
      } else {
        if (!pendente.padrao || (pendente.opcoes && !pendente.envio) || at - Date.parse(pendente.envio ?? pendente.at) < 60000 || e.resposta !== pendente.padrao)
          throw Error("Padrão indisponível");
        conferirProva(e.conferencia);
      }
      pendente = undefined;
    } else if (e.evento === "substituir-executor") {
      // Uma indicação que nenhuma reserva usou pode ser trocada por quem assumiu depois.
      const livre = troca?.anterior === e.anterior && identidade(troca.autor) !== identidade(e.autor) &&
        !t.eventos.some(x => x.tipo === "reserva" && x.acao === troca.acao);
      if (!canceladas.has(e.anterior) || (trocas.has(e.anterior) && !livre) || !text(e.executor) ||
          !text(e.acao) || !idPattern.test(e.acao) || e.acao === e.anterior)
        throw Error("Reconcilie a reserva anterior e use nova chave");
      if (indicadas.has(e.acao)) throw Error("Ação já indicada. Use nova chave");
      trocas.add(e.anterior);
      indicadas.add(e.acao);
      troca = e;
    } else if (e.evento === "baixa") {
      if (!text(e.dependencia) || t.dependencias.includes(e.dependencia)) throw Error("Baixa inválida");
    } else if (e.evento !== "tecnica") throw Error("Decisão desconhecida");
  }
  const ultima = t.eventos.findLast(e => ["reserva", "cancelamento", "recibo"].includes(e.tipo));
  const cancelada = ultima?.tipo === "cancelamento" ? ultima.acao : undefined;
  const nova = cancelada && troca?.anterior === cancelada ? troca : undefined;
  const resultado = t.tipo === "comando" && !t.ciclo &&
    t.eventos.some(e => e.tipo === "prova" && e.etapa === "resultado" && e.sha === t.refs.sha);
  const espera = substituida ? "Tarefa substituída por " + substituida : pausa ? "Pausa do operador" :
    pendente ? (pendente.padrao && pendente.envio && Date.now() - Date.parse(pendente.envio) >= 60000 ? "Reconferir pergunta" : "Aguardar resposta") :
    cancelada && !nova ? "Aguardar decisão de nova tentativa" : resultado ? "Conferir fecho do comando" : undefined;
  return { continuidade: c, espera, pergunta: pendente, troca: nova };
}

function validarSessao(op, planos) {
  if (!Object.hasOwn(op, "sessao")) return;
  const s = op.sessao;
  if (!exigirV8().sessaoValida(s?.autor) || !plataformaValida(s.plataforma) ||
      !["consultar", "continuar"].includes(s.intencao) || !Array.isArray(s.autorizadas) ||
      (op.autor !== undefined && op.autor !== s.autor)) throw Error("Confira a sessão e a intenção");
  const provas = new Map();
  for (const a of s.autorizadas) {
    if (!text(a?.id) || !text(a.prova) || !text(a.versao) || planos.get(a.plano) !== a.versao || provas.has(a.id))
      throw Error("Confira a autorização individual e a versão do plano");
    provas.set(a.id, a);
  }
  return { ...s, provas };
}

// Assumir ou abrir exige um pedido feito nesta conversa. A titular atual já o tem.
function semPedido(fila, t, sessao) {
  const eu = identidade(sessao.autor);
  const p = sessao.provas.get(t.id)?.pedido;
  const serve = p !== undefined ? pedidoServe(t, fila, p, sessao.autor)
    : comPedido(t) ? temPedido(t, eu) : titularLegada(t)?.autor === sessao.autor;
  if (!serve) return "Fora do pedido desta conversa";
}

function proximaOperacao(t, atual, sessao) {
  const c = atual.continuidade, v = atual.colaboracao;
  const a = sessao.provas.get(t.id);
  if (sessao.intencao !== "continuar") return { motivo: "Somente consulta" };
  if (!a || a.plano !== c.plano || a.versao !== c.versao || a.prova !== c.prova)
    return { motivo: "Conferir autorização da tarefa" };
  if (v?.saida) return v.titular.autor.toLowerCase() === sessao.autor.toLowerCase()
    ? { motivo: "Aguardar outra conversa assumir a saída" } : { operacao: "assumir" };
  const titular = v?.titular ?? titularLegada(t);
  if (titular && (titular.autor !== sessao.autor || (!titular.drenagemLegada && titular.plataforma !== sessao.plataforma)))
    return { motivo: "Conferir titular e plataforma da tarefa" };
  if (!titular && t.eventos.length) return { motivo: "Reconciliar histórico sem titular" };
  if (v?.transferencia) return { motivo: "Conferir transferência" };
  return { operacao: v || t.ciclo ? "reservar" : "abrir" };
}

export const delega = plataforma => ["claude", "codex"].includes(plataforma);

// Compartilhado pela reserva e pela fila quando a identidade já está determinada.
export function impedimentoExecutor(fila, autor, executor) {
  if (!text(autor) || !exigirV8().sessaoValida(executor) || /^az89[-_]/i.test(executor))
    return "Indique a identidade real do subagente";
  const normalizar = valor => identidade(valor).replace(/[-_]/g, "");
  const id = normalizar(executor);
  if (!id || id === normalizar(autor)) return "Uma titular não pode ser a executora";
  for (const { tarefa, atual } of fila.itens.values()) {
    if (atual.estado === "concluida") continue;
    const titular = atual.colaboracao?.titular ?? titularLegada(tarefa);
    if ((titular && normalizar(titular.autor) === id) || Object.values(atual.titulares).some(t => normalizar(t) === id))
      return "Uma titular não pode ser a executora";
  }
}

// Projeta ocupação sem criar agentes, atribuições ou uma segunda lista de conflitos.
function planejar(fila, sessao, prontas, capacidade, vagasAutorizadas) {
  const vagas = { ...capacidade };
  const projecao = { ...fila, abertas: [...fila.abertas] };
  const despachos = [];
  for (const { id, etapa, operacao, continuidade, troca } of prontas) {
    if (operacao !== "reservar" || etapa === "revisao") continue;
    const auditoriaProduto = continuidade.auditoriaProduto;
    const grupo = auditoriaProduto ? "auditoria" : "desenvolvimento";
    if (!vagas[grupo]) continue;
    const { tarefa } = fila.itens.get(id);
    const executor = troca?.executor ?? (identidade(tarefa.responsavel) === identidade(sessao.autor) ? undefined : tarefa.responsavel);
    const reserva = { tipo: "reserva", etapa, autor: sessao.autor, executor, auditoriaProduto, refs: tarefa.refs,
      ...(!auditoriaProduto && { vagasAutorizadas }) };
    if (restricaoFila(projecao, tarefa, reserva)) continue;
    const simples = !tarefa.tela && !tarefa.ciclo && ["qualidade", "esclarecimentos", "acoes", "adendo"].includes(etapa);
    const modeloSugerido = sessao.plataforma === "claude"
      ? (simples ? "Sonnet 5.6" : "Opus 5.6") : (simples ? "Sol 6.1" : "Astra 6.3");
    despachos.push({ id, etapa, grupo, modo: "subagentes", modeloSugerido });
    projecao.abertas.push(reserva);
    vagas[grupo]--;
  }
  return despachos;
}

// A posição lida orienta o coordenador. Só transition registra uma decisão ou reserva.
function orientar(fila, sessao, tarefas, proxima, pausa) {
  const alertas = [];
  if (sessao?.intencao !== "continuar" || typeof pausa !== "boolean")
    throw Error("Confira a sessão, as autorizações e a pausa antes de decidir");
  const retornos = [], confirmarEnvio = [], reconferir = [], decisoes = [], acompanhar = [], conferir = [], pontos = [];
  let esperaMs = null;
  const agora = Date.now();
  for (const { id, motivo, etapa } of tarefas) {
    const { tarefa: t, atual } = fila.itens.get(id);
    if (!atual.continuidade || proximaOperacao(t, atual, sessao).operacao !== "reservar") continue;
    for (const e of atual.continuidade.historico)
      if (!e.envioDe && ["tecnica", "resposta", "padrao"].includes(e.evento))
        decisoes.push({ id, evento: e.evento, pergunta: e.pergunta, resposta: e.resposta, motivo: e.motivo, prova: e.prova });
    if (pausa || atual.estado === "concluida" || (fila.exclusiva && fila.exclusiva !== id)) continue;
    if (atual.estado === "aberta" && atual.seguinte === "implementacao" && !atual.aguardar && !atual.espera) {
      const { reprovacoes } = historico(t);
      if (reprovacoes >= 2) alertas.push({ id, etapa, motivo: "rever-causa", reprovacoes });
    }
    if (atual.retomada.length && !atual.espera && !atual.bloqueios.length && !atual.dependencias.length) {
      if (atual.estado === "aberta" && !atual.colaboracao?.transferencia && !atual.colaboracao?.saida) {
        for (const r of atual.retomada) {
          if (atual.titulares[r.acao] !== sessao.autor) continue;
          if (r.situacao === "entrega" && r.sha === t.refs.sha)
            retornos.push({ id, etapa: r.etapa, acao: r.acao });
          else if (r.situacao !== "entrega" && ["revisao", "ci"].includes(r.etapa) && agora - Date.parse(r.at) >= 900000) {
            const v = atual.colaboracao;
            const pedido = r.etapa === "revisao" && v?.pedidos.find(p => p.acao === r.acao);
            const rota = pedido && exigirV8().rotaTecnica(id, v, pedido);
            if (rota && agora - fila.revisoes?.[rota.codigo] < 900000) continue;
            alertas.push({ id, etapa: r.etapa, motivo: r.etapa === "ci" ? "conferir-ci" : "conferir-monitor" });
          }
        }
      }
      // Lembrete, sem bloqueio: outra conversa só continua o que estiver escrito.
      for (const r of comPedido(t) ? atual.retomada : []) {
        if (r.situacao === "entrega" || r.etapa === "revisao" || atual.titulares[r.acao] !== sessao.autor) continue;
        const visto = t.eventos.findLast(e => e.acao === r.acao && (e.tipo === "reserva" || e.ponto));
        if (agora - Date.parse(visto.at) > 1800000) pontos.push({ id, etapa: r.etapa, acao: r.acao });
      }
      acompanhar.push(id);
      continue;
    }
    if (atual.estado !== "aberta") continue;
    const q = atual.pergunta;
    if (q?.padrao && q.autor === sessao.autor && !atual.aguardar &&
        q.etapa === etapa && q.sha === t.refs.sha &&
        ["Reconferir pergunta", "Aguardar resposta"].includes(motivo)) {
      if (!q.envio) {
        confirmarEnvio.push(id);
        continue;
      }
      const faltam = Date.parse(q.envio) + 60000 - agora;
      if (faltam <= 0) reconferir.push(id);
      else esperaMs = Math.min(esperaMs ?? Infinity, faltam);
    }
    if (atual.espera && atual.espera !== "Conferir fecho do comando") continue;
    if (["Declare a análise antes de editar", "Declare os recursos da tarefa antes da próxima reserva",
      "Conferir baixa de dependência", "Conferir candidato", "Conferir fecho", "Conferir fecho do comando"].includes(motivo))
      conferir.push(id);
  }
  const podeParar = !proxima && !confirmarEnvio.length && !reconferir.length && esperaMs === null && !acompanhar.length && !conferir.length;
  retornos.sort((a, b) => Number(b.etapa === "revisao") - Number(a.etapa === "revisao"));
  return { proxima, retornos, confirmarEnvio, reconferir, esperaMs, acompanhar, conferir, pontos, alertas, podeParar, decisoes };
}

export function consultarFila(op, ciclo, posicao) {
  const planos = new Map();
  if (Object.hasOwn(op, "planos")) {
    if (!Array.isArray(op.planos) || Object.hasOwn(op, "plano") || Object.hasOwn(op, "versao"))
      throw Error("Informe somente a lista de planos autorizados ou o par individual");
    for (const item of op.planos) {
      if (!text(item?.plano) || !text(item.versao) || planos.has(item.plano))
        throw Error("Confira uma versão vigente por plano autorizado");
      planos.set(item.plano, item.versao);
    }
  } else planos.set(op.plano, op.versao);
  const sessao = validarSessao(op, planos);
  const fila = posicao ?? lerFila(op.fila, check);
  if (!posicao) fila.revisoes = op.fila.revisoes;
  const { capacidade } = op;
  if (![capacidade?.desenvolvimento, capacidade?.auditoria].every(n => Number.isSafeInteger(n) && n >= 0))
    throw Error("Informe as vagas locais disponíveis");
  const { vagasAutorizadas } = op;
  limiteDesenvolvimento(vagasAutorizadas);
  const tarefas = [];
  for (const { tarefa: t, atual } of fila.itens.values()) {
    const c = atual.continuidade;
    const etapa = atual.seguinte ?? t.etapa;
    let motivo, operacao;
    if (atual.estado === "concluida") motivo = "Concluída";
    else if (atual.retomada.length) motivo = "Conferir reserva e agente";
    else if (!c || planos.get(c.plano) !== c.versao) motivo = "Fora do plano vigente";
    else if (op.pausa !== false) motivo = "Conferir pausa e ordens atuais";
    else if (sessao) {
      ({ motivo, operacao } = proximaOperacao(t, atual, sessao));
      if (["abrir", "assumir"].includes(operacao)) motivo = semPedido(fila, t, sessao);
      if (motivo) operacao = undefined;
    }
    const assumir = operacao === "assumir";
    if (motivo) {
      tarefas.push({ ...atual, etapa, motivo, decisoes: t.decisoes });
      continue;
    }
    if (atual.espera) motivo = atual.espera;
    else if (atual.dependencias.length) motivo = atual.dependencias.some(id =>
      fila.itens.get(id)?.atual.estado === "concluida") ? "Conferir baixa de dependência" : "Aguardar dependências";
    else if (atual.aguardar && (!assumir || atual.estado === "aguardando" || atual.bloqueios.length)) motivo = "Conferir impedimentos";
    else if (["escopo", "aceite-tela", "drenagem"].includes(etapa)) motivo = "Aguardar aceite de Operador";
    else if (["candidato", "fecho"].includes(etapa)) motivo = "Conferir " + etapa;
    else {
      const auditoriaProduto = c.auditoriaProduto;
      const executor = atual.troca?.executor ?? (etapa === "revisao" ? undefined : t.responsavel);
      const reserva = { tipo: "reserva", etapa, executor, auditoriaProduto, ...(!auditoriaProduto && { vagasAutorizadas }),
        autor: assumir ? "" : sessao?.autor ?? op.autor ?? "", ...(assumir && { evento: "assumir" }) };
      const v = atual.colaboracao;
      const p = v?.pedidos.find(x => x.chave === v.pedidoTecnico);
      if (p && !p.acao && !p.resposta && !assumir && etapa === "revisao" && !executor) {
        const previa = { ...reserva, pedido: p.chave, plataforma: p.destino.plataforma, executor: p.destino.autor,
          acesso: { leitura: true, escrita: false, git: "dispensado", testes: "dispensado" } };
        if (viaCLI(v, t.refs, previa)) Object.assign(reserva, previa);
      }
      const titular = v?.titular ?? titularLegada(t);
      const autor = sessao?.autor ?? op.autor ?? titular?.autor;
      const fixo = atual.troca || auditoriaProduto || (etapa === "implementacao" && !(v && t.responsavel === autor));
      if (fixo && !assumir && etapa !== "revisao" && delega(titular?.plataforma ?? sessao?.plataforma ?? op.plataforma))
        motivo = impedimentoExecutor(fila, autor, executor);
      motivo ??= restricaoFila(fila, t, reserva, sessao?.autor ?? op.autor);
      if (!motivo && !capacidade[auditoriaProduto ? "auditoria" : "desenvolvimento"] &&
          !viaCLI(v, t.refs, reserva)) motivo = "Aguardar vaga local";
    }
    if (motivo && !assumir) operacao = undefined;
    tarefas.push({ ...atual, etapa, motivo, operacao, decisoes: t.decisoes });
  }
  tarefas.sort((a, b) => (a.continuidade?.prioridade ?? Infinity) - (b.continuidade?.prioridade ?? Infinity)
    || (a.id < b.id ? -1 : 1));
  const prontas = tarefas.filter(t => !t.motivo);
  const elegiveis = prontas.map(t => t.id);
  const andamento = ciclo && orientar(fila, sessao, tarefas, elegiveis[0] ?? null, op.pausa);
  if (ciclo && delega(sessao.plataforma)) andamento.despachos = planejar(fila, sessao, prontas, capacidade, vagasAutorizadas);
  if (op.resumo !== false && ciclo) {
    const resumir = ({ id, etapa, motivo, operacao }) => ({ id, etapa, motivo, operacao });
    return { recomendacao: prontas.length ? resumir(prontas[0]) : null, elegiveis,
      tarefas: tarefas.filter(t => sessao?.provas.has(t.id)).map(resumir),
      ciclo: andamento };
  }
  return { recomendacao: prontas[0] ?? null, elegiveis, tarefas,
    ...(ciclo && { ciclo: andamento }) };
}

// Índice de recibos, nunca uma dispensa de testes. A prova vermelha antecede o candidato.
function historico(tarefa) {
  const entregas = new Map(), evidencias = {};
  let reprovacoes = 0;
  for (const e of tarefa.eventos) {
    if (e.tipo === "candidato") {
      evidencias.candidato = e.sha;
      delete evidencias.testes;
    }
    if (e.tipo === "relato" && e.situacao === "entrega") entregas.set(e.acao, e);
    if (e.tipo === "pendencia" || e.tipo === "cancelamento") entregas.delete(e.acao);
    if (e.tipo !== "recibo") continue;
    const r = entregas.get(e.acao);
    if (!r) continue;
    if (e.etapa === "revisao" && r.veredito === "reprovado") reprovacoes++;
    if (e.etapa === "tdd") evidencias.tdd = e.acao;
    if (e.etapa === "testes" && r.sha && r.sha === evidencias.candidato)
      evidencias.testes = { acao: e.acao, total: r.total };
    entregas.delete(e.acao);
  }
  return { reprovacoes, evidencias };
}

// Tempos de parede entre eventos. Não representam CPU, tokens ou trabalho exclusivo.
export function tempos(tarefa) {
  const etapas = [], abertas = new Map();
  const intervalo = (a, b) => b >= a ? b - a : null;
  for (const e of tarefa.eventos) {
    const at = Date.parse(e.at);
    if (e.tipo === "reserva") {
      const linha = { etapa: e.etapa, execucaoMs: null, conferenciaMs: null };
      etapas.push(linha);
      abertas.set(e.acao, { inicio: at, linha });
    }
    const r = abertas.get(e.acao);
    if (!r) continue;
    if (e.tipo === "relato" && e.situacao === "entrega") {
      r.entrega = at;
      r.linha.execucaoMs = intervalo(r.inicio, at);
    }
    if (e.tipo === "pendencia") {
      r.entrega = undefined;
      r.linha.execucaoMs = null;
    }
    if (e.tipo === "recibo") r.linha.conferenciaMs = intervalo(r.entrega, at);
    if (e.tipo === "cancelamento" || e.tipo === "recibo") abertas.delete(e.acao);
  }
  const candidatos = tarefa.eventos.filter(e => e.tipo === "candidato");
  const primeira = tarefa.eventos.find(e => e.tipo === "reserva");
  const integrado = tarefa.colaboracao?.findLast(e => e.evento === "integrado");
  const duracao = (a, b) => intervalo(Date.parse(a?.at), Date.parse(b?.at));
  return { id: tarefa.id, etapas, candidatos: candidatos.length, reprovacoes: historico(tarefa).reprovacoes,
    cancelamentos: tarefa.eventos.filter(e => e.tipo === "cancelamento").length,
    entreCandidatosMs: duracao(candidatos[0], candidatos.at(-1)), integracaoMs: duracao(primeira, integrado),
    fechoMs: duracao(primeira, tarefa.eventos.find(e => e.tipo === "fechar")) };
}

export function leituraIndividual(tarefa, estado, versao) {
  return { ...estado, versao, ...(tarefa.rito === 4 && { evidencias: historico(tarefa).evidencias }) };
}

function iniciarExecucao(e, completa) {
  const registro = { ...(e.modo && { modo: e.modo }), acao: e.acao, etapa: e.etapa, executor: e.executor, plataforma: e.plataforma,
    modelo: e.modelo, esforco: e.esforco, natureza: e.natureza, risco: e.risco, motivoRisco: e.motivoRisco,
    selecaoIncompleta: !completa, modeloEfetivo: "indisponivel", esforcoEfetivo: "indisponivel", divergencias: [] };
  if (!completa) registro.alerta = "Seleção incompleta. Confira o pedido original sem inferir modelo ou esforço.";
  return registro;
}

function comparavel(campo, valor) {
  if (campo === "esforco") {
    if (valor === "high") return "alto";
    if (valor === "medium" || valor === "médio") return "medio";
  }
  return valor;
}

function observar(execucao, e) {
  for (const [pedido, valor, fonte, autor] of [
    ["modelo", "modeloEfetivo", "fonteModelo", "autorModelo"],
    ["esforco", "esforcoEfetivo", "fonteEsforco", "autorEsforco"],
  ]) {
    if (e[valor] === undefined && e[fonte] === undefined) continue;
    // Um relato legado pode declarar o modelo sem identificar a fonte. Preserve apenas no histórico.
    if (execucao.selecaoIncompleta && e.tipo === "relato" && pedido === "modelo" && e[fonte] === undefined && text(e[valor])) continue;
    if (!text(e[valor]) || !text(e[fonte]))
      throw Error("Confira o valor efetivo e sua fonte");
    const observado = comparavel(pedido, e[valor]);
    if (execucao[autor]) {
      if (comparavel(pedido, execucao[valor]) !== observado) throw Error("Observações conflitantes. Reconcilie a entrega");
      continue;
    }
    execucao[valor] = e[valor];
    execucao[fonte] = e[fonte];
    execucao[autor] = e.autor;
    if (text(execucao[pedido]) && comparavel(pedido, execucao[pedido]) !== observado) execucao.divergencias.push(pedido);
  }
}

export function check(task) {
  const { id, estado, responsavel, refs, eventos, bloqueios, decisoes, dependencias } = task;
  if (!["aberta", "aguardando", "concluida"].includes(estado)) throw Error("estado inválido");
  if (!["comando", "implementacao"].includes(task.tipo) || typeof task.tela !== "boolean" ||
      (task.ciclo !== undefined && typeof task.ciclo !== "boolean") || (task.tela && task.tipo === "comando"))
    throw Error("tipo, tela ou ciclo inválido");
  if (![id, task.objetivo, task.etapa, responsavel, refs?.branch, refs?.worktree, task.proxima].every(text)
    || !idPattern.test(id) || !Array.isArray(eventos)
    || ![bloqueios, decisoes, dependencias].every(values => Array.isArray(values) && values.every(text)))
    throw Error("registro incompleto");
  if (task.pedidos !== undefined && !(Array.isArray(task.pedidos) && task.pedidos.length && task.pedidos.every(pedidoValido)))
    throw Error("Confira os pedidos registrados");
  if (task.pendencias !== undefined && !(Array.isArray(task.pendencias) &&
      task.pendencias.every(p => text(p?.descricao) && (text(p.sucessora) || text(p.decisao)))))
    throw Error("Confira as pendências do fecho");

  if (task.politicaSelecao !== undefined && !["7.2", "8.3"].includes(task.politicaSelecao)) throw Error("Política de seleção inválida");
  if (task.politicaSelecao === "8.3") {
    if (task.rito !== 4 || task.tipo !== "implementacao" || !task.continuidade) throw Error("Confira a entrada 8.3");
    const v8 = exigirV8();
    if (!task.colaboracao && eventos.some(e => v8.precisaAnalise(task, e)))
      throw Error("Declare a análise antes de editar");
  }
  const execucoes = new Map();
  const titulares = new Map();
  const canceladas = new Set();
  const despachos = new Map();
  const auditorias = new Map();
  const relatos = new Map();
  const autores = new Set([identidade(responsavel)]);
  const revisores = new Set();
  const confirmadas = new Set();
  const provas = new Set();
  for (const e of eventos) {
    if (!text(e.autor) || !text(e.at) || !Number.isFinite(Date.parse(e.at))) throw Error("evento inválido");
    if (e.tipo === "reserva" || (e.tipo === "impedimento" && e.escopo)) {
      const dados = e.tipo === "reserva" ? e : e.escopo;
      if (task.rito === 4 || dados.modo !== undefined) conferirModo(dados, e);
      if (dados.pedido !== undefined && (task.rito !== 4 || !task.colaboracao || e.etapa !== "revisao"))
        throw Error("Pedido exige reserva de revisão V4 com colaboração");
      limiteDesenvolvimento(dados.vagasAutorizadas, dados.auditoriaProduto !== undefined);
      const completa = conferirSelecao(dados, e.etapa, task.politicaSelecao !== undefined);
      if (e.tipo === "reserva") execucoes.set(e.acao, iniciarExecucao(e, completa));
      const auditoriaProduto = dados.auditoriaProduto;
      if (auditoriaProduto !== undefined) {
        // Uma troca com outro auditor não invalida as reservas de antes. Cada uma vale com o responsável da época.
        const posicao = eventos.indexOf(e), trocas = task.colaboracao?.filter(x => ["confirmar", "assumir", "retomar"].includes(x.evento) && x.executor !== undefined) ?? [];
        const daEpoca = trocas.some(x => x.posicao > posicao) ? trocas.findLast(x => x.posicao <= posicao)?.executor ?? e.executor : responsavel;
        conferirAuditoria({ ...task, responsavel: daEpoca }, { ...e, auditoriaProduto });
      }
      // A ausência da marcação também vincula a ação, inclusive entre dois impedimentos.
      if (auditorias.has(e.acao) && !isDeepStrictEqual(auditorias.get(e.acao), auditoriaProduto))
        throw Error("Auditoria de produto divergente na mesma ação");
      auditorias.set(e.acao, auditoriaProduto);
    }
    const despacho = despachos.get(e.acao);
    if (task.rito === 4 && ["operador", "fechar"].includes(e.tipo)) continue;
    if (e.tipo === "relato") {
      if (!text(despacho?.executor) || identidade(e.autor) !== identidade(despacho.executor) ||
          (despacho.modo !== "direto" && identidade(e.autor) === identidade(titulares.get(e.acao))) || !text(e.etapa) || e.etapa !== despacho.etapa ||
          !(e.base === null || candidato(e.base)) || e.base !== despacho.base ||
          !(candidato(e.sha) || (e.base === null && e.sha === null)) ||
          (e.etapa !== "implementacao" && e.base !== null && e.sha !== e.base) ||
          !["progresso", "entrega", "impedimento"].includes(e.situacao) || !text(e.prova))
        throw Error("Relato fora do despacho");
      if (!relatos.has(e.acao)) relatos.set(e.acao, new Set());
      const usadas = relatos.get(e.acao);
      if (despacho.situacao === "entrega" || usadas.has(e.prova.trim())) throw Error("Relato repetido ou entrega em conferência");
      usadas.add(e.prova.trim());
      observar(execucoes.get(e.acao), e);
      Object.assign(despacho, { situacao: e.situacao, sha: e.sha, prova: e.prova.trim(), at: e.at });
      continue;
    }
    if (e.tipo === "impedimento" || e.tipo === "candidato") {
      if (!text(e.prova) || !text(e.proxima)) throw Error("registro sem evidência ou próxima ação");
      continue;
    }
    if (e.tipo === "pendencia") {
      if (titulares.get(e.acao) !== e.autor || !text(e.prova) || !text(e.proxima))
        throw Error("pendência sem titular ou prova");
      Object.assign(despacho, { situacao: "pendencia", prova: e.prova, at: e.at });
      delete despacho.sha;
      const anterior = execucoes.get(e.acao);
      execucoes.set(e.acao, iniciarExecucao(anterior, !anterior.selecaoIncompleta));
      continue;
    }
    if (e.tipo === "prova") {
      if (!text(e.etapa) || !text(e.prova)) throw Error("prova incompleta");
      if (task.rito !== 4 && e.etapa === "tdd" && !/^(vermelho|ponte|sem teste):\s*\S/.test(e.prova)) throw Error("tdd sem evidência ou motivo");
      if (e.sha !== refs.sha) continue;
      if (e.etapa === "implementacao") autores.add(identidade(e.autor));
      if (e.etapa === "revisao") revisores.add(identidade(e.autor));
      else provas.add(e.etapa);
      continue;
    }
    if (!text(e.acao) || !idPattern.test(e.acao)) throw Error("ação inválida");
    const titular = titulares.get(e.acao);
    if (e.tipo === "reserva") {
      if (titular || confirmadas.has(e.acao) || canceladas.has(e.acao)) throw Error("ação duplicada");
      titulares.set(e.acao, e.autor);
      despachos.set(e.acao, { acao: e.acao, etapa: e.etapa, executor: e.executor, base: e.base, ...(e.modo && { modo: e.modo }),
        situacao: "reserva", at: e.at });
    } else if (e.tipo === "transferencia") {
      if (!titular || e.de !== titular || !text(e.para) || e.para !== e.autor ||
          identidade(e.para) === identidade(titular) || !text(e.motivo) || !text(e.prova) ||
          (text(despacho.executor) && identidade(e.para) === identidade(despacho.executor)))
        throw Error("transferência inválida");
      titulares.set(e.acao, e.para);
    } else if (e.tipo === "recibo" || e.tipo === "cancelamento") {
      if (!titular || !text(e.prova)) throw Error("recibo ou cancelamento sem reserva ou prova");
      if (e.autor !== titular) throw Error("apenas o titular pode resolver a ação");
      if (e.tipo === "recibo" && (relatos.has(e.acao) || e.provaEntrega !== undefined) && (despacho.situacao !== "entrega" ||
          e.provaEntrega !== despacho.prova || e.sha !== despacho.sha || e.etapa !== despacho.etapa))
        throw Error("Confira a entrega atual antes do aceite");
      if (e.tipo === "recibo") observar(execucoes.get(e.acao), e);
      titulares.delete(e.acao);
      despachos.delete(e.acao);
      (e.tipo === "recibo" ? confirmadas : canceladas).add(e.acao);
    } else throw Error("tipo de evento inválido");
  }

  for (const despacho of despachos.values())
    if (despacho.base !== undefined && despacho.base !== refs.sha) throw Error("Base da reserva mudou");
  const rito = task.rito === 4 ? conferirRito(task) : {};
  if (estado === "concluida") {
    if (titulares.size || bloqueios.length || dependencias.length) throw Error("pendente de resolução");
    if (!decisoes.length || !/^[0-9a-f]{40}$/.test(refs.sha)) throw Error("decisão ou versão ausente");
    if ([...revisores].some(revisor => !autores.has(revisor))) provas.add("revisao");
    const etapas = task.rito === 4 ? [] : task.tipo === "comando" ? ["resultado"] : [
      "escopo", "requirements", "qualidade", "esclarecimentos", "plano", "acoes", "auditoria", "implementacao", "tdd",
      "testes", "impacto", "regressao", "adendo", "ci", "revisao",
    ];
    if (task.tela && task.rito !== 4) etapas.push("mockup", "aceite-tela");
    for (const etapa of etapas)
      if (!provas.has(etapa)) throw Error("falta prova da versão atual: " + etapa);
  }
  const colaboracao = task.colaboracao === undefined ? undefined : exigirV8().reconstruir(task);
  const aguardar = Boolean(colaboracao?.transferencia || colaboracao?.saida) || estado === "aguardando" || Boolean(titulares.size || bloqueios.length || dependencias.length);
  return { ...rito, ...(colaboracao && { colaboracao }), ...conferirContinuidade(task, canceladas), id, estado, aguardar, bloqueios, dependencias, etapa: task.etapa, responsavel, proxima: task.proxima,
    ...(bloqueios.includes(impedimento) && { solicitacao: solicitarAcesso(eventos.findLast(e => e.tipo === "impedimento")) }),
    execucoes: [...execucoes.values()], pendentes: [...titulares.keys()], titulares: Object.fromEntries(titulares), retomada: [...despachos.values()],
    confirmadas: [...confirmadas], canceladas: [...canceladas] };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const medir = process.argv[2] === "--tempos" && process.argv.length === 4;
  const id = process.argv[medir ? 3 : 2];
  try {
    if (process.argv.length === 3 && ["--fila", "--ciclo", "--parar", "--aguardar"].includes(id)) {
      const result = consultarFila(lerJson(readFileSync(0, "utf8")), id !== "--fila");
      const ciclo = result.ciclo;
      if (id === "--aguardar" && ciclo.esperaMs !== null && !ciclo.proxima &&
          !ciclo.retornos.length && !ciclo.confirmarEnvio.length && !ciclo.reconferir.length && !ciclo.conferir.length) {
        // Não retenha a trava da fila. Acordar exige nova leitura remota e do chat.
        await new Promise(resolve => setTimeout(resolve, Math.min(ciclo.esperaMs, 60000)));
        console.log(JSON.stringify({ ciclo: { reler: true, podeParar: false } }));
        process.exitCode = 3;
      } else {
        console.log(JSON.stringify(result, null, 2));
        if (id === "--parar" && !ciclo.podeParar) process.exitCode = 3;
        else if (!result.recomendacao) process.exitCode = 2;
      }
    } else {
      if (!id || !idPattern.test(id)) throw Error("uso: node .reversa/central/check.mjs <id>");
      const bytes = readFileSync(new URL("./" + id + ".json", import.meta.url));
      const task = lerJson(bytes);
      if (task?.id !== id) throw Error("identificador divergente");
      conferirFormato(task);
      const result = check(task);
      console.log(JSON.stringify(medir ? tempos(task) : leituraIndividual(task, result, versao(bytes)), null, 2));
      if (!medir && (result.aguardar || result.espera)) {
        console.error("Conferir espera, bloqueios, dependências e recibos antes de prosseguir. Não repetir ações.");
        process.exitCode = 2;
      }
    }
  } catch (error) {
    console.error(error.constructor === Error ? error.message : "Registro ausente ou inválido.");
    process.exitCode = 1;
  }
}
