import { lstatSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { candidato, cartao, check, conferirPlano, delega, identidade, idPattern, impedimento, impedimentoExecutor, solicitarAcesso, text, versao } from "./check.mjs";

import { isDeepStrictEqual } from "node:util";
import { conferirModo, copia, ramo, comPedido, registrarAviso, registrarPedido, temPedido, validarPendencias, validarPonto, viaCLI, exigirV8, conferirAuditoria, conferirFila, conferirFormato, conferirTitularLegada, titularLegada, lerFila, lerJson } from "./rito.mjs";

function diagnosticar(acesso, area, leitura) {
  const faltas = [];
  if (!text(acesso?.turno)) faltas.push("turno");
  if (acesso?.area !== area) faltas.push("area");
  if (!leitura && acesso?.escrita !== true) faltas.push("escrita");
  for (const item of ["git", "testes"])
    if (acesso?.[item] !== true && acesso?.[item] !== "dispensado") faltas.push(item);
  if (!text(acesso?.prova)) faltas.push("prova");
  return faltas;
}

// Só na escrita. A releitura, os relatos e os recibos seguem a reserva que os originou.
function conferirDelegacao(op, fila) {
  if (op.modo === "direto" && !["gemini", "antigravity", "opencode"].includes(op.plataforma))
    throw Error("A coordenação precisa delegar a um subagente");
  if (!delega(op.plataforma) || op.etapa === "revisao") return;
  const motivo = impedimentoExecutor(fila, op.autor, op.executor);
  if (motivo) throw Error(motivo);
}

function conferirExecutor(tarefa, op, sha, dados = op) {
  const { executor, etapa } = op;
  const direto = conferirModo(dados, op);
  if (!text(executor))
    throw Error("Indique executor distinto da coordenação");
  const responsavel = identidade(executor) === identidade(tarefa.responsavel);
  // A titular que constava como responsável delega esta ação, sem trocar a autoria do histórico.
  // Quem retomou a tarefa pode delegar em qualquer ferramenta.
  const retomou = tarefa.colaboracao?.some(e => e.evento === "retomar" && e.autor === dados.autor);
  const delegada = (delega(dados.plataforma) || retomou) && dados.modo === "subagentes" && tarefa.colaboracao &&
    dados.autor === tarefa.responsavel;
  if (etapa === "implementacao" && !direto && !responsavel && !delegada) throw Error("Implementação fora da atribuição");
  if (etapa === "revisao" && (responsavel || tarefa.eventos.some(e =>
      e.tipo === "prova" && e.etapa === "implementacao" && e.sha === sha && identidade(e.autor) === identidade(executor))))
    throw Error("Revisão sem independência");
}

function registrar(tarefa, op, atual) {
  const { evento, autor, motivo, prova, proxima, versao, pergunta, origem, resposta, conferencia,
    padrao, delegacao, opcional, baixoRisco, reversivel, assunto, dependencia, por, anterior, acao, executor } = op;
  const c = tarefa.continuidade;
  if (!c || tarefa.estado === "concluida") throw Error("Tarefa fora da continuidade");
  conferirPlano(c, evento === "pausa" || evento === "recusa" ? { ...op, pausa: false } : op);
  const fila = lerFila(op.fila, check, true);
  const etapa = atual.seguinte ?? tarefa.etapa;
  if (["pergunta", "padrao", "resposta"].includes(evento) && atual.colaboracao &&
      op.plataforma !== atual.colaboracao.titular.plataforma)
    throw Error("Confira a plataforma da titular");
  const e = { evento, autor, motivo, prova, proxima, versao, etapa, sha: tarefa.refs.sha, at: new Date().toISOString() };
  const confirmar = evento === "pergunta" && op.confirmar === true;
  if ((evento === "padrao" || (evento === "pergunta" && (confirmar || padrao !== undefined))) &&
      (!atual.colaboracao || atual.aguardar || (fila.exclusiva && fila.exclusiva !== tarefa.id)))
    throw Error("Confira impedimentos, reservas e dependências");
  if (evento === "baixa") {
    if (!tarefa.dependencias.includes(dependencia) || fila.itens.get(dependencia)?.atual.estado !== "concluida")
      throw Error("Confira o fecho da dependência");
    tarefa.dependencias = tarefa.dependencias.filter(id => id !== dependencia);
    e.dependencia = dependencia;
  } else if (evento === "substituicao") {
    const outra = fila.itens.get(por)?.tarefa;
    if (atual.pendentes.length || atual.pergunta) throw Error("Reconcilie a reserva e a pergunta antes da substituição");
    if (!outra?.continuidade || outra.estado === "concluida" || outra.continuidade.plano !== c.plano ||
        outra.continuidade.historico.some(item => item.evento === "substituicao"))
      throw Error("Confira a substituta no plano");
    e.por = por;
  } else if (evento === "substituir-executor") {
    const ultima = tarefa.eventos.findLast(item => ["reserva", "recibo", "cancelamento"].includes(item.tipo));
    if (atual.pendentes.length || ultima?.tipo !== "cancelamento" || ultima.acao !== anterior ||
        atual.confirmadas.includes(acao) || atual.canceladas.includes(acao)) throw Error("Confira o cancelamento");
    const atribuicao = { autor, executor, etapa, plataforma: op.plataforma, modo: op.modo ?? "subagentes", auditoriaProduto: c.auditoriaProduto };
    if (atual.colaboracao && op.plataforma !== atual.colaboracao.titular.plataforma)
      throw Error("Confira a plataforma da titular");
    conferirDelegacao(atribuicao, fila);
    conferirExecutor(tarefa, atribuicao, tarefa.refs.sha);
    conferirAuditoria(tarefa, { autor, executor, etapa, auditoriaProduto: c.auditoriaProduto });
    Object.assign(e, { anterior, acao, executor });
  } else if (confirmar) {
    // Uma anotação técnica é legível também pelos clientes anteriores.
    Object.assign(e, { evento: "tecnica", envioDe: pergunta });
    if (!text(pergunta)) throw Error("Identifique a pergunta enviada");
  } else if (evento === "pergunta") {
    if (padrao !== undefined && ["escopo", "aceite-tela", "drenagem"].includes(etapa))
      throw Error("Aceite explícito obrigatório");
    Object.assign(e, { pergunta, assunto, opcoes: op.opcoes, recomendada: op.recomendada,
      padrao, delegacao, opcional, baixoRisco, reversivel });
  } else if (evento === "padrao") {
    if (!atual.pergunta?.envio || atual.pergunta.autor !== autor || atual.pergunta?.sha !== tarefa.refs.sha ||
        atual.pergunta?.etapa !== etapa || ["escopo", "aceite-tela", "drenagem"].includes(etapa))
      throw Error("Reconfira titular, versão e decisão obrigatória");
    Object.assign(e, { pergunta, conferencia, resposta: atual.pergunta.padrao });
  } else {
    Object.assign(e, { pergunta, origem, resposta });
  }
  c.historico.push(e);
  tarefa.proxima = proxima;
  return e.evento === "pergunta" ? { cartao: cartao(e) } : {};
}

function entrada(id, op, arquivo) {
  const t = op.tarefa;
  const fila = lerFila(op.fila, check, true);
  if (t?.colaboracao !== undefined || t?.pedidos !== undefined || t?.pendencias !== undefined || op.tipo !== "entrada" || !text(op.autor) || id === "--fila" || t?.id !== id ||
      lstatSync(arquivo, { throwIfNoEntry: false }) || t.estado !== "aberta" ||
      !Array.isArray(t.continuidade?.historico) || t.continuidade.historico.length || t.eventos.length ||
      !(t.refs.sha === null || candidato(t.refs.sha)) || t.dependencias.includes(id) ||
      t.etapa !== (t.ciclo ? "drenagem" : t.tipo === "implementacao" ? "requirements" : "resultado") ||
      t.rito !== (t.ciclo || t.tipo === "implementacao" ? 4 : 3)) throw Error("Confira a entrada inédita do plano");
  registrarPedido(t, fila, op);
  t.politicaSelecao = t.tipo === "implementacao" ? "8.3" : "7.2";
  return t;
}

// Quem assume com a antiga ainda ativa não divide pasta nem ramo com ninguém.
function copiaPropria(tarefa, fila, { evento, copia: c }) {
  if (evento !== "retomar" || !c || Object.keys(c).sort().join() !== "pasta,ramo" || ![c.pasta, c.ramo].every(text))
    throw Error("Informe a cópia própria, com pasta e ramo novos");
  const refs = { ...tarefa.refs, worktree: c.pasta, branch: c.ramo };
  for (const { tarefa: t, atual } of fila.itens.values())
    if ((t.id === tarefa.id || atual.estado !== "concluida") && (copia(t.refs) === copia(refs) || ramo(t.refs) === ramo(refs)))
      throw Error("A cópia própria já é usada por " + t.id + ". Escolha outra pasta e outro ramo");
  return refs;
}

function transicao(tarefa, op) {
  const atual = check(tarefa);
  const { tipo, autor, etapa, acao, proxima, prova, executor, sha, acesso } = op;
  if (tipo !== "colaboracao" || op.evento === "abrir") conferirTitularLegada(tarefa, op);
  if (tipo === "colaboracao") {
    if (atual.continuidade) conferirPlano(atual.continuidade, op);
    const fila = lerFila(op.fila, check, true);
    if (["abrir", "assumir", "confirmar", "retomar"].includes(op.evento)) registrarPedido(tarefa, fila, op);
    if (op.evento === "pedir") registrarAviso(tarefa, atual, fila, op);
    // Quem assume precisa conseguir delegar a quem indicou. Depois da troca seria tarde para recusar.
    if (op.evento === "retomar" && op.executor !== undefined)
      conferirDelegacao({ autor: op.autor, executor: op.executor, plataforma: op.plataforma }, fila);
    if (op.copia === undefined) return exigirV8().registrar(tarefa, op, atual, fila);
    const refs = copiaPropria(tarefa, fila, op);
    const copia = { ...op.copia, dePasta: tarefa.refs.worktree, deRamo: tarefa.refs.branch };
    const r = exigirV8().registrar(tarefa, { ...op, copia }, atual, fila);
    tarefa.refs = refs;
    return r;
  }
  // Antes da abertura não há titular a conferir. Depois dela, só a sucessão com pedido troca a titular.
  if (!atual.colaboracao && comPedido(tarefa) && ["reserva", "operador", "candidato", "fechar", "continuidade"].includes(tipo) &&
      !temPedido(tarefa, autor) && titularLegada(tarefa)?.autor !== autor)
    throw Error("Fora do pedido desta conversa");
  if (atual.colaboracao) exigirV8().autorizar(atual.colaboracao, op);
  if (tipo === "continuidade") return registrar(tarefa, op, atual);
  if (tipo === "retorno" && (atual.espera || op.pausa === true)) throw Error("Resolva a espera antes do retorno");
  if (atual.continuidade && ["reserva", "operador", "fechar", "candidato"].includes(tipo)) {
    conferirPlano(atual.continuidade, op);
    if (atual.espera) throw Error(atual.espera);
    if (tipo === "reserva") {
      const auditoria = atual.continuidade.auditoriaProduto;
      const vagas = auditoria ? op.capacidade?.auditoria : op.capacidade?.desenvolvimento;
      if (!Number.isSafeInteger(vagas) || vagas < (viaCLI(atual.colaboracao, tarefa.refs, op) ? 0 : 1) || !isDeepStrictEqual(auditoria, op.auditoriaProduto))
        throw Error("Confira categoria e capacidade local");
      if (atual.troca && (atual.troca.acao !== acao || atual.troca.executor !== executor))
        throw Error("Siga a substituição autorizada");
    }
  }
  const eventos = tarefa.eventos;
  const v4 = tarefa.rito === 4;
  if (!v4 && tipo === "reserva" && (["extracao", "step-04"].includes(etapa) ||
      op.skill === "reversa" || (tarefa.tipo === "comando" && (etapa === "implementacao" || op.skill === "reversa-coding"))))
    throw Error("Use o rito da implementação ou da extração");
  const { skill, unidade, modelo, plataforma, esforco, natureza, risco, motivoRisco, versaoTela, comando, total, veredito } = op;
  const { modeloEfetivo, fonteModelo, esforcoEfetivo, fonteEsforco } = op;
  const observacao = { modeloEfetivo, fonteModelo, esforcoEfetivo, fonteEsforco };
  const selecao = { modo: op.modo, pedido: op.pedido, modelo, plataforma, esforco, natureza, risco, motivoRisco, ...(v4 && { skill, unidade, versaoTela }) };
  if (v4 && tipo !== "candidato" && etapa !== atual.seguinte) throw Error("Confira a etapa autorizada");
  const at = new Date().toISOString();
  const origem = eventos.find(e => e.tipo === "reserva" && e.acao === acao);
  if (tipo === "relato") {
    if (!origem || op.base !== tarefa.refs.sha || !text(prova)) throw Error("Confira a reserva, base e prova");
    conferirExecutor(tarefa, { autor: origem.autor, executor: autor, etapa }, sha, origem);
    if (comPedido(tarefa) && ["progresso", "entrega"].includes(op.situacao) && etapa !== "revisao" || op.ponto !== undefined) validarPonto(op.ponto);
    // O operador confirma o efeito por essa prova, que precisa caber nos sinais da troca.
    if (op.ponto?.efeito && !(exigirV8().seguro(prova.trim()) && prova.trim().length <= 120))
      throw Error("Use uma prova curta, em uma linha e com até 120 caracteres, no ponto com efeito externo");
    if (op.situacao === "entrega" && op.ponto?.efeito) throw Error("Confira o efeito externo antes da entrega. Entregue com um ponto sem efeito");
    eventos.push({ at, tipo, autor, etapa, acao, base: op.base, sha, situacao: op.situacao, prova: prova.trim(),
      ...observacao, ponto: op.ponto, ...(v4 && { skill, unidade, versaoTela, comando, total, veredito }) });
    return { conferir: true };
  }
  if (atual.estado === "concluida" || ![autor, etapa, proxima].every(text)) throw Error("Transição inválida");
  const base = { at, autor, etapa, proxima };
  if (v4 && ["operador", "fechar"].includes(tipo)) {
    if (atual.aguardar) throw Error("Conferir pendências antes de avançar");
    eventos.push({ ...base, tipo, origem: op.origem, plano: op.plano, versaoTela, prova,
      ...(etapa === "drenagem" && { plataforma }) });
    if (tipo === "fechar") {
      validarPendencias(tarefa, op.pendencias, lerFila(op.fila, check, true));
      tarefa.pendencias = op.pendencias;
      tarefa.estado = "concluida";
    }
  } else if (tipo === "reserva") {
    conferirExecutor(tarefa, op, tarefa.refs.sha);
    const bloqueada = tarefa.bloqueios.includes(impedimento);
    if (origem || !text(acao) || !idPattern.test(acao) || atual.pendentes.length || atual.dependencias.length ||
        tarefa.bloqueios.some(b => b !== impedimento) || (atual.aguardar && !bloqueada))
      throw Error("Conferir pendências antes de reservar");
    const leitura = etapa === "revisao" && acesso?.leitura === true && acesso.escrita === false &&
      acesso.git === "dispensado" && acesso.testes === "dispensado";
    const faltas = diagnosticar(acesso, tarefa.refs.worktree, leitura);
    const evidencia = text(acesso?.prova) ? acesso.prova.trim() : "Acesso não comprovado";
    if (bloqueada && eventos.some(e =>
      (e.tipo === "impedimento" && e.prova.trim() === evidencia) ||
      (e.tipo === "reserva" && text(e.acesso?.prova) && e.acesso.prova.trim() === evidencia)))
      return { avisar: false, repetido: true };
    const escopo = { auditoriaProduto: op.auditoriaProduto, ...selecao, area: tarefa.refs.worktree, branch: tarefa.refs.branch, base: tarefa.refs.sha,
      git: acesso?.git !== "dispensado", testes: acesso?.testes !== "dispensado" };
    const anterior = bloqueada && eventos.findLast(e => e.tipo === "impedimento");
    const historico = bloqueada && !anterior?.escopo;
    if (!historico && /^eventos\//i.test(evidencia))
      throw Error("Referência histórica exclusiva da reconciliação");
    if (bloqueada) {
      if (anterior?.escopo) {
        // Um impedimento direto anterior à 8.13 ainda não iniciou execução.
        // Só a mesma titular com prova nova e acesso completo pode delegar a mesma ação.
        const converter = anterior.escopo.modo === "direto" && delega(plataforma) &&
          escopo.modo === "subagentes" && anterior.autor === autor && anterior.executor === autor && !faltas.length;
        const esperado = converter ? { ...anterior.escopo, modo: "subagentes" } : anterior.escopo;
        if (anterior.acao !== acao || anterior.etapa !== etapa || (!converter && identidade(anterior.executor) !== identidade(executor)) ||
            Object.keys(escopo).some(k => !isDeepStrictEqual(esperado[k], escopo[k])))
          throw Error("Ação ou escopo divergente do impedimento");
      } else if (!faltas.length || anterior?.etapa !== etapa || evidencia !== "eventos/" + (eventos.indexOf(anterior) + 1)) {
        throw Error("Reconcilie o impedimento antigo e registre as faltas antes da retomada");
      }
      if (!faltas.length && !/^(?:[\w.-]+\/)[\w./#-]+$|^[a-z]+\d+$/i.test(evidencia))
        throw Error("Indique a referência da conferência de acesso");
    }
    if (faltas.length) {
      if (!bloqueada) tarefa.bloqueios.push(impedimento);
      tarefa.estado = "aguardando";
      const evento = { ...base, tipo: "impedimento", acao, executor: executor.trim(), escopo, faltas,
        historico, prova: evidencia };
      const { pedido, operador } = solicitarAcesso(evento);
      const avisar = Boolean(operador && !anterior?.aviso);
      tarefa.proxima = pedido;
      eventos.push({ ...evento, proxima: pedido, aviso: avisar || anterior?.aviso === true });
      return { avisar };
    }
    tarefa.bloqueios = [];
    tarefa.estado = "aberta";
    const { turno, area, escrita, git, testes } = acesso;
    eventos.push({ ...base, tipo, acao, base: tarefa.refs.sha, auditoriaProduto: op.auditoriaProduto,
      vagasAutorizadas: op.vagasAutorizadas, ...selecao, executor: executor.trim(), acesso: { turno, area, escrita, git, testes, ...(leitura && { leitura }), prova: evidencia } });
  } else if (tipo === "candidato") {
    if (atual.aguardar || !candidato(sha) || sha === tarefa.refs.sha || !text(prova))
      throw Error("Conferir o novo candidato e as pendências");
    tarefa.refs.sha = sha;
    eventos.push({ ...base, tipo, sha, prova });
  } else {
    if (!text(acao) || !Object.hasOwn(atual.titulares, acao) || atual.titulares[acao] !== autor || !text(prova)) throw Error("Conferir titular e prova");
    if (origem?.etapa && origem.etapa !== etapa) throw Error("Etapa divergente da reserva");
    const pendencia = eventos.some(e => e.tipo === "pendencia" && e.acao === acao);
    if (atual.bloqueios.length || atual.dependencias.length || (atual.estado === "aguardando" && !pendencia))
      throw Error("Resolva a espera antes de avançar");
    if (tipo === "pendencia") {
      // A resposta técnica não pode ser refeita. Contestá-la aqui deixaria a ação sem saída.
      if (origem?.pedido !== undefined && tarefa.colaboracao?.some(e => e.evento === "responder" && e.chave === origem.pedido))
        throw Error("O revisor já respondeu. Transcreva a resposta, se faltar, e registre o retorno. Se discordar, leve um novo candidato à revisão");
      tarefa.estado = "aguardando";
      eventos.push({ ...base, tipo, acao, prova });
    } else {
      conferirExecutor(tarefa, op, sha, origem);
      if (tipo !== "retorno" || !(candidato(sha) || sha === null) ||
          (origem.executor !== undefined && identidade(origem.executor) !== identidade(executor)))
        throw Error("Conferir executor e versão do retorno");
      if (tarefa.refs.sha != null && tarefa.refs.sha !== sha) {
        if (v4 || etapa !== "implementacao" || !candidato(sha) || op.shaAnterior !== tarefa.refs.sha || !text(op.provaCandidato))
          throw Error("Comprove a mudança do candidato");
        eventos.push({ ...base, tipo: "candidato", sha, shaAnterior: op.shaAnterior, prova: op.provaCandidato });
      }
      tarefa.refs.sha = sha;
      const evento = { ...base, acao, prova, sha };
      eventos.push({ ...evento, tipo: "recibo", provaEntrega: op.provaEntrega, ...observacao });
      if (!v4) eventos.push({ ...evento, tipo: "prova", autor: executor });
      if (pendencia) tarefa.estado = "aberta";
    }
  }
  tarefa.etapa = etapa;
  tarefa.proxima = proxima;
  return {};
}

// Uma escrita atômica, duas provas independentes e os mesmos validadores.
// A reserva já publicada continua obrigatória. Não agrega etapas ou decisões.
function entregarDireto(t, op) {
  const fila = lerFila(op.fila, check, true);
  const a = fila.itens.get(t.id).atual;
  const v = a.colaboracao;
  const r = a.retomada.find(x => x.acao === op.acao);
  const simples = ["requirements", "qualidade", "esclarecimentos", "plano", "acoes",
    "tdd", "implementacao", "impacto", "regressao", "adendo", "testes"];
  if (t.rito !== 4 || t.ciclo || !a.continuidade || a.estado !== "aberta" || a.espera ||
      a.bloqueios.length || a.dependencias.length || fila.exclusiva || v?.saida || v?.transferencia ||
      !v?.titular || v.titular.autor !== op.autor || v.titular.plataforma !== op.plataforma ||
      r?.modo !== "direto" || r.situacao !== "reserva" || r.executor !== op.autor ||
      op.executor !== op.autor || a.titulares[op.acao] !== op.autor || !simples.includes(op.etapa) ||
      op.etapa !== r.etapa || op.situacao !== "entrega" || op.veredito !== undefined ||
      op.sha !== t.refs.sha || op.base !== t.refs.sha || !text(op.provaEntrega) || !text(op.prova))
    throw Error("Confira a reserva direta, a versão e as duas provas da etapa");
  conferirPlano(a.continuidade, op);
  const conflito = exigirV8().conflito(fila, t.id, v, op);
  if (conflito) throw Error(conflito);
  transicao(t, { ...op, tipo: "relato", prova: op.provaEntrega });
  return transicao(t, { ...op, tipo: "retorno" });
}

// No Windows, antivírus e indexadores seguram um arquivo por instantes. A troca é atômica e a trava já é desta gravação.
function insistir(acao) {
  for (const fim = Date.now() + 2000; ;) {
    try { return acao(); }
    catch (erro) {
      if (!["EPERM", "EACCES", "EBUSY"].includes(erro.code) || Date.now() >= fim) throw erro;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25);
    }
  }
}

const chaveDeAcesso = /github_pat_\w{40}|AKIA[A-Z0-9]{16}|glpat-[\w-]{20}|xox[abeprs]-[\w-]{10}|npm_[A-Za-z0-9]{36}|AIza[\w-]{35}|sbp_[0-9a-f]{40}|eyJ[\w-]{10,}\.eyJ/;

// A mensagem nunca repete o conteúdo recusado.
// O que a tarefa já trazia não é exposição nova, e recusar a repetição a prenderia.
function recusarCredencial({ fila, ...op }, tarefa) {
  const conhecidos = new Set();
  JSON.stringify(tarefa ?? null, (_, v) => { if (typeof v === "string") conhecidos.add(v); return v; });
  const tudo = JSON.stringify(op, (_, v) => conhecidos.has(v) ? undefined : v), dados = JSON.parse(tudo);
  if (/:\/\/[^\s\/":@]*:[^\s\/"@]+@/.test(tudo)) throw Error("Há um endereço com usuário e senha neste registro. Retire a credencial antes de gravar");
  if (chaveDeAcesso.test(tudo)) throw Error("Há uma chave de acesso neste registro. Retire a credencial antes de gravar");
  // Nos demais campos, "senha:" pode ser só o assunto da tarefa. A prova do efeito, a pasta e o ramo são
  // repetidos por quem assume. A prova é conferida aqui, ao nascer, e a repetição nunca é recusada.
  const { ponto, sinais, prova } = dados;
  if (/senha\s*[:=]/i.test(JSON.stringify([ponto?.feito, ponto?.falta, ponto?.decisoes, ponto?.efeito, op.ponto?.efeito && prova, sinais?.conferencia, sinais?.confirmacao]))) throw Error("Há uma senha neste registro. Retire a credencial antes de gravar ou reescreva sem dois-pontos nem igual");
}

function aplicar(id, esperado, op) {
  if (!id || !idPattern.test(id)) throw Error("Informe ID e versão da leitura");
  const arquivo = new URL("./" + id + ".json", import.meta.url);
  const temp = new URL("./" + id + ".json.tmp", import.meta.url);
  // A fila participa da mesma decisão de reserva. A trava local cobre todos os IDs.
  const trava = new URL("./central.lock", import.meta.url);
  insistir(() => writeFileSync(trava, "", { flag: "wx" }));
  let criado = false;
  try {
    const nova = esperado === "nova";
    let tarefa;
    // O histórico é compartilhado e não se apaga. A conferência só vale na gravação.
    if (nova) { recusarCredencial(op); tarefa = entrada(id, op, arquivo); }
    else {
      if (!lstatSync(arquivo).isFile()) throw Error("Registro irregular");
      const bytes = readFileSync(arquivo);
      if (versao(bytes) !== esperado) throw Error("Versão mudou. Releia a central");
      tarefa = lerJson(bytes);
      recusarCredencial(op, tarefa);
    }
    if (tarefa.id !== id) throw Error("Identificador divergente");
    conferirFormato(tarefa);
    // Quem publica confere a fila inteira uma vez por lote.
    if (op.fila?.conferir) lerFila(op.fila, check, true);
    if (op.tipo === "reserva" || (op.tipo === "operador" && op.etapa === "drenagem")) {
      const fila = conferirFila(id, op, check);
      if (op.tipo === "reserva") conferirDelegacao(op, fila);
    }
    const resultado = nova ? {} : op.tipo === "entrega-direta" ? entregarDireto(tarefa, op) : transicao(tarefa, op);
    insistir(() => writeFileSync(temp, "", { flag: "wx" }));
    criado = true;
    const estado = check(tarefa);
    if (resultado.repetido) return { ...estado, ...resultado, versao: esperado };
    const dados = JSON.stringify(tarefa, null, 2) + "\n";
    insistir(() => writeFileSync(temp, dados, { flush: true }));
    insistir(() => renameSync(temp, arquivo));
    criado = false;
    return { ...estado, ...resultado, versao: versao(dados) };
  } finally {
    if (criado) insistir(() => unlinkSync(temp));
    insistir(() => unlinkSync(trava));
  }
}

try {
  const resultado = aplicar(process.argv[2], process.argv[3], lerJson(readFileSync(0, "utf8")));
  console.log(JSON.stringify(resultado, null, 2));
  if (resultado.conferir || resultado.avisar !== undefined || resultado.estado === "aguardando") process.exitCode = 2;
} catch (erro) {
  console.error(erro.code === "EEXIST" ? "Escrita em curso ou interrompida. Reconcilie." :
    erro.constructor === Error && !erro.code ? erro.message : "Falha local (" + (erro.code ?? erro.name) + "). Releia a tarefa antes de prosseguir.");
  process.exitCode = 1;
}
