import { execFile, execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { lerJson } from "./rito.mjs";
import { ocupar } from "./trava.mjs";

const REF = "refs/heads/codex/reversa-central", BASE = ".reversa/central/", MONITOR = ".reversa/monitor/";
const LOCAL = "refs/reversa-az/central", MODULOS = fileURLToPath(new URL(".", import.meta.url));
const blob = b => createHash("sha1").update("blob " + b.length + "\0").update(b).digest("hex");
const versao = b => createHash("sha256").update(b).digest("hex");

function executar(cmd, args, { input, ...opcoes }) {
  return new Promise((ok, falha) => {
    const p = execFile(cmd, args, { windowsHide: true, encoding: "buffer", timeout: 120000, maxBuffer: 64 * 1024 * 1024, ...opcoes },
      (erro, saida, erros) => erro ? falha(Object.assign(erro, { saida, erros })) : ok({ saida, erros }));
    p.stdin.on("error", () => {});
    p.stdin.end(input);
  });
}

// Um lote continua sendo uma etapa conferida. O executor só começa depois da reserva publicada.
function conferirLote(id, ops, comum) {
  if (!/^[a-z0-9_-]+$/i.test(id ?? "") || !Array.isArray(ops) || !ops.length || ops.length > 12 ||
      !comum || Object.keys(comum).some(k => !["plano", "versao", "pausa", "capacidade"].includes(k)) || comum.pausa !== false || typeof comum.plano !== "string" || typeof comum.versao !== "string")
    throw Error("Informe a tarefa e as operações. O contexto comum leva só plano, versao, pausa false e capacidade");
  const reservadas = new Set();
  for (const op of ops) {
    if (reservadas.has(op.acao) && ["relato", "retorno", "entrega-direta"].includes(op.tipo))
      throw Error("A entrega exige a reserva publicada antes do início");
    if (op.tipo === "reserva") {
      if (reservadas.size) throw Error("Publique uma reserva por lote");
      reservadas.add(op.acao);
    }
  }
}

export async function publicar({ cwd = process.cwd(), id, ops, comum, esperado: lida, esperaMs = 180000, antesDeEnviar, depoisDeEnviar }) {
  conferirLote(id, ops, comum);
  const env = { ...process.env, GIT_TERMINAL_PROMPT: "0", GIT_NO_REPLACE_OBJECTS: "1", LC_ALL: "C" };
  for (const k of ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_COMMON_DIR"]) delete env[k];
  const git = async (args, o = {}) => (await executar("git", ["-c", "core.hooksPath=" + (process.platform === "win32" ? "NUL" : "/dev/null"), ...args],
    { cwd, ...o, env: { ...env, ...o.env } })).saida;
  const str = async (args, o) => (await git(args, o)).toString().trim();
  const comumGit = await str(["rev-parse", "--path-format=absolute", "--git-common-dir"]);
  const url = await str(["remote", "get-url", "--all", "origin"]);
  if (!url || url.includes("\n") || url !== await str(["remote", "get-url", "--push", "--all", "origin"]))
    throw Error("Leitura e envio do origin precisam do mesmo endereço, sem repetições");
  const trava = join(comumGit, "az-gravar.lock");
  const liberar = await ocupar([trava], esperaMs);
  if (!liberar) throw Error("Outra gravação ocupa este repositório. Nada foi enviado. Confira " + trava);
  try {
    // O Git baixa só os objetos novos.
    async function buscar() {
      const anterior = await str(["for-each-ref", "--format=%(objectname)", LOCAL]);
      await git(["fetch", "-q", "--no-tags", "--no-write-fetch-head", "--no-recurse-submodules", "--no-auto-maintenance", "origin", "+" + REF + ":" + LOCAL]);
      const pai = await str(["rev-parse", LOCAL]);
      if (anterior && anterior !== pai) {
        try { await git(["merge-base", "--is-ancestor", anterior, pai]); } catch {
          await git(["update-ref", LOCAL, anterior]);
          throw Error("O histórico da Central foi reescrito. Concilie antes de gravar");
        }
      }
      return pai;
    }
    // Fila vazia só vale com o marcador do primeiro acesso, num único commit raiz.
    async function conferirInicio(pai) {
      const conteudo = await str(["show", pai + ":" + BASE + "README.md"]).catch(() => "");
      if (!/^# Central Reversa (AZ|Pro)\n\nCoordenação exclusiva deste projeto\.$/.test(conteudo) ||
          await str(["ls-tree", "-r", "--name-only", pai]) !== BASE + "README.md" || await str(["rev-list", "--count", pai]) !== "1")
        throw Error("Fila vazia sem o marcador inicial da Central. Concilie antes de gravar");
    }
    // Tentativas da CLI de revisão ainda sem desfecho, com o horário de início.
    async function revisoesAbertas(pai) {
      const nomes = (await str(["ls-tree", "--name-only", pai, MONITOR])).split("\n").map(n => n.slice(MONITOR.length));
      const abertas = {};
      for (const nome of nomes) {
        const codigo = /^([0-9a-f]{64})\.json$/.exec(nome)?.[1];
        if (codigo && !nomes.includes(codigo + ".fim.json")) abertas[codigo] = lerJson(await git(["show", pai + ":" + MONITOR + nome])).inicio;
      }
      return abertas;
    }
    const caminho = BASE + id + ".json";
    let original;
    for (let tentativas = 1; tentativas <= 8; tentativas++) {
      const pai = await buscar();
      const pasta = mkdtempSync(join(tmpdir(), "az-publicar-"));
      try {
        const linhas = [], vistos = new Set();
        // Código só da distribuição instalada. Da fila, apenas registros JSON regulares.
        for (const nome of readdirSync(MODULOS)) if (/^[\w-]+\.mjs$/.test(nome)) copyFileSync(join(MODULOS, nome), join(pasta, nome));
        for (const linha of (await git(["ls-tree", "-z", pai, BASE])).toString().split("\0")) {
          const [, tipo, sha, nome] = linha.match(/^(\d+ \w+) ([0-9a-f]{40})\t\.reversa\/central\/(.+)$/s) ?? [];
          if (!/\.(json|tmp|lock)$/i.test(nome ?? "")) continue;
          if (tipo !== "100644 blob" || !/^[\w-]+\.json$/.test(nome) || vistos.has(nome.toLowerCase()))
            throw Error("Registro irregular na Central. Concilie antes de gravar");
          vistos.add(nome.toLowerCase());
          linhas.push([sha, nome]);
        }
        if (!linhas.length) await conferirInicio(pai);
        const revisoes = ops.some(o => o.evento === "retomar") ? await revisoesAbertas(pai) : undefined;
        const dados = await git(["cat-file", "--batch"], { input: linhas.map(l => l[0] + "\n").join("") });
        const arquivos = {};
        let i = 0;
        for (const [sha, nome] of linhas) {
          const fim = dados.indexOf(10, i), n = Number(dados.toString("ascii", i, fim).split(" ")[2]);
          writeFileSync(join(pasta, nome), dados.subarray(fim + 1, fim + 1 + n));
          arquivos[nome.slice(0, -5)] = sha;
          i = fim + 2 + n;
        }
        if (!arquivos[id] && vistos.has(id.toLowerCase() + ".json")) throw Error("Identificador irregular: difere de outro só por maiúsculas");
        if (tentativas === 1) original = arquivos[id];
        else if (arquivos[id] !== original) throw Error("A própria tarefa mudou. Releia e confira antes de gravar");
        const registro = join(pasta, id + ".json");
        const atual = () => arquivos[id] ? versao(readFileSync(registro)) : "nova";
        if (lida !== undefined && atual() !== lida) throw Error("A própria tarefa mudou. Releia e confira antes de gravar");
        let estado;
        for (const op of ops) {
          const esperado = atual();
          try {
            const r = await executar(process.execPath, [join(pasta, "transition.mjs"), id, esperado],
              { cwd: pasta, input: JSON.stringify({ ...op, ...comum, fila: { pai, arquivos, revisoes, conferir: op === ops[0] } }) });
            estado = r.saida;
          } catch (erro) {
            if (erro.code !== 2) throw Error("Operação " + (op.evento ?? op.tipo) + " recusada: " + String(erro.erros ?? "").trim());
            estado = erro.saida;
          }
          arquivos[id] = blob(readFileSync(registro));
        }
        if (arquivos[id] === original) return { sha: pai, tentativas, repetido: true, vigente: true };
        const indice = { GIT_INDEX_FILE: join(pasta, "indice"), GIT_AUTHOR_NAME: "Reversa AZ", GIT_COMMITTER_NAME: "Reversa AZ",
          GIT_AUTHOR_EMAIL: "central@example.invalid", GIT_COMMITTER_EMAIL: "central@example.invalid" };
        const novo = await str(["hash-object", "-w", "--no-filters", registro]);
        await git(["read-tree", pai], { env: indice });
        await git(["update-index", "--add", "--cacheinfo", "100644," + novo + "," + caminho], { env: indice });
        const arvore = await str(["write-tree"], { env: indice });
        const filho = await str(["commit-tree", arvore, "-p", pai, "-m", id + ": " + ops.map(o => [o.evento ?? o.tipo, o.etapa].filter(Boolean).join(" ")).join(", ")], { env: indice });
        // O Git informa ao gancho a posição remota usada neste envio. Ela precisa ser exatamente a do pai conferido.
        const ganchos = join(pasta, "ganchos");
        mkdirSync(ganchos);
        writeFileSync(join(ganchos, "pre-push"), '#!/bin/sh\nread -r a b c d\n[ "$d" = "' + pai + '" ] || { echo "az-ponta-mudou" >&2; exit 1; }\n', { mode: 0o755 });
        await antesDeEnviar?.();
        let recusa;
        try {
          await git(["-c", "core.hooksPath=" + ganchos, "-c", "push.followTags=false", "push", "--porcelain", "--recurse-submodules=no", "origin", filho + ":" + REF]);
        } catch (erro) { recusa = String(erro.saida ?? "") + String(erro.erros ?? ""); }
        await depoisDeEnviar?.();
        // A releitura decide, inclusive quando a conexão cai depois do envio.
        const ponta = await buscar();
        const entrou = await git(["merge-base", "--is-ancestor", filho, ponta]).then(() => true, () => false);
        if (entrou) return { sha: filho, tentativas,
          vigente: await str(["rev-parse", ponta + ":" + caminho]) === novo, versao: versao(readFileSync(registro)), estado: JSON.parse(estado) };
        if (!recusa || !/az-ponta-mudou|fetch first|non-fast-forward|cannot lock ref|failed to update ref/.test(recusa))
          throw Error("Gravação não confirmada. Confira o acesso e o registro remoto antes de repetir");
      } finally { rmSync(pasta, { recursive: true, force: true, maxRetries: 3 }); }
    }
    throw Error("Central muito disputada. Confira o registro e tente novamente");
  } finally { liberar?.(); }
}

if (process.argv[1] && realpathSync.native(process.argv[1]) === realpathSync.native(fileURLToPath(import.meta.url))) {
  try {
    if (process.argv.length !== 3) throw Error("Uso: node publicar.mjs ID, com ops e comum em JSON na entrada");
    const { ops, comum, esperado } = lerJson(readFileSync(0, "utf8"));
    const { estado, ...r } = await publicar({ id: process.argv[2], ops, comum, esperado });
    console.log(JSON.stringify({ ...r, seguinte: estado?.seguinte, pendentes: estado?.pendentes, cartao: estado?.cartao,
      estado: estado?.estado, avisar: estado?.avisar, conferir: estado?.conferir, solicitacao: estado?.solicitacao }, null, 2));
    if (estado?.avisar !== undefined) {
      console.error("Impedimento de acesso registrado. Nenhuma reserva foi criada. Não inicie o executor.");
      process.exitCode = 2;
    }
    if (!r.vigente) {
      console.error("Gravado, mas a tarefa já mudou depois. Releia antes de agir e não repita o envio.");
      process.exitCode = 3;
    }
  } catch (erro) {
    console.error(erro.constructor === Error && !erro.code ? erro.message : "Falha local. Confira o registro remoto antes de repetir.");
    process.exitCode = 1;
  }
}
