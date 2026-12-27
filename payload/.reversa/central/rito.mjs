import { createHash } from "node:crypto";
import { win32 } from "node:path";
import { existsSync, lstatSync, readdirSync, readFileSync } from "node:fs";

// Cópias V7.2 de três scripts ainda leem o legado. Dados V8 exigem o quarto módulo.
export const v8 = existsSync(new URL("./colaboracao.mjs", import.meta.url)) ? await import("./colaboracao.mjs") : null;
export function exigirV8() {
  if (!v8) throw Error("Inclua colaboracao.mjs da mesma versão confiável");
  return v8;
}

export const plataformaValida = p => v8 ? v8.plataforma(p) : ["codex", "claude"].includes(p);
export function conferirModo(dados, { executor, autor, etapa }) {
  const direto = dados.modo === "direto";
  if ((dados.modo !== undefined && !direto && dados.modo !== "subagentes") ||
      (direto && (executor !== autor || etapa === "revisao" || dados.auditoriaProduto)) ||
      (!direto && text(executor) && identidade(executor) === identidade(autor)))
    throw Error("Confira o modo e a identidade do executor. Revisão exige executor distinto da coordenação");
  return direto;
}

export const text = value => typeof value === "string" && value.trim().length > 0;
export const idPattern = /^[a-z0-9_-]+$/i;
export const candidato = sha => typeof sha === "string" && /^[a-f0-9]{40}$/.test(sha);
export const identidade = value => value.trim().toLowerCase();

export function lerJson(entrada, converter) {
  const json = String(entrada);
  let chaves = 0;
  const dados = JSON.parse(json, (chave, valor, contexto) => {
    if (valor && typeof valor === "object" && !Array.isArray(valor)) chaves += Object.keys(valor).length;
    return converter ? converter(chave, valor, contexto) : valor;
  });
  // Em JSON válido cada dois-pontos fora de strings declara uma chave.
  // Se o parser sobrescreveu uma duplicata, sobram menos chaves no resultado.
  for (const [token] of json.matchAll(/"(?:[^"\\]|\\.)*"|:/g)) {
    if (token === ":") chaves--;
  }
  if (chaves !== 0) throw Error("Chave JSON duplicada");
  return dados;
}


const skills = {
  requirements: "requirements", qualidade: "quality", esclarecimentos: "clarify", plano: "plan",
  acoes: "to-do", auditoria: "audit", tdd: "tdd", implementacao: "coding", adendo: "sync",
  scout: "scout", arqueologia: "archaeologist", dominio: "detective", dados: "data-master",
  arquitetura: "architect", escrita: "writer", especificacoes: "reviewer",
};
const formas = { defeito: "vermelho", regra: "vermelho", refatoracao: "ponte",
  tela: "sem teste", texto: "sem teste", config: "sem teste", cola: "sem teste" };

export function conferirFormato(t) {
  if (t.expresso !== undefined && (t.rito !== 4 || t.tipo !== "implementacao")) throw Error("O rito expresso serve só para implementação");
  if (t.rito === 4) return;
  if ((t.rito !== undefined && t.rito !== 3) || t.ciclo === true || t.tipo === "implementacao")
    throw Error("Nova implementação ou extração exige rito 4");
}

// Registros anteriores à V7.2 podem ter apenas o modelo solicitado.
export function conferirSelecao(dados, etapa, obrigatoria) {
  const { plataforma, modelo, natureza, esforco, risco, motivoRisco, auditoriaProduto } = dados;
  if (!obrigatoria && [natureza, esforco, risco, motivoRisco].every(v => v === undefined)) return false;
  const alto = ["design", "arquitetura", "seguranca", "implementacao-complexa"];
  const auditoria = natureza === "auditoria";
  if (!plataformaValida(plataforma) || !text(modelo) ||
      !(alto.includes(natureza) || natureza === "rotina" || auditoria) ||
      ((auditoriaProduto || etapa === "auditoria") && !auditoria) ||
      (auditoria ? !["rotina", "alto"].includes(risco) || !text(motivoRisco) : risco !== undefined || motivoRisco !== undefined))
    throw Error("Confira plataforma, modelo, natureza e risco da seleção");
  const exigeAlto = alto.includes(natureza) || risco === "alto" || ["arquitetura", "mockup", "design", "seguranca"].includes(etapa);
  if (esforco !== (exigeAlto ? "alto" : "medio")) throw Error("Confira o esforço da seleção");
  return true;
}

function etapas(t) {
  if (t.ciclo === true) {
    if (t.tipo !== "comando" || !candidato(t.refs.sha) || !Array.isArray(t.unidades) || !t.unidades.length ||
        !t.unidades.every(text) || new Set(t.unidades.map(identidade)).size !== t.unidades.length)
      throw Error("Confira a base e as unidades do plano de extração");
    return ["drenagem", "extracao", "scout", ...t.unidades.map(() => "arqueologia"),
      "dominio", "dados", "arquitetura", "escrita", "especificacoes", "step-04", "fecho"];
  }
  if (t.tipo !== "implementacao" || typeof t.mudanca !== "string" || !Object.hasOwn(formas, t.mudanca))
    throw Error("Classifique a mudança");
  if (t.mudanca === "tela" && t.tela !== true) throw Error("Mudança de tela exige mockup e aceite");
  if (t.expresso !== undefined) {
    if (t.expresso !== true || t.tela || !["defeito", "texto", "config", "cola"].includes(t.mudanca))
      throw Error("O rito expresso não serve para regra, refatoração ou tela");
    return ["requirements", "escopo", "tdd", "implementacao", "candidato", "testes", "revisao", "ci", "fecho"];
  }
  return ["requirements", "qualidade", "esclarecimentos", "escopo", "plano", "acoes", "auditoria",
    ...(t.tela ? ["mockup", "aceite-tela"] : []), "tdd", "implementacao", "impacto", "regressao",
    "adendo", "candidato", "testes", "revisao", "ci", "fecho"];
}

function validarEntrega(t, e) {
  if (e.etapa === "tdd" && (!e.prova.startsWith(formas[t.mudanca] + ":") || !e.prova.split(":").slice(1).join(":").trim()))
    throw Error("Prova de TDD incompatível com a mudança");
  if (e.etapa === "testes" && (!text(e.comando) || !Number.isSafeInteger(e.total) || e.total < 1))
    throw Error("Informe comando e contagem dos testes");
  if (e.etapa === "mockup" && !text(e.versaoTela)) throw Error("Identifique a versão do mockup");
  if (e.etapa === "revisao" && !["aprovado", "reprovado"].includes(e.veredito))
    throw Error("Falta parecer independente");
}

// A mesma reconstrução valida o histórico lido e a transição antes da gravação.
export function conferirRito(t) {
  const ordem = etapas(t);
  // A atribuição atual de uma sucessora não altera a autoria das etapas anteriores.
  const autores = new Set();
  if (!t.colaboracao?.some(e => ["confirmar", "assumir", "retomar"].includes(e.evento) && e.executor !== undefined))
    autores.add(identidade(t.responsavel));
  const provas = new Set();
  const candidatos = new Set();
  let i = 0, at = -Infinity, reserva, entrega, versaoTela, base;
  for (const e of t.eventos) {
    const etapa = ordem[i];
    if (!etapa || Date.parse(e.at) < at) throw Error("Evento retroativo ou após o fecho");
    at = Date.parse(e.at);
    if (etapa === "revisao" && entrega?.veredito === "reprovado" && ["pendencia", "cancelamento"].includes(e.tipo))
      throw Error("Confirme a reprovação antes do retrabalho");
    if (e.tipo === "transferencia" || e.tipo === "cancelamento") {
      if (e.tipo === "cancelamento") reserva = entrega = undefined;
      continue;
    }
    // Uma atualização de base depois da implementação invalida todas as provas do candidato.
    if (t.ciclo !== true && e.tipo === "candidato" && e.etapa === "candidato" && !reserva &&
        ["testes", "revisao", "ci", "fecho"].includes(etapa)) {
      if (!candidato(e.sha) || candidatos.has(e.sha)) throw Error("Candidato inválido ou repetido");
      candidatos.add(e.sha);
      base = e.sha;
      i = ordem.indexOf("testes");
      continue;
    }
    if (e.etapa !== etapa) throw Error("Etapa fora de ordem. Esperada: " + etapa);
    if (etapa === "implementacao" && t.tela && ["reserva", "impedimento", "relato"].includes(e.tipo) &&
        (e.tipo === "impedimento" ? e.escopo?.versaoTela : e.versaoTela) !== versaoTela)
      throw Error("Use a versão aprovada do mockup");
    if (["escopo", "aceite-tela", "drenagem"].includes(etapa)) {
      if (e.tipo !== "operador" || e.origem !== "Operador" || !text(e.prova) ||
          (etapa === "aceite-tela" && e.versaoTela !== versaoTela) ||
          (etapa === "drenagem" && (!text(e.plano) || (e.plataforma !== undefined &&
            !plataformaValida(e.plataforma))))) throw Error("Confira a decisão do operador");
      i++;
    } else if (etapa === "candidato") {
      if (e.tipo !== "candidato" || !candidato(e.sha) || e.sha === base || candidatos.has(e.sha))
        throw Error("Exige novo candidato após implementação");
      candidatos.add(e.sha);
      base = e.sha;
      i++;
    } else if (etapa === "fecho") {
      if (e.tipo !== "fechar" || !text(e.prova)) throw Error("Fecho sem conferência");
      i++;
    } else if (e.tipo === "reserva" || e.tipo === "impedimento") {
      const dados = e.tipo === "reserva" ? e : e.escopo;
      const skill = skills[etapa] ? "reversa-" + skills[etapa] : t.ciclo === true ? "reversa" : "controle-" + etapa;
      if (reserva || dados?.skill !== skill || !text(e.executor) ||
          !plataformaValida(dados.plataforma) || !text(dados.modelo) ||
          (etapa === "arqueologia" && dados.unidade !== t.unidades[i - ordem.indexOf("arqueologia")]) ||
          (etapa === "revisao" && autores.has(identidade(e.executor)))) throw Error("Confira skill, executor, unidade e modelo");
      if (e.tipo === "impedimento") continue;
      if (etapa === "implementacao") autores.add(identidade(e.executor));
      if (base === undefined) base = e.base;
      if (!(base === null || candidato(base)) || e.base !== base) throw Error("Base divergente");
      reserva = e;
    } else if (e.tipo === "relato") {
      if (e.skill !== reserva.skill || e.unidade !== reserva.unidade || e.sha !== base ||
          (e.modeloEfetivo !== undefined && !text(e.modeloEfetivo)) || provas.has(e.prova.trim()))
        throw Error("Execução ou prova divergente");
      provas.add(e.prova.trim());
      if (e.situacao === "entrega") {
        validarEntrega(t, e);
        entrega = e;
      }
    } else if (e.tipo === "pendencia") {
      entrega = undefined;
    } else if (e.tipo === "recibo") {
      if (!entrega || e.prova.trim() === entrega.prova.trim()) throw Error("Exija entrega e conferência distintas");
      if (etapa === "implementacao") autores.add(identidade(entrega.autor));
      if (etapa === "mockup") versaoTela = entrega.versaoTela;
      i = entrega.veredito === "reprovado" && etapa === "revisao" ? ordem.indexOf("implementacao") : i + 1;
      reserva = entrega = undefined;
    } else throw Error("Evento fora do rito");
  }
  if ((base !== undefined && base !== t.refs.sha) || (t.estado === "concluida") !== (i === ordem.length))
    throw Error("Versão ou fecho divergente do histórico");
  return { seguinte: ordem[i], unidade: ordem[i] === "arqueologia" ? t.unidades[i - ordem.indexOf("arqueologia")] : undefined,
    exclusiva: t.ciclo === true && i > 0 && i < ordem.length };
}

// Tanto a reserva quanto a consolidação exigem decisão nova em cada limite alcançado.
export function limiteAuditoria(inicio, extensoes = [], concluidas) {
  if (!text(inicio?.prova) || !(inicio.origem === "Operador" ||
      (inicio.origem === "recomendacao" && text(inicio.motivo) && text(inicio.aviso))))
    throw Error("Confira a origem, a prova e o aviso prévio da auditoria");
  if (!Array.isArray(extensoes)) throw Error("Confira as extensões da auditoria");
  const provas = new Set([inicio.prova.trim()]);
  if (text(inicio.aviso)) provas.add(inicio.aviso.trim());
  let limite = 3;
  for (const e of extensoes) {
    if (e?.apos !== limite || limite > concluidas || e.origem !== "Operador" ||
        !Number.isSafeInteger(e.quantidade) || e.quantidade < 1 || !Number.isSafeInteger(limite + e.quantidade) ||
        !text(e.prova) || provas.has(e.prova.trim()))
      throw Error("Exija autorização inédita de Operador no limite, com quantidade válida");
    provas.add(e.prova.trim());
    limite += e.quantidade;
  }
  return limite;
}

export function conferirAuditoria(t, op) {
  const a = op.auditoriaProduto;
  if (a === undefined) return false;
  if (t.rito !== 3 || t.tipo !== "comando" || t.tela || t.ciclo || t.etapa !== "resultado" ||
      op.etapa !== "resultado" || (op.skill !== undefined && op.skill !== "controle-resultado") ||
      !candidato(t.refs.sha) || !text(op.executor) || identidade(op.executor) !== identidade(t.responsavel) ||
      identidade(op.executor) === identidade(op.autor) || !text(a?.avaliacao) ||
      !Number.isSafeInteger(a.rodada) || a.rodada < 1)
    throw Error("Vaga de auditoria exige comando de resultado, versão, avaliação, rodada e auditor");
  const anterior = a.anterior;
  if (a.rodada === 1 ? anterior !== undefined :
      anterior?.rodada !== a.rodada - 1 || anterior.aprovado !== false || !text(anterior.prova))
    throw Error("Confira o resultado anterior sem aprovação");
  if (a.rodada > limiteAuditoria(a, a.extensoes, a.rodada - 1))
    throw Error("Rodada sem autorização de Operador");
  return true;
}

export const copia = refs => win32.normalize(identidade(refs.worktree)).replace(/\\+$/, "");
export const ramo = refs => identidade(refs.branch).replace(/^refs\/heads\//, "");
const somenteLeitura = op => op.etapa === "revisao" && op.acesso?.leitura === true && op.acesso.escrita === false;

// A coordenação obtém a lista de blobs do pai Git lido. Não executar nada vindo da fila.
export function lerFila(fila, check, escrita = false) {
  const { pai, arquivos } = fila ?? {};
  const nomes = readdirSync(new URL("./", import.meta.url));
  const registros = nomes.filter(nome => nome.endsWith(".json"));
  if ((!escrita && nomes.includes("central.lock")) || !candidato(pai) || !arquivos || Array.isArray(arquivos) || Object.keys(arquivos).length !== registros.length ||
      nomes.some(nome => nome.endsWith(".json.tmp"))) throw Error("Releia a fila completa");
  return validarRegistros(registros, arquivos, check, nome => {
    const url = new URL(nome, import.meta.url);
    if (!lstatSync(url).isFile()) throw Error("Arquivo irregular na fila");
    return readFileSync(url);
  });
}

// Mesma conferência para arquivos locais e para blobs lidos diretamente do Git.
export function validarRegistros(registros, arquivos, check, ler) {
  const itens = new Map(), abertas = [];
  let exclusiva;
  for (const nome of registros) {
    const chave = nome.slice(0, -5);
    if (!idPattern.test(chave) || !Object.hasOwn(arquivos, chave)) throw Error("Lista da fila divergente");
    const bytes = ler(nome);
    const blob = createHash("sha1").update("blob " + bytes.length + "\0").update(bytes).digest("hex");
    if (arquivos[chave] !== blob) throw Error("Versão da fila mudou");
    const tarefa = lerJson(bytes);
    if (tarefa.id !== chave) throw Error("Identificador divergente");
    conferirFormato(tarefa);
    const atual = check(tarefa);
    if (atual.exclusiva) {
      if (exclusiva) throw Error("Extração em curso");
      exclusiva = chave;
    }
    itens.set(chave, { tarefa, atual, versao: createHash("sha256").update(bytes).digest("hex") });
    for (const { acao } of atual.retomada) {
      const reserva = tarefa.eventos.find(e => e.tipo === "reserva" && e.acao === acao);
      abertas.push({ ...reserva, refs: tarefa.refs });
    }
  }
  return { itens, abertas, exclusiva };
}

// Um recibo encerra a ação. Só a colaboração transfere a tarefa inteira.
// A fila só começa vazia com o marcador exato, sozinho em um commit raiz.
export const filaInicial = ({ commit, arvore, marcador }) => /^tree [a-f0-9]{40}\n/.test(commit) && !/^parent /m.test(commit.split("\n\n")[0]) &&
  /^100644 blob [a-f0-9]{40}\t\.reversa\/central\/README\.md\n$/.test(arvore) &&
  ["AZ", "Pro"].some(edicao => marcador === "# Central Reversa " + edicao + "\n\nCoordenação exclusiva deste projeto.\n");

// O início real continua valendo para orçamento e métricas. Para alertas e
// retomada, reserve 120 s de CLI e 60 s de conferência por chamada adicional.
export function marcoTentativa(r) {
  return r.inicio + ((r.unidades ?? 1) - 1) * 180000;
}

// Pares [arquivo, registro] da pasta do monitor. Só um desfecho da mesma tentativa a encerra.
export function conferirTentativas(registros) {
  const exigir = ok => { if (!ok) throw Error("Registro de tentativa irregular no monitor. Concilie antes de prosseguir"); };
  const reservas = new Map(), finais = new Map(), nonces = new Set();
  for (const [nome, r] of registros) {
    exigir(/^[0-9a-f]{64}$/.test(r?.codigo) && typeof r.nonce === "string" && /^[0-9a-f-]{36}$/.test(r.nonce) && Number.isSafeInteger(r.inicio));
    exigir(r.unidades === undefined || (Number.isSafeInteger(r.unidades) && r.unidades >= 1 && r.unidades <= 17));
    if (nome === r.codigo + ".json" && r.estado === "iniciada") {
      exigir(!nonces.has(r.nonce));
      nonces.add(r.nonce);
      reservas.set(r.codigo, r);
    } else {
      exigir(nome === r.codigo + ".fim.json" && ["entregue", "bloqueada"].includes(r.estado));
      finais.set(r.codigo, r);
    }
  }
  for (const [codigo, fim] of finais) {
    const r = reservas.get(codigo);
    exigir(r?.nonce === fim.nonce && r.inicio === fim.inicio && r.pedido === fim.pedido && r.unidades === fim.unidades);
  }
  const revisoes = Object.fromEntries([...reservas].filter(([codigo]) => !finais.has(codigo))
    .map(([codigo, r]) => [codigo, marcoTentativa(r)]));
  return { reservas, finais, revisoes };
}

export function titularLegada(t) {
  const registro = t.eventos.findLast(e => ["reserva", "impedimento", "operador", "candidato"].includes(e.tipo))
    ?? t.continuidade?.historico.at(-1);
  if (!registro) return;
  if (t.ciclo && registro.etapa === "drenagem")
    return { autor: registro.autor, plataforma: registro.plataforma, drenagemLegada: registro.plataforma === undefined };
  const origem = t.eventos.findLast(e => ["reserva", "impedimento"].includes(e.tipo));
  return { autor: registro.autor, plataforma: origem?.autor === registro.autor
    ? origem.escopo?.plataforma ?? origem.plataforma : undefined };
}

export function conferirTitularLegada(t, op) {
  if (t.colaboracao || ["relato", "pendencia", "retorno"].includes(op.tipo)) return;
  if (!t.continuidade && !t.ciclo && op.evento !== "abrir") return;
  const titular = titularLegada(t);
  if (titular && (op.autor !== titular.autor ||
      (titular.plataforma && op.plataforma !== undefined && op.plataforma !== titular.plataforma)))
    throw Error("Confira a titular anterior antes da próxima etapa");
}

// O pedido prende a tarefa à conversa que o recebeu. Clientes antigos ignoram o campo.
// O pedido de um aviso leva a chave da transferência e só vale quando essa mesma sucessão se completa.
const chaves = o => Object.keys(o).sort().join();
const doOperador = p => p?.origem === "Operador" && exigirV8().seguro(p.resumo) && exigirV8().seguro(p.prova);
export const pedidoValido = p => doOperador(p) && text(p.conversa) && plataformaValida(p.plataforma) &&
  typeof p.at === "string" && Number.isFinite(Date.parse(p.at)) && new Date(p.at).toISOString() === p.at &&
  (p.aviso === undefined || text(p.aviso));
export const comPedido = t => Boolean(t.pedidos?.some(p => !p.aviso));
export const temPedido = (t, autor) => text(autor) && Boolean(t.pedidos?.some(p => !p.aviso && identidade(p.conversa) === identidade(autor)));

const pedidoCompleto = p => Boolean(p) && chaves(p) === "origem,prova,resumo" && doOperador(p);

// A consulta e a gravação aceitam o mesmo pedido.
export const pedidoServe = (t, fila, p, conversa) => pedidoCompleto(p) && !pedidoAlheio(fila, p.prova, conversa) && !pedidoDeAviso(t, p.prova);

function novoPedido(fila, { pedido: p, autor, plataforma }) {
  if (!plataformaValida(plataforma) || !text(autor) || !pedidoCompleto(p))
    throw Error("Registre o pedido do operador feito nesta conversa, com resumo sem dados sensíveis e prova");
  if (pedidoAlheio(fila, p.prova, autor)) throw Error("Este pedido pertence a outra conversa");
  return { ...p, conversa: autor, plataforma, at: new Date().toISOString() };
}

export function registrarPedido(t, fila, op) {
  const { pedido: p, autor } = op;
  const aviso = ["confirmar", "retomar"].includes(op.evento) && text(autor) && text(op.chave) &&
    t.pedidos?.find(x => x.aviso === op.chave && identidade(x.conversa) === identidade(autor));
  if (aviso) {
    delete aviso.aviso;
    if (p === undefined) return;
  }
  if (p === undefined && text(autor)) {
    // Entrada, abertura e assunção pela mesma conversa usam um só registro.
    if (temPedido(t, autor)) return;
    // A titular de uma tarefa anterior à 8.17 segue sem novo pedido.
    if (op.evento === "abrir" && !comPedido(t) && titularLegada(t)?.autor === autor) return;
  }
  const novo = novoPedido(fila, op);
  if (pedidoDeAviso(t, p.prova)) throw Error("Este pedido era de outro aviso. Registre um novo pedido do operador");
  if (!t.pedidos?.some(x => identidade(x.prova) === identidade(p.prova))) (t.pedidos ??= []).push(novo);
}

// Quem não é titular interrompe a tarefa só com um pedido inédito do operador nesta conversa.
export function registrarAviso(t, atual, fila, op) {
  const titular = atual.colaboracao?.titular ?? titularLegada(t);
  if (titular && text(op.autor) && identidade(titular.autor) === identidade(op.autor)) return;
  const novo = novoPedido(fila, op);
  // A troca imediata não aproveita um pedido feito para outra tarefa, nem da mesma conversa.
  const usados = op.imediato ? [...fila.itens.values()].flatMap(i => i.tarefa.pedidos ?? []) : t.pedidos;
  if (usados?.some(p => identidade(p.prova) === identidade(novo.prova))) throw Error("Registre um novo pedido do operador");
  (t.pedidos ??= []).push({ ...novo, aviso: op.chave });
}

export const pedidoDeAviso = (t, prova) => Boolean(t.pedidos?.some(p => p.aviso && identidade(p.prova) === identidade(prova)));

export function pedidoAlheio(fila, prova, conversa) {
  for (const { tarefa } of fila.itens.values())
    for (const p of tarefa.pedidos ?? [])
      if (identidade(p.prova) === identidade(prova) && identidade(p.conversa) !== identidade(conversa)) return true;
  return false;
}

export function validarPonto(p) {
  const { seguro } = exigirV8();
  if (!p || !["commit,decisoes,falta,feito,pasta,ramo", "commit,decisoes,efeito,falta,feito,pasta,ramo"].includes(chaves(p)) ||
      ![p.feito, p.falta, p.decisoes, p.ramo, p.pasta].every(seguro) || (Object.hasOwn(p, "efeito") && !seguro(p.efeito)) ||
      !(p.commit === null || candidato(p.commit)))
    throw Error("Informe o ponto de retomada: feito, falta, decisoes (decisões tomadas ou “Nenhuma”), pasta, ramo e commit. Use efeito só enquanto uma ação externa estiver em andamento");
}

export function validarPendencias(t, lista, fila) {
  const { seguro } = exigirV8();
  if (!Array.isArray(lista) || !lista.every(p => p && seguro(p.descricao) &&
      (chaves(p) === "decisao,descricao" ? seguro(p.decisao)
        : chaves(p) === "descricao,sucessora" && p.sucessora !== t.id && fila.itens.has(p.sucessora))))
    throw Error("Declare as pendências do fecho. Use lista vazia se nada resta, ou descrição com sucessora existente ou decisão do operador");
}

// O nome da CLI identifica uma rota. Cada revisão tem sua própria tarefa, chave e candidato.
export function viaCLI(v, refs, op) {
  if (!somenteLeitura(op) || !text(op.pedido) || !candidato(refs.sha) ||
      !["claude","codex"].includes(op.plataforma) || op.acesso.git !== "dispensado" ||
      op.acesso.testes !== "dispensado" || op.auditoriaProduto !== undefined) return false;
  if (op.executor !== "az89-"+op.plataforma && !/^az89-interno-[0-9a-f]{24}$/.test(op.executor)) return false;
  const p = v?.pedidos.find(x => x.chave === op.pedido);
  return !!p?.tecnico && v.pedidoTecnico === op.pedido && p.sha === refs.sha &&
    p.autor === op.autor && p.destino?.autor === op.executor && p.destino.plataforma === op.plataforma;
}

// Quatro é o padrão. Só o pedido registrado do operador amplia o limite da própria conversa.
export function limiteDesenvolvimento(v, auditoria = false) {
  if (v === undefined) return 4;
  if (auditoria || !v || Object.keys(v).sort().join() !== "desenvolvimento,origem,prova" || v.origem !== "Operador" ||
      !Number.isSafeInteger(v.desenvolvimento) || v.desenvolvimento < 5 || v.desenvolvimento > 15 || !text(v.prova))
    throw Error("Confira o pedido de vagas do operador, de 5 a 15 para desenvolvimento, com prova");
  return v.desenvolvimento;
}

// A consulta e a reserva aplicam os mesmos limites e conflitos.
export function restricaoFila(fila, alvo, op, conversa = op.autor) {
  const { abertas, exclusiva } = fila;
  const colaboracao = fila.itens?.get(alvo.id)?.atual.colaboracao;
  if (alvo.politicaSelecao === "8.3" && exigirV8().precisaAnalise(alvo, op) &&
      (!colaboracao?.analise || colaboracao.analise.reconferir))
    return "Declare a análise antes de editar";
  if (colaboracao) {
    const motivo = exigirV8().conflito(fila, alvo.id, colaboracao, op);
    if (motivo) return motivo;
    if (op.autor && op.autor !== colaboracao.titular.autor) return "Aguarde a titular da tarefa";
  }
  if (exclusiva && (exclusiva !== alvo.id || op.tipo !== "reserva")) return "Extração em curso";
  if (op.tipo !== "reserva") return;
  const auditoria = conferirAuditoria(alvo, op);
  const pedido = op.vagasAutorizadas;
  const limite = limiteDesenvolvimento(pedido, auditoria);
  if (pedido) {
    if (!text(conversa)) throw Error("Informe a conversa que recebeu o pedido de vagas");
    for (const { tarefa } of fila.itens?.values() ?? []) for (const { tipo, autor, vagasAutorizadas: v } of tarefa.eventos)
      if (tipo === "reserva" && v && identidade(v.prova) === identidade(pedido.prova) &&
          (v.desenvolvimento !== limite || identidade(autor) !== identidade(conversa)))
        throw Error("Use um pedido de vagas próprio desta conversa e quantidade");
  }
  // A titular reserva para vários executores. Sem identidade, preserve a contagem conservadora.
  const cli = viaCLI(colaboracao, alvo.refs, op);
  const tecnicas = new Set(abertas.filter(r => {
    const item = fila.itens && [...fila.itens.values()].find(i => i.tarefa.refs === r.refs);
    return viaCLI(item?.atual.colaboracao, r.refs, r);
  }));
  const ocupadas = abertas.filter(r => !tecnicas.has(r) && (r.auditoriaProduto !== undefined) === auditoria &&
    (!text(conversa) || !text(r.autor) || identidade(r.autor) === identidade(conversa))).length;
  if ((exclusiva && abertas.length) || (!cli && ocupadas >= (auditoria ? 3 : limite))) return "Aguarde os executores ativos";
  for (const r of abertas) {
    if (cli && r.etapa === "revisao" && r.refs.sha === alvo.refs.sha) return "Candidato já em revisão";
    if (!(cli && tecnicas.has(r)) && text(r.executor) && text(op.executor) && identidade(r.executor) === identidade(op.executor))
      return "Aguarde o executor ativo";
    if (copia(r.refs) === copia(alvo.refs) ||
        (ramo(r.refs) === ramo(alvo.refs) && !(somenteLeitura(r) && somenteLeitura(op))))
      return "Cópia ou ramo já reservado";
  }
}

export function conferirFila(id, op, check) {
  const fila = lerFila(op.fila, check, true);
  const motivo = restricaoFila(fila, fila.itens.get(id).tarefa, op);
  if (motivo) throw Error(motivo);
  return fila;
}
