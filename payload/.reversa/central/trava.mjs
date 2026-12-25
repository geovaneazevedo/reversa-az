import { randomUUID } from "node:crypto";
import { mkdirSync, readdirSync, renameSync, rmdirSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const inicio = process.hrtime.bigint() - BigInt(Math.round(process.uptime() * 1e9));

// O relógio monotônico recomeça quando o computador reinicia e não muda com o ajuste da hora.
// Um dono com marca adiante da atual é de antes da reinicialização, mesmo que o PID já tenha outro uso.
function vivo(nome) {
  const [, pid, marca] = nome.match(/^(\d+)-(?:(\d+)-)?[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/) ?? [];
  if (!pid) return true;
  if (marca && BigInt(marca) > process.hrtime.bigint()) return false;
  // O sistema pode ter dado a este processo o PID de um dono encerrado. A marca é anterior ao início dele.
  if (marca && Number(pid) === process.pid && BigInt(marca) < inicio) return false;
  return processoVivo(Number(pid));
}

function processoVivo(pid) {
  if (!Number.isSafeInteger(pid) || pid < 1) return true;
  try { process.kill(pid, 0); return true; } catch (e) { return e.code !== "ESRCH"; }
}

// A trava é uma pasta com um arquivo de nome único por dono, criada pronta por um rename.
// Retirar o arquivo de um processo encerrado nunca atinge outro dono, e rmdir só apaga pasta vazia.
function tentar(trava) {
  const dono = process.pid + "-" + process.hrtime.bigint() + "-" + randomUUID(), pronta = trava + "." + dono;
  mkdirSync(pronta, { mode: 0o700 });
  try {
    writeFileSync(join(pronta, dono), "");
    renameSync(pronta, trava);
    return () => { try { unlinkSync(join(trava, dono)); rmdirSync(trava); } catch {} };
  } catch (e) {
    rmSync(pronta, { recursive: true, force: true });
    if (!["EEXIST", "ENOTEMPTY", "EPERM", "EACCES", "EBUSY"].includes(e.code)) throw e;
  }
  try {
    for (const nome of readdirSync(trava)) if (!vivo(nome)) unlinkSync(join(trava, nome));
    rmdirSync(trava);
  } catch {}
}

// Devolve a função que libera a trava, ou undefined se a espera terminar.
export async function ocupar(travas, esperaMs) {
  const fim = Date.now() + esperaMs;
  for (;;) {
    for (const trava of travas) {
      const liberar = tentar(trava);
      if (liberar) return liberar;
    }
    if (Date.now() >= fim) return;
    await new Promise(ok => setTimeout(ok, 100 + Math.random() * 150));
  }
}
