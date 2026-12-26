// Somente diagnóstico na raiz escolhida. Nunca recebe caminhos de registros da fila.
import { execFileSync } from "node:child_process";
import { lstatSync, readdirSync, realpathSync } from "node:fs";
import { join, relative } from "node:path";

function git(...args) {
  return execFileSync("git", ["--no-optional-locks", "-c", "core.fsmonitor=false", ...args],
    { encoding: "utf8", windowsHide: true, stdio: ["ignore", "pipe", "pipe"], maxBuffer: 16 * 1024 * 1024 });
}

function medir(nome, protegida) {
  const pastas = [nome];
  let bytesLogicos = 0, arquivos = 0, vinculos = 0, compartilhados = 0, incompleta = false;
  while (pastas.length) {
    const caminho = pastas.pop();
    try {
      const info = lstatSync(caminho);
      if (info.isSymbolicLink()) vinculos++;
      else if (info.isDirectory()) {
        for (const item of readdirSync(caminho)) {
          if (/^(?:\.git|\.env(?:\..*)?|PG_VERSION|postmaster\.pid|.*\.(?:sqlite3?|db|pem|key|pfx))$/i.test(item)) {
            protegida = incompleta = true;
            continue;
          }
          pastas.push(join(caminho, item));
        }
      } else if (info.isFile()) {
        arquivos++;
        bytesLogicos += info.size;
        if (info.nlink > 1) compartilhados++;
      } else incompleta = true;
    } catch {
      incompleta = true;
    }
  }
  return { nome, bytesLogicos, arquivos, vinculos, compartilhados, incompleta,
    protegida: protegida || incompleta || vinculos > 0 || compartilhados > 0 };
}

try {
  if (process.argv.length !== 2 || relative(realpathSync(git("rev-parse", "--show-toplevel").trim()), realpathSync(".")) !== "")
    throw Error();
  const alteracoes = git("status", "--porcelain=v1", "-z", "--untracked-files=normal", "--ignore-submodules=none").length > 0;
  const principal = relative(realpathSync(git("rev-parse", "--git-common-dir").trim()), realpathSync(git("rev-parse", "--git-dir").trim())) === "";
  const areas = [];
  for (const nome of [".next", "node_modules", "dist", "build", "coverage", "_reversa_forward"]) {
    if (!lstatSync(nome, { throwIfNoEntry: false })) continue;
    const protegida = principal || alteracoes || nome === "_reversa_forward" || nome === "node_modules" ||
      git("ls-files", "-z", "--", nome).length > 0 || !git("ls-files", "--others", "--ignored", "--exclude-standard", "--directory", "-z", "--", nome).split("\0").includes(nome + "/");
    areas.push(medir(nome, protegida));
  }
  console.log(JSON.stringify({ simulacao: true, principal, alteracoes, areas }, null, 2));
} catch {
  console.error("Execute espaco.mjs sem argumentos na raiz Git da cópia a conferir. Nenhuma limpeza autorizada.");
  process.exitCode = 1;
}
