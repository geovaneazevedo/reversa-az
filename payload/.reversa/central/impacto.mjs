// Rodar na raiz do projeto. A cópia privada da fila não precisa de Git nem deste módulo.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { posix } from "node:path";
import { lerJson } from "./rito.mjs";

const git = (...args) => execFileSync("git", ["--no-lazy-fetch", "--no-replace-objects", ...args], {
  windowsHide: true, timeout: 15000, maxBuffer: 32 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"],
});
const lista = (...args) => git(...args).toString().split("\0").filter(Boolean);
const sha = s => typeof s === "string" && /^[0-9a-f]{40}$/.test(s);
const codigo = s => /\.(?:swift|[cm]?[jt]sx?|sql|kt|py|go|rb|java|rs|php|cs)$/i.test(s);
const sensivel = /(?:password|secret|token|credential|bearer|api[-_]?key|gh[pousr]_|sk-[\w-]{12}|[\w.+-]+@[\w.-]+\.\w+)/i;
const caminho = s => typeof s === "string" && s.length <= 600 && !sensivel.test(s) &&
  s.split("/").every(p => /^[\p{L}\p{N}_.@()[\] -]+$/u.test(p) &&
    !/^\.git$|^\.env|[. ]$|\.(pem|key|p12)$/i.test(p));

function conferir(ok) {
  if (!ok) throw Error();
}

function arvore(commit) {
  const arquivos = new Map();
  for (const linha of lista("ls-tree", "-rz", commit)) {
    const m = /^100(?:644|755) blob ([0-9a-f]{40})\t(.+)$/.exec(linha);
    if (m && caminho(m[2]) && codigo(m[2])) arquivos.set(m[2], m[1]);
  }
  return arquivos;
}

const rota = s => s.replace(/\\\([^)]*\)|\$\{[^}]*\}|\[[^\]]+\]|\{[^}]+\}/g, "param").split("?")[0];

function investigar(commit, entradas, foco) {
  const arquivos = arvore(commit), rotas = new Map();
  for (const arquivo of arquivos.keys()) {
    const m = /(\/api\/.+)\/route\.[jt]s$/.exec("/" + arquivo);
    if (m) {
      const chave = rota(m[1]);
      rotas.set(chave, rotas.has(chave) ? null : arquivo);
    }
  }
  const fila = new Map(entradas.map(s => [s, 0])), evidencias = [], pendencias = [];
  for (const [arquivo, nivel] of fila) {
    conferir(arquivos.has(arquivo) && fila.size <= 200);
    const bytes = git("cat-file", "blob", arquivos.get(arquivo));
    conferir(bytes.length <= 1024 * 1024 && !bytes.includes(0));
    let fonte = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    if (foco !== undefined && nivel === 0) {
      const linhas = fonte.split("\n");
      conferir(linhas[foco - 1]?.trim());
      fonte = "\n".repeat(foco - 1) + linhas[foco - 1];
    }
    const linha = i => fonte.slice(0, i).split("\n").length;
    const anotar = (i, tipo, nome, destino) => {
      const origem = { arquivo, linha: linha(i) };
      if (!nome || sensivel.test(nome) || !/^[\w-]{1,160}$/.test(nome)) {
        pendencias.push({ ...origem, tipo });
        return;
      }
      evidencias.push({ ...origem, contrato: tipo + "-" + nome.toLowerCase(), destino });
      if (destino && !fila.has(destino)) {
        if (nivel < 2) fila.set(destino, nivel + 1);
        else pendencias.push({ ...origem, tipo: "aprofundar", destino });
      }
    };
    const definida = /(\/api\/.+)\/route\.[jt]s$/.exec("/" + arquivo);
    if (definida) anotar(0, "rota", rota(definida[1]).slice(1).replaceAll("/", "-"));
    for (const m of fonte.matchAll(/\bimport\s*(?:\(|["'])/g)) anotar(m.index, "importacao");
    for (const m of fonte.matchAll(/["'`](\/api\/[^"'`\r\n]*)/g)) {
      const chave = rota(m[1]), destino = rotas.get(chave);
      anotar(m.index, "rota", destino && chave.slice(1).replaceAll("/", "-"), destino);
    }
    for (const m of fonte.matchAll(/\bimport\s+(?:type\s+)?(?:\{([^}]*)\}|[\w* ]+)\s+from\s+["']([^"']+)["']/g)) {
      const modulo = m[2];
      if (!/^(?:@\/|\.|@[^/]+\/)/.test(modulo)) continue;
      const raiz = modulo.startsWith("@/") ? "src/" + modulo.slice(2) : posix.join(posix.dirname(arquivo), modulo);
      const destino = ["", ".ts", ".tsx", ".js", ".jsx", ".mjs", "/index.ts", "/index.js"]
        .map(s => raiz + s).find(s => arquivos.has(s));
      if (!destino) {
        anotar(m.index, "importacao");
        continue;
      }
      if (!m[1]) anotar(m.index, "importacao");
      for (const item of (m[1] ?? "").split(",")) {
        const nome = item.trim().split(/\s+as\s+/)[0];
        if (nome) anotar(m.index, "servico", nome, destino);
      }
      if (!m[1] && nivel < 2 && !fila.has(destino)) fila.set(destino, nivel + 1);
    }
    for (const m of fonte.matchAll(/\bexport\s+(?:async\s+)?(?:function|const|class)\s+(\w+)/g))
      anotar(m.index, "servico", m[1]);
    for (const m of fonte.matchAll(/\.(rpc|from)\s*\(\s*(?:["'](\w+)["']\s*(?=[,)])|)/g))
      anotar(m.index, m[1] === "rpc" ? "rpc" : "tabela", m[2]);
    for (const m of fonte.matchAll(/\b(?:create(?:\s+or\s+replace)?|alter|drop)\s+(function|table)\s+(?:if\s+(?:not\s+)?exists\s+)?(?:public\.)?(\w+)/gi))
      anotar(m.index, m[1].toLowerCase() === "table" ? "tabela" : "rpc", m[2]);
    if (!evidencias.some(e => e.arquivo === arquivo)) anotar(0, "sem-referencia");
    conferir(evidencias.length + pendencias.length <= 10000);
  }
  return { evidencias, pendencias };
}

function executar({ base, entradas, linha, candidato, arquivos }) {
  conferir(sha(base) && Array.isArray(entradas) && entradas.length && entradas.every(caminho));
  conferir(git("rev-parse", "HEAD").toString().trim() === (candidato ?? base));
  conferir(linha === undefined || (Number.isSafeInteger(linha) && linha > 0 && entradas.length === 1));
  const resultado = { base, linha, ...investigar(base, entradas, linha) };
  if (candidato !== undefined || arquivos !== undefined) {
    conferir(sha(candidato) && candidato !== base && Array.isArray(arquivos) && arquivos.every(caminho));
    git("merge-base", "--is-ancestor", base, candidato);
    const alterados = lista("diff", "--no-ext-diff", "--no-textconv", "--no-renames", "--name-only", "-z", base, candidato, "--");
    conferir(alterados.length && alterados.every(s => arquivos.includes(s)));
    const atuais = lista("diff", "--no-ext-diff", "--no-textconv", "--no-renames", "--name-only", "--diff-filter=ACMRT", "-z", base, candidato, "--");
    const revisao = investigar(candidato, atuais.filter(codigo));
    const originais = new Set(resultado.evidencias.map(e => e.contrato));
    const novosContratos = [...new Set(revisao.evidencias.map(e => e.contrato))].filter(c => !originais.has(c));
    return { ...resultado, candidato, alterados, revisao, novosContratos };
  }
  return resultado;
}

try {
  console.log(JSON.stringify(executar(lerJson(readFileSync(0, "utf8")))));
} catch {
  console.error("Análise incompleta. Confira versão Git, escopo, limites e arquivos rastreados.");
  process.exitCode = 1;
}