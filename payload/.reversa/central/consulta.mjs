// Consulta local, sem checkout. Só os módulos instalados executam código.
import { execFileSync } from "node:child_process";
import { readFileSync, realpathSync } from "node:fs";
import { relative } from "node:path";
import { check, consultarFila, leituraIndividual, tempos } from "./check.mjs";
import { candidato, conferirTentativas, idPattern, lerJson, validarRegistros } from "./rito.mjs";

const ambiente = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^GIT_/i.test(k)));
function git(args, input) {
  return execFileSync("git", ["--git-dir=.git", "--no-replace-objects", "--no-optional-locks", ...args],
    { input, env: { ...ambiente, GIT_NO_LAZY_FETCH: "1", GIT_ALLOW_PROTOCOL: "", GIT_TERMINAL_PROMPT: "0" },
      windowsHide: true, stdio: ["pipe", "pipe", "pipe"], maxBuffer: 128 * 1024 * 1024 });
}

function conferirPai(pai) {
  if (!candidato(pai) || git(["rev-parse", "--verify", "refs/remotes/origin/codex/reversa-central"]).toString().trim() !== pai)
    throw Error("posição");
}

function lerPosicao(pai, ciclo) {
  conferirPai(pai);
  const arvore = git(["ls-tree", "-z", pai + ":.reversa/central"]);
  const registros = [], arquivos = Object.create(null), vistos = new Set();
  for (const linha of new TextDecoder("utf-8", { fatal: true }).decode(arvore).split("\0")) {
    if (!linha) continue;
    const m = /^100644 blob ([0-9a-f]{40})\t([a-zA-Z0-9_-]+)\.json$/.exec(linha);
    if (!m) {
      // Algumas filas antigas guardam os validadores. Nunca ler esses blobs como código.
      if (/^100644 blob [0-9a-f]{40}\t(?:README\.md|check(?:\.test)?\.mjs)$/.test(linha)) continue;
      throw Error();
    }
    const [, sha, id] = m;
    if (vistos.has(id.toLowerCase())) throw Error();
    vistos.add(id.toLowerCase());
    registros.push(id + ".json");
    arquivos[id] = sha;
  }
  if (!registros.length) throw Error();
  const tentativas = [];
  if (ciclo) {
    const arvoreMonitor = git(["ls-tree", "-r", "-z", "--full-tree", pai, ".reversa/monitor/"]);
    for (const linha of arvoreMonitor.toString().split("\0")) {
      if (!linha) continue;
      const m = /^100644 blob ([0-9a-f]{40})\t\.reversa\/monitor\/([0-9a-f]{64}(?:\.fim)?\.json)$/.exec(linha);
      if (!m) throw Error();
      tentativas.push([m[2],m[1]]);
    }
  }
  const entrada = [...registros.map(nome=>arquivos[nome.slice(0,-5)]), ...tentativas.map(([,sha])=>sha)].join("\n") + "\n";
  const bytes = git(["cat-file", "--batch"], entrada);
  let inicio = 0;
  function ler(sha) {
    const fim = bytes.indexOf(10, inicio);
    if (fim < 0) throw Error();
    const header = /^([0-9a-f]{40}) blob (\d+)$/.exec(bytes.toString("ascii", inicio, fim));
    if (!header || header[1] !== sha) throw Error();
    const proximo = fim + 1 + Number(header[2]);
    if (bytes[proximo] !== 10) throw Error();
    inicio = proximo + 1;
    return bytes.subarray(fim + 1, proximo);
  }
  const fila = validarRegistros(registros, arquivos, check, nome => ler(arquivos[nome.slice(0, -5)]));
  if (ciclo) fila.revisoes = conferirTentativas(tentativas.map(([nome,sha])=>[nome,lerJson(ler(sha))])).revisoes;
  if (inicio !== bytes.length) throw Error();
  return fila;
}

try {
  if (relative(realpathSync(new URL("../../", import.meta.url)), realpathSync(".")) !== "") throw Error();
  const args = process.argv.slice(2), medir = args[0] === "--tempos";
  const id = args[medir ? 1 : 0];
  const op = lerJson(readFileSync(0, "utf8"));
  if (args.length !== (medir ? 2 : 1) || op.fila !== undefined) throw Error();
  const ciclo = !medir && ["--ciclo", "--parar"].includes(id);
  const fila = lerPosicao(op.pai,ciclo);
  let resultado;
  if (ciclo) {
    resultado = consultarFila(op, true, fila);
    if (id === "--parar" && !resultado.ciclo.podeParar) process.exitCode = 3;
    else if (!resultado.recomendacao) process.exitCode = 2;
  } else {
    if (!idPattern.test(id) || !fila.itens.has(id)) throw Error();
    const { tarefa, atual, versao } = fila.itens.get(id);
    resultado = medir ? tempos(tarefa) : leituraIndividual(tarefa, atual, versao);
    if (!medir && (atual.aguardar || atual.espera)) process.exitCode = 2;
  }
  conferirPai(op.pai);
  console.log(JSON.stringify(resultado, null, 2));
} catch {
  console.error("Confira a posição Git local, a fila inteira e o contexto da consulta. Não repita ações.");
  process.exitCode = 1;
}
