import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import os from "node:os";
import { join } from "node:path";
import { ocupar } from "./trava.mjs";

// Uma vaga a cada oito núcleos. Prioridade abaixo do normal preserva a Central e o monitor.
const args = process.argv.slice(2);
const corte = args.indexOf("--");
const opcoes = args.slice(0, corte), comando = args.slice(corte + 1);
const vagas = opcoes.length ? Number(opcoes[1]) : Math.max(1, Math.floor(os.cpus().length / 8));
if (corte < 0 || !comando.length || ![0, 2].includes(opcoes.length) || (opcoes.length && opcoes[0] !== "--vagas") ||
    !Number.isSafeInteger(vagas) || vagas < 1 || vagas > 16) {
  console.error("Uso: node pesado.mjs [--vagas N] -- comando argumentos");
  process.exit(1);
}
const pasta = process.env.AZ_PESADO ?? join(os.tmpdir(), "reversa-az-pesado");
mkdirSync(pasta, { recursive: true });
const liberar = await ocupar(Array.from({ length: vagas }, (_, i) => join(pasta, i + ".lock")), 3600000);
if (!liberar) {
  console.error("Nenhuma vaga para comando pesado em uma hora. Confira os testes em curso.");
  process.exit(1);
}
process.once("exit", liberar);
try { os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL); } catch {}
// No Windows, npm e npx são scripts e precisam do interpretador de comandos.
const shell = process.platform === "win32" && !/\.exe$/i.test(comando[0]);
const aspas = s => /[\s"&|<>^()]/.test(s) ? '"' + s.replaceAll('"', '\\"') + '"' : s;
const filho = shell ? spawn(comando.map(aspas).join(" "), { shell, stdio: "inherit" })
  : spawn(comando[0], comando.slice(1), { stdio: "inherit" });
for (const sinal of ["SIGINT", "SIGTERM"]) process.on(sinal, () => filho.kill(sinal));
filho.once("error", () => { console.error("O comando pesado não iniciou."); process.exit(1); });
filho.once("close", codigo => process.exit(codigo ?? 1));
