import { readdirSync, realpathSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";

// Lê somente nomes e datas. O conteúdo das conversas nunca é aberto.
export function atividade(sessao, { casa = homedir(), agora = Date.now() } = {}) {
  if (typeof sessao !== "string" || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(sessao))
    throw Error("Informe o identificador da sessão");
  const id = sessao.toLowerCase(), datas = [];
  let agentes = 0;
  for (const raiz of [join(casa, ".claude", "projects"), join(casa, ".codex", "sessions")]) {
    let nomes;
    try { nomes = readdirSync(raiz, { recursive: true }); } catch { continue; }
    for (const nome of nomes) {
      if (!nome.endsWith(".jsonl") || !nome.toLowerCase().includes(id)) continue;
      const data = statSync(join(raiz, nome), { throwIfNoEntry: false })?.mtimeMs;
      if (data === undefined) continue;
      datas.push(data);
      if (!basename(nome).toLowerCase().includes(id) && agora - data < 900000) agentes++;
    }
  }
  if (!datas.length) return { estado: "incerto", ultima: null, agentes: 0 };
  const ultima = Math.max(...datas);
  return { estado: agora - ultima < 900000 ? "ativa" : "parada", ultima: new Date(ultima).toISOString(), agentes };
}

if (process.argv[1] && realpathSync.native(process.argv[1]) === realpathSync.native(fileURLToPath(import.meta.url))) {
  try {
    if (process.argv.length !== 3) throw Error();
    console.log(JSON.stringify(atividade(process.argv[2])));
  } catch {
    console.error("Atividade indisponível. Confira a sessão e pergunte ao operador antes de assumir.");
    process.exitCode = 1;
  }
}
