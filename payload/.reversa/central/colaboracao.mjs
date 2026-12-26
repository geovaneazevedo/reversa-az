import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";

export const plataforma = p => ["codex", "claude", "antigravity", "gemini", "opencode"].includes(p);
const oposta = p => p === "codex" ? "claude" : p === "claude" ? "codex" : undefined;
const texto = s => typeof s === "string" && s.trim() === s && s.length > 0 && s.length <= 600 &&
  !/[\x00-\x1f\x7f]|bearer\s|authorization:|(?:password|secret|token|api[-_]?key)\s*[:=]|-----BEGIN |gh[pousr]_|sk-[\w-]{12}|[\w.+-]+@[\w.-]+\.\w+/i.test(s);
const chave = s => texto(s) && /^[\w-]+$/.test(s);
export const seguro = texto;
export const sessaoValida = s => chave(s) && !s.startsWith("-");
const sha = s => typeof s === "string" && /^[0-9a-f]{40}$/.test(s);
const caminho = s => texto(s) && s.split("/").every(p => /^[\p{L}\p{N}_.@()[\] -]+$/u.test(p) &&
  !/^[ .]$|^\.git$|^\.env|[. ]$|\.(pem|key|p12)$/i.test(p));
const agente = ({ autor, plataforma }) => ({ autor, plataforma });
const quem = s => typeof s === "string" ? s.trim().toLowerCase() : undefined;
const mesmo = (a, b) => a.autor === b.autor && a.plataforma === b.plataforma;

function exigir(ok, mensagem) {
  if (!ok) throw Error(mensagem);
}

export function validarArtefato(a) {
  exigir(sha(a?.commit) && caminho(a.caminho) && typeof a.hash === "string" &&
    /^[a-f0-9]{64}$/.test(a.hash) && Object.keys(a).length === 3, "Confira commit, caminho e SHA-256 do artefato");
}

export function precisaAnalise(t, op) {
  return t.politicaSelecao === "8.3" && t.mudanca !== "texto" &&
    ["reserva", "impedimento"].includes(op.tipo) && ["tdd", "implementacao"].includes(op.etapa);
}

function recursos(e, t) {
  const { arquivos, modulos } = e;
  exigir(Array.isArray(arquivos) && arquivos.every(caminho) && Array.isArray(modulos) && modulos.every(chave),
    "Confira arquivos e módulos reservados");
  const a = e.analise;
  if (a === undefined) return { arquivos, modulos, analise: undefined };
  exigir(arquivos.length && a && Object.keys(a).length === 6 && sha(a.base) &&
    texto(a.plano) && texto(a.versao) && a.plano === t.continuidade?.plano && a.versao === t.continuidade.versao &&
    Array.isArray(a.lerArquivos) && a.lerArquivos.every(caminho) && Array.isArray(a.lerModulos) &&
    a.lerModulos.every(chave) && Array.isArray(a.pendencias) && !a.pendencias.length,
    "Confira a análise, o escopo e as pendências");
  return { arquivos, modulos, analise: { ...a, prova: e.prova } };
}

const campos = {
  abrir: "preferencia arquivos modulos analise", recursos: "arquivos modulos analise", preferencia: "preferencia",
  sair: "feito pendencias referencia proxima", assumir: "executor autorizacao",
  pedir: "destino motivo origem imediato", recusar: "motivo", entregar: "feito pendencias referencia", confirmar: "executor", retomar: "executor sinais copia",
  ajuda: "assunto artefato destino", auditar: "assunto sha artefato destino tecnico", responder: "assunto sha artefato veredito",
  sugerir: "assunto parecer revisao tela", decidir: "revisao origem aprovada executar",
  previa: "revisao origem artefato", executar: "revisao",
  enfileirar: "base sha ordem anterior impacto", reconferir: "base sha anterior impacto", integrar: "base sha impacto", desfazer: "base sha motivo semEfeito", integrado: "base sha resultado",
};

function validarEvento(e, provas) {
  exigir(Object.hasOwn(campos, e.evento) && texto(e.autor) && plataforma(e.plataforma) && texto(e.prova) &&
    !provas.has(e.prova) && Number.isFinite(Date.parse(e.at)), "Confira evento, sessão e prova inédita da V8");
  provas.add(e.prova);
  const permitidos = ("evento autor plataforma prova chave at posicao " + campos[e.evento]).split(" ");
  exigir(Object.entries(e).every(([nome, valor]) => permitidos.includes(nome) &&
    (typeof valor === "string" ? texto(valor) : ["arquivos", "modulos", "destino", "artefato", "analise", "sinais", "copia"].includes(nome) ||
      typeof valor === "boolean" || Number.isSafeInteger(valor))), "Campo inesperado ou conteúdo sensível na V8");
  if (e.artefato !== undefined) validarArtefato(e.artefato);
}

// O tempo sozinho não transfere. Aviso, silêncio, ausência de agentes e conferência valem juntos.
function conferirSinais(e, pedido) {
  const s = e.sinais, at = Date.parse(e.at), aviso = Date.parse(pedido.at);
  const formato = s && Object.keys(s).every(k => ["ultima", "agentes", "maquina", "conferencia", "confirmacao", "revisao", "efeito"].includes(k)) &&
    [s.confirmacao, s.revisao, s.efeito].every(x => x === undefined || texto(x));
  if (pedido.imediato) {
    // A ordem do operador dispensa a espera. Quem assume usa pasta e ramo próprios, porque a antiga pode continuar ativa.
    exigir(formato && texto(s.conferencia), "Confira a tarefa antes de assumir");
    exigir(Number.isSafeInteger(s.agentes) && s.agentes >= 0 && ["local", "outra"].includes(s.maquina) &&
      (s.ultima === null || typeof s.ultima === "string" && /^[\dTZ:.+-]+$/.test(s.ultima) && Number.isFinite(Date.parse(s.ultima))),
      "Confira a data, a contagem e o lugar nos sinais");
    exigir(e.copia && Object.keys(e.copia).sort().join() === "dePasta,deRamo,pasta,ramo" && Object.values(e.copia).every(texto),
      "Informe a cópia própria, com pasta e ramo novos");
    return;
  }
  exigir(e.copia === undefined, "A cópia própria só vale na troca imediata");
  exigir(formato &&
    s.agentes === 0 && texto(s.conferencia) && at - aviso >= 120000,
    "Aguarde dois minutos após o aviso, sem agentes ativos, e confira arquivos, commits e PR");
  const data = typeof s.ultima === "string" ? Date.parse(s.ultima) : NaN;
  // A confirmação resolve a falta de sinal. Atividade recente conhecida sempre impede.
  const parada = aviso - data >= 900000 && new Date(data).toISOString() === s.ultima;
  exigir(["local", "outra"].includes(s.maquina) && (parada || s.ultima === null) &&
    (parada && s.maquina === "local" || texto(s.confirmacao)),
    "Há atividade recente ou sinal incerto. Pergunte ao operador antes de assumir");
}

function transferencia(v, e, avisar, pendente) {
  const pedido = v.transferencia;
  const origem = v.titular;
  const atual = mesmo(origem, e);
  if (e.evento === "pedir") {
    const d = e.destino;
    // Quem avisou também pode ter fechado. Um novo pedido do operador reinicia a espera.
    const abandonado = pedido && !atual && e.origem === "Operador" &&
      Date.parse(e.at) - Date.parse((pedido.entrega ?? pedido).at) >= 900000;
    exigir(e.imediato === undefined || e.imediato === true && !atual && e.origem === "Operador", "A troca imediata exige a ordem do operador nesta conversa");
    exigir((!pedido || abandonado || e.imediato) && texto(e.motivo) && plataforma(d?.plataforma) &&
      texto(d.autor) && d.autor.toLowerCase() !== v.titular.autor.toLowerCase() &&
      isDeepStrictEqual(d, agente(d)) && (atual || (mesmo(e, d) && e.origem === "Operador")),
      "Pedido concorrente ou destino inválido");
    if (pedido && !mesmo(pedido.destino, e)) avisar(pedido.destino);
    v.transferencia = e;
    avisar(atual ? d : origem);
    return;
  }
  exigir(pedido && pedido.chave === e.chave, "Confira a transferência aberta");
  const destino = mesmo(pedido.destino, e);
  if (e.evento === "retomar") {
    conferirSinais(e, pedido);
    // Uma oferta da titular segue por entregar e confirmar. Retomar exige o aviso da própria sucessora.
    exigir(destino && mesmo(pedido, e) && !pedido.entrega && !pendente && pedido.origem === "Operador",
      "Confira o aviso, a entrega e as reservas antes de retomar");
    if (e.executor !== undefined) exigir(texto(e.executor) && e.executor.toLowerCase() !== e.autor.toLowerCase(),
      "Confira o executor da sucessão");
    v.titular = agente(e);
    delete v.transferencia;
    // A aprovação foi dada com outra conversa na tarefa. O operador pode decidir de novo.
    for (const s of v.sugestoes) if (s.decisao?.aprovada && !s.execucao) s.redecidir = true;
    (v.anteriores ??= []).push(origem.autor);
    avisar(origem);
    return;
  }
  if (e.evento === "recusar") {
    exigir(atual || destino, "Recusa fora da transferência");
    delete v.transferencia;
  } else if (e.evento === "entregar") {
    exigir(atual && !pedido.entrega && !pendente && [e.feito, e.pendencias, e.referencia].every(texto),
      "Concilie a reserva e entregue o checkpoint completo");
    v.transferencia = { ...pedido, entrega: e };
  } else {
    exigir(destino && pedido.entrega && !pendente, "Só o destino confirma o checkpoint entregue");
    if (e.executor !== undefined) exigir(texto(e.executor) && e.executor.toLowerCase() !== e.autor.toLowerCase(),
      "Confira o executor da sucessão");
    v.titular = agente(e);
    v.checkpoint = pedido.entrega;
    delete v.transferencia;
  }
  avisar(atual ? pedido.destino : origem);
}

const destinatario = p => p.destino ?? { plataforma: oposta(p.plataforma) };
const dirigido = (p, e) => destinatario(p).plataforma === e.plataforma &&
  (!p.destino?.autor || p.destino.autor === e.autor) && p.autor.toLowerCase() !== e.autor.toLowerCase();

function mensagem(v, e, avisar, autores, candidato, abertas) {
  const p = v.pedidos.find(p => p.chave === e.chave);
  exigir(texto(e.assunto), "Informe assunto sanitizado");
  const independente = autor => !autores.has(autor.toLowerCase());
  if (e.evento === "responder") {
    exigir(p && !p.resposta && dirigido(p, e), "Confira destino e resposta anterior");
    if (p.evento === "auditar")
      exigir(e.sha === p.sha && (!p.destino || e.sha === candidato) && independente(e.autor),
        "Exija auditor independente e a mesma revisão");
    if (p.tecnico || e.veredito !== undefined)
      exigir(p.tecnico && p.chave === v.pedidoTecnico && p.acao && abertas.has(p.acao) && p.executor === e.autor &&
        ["aprovado", "reprovado"].includes(e.veredito), "Confira reserva e parecer técnico");
    p.resposta = e;
    avisar(p, !p.destino);
  } else {
    const d = destinatario(e);
    exigir(plataforma(d?.plataforma) && (d.autor === undefined || (sessaoValida(d.autor) &&
      d.autor.toLowerCase() !== e.autor.toLowerCase() && (e.evento !== "auditar" || independente(d.autor)))) &&
      Object.keys(d).every(k => ["plataforma", "autor"].includes(k)) && e.destino !== null,
      "Confira o destino da mensagem");
    exigir(!v.transferencia?.entrega && mesmo(e, v.titular) &&
      (e.evento !== "auditar" || (sha(e.sha) && (!e.destino || e.sha === candidato))), "Confira a titular e a revisão");
    if (e.tecnico !== undefined) exigir(typeof e.tecnico === "boolean", "Confira o tipo de pedido");
    if (e.tecnico) {
      exigir(e.destino && !v.pedidoTecnico && !abertas.size && !v.acaoImpedida,
        "Confira o destino e a revisão técnica em curso");
      v.pedidoTecnico = e.chave;
    }
    v.pedidos.push({ ...e });
    avisar(d);
  }
}

function sugestao(v, e, avisar) {
  const s = v.sugestoes.findLast(item => item.chave === e.chave);
  if (e.evento === "sugerir") {
    const p = v.pedidos.find(p => p.chave === e.parecer);
    exigir(p?.evento === "auditar" && p.resposta && mesmo(p.resposta, e) && texto(e.assunto) &&
      typeof e.tela === "boolean" && e.revisao === (s?.revisao ?? 0) + 1 && (!s || s.parecer === e.parecer),
      "Confira parecer e próxima versão da sugestão");
    v.sugestoes.push({ ...e, sha: p.sha });
    avisar(v.titular);
    return;
  }
  exigir(s && s.revisao === e.revisao && !s.execucao, "Sugestão ausente, antiga ou já executada");
  if (e.evento === "executar") {
    exigir(s.decisao?.aprovada && s.decisao.executar === e.plataforma && (!s.tela || s.previa),
      "Confira aceites e plataforma escolhida");
    s.execucao = e;
    avisar(v.titular);
    return;
  }
  exigir(mesmo(v.titular, e) && e.origem === "Operador", "Exija decisão explícita do operador");
  if (e.evento === "previa") {
    exigir(s.tela && !s.previa && e.artefato?.caminho.endsWith(".html"), "Confira a prévia HTML aceita");
    s.previa = e;
  } else {
    exigir((!s.decisao || s.redecidir) && typeof e.aprovada === "boolean" &&
      (e.aprovada ? plataforma(e.executar) : e.executar === undefined), "Confira a decisão individual");
    s.decisao = e;
    delete s.redecidir;
  }
  avisar(s);
}

function integracao(v, e) {
  exigir(mesmo(v.titular, e) && sha(e.base) && sha(e.sha), "Confira titular, base e candidato");
  const i = v.integracao;
  if (e.evento === "enfileirar") {
    exigir(!i && Number.isSafeInteger(e.ordem) && e.ordem > 0, "Confira entrada única na integração");
    v.integracao = e;
  } else {
    exigir(i && !i.resultado, "Confira fila de integração");
    if (e.evento !== "reconferir") exigir(e.base === i.base && e.sha === i.sha, "Reconfira base e candidato");
    if (e.evento === "integrado" || e.evento === "desfazer") {
      exigir(i.evento === "integrar" && (e.evento === "desfazer" ? e.semEfeito === true && texto(e.motivo) :
        sha(e.resultado) && e.resultado !== e.base), "Comprove a conclusão ou a ausência de efeito");
    } else exigir(i.evento !== "integrar" && (i.evento !== "desfazer" || e.evento === "reconferir"),
      "Reconfira a reserva de integração");
    v.integracao = { ...e, ordem: i.ordem };
  }
}

// O índice liga os eventos V8 às ações V3/V4 sem reescrever reservas nem recibos.
export function reconstruir(t) {
  exigir(Array.isArray(t.colaboracao) && ["abrir", "pedir"].includes(t.colaboracao[0]?.evento), "Confira a abertura da V8");
  const v = { avisos: [], pedidos: [], sugestoes: [] };
  const provas = new Set(), usadas = new Set(), abertas = new Map();
  let posicao = 0, ultimaTitular, ultimaPlataforma, titularNaV8;
  const inicial = t.eventos.find(x => x.tipo === "reserva");
  let candidato = inicial ? inicial.base : t.refs.sha;
  // O responsável atual pode ter sido atribuído depois de uma solicitação antiga.
  // Uma retomada também muda o responsável, mesmo sem executor. O nome atual vale só a partir da última mudança.
  const atribuicao = e => e.evento === "retomar" || ["confirmar", "assumir"].includes(e.evento) && e.executor !== undefined;
  const ultimaAtribuicao = t.colaboracao.findLast(atribuicao);
  let responsavel = t.colaboracao.some(atribuicao) ? undefined : t.responsavel;
  const implementadores = new Set();
  function avancar(ate) {
    exigir(Number.isSafeInteger(ate) && ate >= posicao && ate <= t.eventos.length, "Posição V8 inválida");
    while (posicao < ate) {
      const x = t.eventos[posicao++];
      if (precisaAnalise(t, x)) exigir(v.analise && !v.analise.reconferir, "Declare a análise antes de editar");
      if (x.tipo === "candidato") {
        candidato = x.sha;
        delete v.pedidoTecnico;
      }
      if (x.etapa === "implementacao" && x.tipo === "reserva") v.implementou = x.plataforma;
      if (x.etapa === "implementacao" && ["reserva", "relato", "prova"].includes(x.tipo))
        implementadores.add((x.executor ?? x.autor).trim().toLowerCase());
      if (v.titular && ["reserva", "operador", "impedimento", "fechar", "candidato"].includes(x.tipo))
        autorizar(v, x.tipo === "impedimento" ? { ...x, plataforma: x.escopo?.plataforma, pedido: x.escopo?.pedido } : x);
      if (x.etapa === "revisao" && ["reserva", "impedimento"].includes(x.tipo) && responsavel)
        exigir(x.executor.trim().toLowerCase() !== responsavel.trim().toLowerCase(), "Revisão sem independência");
      if (x.tipo === "impedimento" && x.escopo?.pedido !== undefined)
        exigir(x.escopo.base === candidato && v.pedidoTecnico === x.escopo.pedido, "Confira a revisão impedida");
      if (x.tipo === "reserva" && x.pedido !== undefined) {
        const p = v.pedidos.find(p => p.chave === x.pedido);
        exigir(p?.tecnico && p.sha === candidato && p.sha === x.base, "Confira a versão do pedido");
        p.acao = x.acao;
        p.executor = x.executor;
      }
      if (x.tipo === "relato" && x.situacao === "entrega") {
        const p = v.pedidos.find(p => p.acao && p.acao === x.acao);
        // Um relato não repete prova. Se a da resposta já foi usada em outro, a primeira transcrição leva uma nova. Não há segunda.
        const relatos = t.eventos.slice(0, posicao - 1).filter(y => y.tipo === "relato");
        const usada = relatos.some(y => y.prova.trim() === p?.resposta?.prova.trim()) &&
          !relatos.some(y => y.acao === x.acao && y.situacao === "entrega");
        if (p) exigir(p.resposta && p.resposta.autor === x.autor && (usada || p.resposta.prova === x.prova) &&
          p.resposta.veredito === x.veredito && p.sha === x.sha, "Confira a resposta da revisão reservada");
      }
      if (["recibo", "cancelamento"].includes(x.tipo) && v.pedidos.some(p => p.acao && p.acao === x.acao))
        delete v.pedidoTecnico;
      if (["reserva", "operador", "candidato", "impedimento"].includes(x.tipo)) ultimaTitular = titularNaV8 = x.autor;
      // Antes da V8.1 a abertura podia ter sido publicada pela recuperadora da ação.
      if (["transferencia", "recibo"].includes(x.tipo)) titularNaV8 = x.autor;
      if (x.tipo === "impedimento") {
        ultimaPlataforma = x.escopo?.plataforma;
        v.acaoImpedida = x.acao;
      }
      if (x.tipo === "reserva") {
        ultimaPlataforma = x.plataforma;
        delete v.acaoImpedida;
      }
      if (x.tipo === "reserva" || x.tipo === "transferencia") abertas.set(x.acao, x.autor);
      if (x.tipo === "recibo" || x.tipo === "cancelamento") abertas.delete(x.acao);
    }
  }
  for (const e of t.colaboracao) {
    validarEvento(e, provas);
    avancar(e.posicao);
    if (["confirmar", "assumir", "retomar"].includes(e.evento)) {
      // O parecer transferido segue ligado à reserva da CLI até o recibo.
      if (!v.pedidos.some(p => p.chave === v.pedidoTecnico && p.resposta && abertas.has(p.acao))) delete v.pedidoTecnico;
      if (e.evento === "retomar") {
        delete v.acaoImpedida;
        v.conferirRecursos = true;
      }
      if (v.analise) v.analise.reconferir = true;
      if (atribuicao(e)) responsavel = e.executor ?? (e === ultimaAtribuicao ? t.responsavel : undefined);
    }
    if (!v.titular && e.evento === "pedir") {
      const anteriores = t.eventos.slice(0, posicao);
      const reserva = anteriores.findLast(x => x.tipo === "reserva");
      exigir(["7.2", "8.3"].includes(t.politicaSelecao) && reserva && texto(reserva.acesso?.prova) &&
        reserva.autor === ultimaTitular && plataforma(reserva.plataforma) && reserva.plataforma === ultimaPlataforma &&
        !anteriores.slice(anteriores.lastIndexOf(reserva)).some(x => x.tipo === "transferencia") &&
        [...abertas.values()].every(a => a === reserva.autor) && e.origem === "Operador" &&
        e.destino && mesmo(e.destino, e),
        "Sem reserva comprovada, peça à titular que abra a colaboração");
      v.titular = agente(reserva);
      Object.assign(v, { arquivos: [], modulos: [], conferirRecursos: true });
    }
    const avisar = (d, legado = false) => v.avisos.push({ ...e, destinatario: d.plataforma,
      ...(d.autor && { sessao: d.autor }), ...(legado && { legado: true }) });
    if (v.saida) {
      exigir(e.evento === "assumir" && e.chave === v.saida.chave && e.autorizacao === t.continuidade?.prova &&
        texto(e.autorizacao) && e.autor.toLowerCase() !== v.titular.autor.toLowerCase(),
        "Confira autorização, sucessora e chave da saída");
      if (e.executor !== undefined) exigir(texto(e.executor) && e.executor.toLowerCase() !== e.autor.toLowerCase(),
        "Confira o executor da sucessão");
      v.titular = agente(e);
      v.checkpoint = v.saida;
      delete v.saida;
    } else if (e.evento === "sair") {
      exigir(mesmo(v.titular, e) && t.continuidade && chave(e.chave) && !usadas.has(e.chave) &&
        !v.transferencia && !v.conferirRecursos && !abertas.size && !v.acaoImpedida && v.integracao?.evento !== "integrar" &&
        [e.feito, e.pendencias, e.referencia, e.proxima].every(texto), "Concilie a tarefa e confira o checkpoint de saída");
      usadas.add(e.chave);
      if (v.analise) v.analise.reconferir = true;
      v.saida = e;
    } else if (["abrir", "recursos", "preferencia"].includes(e.evento)) {
      if (e.evento === "abrir") {
        exigir(!v.titular && (!ultimaTitular || e.autor === ultimaTitular || e.autor === titularNaV8) &&
          (!ultimaPlataforma || e.plataforma === ultimaPlataforma) && [...abertas.values()].every(a => a === e.autor),
          "Confira titular e plataforma da abertura");
        v.titular = agente(e);
      } else exigir(mesmo(v.titular, e) && !v.transferencia?.entrega && !abertas.size, "Confira titular e reservas");
      if (e.preferencia !== undefined) {
        exigir(plataforma(e.preferencia), "Preferência desconhecida");
        v.preferencia = e.preferencia;
      }
      if (e.evento !== "preferencia") {
        exigir(v.integracao?.evento !== "integrar" || !v.analise, "Concilie a integração antes de alterar a análise");
        Object.assign(v, recursos(e, t));
        if (t.colaboracao[0].evento === "pedir")
          exigir(v.arquivos.length || v.modulos.length, "Declare arquivos ou módulos antes de retomar");
        v.conferirRecursos = false;
      }
    } else if (["enfileirar", "reconferir", "integrar", "desfazer", "integrado"].includes(e.evento)) {
      exigir((!v.transferencia || ["desfazer", "integrado"].includes(e.evento)) && !abertas.size, "Concilie transferência e reservas");
      if (["enfileirar", "reconferir", "integrar"].includes(e.evento) &&
          ((t.politicaSelecao === "8.3" && t.mudanca !== "texto") || v.analise)) {
        exigir(v.analise && !v.analise.reconferir && v.analise.base === e.base && e.base !== e.sha && v.analise.prova === e.impacto && candidato === e.sha,
          "Reconfira análise, base e candidato");
      }
      integracao(v, e);
    } else {
      exigir(chave(e.chave), "Informe a chave da solicitação");
      if (["pedir", "ajuda", "auditar", "sugerir"].includes(e.evento) && !(e.evento === "sugerir" && e.revisao > 1)) {
        exigir(!usadas.has(e.chave), "Chave de pedido já utilizada");
        usadas.add(e.chave);
      }
      if (["pedir", "recusar", "entregar", "confirmar", "retomar"].includes(e.evento))
        transferencia(v, e, avisar, (e.evento === "retomar" ? [...abertas.values()].some(a => a !== e.autor) : abertas.size || v.acaoImpedida) || v.integracao?.evento === "integrar");
      else if (["ajuda", "auditar", "responder"].includes(e.evento)) {
        const autores = new Set(implementadores);
        if (responsavel) autores.add(responsavel.trim().toLowerCase());
        mensagem(v, e, avisar, autores, candidato, abertas);
      } else {
        exigir(!v.transferencia?.entrega, "Confirme o checkpoint antes da decisão");
        sugestao(v, e, avisar);
      }
    }
  }
  avancar(t.eventos.length);
  return v;
}

function retomaAcesso(v, op) {
  return v.acaoImpedida && op?.acao === v.acaoImpedida && ["reserva", "impedimento"].includes(op.tipo);
}

export function autorizar(v, op) {
  // Pendência e retorno usam a titular da ação conferida por transition.mjs, inclusive após interrupção.
  exigir(!v?.saida, "Assuma o checkpoint antes de continuar");
  if (!v || ["relato", "colaboracao", "pendencia", "retorno"].includes(op.tipo)) return;
  if (op.tipo === "continuidade" && op.evento === "substituicao")
    exigir(v.integracao?.evento !== "integrar", "Concilie a integração antes da substituição");
  if (v.transferencia && !retomaAcesso(v, op)) exigir(!["reserva", "impedimento", "operador", "candidato", "fechar"].includes(op.tipo),
    "Entregue ou recuse a transferência antes de nova etapa");
  if (op.tipo === "candidato") exigir(!["integrar", "integrado"].includes(v.integracao?.evento),
    "Concilie a integração antes de trocar o candidato");
  if (["reserva", "impedimento"].includes(op.tipo) && (op.pedido !== undefined || (op.etapa === "revisao" && v.pedidoTecnico))) {
    const p = v.pedidos.find(p => p.chave === op.pedido);
    exigir(op.etapa === "revisao" && p?.tecnico && op.pedido === v.pedidoTecnico && !p.resposta && !p.acao &&
      mesmo(p, v.titular) && op.autor === v.titular.autor && sessaoValida(op.executor) &&
      dirigido(p, { autor: op.executor, plataforma: op.plataforma }), "Confira o pedido de revisão");
    return;
  }
  exigir(!v.transferencia?.entrega && op.autor === v.titular.autor &&
    (!["reserva", "impedimento"].includes(op.tipo) || op.plataforma === v.titular.plataforma),
    "Confira titularidade e confirmação do checkpoint");
  if (op.tipo === "fechar") exigir(v.integracao?.resultado, "Conclua a integração antes do fecho");
}

const sha256 = s => createHash("sha256").update(s).digest("hex");
export const codigoTentativa = (id, chave) => sha256(JSON.stringify([id, chave]));
export const alternativa = codigo => sha256("az89/" + codigo);

// A rota da revisão pela CLI e o código da tentativa. O monitor e a retomada precisam reconhecer a mesma.
export function rotaTecnica(id, v, p) {
  const cli = p.destino?.plataforma, executor = p.destino?.autor;
  if (!p.tecnico) return;
  // Depois de uma troca, a ferramenta que implementou pode ser outra que a da titular. Basta cruzar com uma delas.
  const cruza = q => q.plataforma !== q.destino.plataforma || (v.implementou !== undefined && v.implementou !== q.destino.plataforma);
  const principal = q => ["claude", "codex"].includes(q.destino?.plataforma) && cruza(q) && q.destino?.autor === "az89-" + q.destino?.plataforma;
  if (!executor?.startsWith("az89-interno-")) return principal(p) ? { origem: p, interna: false, codigo: codigoTentativa(id, p.chave) } : undefined;
  const origem = v.pedidos.find(q => q.tecnico && principal(q) && q.sha === p.sha && q.autor === p.autor && q.assunto === p.assunto &&
    p.chave === "alternativa-" + alternativa(codigoTentativa(id, q.chave)));
  if (!origem || !["claude", "codex"].includes(cli) || cli === origem.destino.plataforma || executor !== "az89-interno-" + p.chave.slice(12, 36)) return;
  return { origem, interna: true, codigo: p.chave.slice(12) };
}

// Uma resposta do operador serve a uma única retomada.
const inedita = (t, fila, prova) => texto(prova) && ![t, ...[...(fila?.itens.values() ?? [])].map(i => i.tarefa)].some(x =>
  x.colaboracao?.some(e => e.evento === "retomar" && [e.sinais?.confirmacao, e.sinais?.revisao].some(p => p !== undefined && quem(p) === quem(prova))));

// A tentativa da CLI pode terminar depois do aviso. Só o desfecho ou a conciliação do operador libera a reserva.
function revisaoSemDesfecho(t, atual, revisoes, sinais, fila) {
  for (const p of atual.colaboracao.pedidos) {
    const codigo = rotaTecnica(t.id, atual.colaboracao, p)?.codigo;
    if (!codigo || !p.acao || !Object.hasOwn(atual.titulares, p.acao)) continue;
    if (!revisoes) return "Há revisão técnica reservada. Use publicar.mjs para conferir a tentativa da CLI";
    if (Object.hasOwn(revisoes, codigo) && !(Date.now() - revisoes[codigo] >= 900000 && inedita(t, fila, sinais?.revisao)))
      return "A revisão da CLI ainda não terminou. Aguarde o resultado ou concilie a tentativa com o operador";
  }
}

// O que nem a ordem do operador interrompe no meio. A busca mostra e a gravação confere.
export function esperaDaTroca(t, atual, revisoes, sinais, fila) {
  if (atual.colaboracao?.integracao?.evento === "integrar") return "Integração em andamento. Aguarde o resultado";
  // Cada reserva aberta responde pelo próprio efeito. O ponto de outra parte não o encerra.
  const pontos = atual.retomada.map(r => t.eventos.findLast(e => e.acao === r.acao && e.ponto)).filter(e => e?.ponto.efeito);
  // A confirmação indica a prova dos pontos conferidos. Um efeito declarado depois exige outra.
  const provas = pontos.map(e => e.prova).join(" ");
  if (pontos.length && !(sinais?.efeito === provas && inedita(t, fila, sinais?.confirmacao)))
    return "Efeito externo em andamento: " + pontos.map(e => e.ponto.efeito).join("; ") + ". Confira o resultado real, peça a confirmação do operador e indique em efeito: " + provas;
  return atual.colaboracao && revisaoSemDesfecho(t, atual, revisoes, sinais, fila);
}

// Passa cada reserva para a nova titular e a cancela. O histórico da execução permanece.
function encerrarReservas(t, op, atual, fila) {
  const pedido = atual.colaboracao?.transferencia;
  exigir(pedido && atual.colaboracao.integracao?.evento !== "integrar", "Avise a titular e concilie a integração antes de retomar");
  const autores = new Set([atual.colaboracao.titular.autor, ...atual.retomada.map(r => r.executor)].map(quem));
  // O parecer que o monitor devolveu para a revisão reservada não é atividade da conversa. Só o registro de entrega dele comprova a origem.
  const rota = p => rotaTecnica(t.id, atual.colaboracao, p)?.codigo;
  const parecer = x => (x.evento === "responder" || (x.tipo === "relato" && x.situacao === "entrega")) &&
    atual.colaboracao.pedidos.some(p => op.fila?.entregues?.includes(rota(p)) && x.prova === "monitor/" + rota(p) && p.executor === x.autor && p.resposta?.prova === x.prova &&
      p.sha === x.sha && (x.chave === p.chave || x.acao === p.acao));
  const depois = [...t.eventos, ...t.colaboracao, ...(t.continuidade?.historico ?? [])]
    .some(x => x !== pedido && !parecer(x) && autores.has(quem(x.autor)) && Date.parse(x.at) > Date.parse(pedido.at) - 900000);
  exigir(pedido.imediato || !depois, "A titular registrou atividade recente. Aguarde a resposta dela");
  for (const campo of ["confirmacao", "revisao"]) exigir(op.sinais?.[campo] === undefined || inedita(t, fila, op.sinais[campo]),
    "Esta confirmação já foi usada em outra retomada. Peça uma nova ao operador");
  const espera = esperaDaTroca(t, atual, op.fila?.revisoes, op.sinais, fila);
  exigir(!espera, espera);
  const at = new Date().toISOString();
  // Um parecer já dado segue para o recibo da nova titular. A pendência posterior à aprovação a invalida, mesmo com relatos depois.
  // No pedido técnico conta a partir da resposta do revisor, não da transcrição. A reprovação sempre segue.
  const contestada = acao => {
    const entrega = t.eventos.findLastIndex(x => x.tipo === "relato" && x.acao === acao && x.situacao === "entrega");
    const resposta = atual.colaboracao.pedidos.find(p => p.tecnico && p.acao === acao)?.resposta;
    const inicio = resposta ? (resposta.veredito === "aprovado" ? resposta.posicao : t.eventos.length) :
      entrega >= 0 ? entrega : t.eventos.length;
    return t.eventos.slice(inicio).some(x => x.tipo === "pendencia" && x.acao === acao);
  };
  const avaliada = acao => !contestada(acao) && (atual.colaboracao.pedidos.some(p => p.tecnico && p.acao === acao && p.resposta) ||
    t.eventos.some(x => x.tipo === "relato" && x.etapa === "revisao" && x.acao === acao && x.situacao === "entrega" && x.veredito));
  for (const [acao, de] of Object.entries(atual.titulares)) {
    const { etapa, executor } = t.eventos.find(x => x.tipo === "reserva" && x.acao === acao);
    exigir(!avaliada(acao) || op.executor === undefined || quem(executor) !== quem(op.executor),
      "Quem revisou não assume a execução antes do recibo do parecer");
    const comum = { at, autor: op.autor, etapa, acao, proxima: t.proxima };
    t.eventos.push({ ...comum, tipo: "transferencia", de, para: op.autor, motivo: pedido.imediato ? "Troca pedida pelo operador" : "Conversa anterior parada", prova: op.prova + "/reserva" },
      // O parecer não se perde: a nova titular registra o recibo antes de prosseguir.
      ...(avaliada(acao) ? [] : [{ ...comum, tipo: "cancelamento", prova: op.prova + "/cancelamento" }]));
    // Só o retorno da ação reabriria a tarefa. Ela foi cancelada aqui.
    if (t.eventos.some(x => x.tipo === "pendencia" && x.acao === acao) && !t.bloqueios.length) t.estado = "aberta";
  }
  // O impedimento era da ferramenta anterior. A nova reserva comprova o próprio acesso.
  if (atual.solicitacao && t.bloqueios.length === 1) {
    t.bloqueios = [];
    t.estado = "aberta";
    t.proxima = "Declarar os recursos e reservar a etapa com o acesso da nova execução";
  }
}

const substituida = atual => atual.continuidade?.historico.at(-1)?.evento === "substituicao";

export function conflito(fila, id, v, op) {
  if (!v) return;
  if (v.saida && op?.evento !== "assumir") return "Assuma o checkpoint antes de continuar";
  if (v.conferirRecursos) return "Declare os recursos da tarefa antes da próxima reserva";
  const declarando = op?.tipo === "colaboracao" && op.evento === "recursos";
  if (v.transferencia && !declarando && !retomaAcesso(v, op)) return "Conferir pedido de transferência e checkpoint";
  for (const [outro, { atual }] of fila.itens) {
    const r = atual.colaboracao;
    if (outro === id || !r || atual.estado === "concluida" || (substituida(atual) && r.integracao?.evento !== "integrar")) continue;
    for (const [campo, ler] of [["arquivos", "lerArquivos"], ["modulos", "lerModulos"]]) {
      const nomes = new Set(r[campo].map(s => s.toLowerCase()));
      const leituras = new Set(r.analise?.[ler].map(s => s.toLowerCase()));
      const recurso = v[campo].find(s => nomes.has(s.toLowerCase()) || leituras.has(s.toLowerCase())) ??
        v.analise?.[ler].find(s => nomes.has(s.toLowerCase()));
      if (recurso) return "Arquivo ou módulo reservado por " + outro + " (" + recurso + ")";
    }
  }
}

const atribuidos = ["confirmar", "assumir", "retomar"];

export function registrar(t, op, atual, fila) {
  const { tipo, fila: lista, plano, versao, pausa, capacidade, pedido: pedidoOperador, ...dados } = op;
  exigir(t.estado !== "concluida" && !t.ciclo && !substituida(atual), "Tarefa fora da colaboração");
  if (["sair", "assumir"].includes(op.evento))
    exigir(!fila.exclusiva && !atual.pendentes.length && atual.espera !== "Pausa do operador" &&
      (op.evento === "sair" || atual.colaboracao?.saida), "Confira a saída, a pausa e a fila");
  if (op.evento === "retomar") encerrarReservas(t, op, atual, fila);
  const e = { ...dados, at: new Date().toISOString(), posicao: t.eventos.length };
  if (e.evento === "retomar" && t.continuidade?.auditoriaProduto)
    exigir(e.executor !== undefined, "Indique o auditor em executor. Pode ser o mesmo, se ainda estiver disponível");
  // Sem executor indicado, a nova titular fica responsável e pode delegar. O agente anterior não prende a implementação.
  if (e.evento === "retomar" && e.executor === undefined && !t.continuidade?.auditoriaProduto) {
    exigir(!t.eventos.some(x => x.etapa === "revisao" && x.executor !== undefined && quem(x.executor) === quem(e.autor)),
      "Esta conversa já revisou a tarefa. Indique outro executor");
    t.responsavel = e.autor;
  }
  // A titular V8.1 pode encerrar sua atuação mesmo se o identificador antigo não servir na caixa.
  const vAtual = atual.colaboracao;
  const conciliacaoLegada = vAtual && mesmo(vAtual.titular, e) &&
    ["pedir", "entregar", "recusar", "sair", "integrado", "desfazer"].includes(e.evento);
  const destino = e.evento === "entregar" ? vAtual?.transferencia?.destino : e.destino;
  exigir((sessaoValida(e.autor) || conciliacaoLegada) && (destino?.autor === undefined || sessaoValida(destino.autor)),
    "Confira o identificador da sessão e do destino");
  if (e.tecnico === true) exigir(t.rito === 4 && atual.seguinte === "revisao" && !atual.aguardar && !atual.espera,
    "Aguarde a etapa de revisão técnica V4");
  const inscritas = [...fila.itens.values()].filter(i => i.atual.colaboracao?.integracao)
    .sort((a, b) => a.atual.colaboracao.integracao.ordem - b.atual.colaboracao.integracao.ordem);
  const integracoes = inscritas.filter(({ atual }) => !substituida(atual) ||
    ["integrar", "integrado"].includes(atual.colaboracao.integracao.evento)).map(i => i.atual.colaboracao.integracao);
  if (e.evento === "enfileirar") e.ordem = (inscritas.at(-1)?.atual.colaboracao.integracao.ordem ?? 0) + 1;
  if (e.evento === "auditar" || (e.evento === "responder" && atual.colaboracao?.pedidos.some(p => p.chave === e.chave && p.evento === "auditar"))) exigir(e.sha === t.refs.sha, "Confira o candidato da auditoria");
  if (["decidir", "previa", "executar"].includes(e.evento)) {
    const s = atual.colaboracao?.sugestoes.findLast(s => s.chave === e.chave);
    exigir(s && s.sha === t.refs.sha && !atual.espera && !atual.aguardar, "Confira candidato, espera e parecer");
    // A aprovação dada antes da retomada não vale para a conversa que perdeu a tarefa nem para os agentes dela.
    if (e.evento === "executar") exigir(mesmo(vAtual.titular, e) || !s.redecidir &&
      !vAtual.anteriores?.some(a => quem(a) === quem(e.autor)), "A tarefa mudou de conversa depois da aprovação. Peça nova decisão do operador. A conversa anterior não executa");
  }
  if (["enfileirar", "reconferir", "integrar", "desfazer", "integrado"].includes(e.evento)) {
    const conciliacao = ["desfazer", "integrado"].includes(e.evento);
    exigir(atual.seguinte === "fecho" && t.refs.sha === e.sha &&
      (conciliacao || (!atual.espera && !atual.aguardar && !fila.exclusiva)), "Confira fecho, candidato e fila");
    const anterior = integracoes.findLast(i => i.resultado);
    if (["enfileirar", "reconferir"].includes(e.evento)) {
      delete e.anterior;
      if (anterior) e.anterior = anterior.resultado;
      if (anterior && e.evento === "reconferir") {
        const vencida = integracoes.some(i => i.resultado && (i.base === e.base || i.resultado === e.base));
        const repetida = t.colaboracao?.some(i => ["enfileirar", "reconferir"].includes(i.evento) &&
          i.base === e.base && i.anterior !== anterior.resultado);
        exigir(e.base === anterior.resultado || (!vencida && !repetida), "Base superada por integração já comprovada");
      }
    }
    if (e.evento === "integrar") {
      exigir(integracoes.find(i => !i.resultado)?.ordem === atual.colaboracao?.integracao?.ordem, "Aguarde sua vez de integrar");
      if (anterior) exigir(e.base === anterior.resultado || atual.colaboracao.integracao.evento === "reconferir" &&
        atual.colaboracao.integracao.anterior === anterior.resultado, "Reconfira a base após a integração anterior");
    }
  }
  (t.colaboracao ??= []).push(e);
  const v = reconstruir(t);
  if (["abrir", "assumir", "recursos", "executar", "integrar"].includes(e.evento)) {
    const motivo = conflito(fila, t.id, v, op);
    if (motivo) throw Error(motivo);
  }
  if (atribuidos.includes(e.evento) && e.executor !== undefined) t.responsavel = e.executor;
  return {};
}
