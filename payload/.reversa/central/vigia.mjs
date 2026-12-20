import { execFileSync } from "node:child_process";
import { unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { versao } from "./check.mjs";
import { plataforma, sessaoValida } from "./colaboracao.mjs";

export function vigiar(cliente, sessao, consultar, cwd = process.cwd()) {
  if (!plataforma(cliente) || !sessaoValida(sessao))
    throw Error("Informe plataforma e sessão");
  const comum = execFileSync("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"],
    { cwd, windowsHide: true, encoding: "utf8", stdio: "pipe" }).trim();
  const trava = join(comum, "vigia-" + cliente + "-" + versao(sessao) + ".lock");
  writeFileSync(trava, String(process.pid), { flag: "wx", mode: 0o600 });
  let lendo = false;
  async function ler() {
    if (lendo) return;
    lendo = true;
    try {
      await consultar();
    } catch {
      console.error("Consulta indisponível. Confira a caixa e o acesso local.");
    } finally {
      lendo = false;
    }
  }
  const timer = setInterval(ler, 300000);
  ler();
  return () => {
    clearInterval(timer);
    unlinkSync(trava);
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [cliente, flag, sessao, extra] = process.argv.slice(2);
  try {
    if (flag !== "--sessao" || extra !== undefined) throw Error();
    const caixa = fileURLToPath(new URL("caixa.mjs", import.meta.url));
    const parar = vigiar(cliente, sessao, () => execFileSync(process.execPath,
      [caixa, cliente, flag, sessao, "--mudancas"], { windowsHide: true, stdio: ["ignore", "inherit", "ignore"] }));
    process.once("exit", parar);
    for (const sinal of ["SIGINT", "SIGTERM", "SIGHUP"]) process.once(sinal, () => process.exit());
  } catch {
    console.error("Vigia indisponível. Confira repositório, plataforma, --sessao ID e vigia já ativo.");
    process.exitCode = 1;
  }
}
