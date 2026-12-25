import { randomUUID } from "node:crypto";
import { mkdirSync, readdirSync, renameSync, rmdirSync, rmSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { uptime } from "node:os";
import { join } from "node:path";

// Um PID anterior à última inicialização do computador pertence a outro processo.
function vivo(arquivo, pid) {
  if (statSync(arquivo).mtimeMs < Date.now() - uptime() * 1000 - 60000) return false;
  if (!Number.isSafeInteger(pid) || pid < 1) return true;
  try { process.kill(pid, 0); return true; } catch (e) { return e.code !== "ESRCH"; }
}

// A trava é uma pasta com um arquivo de nome único por dono, criada pronta por um rename.
// Retirar o arquivo de um processo encerrado nunca atinge outro dono, e rmdir só apaga pasta vazia.
function tentar(trava) {
  const dono = process.pid + "-" + randomUUID(), pronta = trava + "." + dono;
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
    for (const nome of readdirSync(trava)) {
      const dono = join(trava, nome);
      if (!vivo(dono, Number(nome.split("-")[0]))) unlinkSync(dono);
    }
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
