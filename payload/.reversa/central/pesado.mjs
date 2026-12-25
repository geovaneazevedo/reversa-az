import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import os from "node:os";
import { delimiter, extname, join } from "node:path";
import { ocupar } from "./trava.mjs";

function falhar(texto) { console.error(texto); process.exit(1); }

// Uma vaga a cada oito núcleos. Prioridade abaixo do normal preserva a Central e o monitor.
const args = process.argv.slice(2);
const corte = args.indexOf("--");
const opcoes = args.slice(0, corte), comando = args.slice(corte + 1);
const vagas = opcoes.length ? Number(opcoes[1]) : Math.max(1, Math.floor(os.cpus().length / 8));
if (corte < 0 || !comando.length || ![0, 2].includes(opcoes.length) || (opcoes.length && opcoes[0] !== "--vagas") ||
    !Number.isSafeInteger(vagas) || vagas < 1 || vagas > 16) {
  falhar("Uso: node pesado.mjs [--vagas N] -- comando argumentos");
}
// No Windows, npm e npx são scripts .cmd e o interpretador reescreve % e outros sinais.
let shell = false;
if (process.platform === "win32") {
  const bases = /[\\/]/.test(comando[0]) ? [comando[0]] : ["", ...(process.env.PATH ?? "").split(delimiter)].map(p => join(p, comando[0]));
  const achado = bases.flatMap(b => extname(b) && existsSync(b) ? [b] : [".exe", ".cmd", ".bat"].map(e => b + e)).find(existsSync);
  if (!achado) falhar("Comando não encontrado: " + comando[0]);
  comando[0] = achado;
  shell = /\.(cmd|bat)$/i.test(achado);
  if (shell && comando.some(a => /["%!^&|<>\r\n]/.test(a)))
    falhar("O Windows alteraria um argumento deste script. Chame o programa diretamente, por exemplo com node.");
}
const pasta = process.env.AZ_PESADO ?? join(os.tmpdir(), "reversa-az-pesado");
mkdirSync(pasta, { recursive: true });
const liberar = await ocupar(Array.from({ length: vagas }, (_, i) => join(pasta, i + ".lock")), 3600000);
if (!liberar) falhar("Nenhuma vaga para comando pesado em uma hora. Confira os testes em curso.");
process.once("exit", liberar);
try { os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL); } catch {}
const aspas = s => /[\s(),;=]|^$/.test(s) ? '"' + s.replace(/\\+$/, "$&$&") + '"' : s;
const filho = shell ? spawn(comando.map(aspas).join(" "), { shell, stdio: "inherit" })
  : spawn(comando[0], comando.slice(1), { stdio: "inherit" });
for (const sinal of ["SIGINT", "SIGTERM"]) process.on(sinal, () => {
  // O interpretador de um .cmd não repassa o encerramento ao programa.
  if (shell) spawnSync("taskkill", ["/T", "/F", "/PID", String(filho.pid)], { stdio: "ignore", windowsHide: true });
  else filho.kill(sinal);
});
filho.once("error", () => { console.error("O comando pesado não iniciou."); process.exit(1); });
filho.once("close", (codigo, sinal) => process.exit(codigo ?? 128 + (os.constants.signals[sinal] ?? 1)));
