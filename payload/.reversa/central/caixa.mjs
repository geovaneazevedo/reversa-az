import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { check, versao } from "./check.mjs";
import { candidato, conferirFormato, idPattern, lerJson } from "./rito.mjs";
import { plataforma, sessaoValida, validarArtefato } from "./colaboracao.mjs";

const ref = "refs/heads/codex/reversa-central";
const pasta = ".reversa/central";
const imprimir = dados => writeFileSync(1, JSON.stringify(dados, null, 2) + "\n");
function git(...args) {
  const input = Buffer.isBuffer(args.at(-1)) ? args.pop() : undefined;
  return execFileSync("git", args, { windowsHide: true, timeout: 30000, maxBuffer: 32 * 1024 * 1024,
    input, stdio: ["pipe", "pipe", "pipe"], env: { ...process.env, GIT_TERMINAL_PROMPT: "0",
      GIT_NO_REPLACE_OBJECTS: "1", GIT_NO_LAZY_FETCH: "1" } });
}

function remoto() {
  const [pai, nome] = git("ls-remote", "--exit-code", "--refs", "origin", ref).toString().trim().split("\t");
  if (!candidato(pai) || nome !== ref) throw Error("Confira a referência privada");
  return pai;
}

function artefato(commit, caminho, hash) {
  validarArtefato({ commit, caminho, hash });
  const info = git("--literal-pathspecs", "ls-tree", "-z", commit, "--", caminho).toString();
  const blob = /^100644 blob ([a-f0-9]{40})\t/.exec(info)?.[1];
  if (!blob || info !== "100644 blob " + blob + "\t" + caminho + "\0" || versao(git("cat-file", "blob", blob)) !== hash)
    throw Error("Artefato ausente, irregular ou diferente do hash");
  imprimir({ commit, caminho, hash, blob });
}

function avisos(pai, destino, filtro, sessao, anterior) {
  const saida = [];
  const entradas = git("ls-tree", "-z", pai + ":" + pasta).toString().split("\0");
  const registros = [];
  for (const entrada of entradas) {
    if (entrada.endsWith(".json.tmp") || entrada.endsWith("\tcentral.lock")) throw Error("Fila incompleta");
    if (!entrada.endsWith(".json")) continue;
    const [, blob, id] = /^100644 blob ([a-f0-9]{40})\t([\w-]+)\.json$/.exec(entrada) ?? [];
    if (!blob || !idPattern.test(id)) throw Error("Registro irregular");
    registros.push({ id, blob });
  }
  if (!registros.length) {
    const marcadores = ["AZ", "Pro"].map(edicao => "# Central Reversa " + edicao + "\n\nCoordenação exclusiva deste projeto.\n");
    const raiz = git("cat-file", "commit", pai).toString().split("\n\n")[0];
    if (anterior.pai || /^parent /m.test(raiz) ||
        git("ls-tree", "-r", "--name-only", pai).toString() !== pasta + "/README.md\n" ||
        !/^100644 blob [a-f0-9]{40}\tREADME\.md$/.test(entradas[0]) ||
        !marcadores.includes(git("cat-file", "blob", pai + ":" + pasta + "/README.md").toString()))
      throw Error("Nenhuma tarefa conferida");
    return [];
  }
  const hashes = registros.map(r => r.blob + "\n").join("");
  const lote = git("cat-file", "--batch", Buffer.from(hashes));
  let inicio = 0;
  for (const { id, blob } of registros) {
    const quebra = lote.indexOf(10, inicio);
    const cabecalho = lote.toString("ascii", inicio, quebra);
    const tamanho = Number(cabecalho.split(" ")[2]);
    if (!Number.isSafeInteger(tamanho) || tamanho < 1 || cabecalho !== blob + " blob " + tamanho ||
        lote[quebra + 1 + tamanho] !== 10) throw Error("Blob incompleto ou divergente");
    const t = lerJson(lote.subarray(quebra + 1, quebra + 1 + tamanho));
    inicio = quebra + tamanho + 2;
    if (t.id !== id) throw Error("Identificador divergente");
    conferirFormato(t);
    const v = check(t).colaboracao;
    for (const aviso of v?.avisos ?? []) {
      if (aviso.destinatario !== destino) continue;
      if (aviso.sessao && aviso.sessao !== sessao && (sessao || !aviso.legado)) continue;
      const pedido = ["pedir", "ajuda", "auditar", "sugerir"].includes(aviso.evento);
      if (filtro && pedido !== (filtro === "--pedidos")) continue;
      saida.push({ id, ...aviso });
    }
  }
  if (inicio !== lote.length) throw Error("Dados inesperados no lote");
  return saida;
}

function consultar(destino, opcoes) {
  const indice = opcoes.indexOf("--sessao");
  const sessao = indice < 0 ? undefined : opcoes.splice(indice, 2)[1];
  if (indice >= 0 && !sessaoValida(sessao))
    throw Error("Identifique a sessão");
  const mudancas = opcoes.includes("--mudancas");
  const filtros = opcoes.filter(o => o !== "--mudancas");
  const filtro = filtros[0];
  if (!plataforma(destino) || filtros.length > 1 ||
      (filtro && !["--pedidos", "--respostas"].includes(filtro)))
    throw Error("Use a plataforma, --sessao ID, --mudancas e/ou --pedidos ou --respostas");
  const arquivo = git("rev-parse", "--git-path", "central-v8-" + destino + (sessao ? "-" + versao(sessao) : "") + (filtro ?? "")).toString().trim();
  const temporario = arquivo + ".tmp";
  if (mudancas) writeFileSync(temporario, "", { flag: "wx", mode: 0o600 });
  let gravado = false;
  try {
    const anterior = mudancas && existsSync(arquivo) ? lerJson(readFileSync(arquivo)) : { vistos: [] };
    const pai = remoto();
    if (anterior.pai === pai) {
      imprimir({ pai, destino, inalterada: true, avisos: [] });
      return;
    }
    git("fetch", "--quiet", "--no-tags", "--no-write-fetch-head", "--no-recurse-submodules",
      "--no-auto-maintenance", "--refmap=", "origin", ref);
    const caixa = avisos(pai, destino, filtro, sessao, anterior);
    if (remoto() !== pai) throw Error("Referência mudou durante a consulta");
    const vistos = new Set(anterior.vistos);
    const novidades = caixa.filter(aviso => {
      const chave = versao(JSON.stringify(aviso));
      if (vistos.has(chave)) return false;
      vistos.add(chave);
      return true;
    });
    imprimir({ pai, destino, avisos: novidades });
    if (mudancas) {
      writeFileSync(temporario, JSON.stringify({ pai, vistos: [...vistos] }), { flush: true });
      renameSync(temporario, arquivo);
      gravado = true;
    }
  } finally {
    if (mudancas && !gravado) unlinkSync(temporario);
  }
}

try {
  const [modo, ...args] = process.argv.slice(2);
  if (modo === "--artefato") artefato(...args);
  else consultar(modo, args);
} catch (erro) {
  console.error(erro.constructor === Error && !erro.code && !erro.cmd && erro.status === undefined ? erro.message :
    "Falha na leitura da Central. Confira acesso Git, referência, dados e cursor local antes de repetir.");
  process.exitCode = 1;
}
