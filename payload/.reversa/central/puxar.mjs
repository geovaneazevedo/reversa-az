import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, isAbsolute, join, parse, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { publicar } from "./publicar.mjs";
import { identidade, lerJson } from "./rito.mjs";

const LIMITE = 2000, BYTES = 500 * 1024 * 1024;

function git(cwd, args, { env, cru, ...o } = {}) {
  const limpo = { ...process.env, GIT_TERMINAL_PROMPT: "0", LC_ALL: "C" };
  for (const k of ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_COMMON_DIR"]) delete limpo[k];
  const saida = execFileSync("git", ["-c", "core.hooksPath=" + (process.platform === "win32" ? "NUL" : "/dev/null"), ...args],
    { cwd, encoding: "utf8", windowsHide: true, stdio: "pipe", timeout: 600000, maxBuffer: 64 * 1024 * 1024, ...o, env: { ...limpo, ...env } });
  return cru ? saida : saida.trim();
}
const tentar = (...a) => { try { return git(...a); } catch { return undefined; } };
const comum = cwd => tentar(cwd, ["rev-parse", "--path-format=absolute", "--git-common-dir"]);
// Nomes terminados em NUL ficam como o Git devolveu, inclusive com espaços.
const lista = (cwd, args, o) => git(cwd, args, { ...o, cru: true }).split("\0").filter(Boolean);
// O ramo vem da fila. Só um nome válido é procurado, nunca uma expressão do Git.
function nomeDoRamo(s) {
  const nome = String(s).replace(/^refs\/heads\//, "");
  return tentar(process.cwd(), ["check-ref-format", "refs/heads/" + nome]) === undefined ? undefined : nome;
}

const parcial = pasta => ["MERGE_HEAD", "CHERRY_PICK_HEAD", "REVERT_HEAD", "rebase-apply", "rebase-merge", "sequencer"]
  .some(r => existsSync(git(pasta, ["rev-parse", "--path-format=absolute", "--git-path", r]))) || lista(pasta, ["ls-files", "-u", "-z"]).length > 0;

const citar = nomes => nomes.slice(0, 5).join(", ") + (nomes.length > 5 ? " e mais " + (nomes.length - 5) : "");

// Arquivos marcados para o Git não ver costumam ser configuração deste computador. Não vão para a cópia, só para o aviso.
function mudancasOcultas(raiz, indice, tmp) {
  if (!existsSync(indice)) return [];
  const marcados = lista(raiz, ["ls-files", "-v", "-z"]).filter(l => /^[a-zS] /.test(l)).map(l => l.slice(2)).filter(n => existsSync(join(raiz, n)));
  if (!marcados.length) return [];
  const env = { GIT_INDEX_FILE: join(tmp, "ocultos") }, input = marcados.join("\0") + "\0";
  copyFileSync(indice, env.GIT_INDEX_FILE);
  for (const marca of ["--no-assume-unchanged", "--no-skip-worktree"]) git(raiz, ["update-index", marca, "-z", "--stdin"], { env, input });
  tentar(raiz, ["update-index", "-q", "--refresh"], { env });
  const mudados = new Set([...lista(raiz, ["diff-files", "--name-only", "-z"], { env }),
    ...lista(raiz, ["diff-index", "--cached", "--no-renames", "--name-only", "-z", "HEAD"], { env })]);
  return marcados.filter(n => mudados.has(n));
}

// Fotografa a pasta antiga com um índice temporário. O índice e os arquivos dela não mudam.
// O agente anterior pode estar gravando. Só valem duas leituras iguais, no mesmo commit e ramo.
function fotografar(antiga, ramo, aoLer) {
  const raiz = git(antiga, ["rev-parse", "--show-toplevel"]);
  const tmp = mkdtempSync(join(tmpdir(), "az-copia-"));
  const env = { GIT_INDEX_FILE: join(tmp, "indice") };
  function ler() {
    const base = git(raiz, ["rev-parse", "HEAD"]);
    if (parcial(raiz)) return { base, aviso: "Há um merge ou outra operação do Git pela metade na pasta antiga. O que não foi salvo nela não veio. Confira lá antes de continuar" };
    const indice = git(raiz, ["rev-parse", "--path-format=absolute", "--git-path", "index"]);
    if (existsSync(indice)) copyFileSync(indice, env.GIT_INDEX_FILE);
    // Uma barra no fim indica outro repositório dentro da pasta. Ele não faz parte deste trabalho.
    const fora = lista(raiz, ["ls-files", "--others", "--exclude-standard", "-z"]), internos = fora.filter(n => n.endsWith("/")), novos = fora.filter(n => !n.endsWith("/"));
    const ocultas = mudancasOcultas(raiz, indice, tmp);
    let bytes = 0;
    for (const n of novos.slice(0, LIMITE + 1)) bytes += lstatSync(join(raiz, n), { throwIfNoEntry: false })?.size ?? 0;
    const excesso = novos.length > LIMITE || bytes > BYTES;
    git(raiz, ["add", "-u", "."], { env });
    if (novos.length && !excesso)
      git(raiz, ["--literal-pathspecs", "add", "--sparse", "--pathspec-from-file=-", "--pathspec-file-nul"], { env, input: novos.join("\0") });
    // O que já estava preparado antes da marca também fica fora. Só o índice temporário muda.
    if (ocultas.length) git(raiz, ["--literal-pathspecs", "reset", "-q", "--pathspec-from-file=-", "--pathspec-file-nul"], { env, input: ocultas.join("\0") });
    const arvore = git(raiz, ["write-tree"], { env });
    return { base, arvore, mudancas: lista(raiz, ["diff-tree", "-r", "--no-renames", "--name-only", "-z", base, arvore]).length,
      aviso: [excesso && novos.length + " arquivos novos não salvos ficaram na pasta antiga. Traga só os da tarefa",
        ocultas.length && "Mudanças escondidas do Git ficaram só na pasta antiga: " + citar(ocultas),
        internos.length && "Outro repositório dentro da pasta antiga não veio: " + citar(internos)].filter(Boolean).join(". ") || undefined };
  }
  try {
    for (let vez = 1; vez <= 3; vez++) {
      const antes = ler();
      aoLer?.();
      const depois = ler();
      if (antes.base === depois.base && antes.arvore === depois.arvore && antes.aviso === depois.aviso &&
          git(raiz, ["branch", "--show-current"]) === ramo && git(raiz, ["rev-parse", "HEAD"]) === depois.base) return depois;
    }
    throw Error("A pasta antiga está mudando agora. Peça para interromper a outra conversa");
  } finally { rmSync(tmp, { recursive: true, force: true, maxRetries: 3 }); }
}

// O ramo publicado pode estar à frente do local, que ficou parado neste computador.
function comparar(cwd, id, ramo) {
  const sha = r => tentar(cwd, ["rev-parse", "--verify", "-q", r + "^{commit}"]);
  const contem = (a, b) => tentar(cwd, ["merge-base", "--is-ancestor", a, b]) !== undefined;
  const local = sha("refs/heads/" + ramo), publicado = tentar(cwd, ["ls-remote", "origin", "refs/heads/" + ramo]);
  if (publicado === undefined) return { local, situacao: "sem consulta" };
  if (!publicado || publicado.startsWith(local + "\t")) return { local, situacao: "local" };
  const ref = "refs/reversa-az/copia/" + id;
  git(cwd, ["fetch", "-q", "--no-tags", "--no-write-fetch-head", "origin", "+refs/heads/" + ramo + ":" + ref]);
  const remoto = sha(ref);
  return { local, remoto, situacao: !local || contem(local, remoto) ? "remoto" : contem(remoto, local) ? "local" : "divergiram" };
}
const semConsulta = "Não foi possível conferir se há commits publicados mais novos";

function ramoSalvo(cwd, id, ramo) {
  const { local, remoto, situacao } = comparar(cwd, id, ramo);
  if (situacao === "divergiram") throw Error("O ramo local e o publicado divergiram. Concilie os dois antes de copiar");
  if (situacao === "remoto") return { base: remoto };
  if (!local && situacao === "sem consulta") throw Error("Não foi possível consultar o ramo publicado. Confira a conexão");
  return local && { base: local, aviso: situacao === "sem consulta" ? ". " + semConsulta : undefined };
}

// A pasta antiga pode ter ficado para trás se o trabalho seguiu em outro computador.
function pastaSalva(cwd, id, pasta, ramo) {
  const { remoto, situacao } = comparar(cwd, id, ramo);
  if (situacao === "remoto") return { base: remoto, aviso: "O ramo publicado estava à frente da pasta antiga e foi usado. " +
    "As mudanças não salvas, se houver, ficaram em " + pasta + ". Compare antes de continuar" };
  return { pasta, ramo, aviso: situacao === "sem consulta" ? semConsulta : situacao === "divergiram"
    ? "A pasta antiga e o ramo publicado divergiram. A cópia seguiu a pasta. Concilie com o publicado antes de continuar" : undefined };
}

// Uma troca interrompida pode ter deixado a origem sem o que não estava salvo.
const semPonto = t => !t.pontoVigente && t.veioDe && "A origem veio de outra troca e não tem ponto próprio. Confira se algo ficou em " + t.veioDe;

// O trabalho salvo vem do ramo. O não salvo só vem da pasta que está nesse ramo, neste computador.
function origemDaCopia(cwd, raiz, t) {
  const casa = comum(cwd), lugares = [[t.pontoVigente?.pasta, t.pontoVigente?.ramo], [t.pasta, t.ramo]].filter(([p, r]) => p && r)
    .map(([p, r]) => [p, nomeDoRamo(r)]).filter(([, r]) => r);
  const aviso = "A pasta antiga não está neste computador ou não está no ramo da tarefa. O que não foi salvo nela não veio";
  // O último ponto é mais recente que o ramo de abertura. Em cada ramo, a pasta vem antes do que está salvo.
  const ponto = t.pontoVigente, juntar = (...a) => a.filter(Boolean).join(". ") || undefined;
  for (const ramo of new Set(lugares.map(l => l[1]))) {
    // Sem o ramo do último ponto, só vale o que está salvo no de abertura. As mudanças soltas de lá são de antes.
    const antigo = ponto?.ramo && nomeDoRamo(ponto.ramo) !== ramo && "O ramo do último ponto, " + ponto.ramo + ", não foi encontrado. A cópia usou " + ramo + ", que pode estar desatualizado";
    for (const [p, r] of antigo ? [] : lugares) {
      const pasta = resolve(raiz, p);
      if (r === ramo && existsSync(pasta) && comum(pasta) === casa && tentar(pasta, ["branch", "--show-current"]) === ramo) {
        const o = pastaSalva(cwd, t.id, pasta, ramo);
        return { ...o, aviso: juntar(ponto?.pasta && real(resolve(raiz, ponto.pasta)) !== real(pasta) &&
          "O último ponto indicava a pasta " + ponto.pasta + ", que não foi usada. Confira se esta cópia está atualizada", o.aviso) };
      }
    }
    const o = ramoSalvo(cwd, t.id, ramo);
    if (o) return { base: o.base, aviso: juntar(antigo, aviso + (o.aviso ?? "")) };
  }
  const sha = /^[0-9a-f]{40}$/.test(t.sha ?? "") && tentar(cwd, ["rev-parse", "--verify", "-q", t.sha + "^{commit}"]);
  if (sha) return { base: sha, aviso };
  throw Error(juntar("Nem a pasta nem o ramo da tarefa foram encontrados. Localize o trabalho salvo antes de copiar", semPonto(t)));
}

// Uma cópia que parou no meio pode ter trabalho novo. Ela é guardada inteira ao lado, sem que nada seja escrito nela.
function guardar(cwd, pasta, ramo, base) {
  if (comum(pasta) !== comum(cwd) || real(git(pasta, ["rev-parse", "--show-toplevel"])) !== real(pasta) ||
      git(pasta, ["branch", "--show-current"]) !== ramo || git(pasta, ["rev-parse", "HEAD"]) !== base || parcial(pasta))
    throw Error("A pasta nova já existe com outro conteúdo e foi preservada. Compare as duas antes de continuar");
  const inicio = resolve(pasta) + "-anterior-";
  let n = 1;
  while (existsSync(inicio + n)) n++;
  const guardada = inicio + n;
  // Só solta o ramo, para a cópia nova usar o mesmo nome.
  git(pasta, ["update-ref", "--no-deref", "HEAD", base]);
  try { git(cwd, ["worktree", "move", pasta, guardada]); }
  catch (erro) {
    git(pasta, ["symbolic-ref", "HEAD", "refs/heads/" + ramo]);
    throw Error("A pasta nova está em uso e não pôde ser guardada. Feche o que a usa e repita", { cause: erro });
  }
  return "A cópia incompleta foi guardada em " + guardada + ". Veja se há trabalho novo nela";
}

export function copiar(cwd, raiz, antes, { pasta, ramo }, aoLer) {
  const o = origemDaCopia(cwd, raiz, antes), foto = o.pasta ? fotografar(o.pasta, o.ramo, aoLer) : o;
  // A leitura da pasta antiga demora. O caminho é conferido de novo na hora de criar.
  const ponta = tentar(cwd, ["rev-parse", "--verify", "-q", "refs/heads/" + ramo]);
  conferirNome(cwd, ramo);
  if (ponta !== undefined && ponta !== foto.base) throw Error("O ramo novo já tem outro conteúdo e foi preservado");
  const guardada = existsSync(pasta) ? guardar(cwd, pasta, ramo, foto.base) : undefined;
  try {
    conferirPasta(cwd, pasta);
    git(cwd, ["worktree", "add", "-q", ...(ponta === undefined ? ["--no-track", "-b", ramo, pasta, foto.base] : [pasta, ramo])]);
    if (foto.mudancas) git(pasta, ["restore", "--source=" + foto.arvore, "--worktree", "--", "."]);
  } catch (erro) { throw guardada ? Error(mensagem(erro) + ". " + guardada, { cause: erro }) : erro; }
  // A troca já valeu. Se faltar algo registrado na Central, a cópia sai com o aviso.
  const faltam = [["último ponto, commit", antes.pontoVigente?.commit], ["candidato", antes.sha]]
    .filter(([, c]) => /^[0-9a-f]{40}$/.test(c ?? "") && tentar(cwd, ["merge-base", "--is-ancestor", c, foto.base]) === undefined)
    .map(([nome, c]) => nome + " " + c.slice(0, 7));
  const falta = faltam.length ? "Registrado na Central, mas fora desta cópia: " + faltam.join("; ") + ". Localize antes de continuar" : undefined;
  return { situacao: "pronta", pasta, ramo, base: foto.base, origem: o.pasta, naoSalvos: foto.mudancas ?? null, aviso: [...new Set([guardada, falta, semPonto(antes), o.aviso, foto.aviso])].filter(Boolean).join(". ") || undefined };
}

// Segue junções e links da parte do caminho que já existe.
function real(caminho) {
  if (dirname(caminho) === caminho) return caminho;
  return existsSync(caminho) ? realpathSync.native(caminho) : join(real(dirname(caminho)), basename(caminho));
}
function dentro(base, caminho) {
  const r = relative(base, caminho);
  return !r || (r !== ".." && !/^\.\.[\\/]/.test(r) && !isAbsolute(r));
}

function conferirPasta(cwd, pasta) {
  if (typeof pasta !== "string" || !isAbsolute(pasta) || existsSync(pasta)) throw Error("Escolha uma pasta nova, com o caminho completo");
  // O PowerShell troca acentos por "?" quando o envio não está em UTF-8.
  if (pasta.includes("\ufffd") || (process.platform === "win32" && /[?*<>|"]/.test(pasta))) throw Error("A pasta escolhida chegou com letras inválidas. Envie o pedido em UTF-8");
  if (!existsSync(parse(pasta).root)) throw Error("A unidade da pasta escolhida não existe neste computador");
  const copias = lista(cwd, ["worktree", "list", "--porcelain", "-z"]).filter(l => l.startsWith("worktree ")).map(l => l.slice(9));
  const alvo = real(pasta);
  if ([...copias, comum(cwd)].some(c => dentro(real(resolve(c)), alvo))) throw Error("Escolha uma pasta fora das cópias existentes do projeto");
}

// Cria e remove a pasta vazia. Depois da troca seria tarde para descobrir que o caminho não serve.
function ensaiarPasta(pasta) {
  const criadas = [];
  for (let p = resolve(pasta); !existsSync(p) && dirname(p) !== p; p = dirname(p)) criadas.push(p);
  try { mkdirSync(pasta, { recursive: true }); }
  catch (erro) { throw Error("A pasta escolhida não pode ser criada neste computador. Escolha outra", { cause: erro }); }
  // Só remove pastas vazias que não existiam.
  finally { for (const p of criadas) try { rmdirSync(p); } catch { /* não chegou a existir ou já tem conteúdo */ } }
}

// O sistema de arquivos recusa nomes de ramo que o Git aceita. Cria e remove a referência antes da troca.
function ensaiarRamo(cwd, ramo) {
  const ref = "refs/heads/" + ramo, base = git(cwd, ["rev-parse", "HEAD"]);
  try { git(cwd, ["update-ref", ref, base, "0".repeat(base.length)]); }
  catch (erro) { throw Error("O ramo novo não pode ser criado neste computador. Escolha outro nome", { cause: erro }); }
  git(cwd, ["update-ref", "-d", ref, base]);
}

function conferirDestino(cwd, { pasta, ramo }) {
  conferirPasta(cwd, pasta);
  if (typeof ramo !== "string" || ramo.includes("\ufffd") || ramo.startsWith("refs/") || tentar(cwd, ["check-ref-format", "--branch", ramo]) !== ramo)
    throw Error("Confira o nome do ramo novo");
  for (const r of ["refs/heads/", "refs/remotes/origin/"])
    if (tentar(cwd, ["rev-parse", "--verify", "-q", r + ramo]) !== undefined) throw Error("O ramo novo já existe. Escolha outro");
  conferirNome(cwd, ramo);
  ensaiarPasta(pasta);
  ensaiarRamo(cwd, ramo);
}

// Outro computador pode ter publicado o mesmo nome sem que este saiba.
// O Git também não guarda "a" e "a/b" ao mesmo tempo.
function conferirNome(cwd, ramo) {
  const nome = "refs/heads/" + ramo, publicados = tentar(cwd, ["ls-remote", "origin", "refs/heads/*"]);
  if (publicados === undefined) throw Error("Não foi possível consultar os ramos publicados. Confira a conexão");
  const remotos = publicados.split("\n").map(l => l.split("\t")[1]).filter(Boolean);
  if (remotos.includes(nome)) throw Error("O ramo novo já existe no remoto. Escolha outro");
  // No Windows e no Mac, nomes que só mudam em maiúsculas ocupam o mesmo lugar no disco.
  const locais = git(cwd, ["for-each-ref", "--format=%(refname)", "refs/heads/"]).split("\n").filter(n => n && n !== nome);
  const menor = nome.toLowerCase();
  if ([...remotos, ...locais].map(n => n.toLowerCase()).some(n => n === menor || n.startsWith(menor + "/") || menor.startsWith(n + "/")))
    throw Error("Já existe um ramo com o mesmo começo desse nome. Escolha outro");
}

const principal = cwd => lista(cwd, ["worktree", "list", "--porcelain", "-z"])[0].slice(9);
const mensagem = erro => erro.constructor === Error && !erro.code && erro.status === undefined ? erro.message : "Falha local do Git ou do sistema";

export const buscarTarefa = (assunto, cwd = process.cwd()) => publicar({ cwd, consulta: ["--buscar", assunto] });
const semTitular = t => t.saiu || ["livre", "concluida", "substituida"].includes(t.situacao);
const detalhe = (id, cwd) => publicar({ cwd, consulta: ["--tarefa", id] });

// A tarefa pode mudar de mãos de novo. Confere antes de criar a pasta e antes de dizer que está pronta.
async function tentarCopia(cwd, raiz, antes, copia, autor, aoCopiar) {
  const minha = async () => {
    const t = await detalhe(antes.id, cwd);
    if (!t || semTitular(t) || identidade(t.conversa) !== identidade(autor) || t.pasta !== copia.pasta) throw Error("A tarefa já está com outra conversa ou foi liberada. Não trabalhe nela");
  };
  let r;
  try {
    await minha();
    r = copiar(cwd, raiz, antes, copia);
    aoCopiar?.();
    await minha();
    return r;
  } catch (erro) {
    return { situacao: "pendente", ...copia, aviso: (r?.aviso ? r.aviso + ". " : "") + mensagem(erro) + ". Confira a Central. Se a tarefa ainda for desta conversa, corrija e use --copiar" };
  }
}

export async function puxar({ cwd = process.cwd(), id, autor, plataforma, pedido, conferencia, copia, sinais, executor, de, aoLer, aoAssumir }) {
  const raiz = principal(cwd);
  if (!pedido || typeof pedido.prova !== "string") throw Error("A troca exige o pedido do operador feito nesta conversa");
  if (Object.keys(sinais ?? {}).some(k => !["efeito", "confirmacao", "revisao"].includes(k))) throw Error("Em sinais, envie só efeito, confirmacao e revisao");
  const marca = createHash("sha256").update(JSON.stringify([id, autor, pedido.prova])).digest("hex").slice(0, 8);
  const nova = { pasta: join(dirname(raiz), basename(raiz) + "-" + id + "-" + marca), ramo: plataforma + "/" + id + "-" + marca, ...copia };
  conferirDestino(cwd, nova);
  let primeira;
  for (let vez = 1; ; vez++) {
    const antes = await detalhe(id, cwd);
    if (!antes) throw Error("Tarefa não encontrada. Procure pelo assunto");
    if (["concluida", "substituida"].includes(antes.situacao)) throw Error("Esta tarefa já terminou ou foi substituída");
    if (!antes.conversa || semTitular(antes)) throw Error("Esta tarefa não está com outra conversa. Use abrir ou assumir");
    if (identidade(antes.conversa) === identidade(autor)) throw Error("Esta conversa já cuida da tarefa");
    // O operador autorizou tirar a tarefa de quem a busca mostrou.
    if (typeof de !== "string" || identidade(de) !== identidade(antes.conversa))
      throw Error("Informe em de com quem a busca mostrou a tarefa. Agora ela está com " + antes.conversa + ". Se mudou, confirme com o operador");
    if (!antes.versao) throw Error("A consulta não trouxe a versão da tarefa");
    primeira ??= antes;
    if (["pasta", "ramo"].some(k => antes[k] !== primeira[k])) throw Error("A tarefa mudou de pasta agora. Confira com o operador antes de assumir");
    await aoLer?.(vez);
    const base = { tipo: "colaboracao", autor, plataforma, chave: "troca-" + marca };
    const ops = [
      { ...base, evento: "pedir", imediato: true, destino: { autor, plataforma }, motivo: "Troca pedida pelo operador", origem: pedido.origem, pedido, prova: pedido.prova + "/troca" },
      { ...base, evento: "retomar", copia: nova, executor, prova: pedido.prova + "/assumir",
        sinais: { ultima: antes.ultima ?? null, agentes: antes.acoes.length, maquina: "local", ...sinais, conferencia } }];
    let r;
    try { r = await publicar({ cwd, id, ops, comum: { plano: antes.plano, versao: antes.versaoPlano, pausa: false }, esperado: antes.versao }); }
    catch (erro) {
      // Quem ainda trabalha pode ter gravado neste instante. Releia tudo, porque a espera pode ter mudado.
      if (vez < 4 && /própria tarefa mudou/.test(erro.message)) continue;
      throw erro;
    }
    await aoAssumir?.();
    return { id, sha: r.sha, vigente: r.vigente, anterior: { conversa: antes.conversa, plataforma: antes.plataforma, pasta: antes.pasta, ramo: antes.ramo },
      objetivo: antes.objetivo, etapa: antes.etapa, acoes: antes.acoes, ponto: antes.ponto, decisoes: antes.decisoes, proxima: antes.proxima,
      copia: await tentarCopia(cwd, raiz, antes, nova, autor) };
  }
}

// Refaz só a cópia, sem nova troca.
export async function recopiar(id, autor, cwd = process.cwd(), aoCopiar) {
  const t = await detalhe(id, cwd), c = t?.copia;
  if (!c || semTitular(t) || identidade(t.conversa) !== identidade(autor) || t.pasta !== c.pasta) throw Error("Só a conversa que assumiu a tarefa refaz a cópia dela");
  const nova = { pasta: c.pasta, ramo: c.ramo };
  return tentarCopia(cwd, principal(cwd), { ...t, pasta: c.dePasta, ramo: c.deRamo, pontoVigente: t.pontoDaOrigem, veioDe: t.origemVeioDe }, nova, autor, aoCopiar);
}

if (process.argv[1] && realpathSync.native(process.argv[1]) === realpathSync.native(fileURLToPath(import.meta.url))) {
  try {
    const [a, b, c, extra] = process.argv.slice(2);
    let r;
    if (a === "--buscar" && b?.trim() && c === undefined) r = await buscarTarefa(b);
    else if (a === "--tarefa" && b?.trim() && c === undefined) r = await detalhe(b, process.cwd());
    else if (a === "--copiar" && b && c && extra === undefined) r = await recopiar(b, c);
    else if (a && !a.startsWith("-") && b === undefined) {
      const { autor, plataforma, pedido, conferencia, copia, sinais, executor, de } = lerJson(readFileSync(0, "utf8"));
      r = await puxar({ id: a, autor, plataforma, pedido, conferencia, copia, sinais, executor, de });
    } else throw Error("Use --buscar ASSUNTO, --tarefa ID, --copiar ID CONVERSA, ou ID com o pedido em JSON na entrada");
    console.log(JSON.stringify(r, null, 2));
    if ((a === "--copiar" ? r : r?.copia)?.situacao === "pendente") {
      console.error("A tarefa mudou de conversa, mas a cópia não ficou pronta. Não trabalhe na pasta antiga.");
      process.exitCode = 2;
    }
  } catch (erro) {
    console.error(mensagem(erro));
    process.exitCode = 1;
  }
}
