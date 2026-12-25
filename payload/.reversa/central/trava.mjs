import { readFileSync, unlinkSync, writeFileSync } from "node:fs";

function vivo(pid) {
  if (!Number.isSafeInteger(pid) || pid < 1) return false;
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === "EPERM"; }
}

function tentar(arquivo) {
  try {
    writeFileSync(arquivo, String(process.pid), { flag: "wx", mode: 0o600 });
    return true;
  } catch (e) {
    if (!["EEXIST", "EPERM", "EBUSY"].includes(e.code)) throw e;
  }
  try {
    const dono = readFileSync(arquivo, "utf8");
    // Arquivo vazio pode ser uma trava sendo escrita agora.
    if (dono && !vivo(Number(dono))) unlinkSync(arquivo);
  } catch {}
  return false;
}

// Fila de cortesia entre processos do mesmo computador. A proteção dos dados
// continua no Git, que recusa um commit sem o pai exato.
export async function ocupar(arquivos, esperaMs) {
  const fim = Date.now() + esperaMs;
  for (;;) {
    for (const arquivo of arquivos) if (tentar(arquivo)) return () => {
      try { if (readFileSync(arquivo, "utf8") === String(process.pid)) unlinkSync(arquivo); } catch {}
    };
    if (Date.now() >= fim) return;
    await new Promise(ok => setTimeout(ok, 100 + Math.random() * 150));
  }
}
