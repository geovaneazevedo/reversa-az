import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, lstatSync, mkdtempSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { publicar } from "./publicar.mjs";
import { identidade, lerJson } from "./rito.mjs";

const LIMITE = 2000, BYTES = 500 * 1024 * 1024;

function git(cwd, args, { env, ...o } = {}) {
  const limpo = { ...process.env, GIT_TERMINAL_PROMPT: "0", LC_ALL: "C" };
  for (const k of ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_COMMON_DIR"]) delete limpo[k];
  return execFileSync("git", ["-c", "core.hooksPath=" + (process.platform === "win32" ? "NUL" : "/dev/null"), ...args],
    { cwd, encoding: "utf8", windowsHide: true, stdio: "pipe", timeout: 600000, maxBuffer: 64 * 1024 * 1024, ...o, env: { ...limpo, ...env } }).trim();
}
const tentar = (...a) => { try { return git(...a); } catch { return undefined; } };
const comum = cwd => tentar(cwd, ["rev-parse", "--path-format=absolute", "--git-common-dir"]);
const nomeDoRamo = s => s.replace(/^refs\/heads\//, "");

// Fotografa a pasta antiga com um índice temporário. O índice e os arquivos dela não mudam.
function fotografar(antiga) {
  const tmp = mkdtempSync(join(tmpdir(), "az-copia-"));
  try {
    const env = { GIT_INDEX_FILE: join(tmp, "indice") };
    const indice = git(antiga, ["rev-parse", "--path-format=absolute", "--git-path", "index"]);
    if (existsSync(indice)) copyFileSync(indice, env.GIT_INDEX_FILE);
    const raiz = git(antiga, ["rev-parse", "--show-toplevel"]);
    // Uma barra no fim indica outro repositório dentro da pasta. Ele não faz parte deste trabalho.
    const novos = git(raiz, ["ls-files", "--others", "--exclude-standard", "-z"]).split("\0").filter(n => n && !n.endsWith("/"));
    let bytes = 0;
    for (const n of novos.slice(0, LIMITE + 1)) bytes += lstatSync(join(raiz, n), { throwIfNoEntry: false })?.size ?? 0;
    const excesso = novos.length > LIMITE || bytes > BYTES;
    git(raiz, ["add", "-u", "."], { env });
    if (novos.length && !excesso)
      git(raiz, ["--literal-pathspecs", "add", "--pathspec-from-file=-", "--pathspec-file-nul"], { env, input: novos.join("\0") });
    const arvore = git(raiz, ["write-tree"], { env });
    const mudancas = git(raiz, ["diff-tree", "-r", "--no-renames", "--name-only", "-z", "HEAD", arvore]).split("\0").filter(Boolean).length;
    return { arvore, mudancas, aviso: excesso ? novos.length + " arquivos novos não salvos ficaram na pasta antiga. Traga só os da tarefa" : undefined };
  } finally { rmSync(tmp, { recursive: true, force: true, maxRetries: 3 }); }
}

// O trabalho salvo vem do ramo. O não salvo só vem da pasta que está nesse ramo, neste computador.
function origemDaCopia(cwd, raiz, t) {
  const casa = comum(cwd), lugares = [[t.pasta, t.ramo], [t.ponto?.pasta, t.ponto?.ramo]].filter(([p, r]) => p && r);
  for (const [p, r] of lugares) {
    const pasta = resolve(raiz, p);
    if (existsSync(pasta) && comum(pasta) === casa && tentar(pasta, ["branch", "--show-current"]) === nomeDoRamo(r))
      return { pasta, base: git(pasta, ["rev-parse", "HEAD"]) };
  }
  const aviso = "A pasta antiga não está neste computador ou não está no ramo da tarefa. O que não foi salvo nela não veio";
  for (const [, r] of lugares) {
    const local = tentar(cwd, ["rev-parse", "--verify", "-q", "refs/heads/" + nomeDoRamo(r) + "^{commit}"]);
    if (local) return { base: local, aviso };
    const ref = "refs/reversa-az/copia/" + t.id;
    if (tentar(cwd, ["fetch", "-q", "--no-tags", "--no-write-fetch-head", "origin", "+refs/heads/" + nomeDoRamo(r) + ":" + ref]) !== undefined)
      return { base: git(cwd, ["rev-parse", ref + "^{commit}"]), aviso };
  }
  const sha = t.sha && tentar(cwd, ["rev-parse", "--verify", "-q", t.sha + "^{commit}"]);
  if (sha) return { base: sha, aviso };
  throw Error("Nem a pasta nem o ramo da tarefa foram encontrados. Localize o trabalho salvo antes de copiar");
}

function copiar(cwd, raiz, antes, { pasta, ramo }) {
  const o = origemDaCopia(cwd, raiz, antes), foto = o.pasta && fotografar(o.pasta);
  git(cwd, ["worktree", "add", "-q", "--no-track", "-b", ramo, pasta, o.base]);
  if (foto?.mudancas) git(pasta, ["restore", "--source=" + foto.arvore, "--worktree", "--", "."]);
  return { situacao: "pronta", pasta, ramo, base: o.base, origem: o.pasta, naoSalvos: foto ? foto.mudancas : null, aviso: o.aviso ?? foto?.aviso };
}

function conferirDestino(cwd, { pasta, ramo }) {
  if (typeof pasta !== "string" || !isAbsolute(pasta) || existsSync(pasta)) throw Error("Escolha uma pasta nova, com o caminho completo");
  if (typeof ramo !== "string" || ramo.startsWith("refs/") || tentar(cwd, ["check-ref-format", "--branch", ramo]) !== ramo)
    throw Error("Confira o nome do ramo novo");
  for (const r of ["refs/heads/", "refs/remotes/origin/"])
    if (tentar(cwd, ["rev-parse", "--verify", "-q", r + ramo]) !== undefined) throw Error("O ramo novo já existe. Escolha outro");
}

const principal = cwd => /^worktree (.+)$/m.exec(git(cwd, ["worktree", "list", "--porcelain"]))[1];
const mensagem = erro => erro.constructor === Error && !erro.code && erro.status === undefined ? erro.message : "Falha local do Git ou do sistema";

export const buscarTarefa = (assunto, cwd = process.cwd()) => publicar({ cwd, consulta: ["--buscar", assunto] });
const detalhe = (id, cwd) => publicar({ cwd, consulta: ["--tarefa", id] });

function tentarCopia(cwd, raiz, antes, copia) {
  try { return copiar(cwd, raiz, antes, copia); } catch (erro) {
    return { situacao: "pendente", ...copia, aviso: mensagem(erro) + ". A tarefa já é desta conversa. Corrija e use --copiar" };
  }
}

export async function puxar({ cwd = process.cwd(), id, autor, plataforma, pedido, conferencia, copia, sinais, executor }) {
  const raiz = principal(cwd);
  if (!pedido || typeof pedido.prova !== "string") throw Error("A troca exige o pedido do operador feito nesta conversa");
  const marca = createHash("sha256").update(JSON.stringify([id, autor, pedido.prova])).digest("hex").slice(0, 8);
  const nova = { pasta: join(dirname(raiz), basename(raiz) + "-" + id + "-" + marca), ramo: plataforma + "/" + id + "-" + marca, ...copia };
  conferirDestino(cwd, nova);
  for (let vez = 1; ; vez++) {
    const antes = await detalhe(id, cwd);
    if (!antes) throw Error("Tarefa não encontrada. Procure pelo assunto");
    if (["concluida", "substituida"].includes(antes.situacao)) throw Error("Esta tarefa já terminou ou foi substituída");
    if (!antes.conversa || antes.situacao === "livre") throw Error("Esta tarefa não está com outra conversa. Use abrir ou assumir");
    if (identidade(antes.conversa) === identidade(autor)) throw Error("Esta conversa já cuida da tarefa");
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
    return { id, sha: r.sha, vigente: r.vigente, anterior: { conversa: antes.conversa, plataforma: antes.plataforma, pasta: antes.pasta, ramo: antes.ramo },
      objetivo: antes.objetivo, etapa: antes.etapa, acoes: antes.acoes, ponto: antes.ponto, decisoes: antes.decisoes, proxima: antes.proxima,
      copia: tentarCopia(cwd, raiz, antes, nova) };
  }
}

// Refaz só a cópia, sem nova troca.
export async function recopiar(id, autor, cwd = process.cwd()) {
  const t = await detalhe(id, cwd), c = t?.copia;
  if (!c || identidade(t.conversa) !== identidade(autor) || t.pasta !== c.pasta) throw Error("Só a conversa que assumiu a tarefa refaz a cópia dela");
  const nova = { pasta: c.pasta, ramo: c.ramo };
  conferirDestino(cwd, nova);
  return tentarCopia(cwd, principal(cwd), { ...t, pasta: c.dePasta, ramo: c.deRamo }, nova);
}

if (process.argv[1] && realpathSync.native(process.argv[1]) === realpathSync.native(fileURLToPath(import.meta.url))) {
  try {
    const [a, b, c, extra] = process.argv.slice(2);
    let r;
    if (a === "--buscar" && b?.trim() && c === undefined) r = await buscarTarefa(b);
    else if (a === "--copiar" && b && c && extra === undefined) r = await recopiar(b, c);
    else if (a && !a.startsWith("-") && b === undefined) {
      const { autor, plataforma, pedido, conferencia, copia, sinais, executor } = lerJson(readFileSync(0, "utf8"));
      r = await puxar({ id: a, autor, plataforma, pedido, conferencia, copia, sinais, executor });
    } else throw Error("Use --buscar ASSUNTO, --copiar ID CONVERSA, ou ID com o pedido em JSON na entrada");
    console.log(JSON.stringify(r, null, 2));
    if ((r.copia ?? r).situacao === "pendente") {
      console.error("A tarefa mudou de conversa, mas a cópia não ficou pronta. Não trabalhe na pasta antiga.");
      process.exitCode = 2;
    }
  } catch (erro) {
    console.error(mensagem(erro));
    process.exitCode = 1;
  }
}
