// Monitor opt-in. Apenas aceite local vinculado ao material permite chamadas.
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import os, { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { check, versao } from "./check.mjs";
import { conferirTentativas, marcoTentativa, restricaoFila, candidato, conferirFormato, idPattern, lerJson } from "./rito.mjs";
import { alternativa, codigoTentativa as codigo, conflito, registrar, rotaTecnica, validarArtefato } from "./colaboracao.mjs";
import { autenticado, parecer, planejarRevisao, referenciasOficiais, revisarPlano, usoMedido, validarRevisao, modeloValido, motivosInconclusivos } from "./parecer-ia.mjs";

const ref = "refs/heads/codex/reversa-central";
const base = ".reversa/central/";
const regras = new Set(["AZ_CLI","AZ_ENVELOPE","AZ_FORMATO","AZ_CONTEUDO","AZ_EVIDENCIA","AZ_INCONCLUSIVO",
  "AZ_CONTRADICAO","AZ_INCERTEZA","AZ_CREDENCIAL","AZ_PESSOAL","AZ_ORDEM","AZ_LINK","AZ_NUMERO","AZ_CARACTERE"]);
const categorias = new Set([...regras,"AZ_ENTRADA","AZ_MODELO","AZ_PAUSA","AZ_CONFERENCIA"]);
// O motivo só acompanha uma inconclusão declarada, na escrita e na leitura.
const comMotivo = (categoria, motivo) => categoria==="AZ_INCONCLUSIVO" && motivosInconclusivos.has(motivo) ? {motivo} : {};
const motivosLocais = new Set(["AZ_REPROVACAO_FILTRADA","AZ_LIMPEZA"]);
// A reserva aberta continua sendo a trava. O marcador local só informa a causa.
function marcador(path) {
  try {
    const info=lstatSync(path,{throwIfNoEntry:false});
    if (!info) return;
    if (info.isFile() && info.size<=32) return readFileSync(path,"utf8");
  } catch {}
  return null;
}
function conciliacao(pasta, nonce) {
  const categoria=marcador(join(pasta,nonce+".conciliacao"));
  if(categoria===undefined) return;
  if(!motivosLocais.has(categoria) && !regras.has(categoria)) return {};
  const regra=categoria==="AZ_REPROVACAO_FILTRADA" && marcador(join(pasta,nonce+".regra"));
  return {categoria,...(regras.has(regra) && {regra})};
}
const ledger = ".reversa/monitor/";
const dia = ms => new Date(ms + 8 * 3600000).toISOString().slice(0, 10);
const demandar = ok => { if (!ok) throw Error("Reconfira destino, versão, autorização e estado da Central."); };
const identidade = p => versao(JSON.stringify(p));
const cliente = p => p.destino?.plataforma;
const outraCLI = p => cliente(p)==="codex" ? "claude" : "codex";
const cabe = (limite, usadas) => limite==="sem-teto" || usadas<limite;

// Um arquivo exclusivo por tentativa ou primeiro bloqueio de cada tipo.
// Falha de telemetria nunca provoca reenvio de uma chamada paga.
function registrarMetrica(pasta,nome,dados) {
  try {
    writeFileSync(join(pasta,nome+".metricas.json"),JSON.stringify(dados),{flag:"wx",mode:0o600});
    return true;
  } catch (erro) { return erro.code==="EEXIST"; }
}

export function validarTexto(texto) {
  demandar(typeof texto === "string" && Buffer.byteLength(texto) <= 65536);
  inspecionarTexto(texto);
  return texto;
}

function inspecionarTexto(texto) {
  if (!texto.trim() || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]|[\w.+-]@[\w.-]+\.\w+|(?:\+?\d[ ().-]*){9}|https?:|www\.|data:|bearer\s|authorization:|(?:senha|password|secret|token|api[-_]?key)\s*[:=]|-----BEGIN |gh[pousr]_|github_pat_|sk-[\w-]{12}|AKIA[A-Z0-9]{16}/i.test(texto))
    throw Object.assign(Error("Material protegido."),{code:"AZ_FILTRO"});
}

// Conferir somente a representação de inspeção. O aceite, o digest e a CLI
// usam a comparação original, sem normalização, recortes ou redação.
const amostra = /^([ \t]*\(true *, '[a-z]+',([a-z_]+),\2\|\|'\/[a-z-]+\/)(1[6-9]\d{11})(\.(webp|svg)',(true|false)\),?)$/;
function hashEstruturado(v) {
  return new Set(v.match(/[a-f]/g)).size>=4 && !/\d{10}|^\d{9}|\d{9}$/.test(v);
}
function inspecionarLinha(linha, arquivo, fontes, par) {
  if (fontes && /\.(?:test|spec)\.[cm]?[jt]sx?$/.test(arquivo)) {
    // Literais exatos em campos e chamadas. O restante da linha continua sob inspeção.
    linha=linha.replace(/^(\s*fill\((['"])contact\2,\s*)(['"])(?:test@example\.(?:org|invalid)|0491570006)\3(\);)$/, '$1""$4')
      .replace(/^(\s*(?:\w+:\s*"\w*",\s*)*email:\s*)(['"])test@example\.(?:org|invalid)\2(?=,)/, '$1""')
      .replace(/^(\s*phone:\s*)(['"])0491570006\2(?=,)/, '$1""');
  }
  if (/\.[cm]?tsx?$/.test(arquivo)) {
    if (/^(?:@@ -\d+(?:,\d+)? \+\d+(?:,\d+)? @@ )?\s*(?:export )?(?:async )?function \w+\(/.test(linha) &&
        !/(?:\/\/|\/\*|['\x60])/.test(linha)) {
      linha=linha.replace(/([{,]\s*data): (?=[A-Z]\w*\["\w+"\]\)|Of<"\w+">})/g,"$1 ");
      // Git pode truncar o contexto da assinatura no cabeçalho do hunk.
      if(linha.startsWith("@@ ")) linha=linha.replace(/\{data: Of<"$/,'{data Of<"');
    }
    linha=linha.replace(/^(\s*\w+: \(data): FormData\) => void;$/,"$1 FormData) => void;")
      .replace(/^(\s*captchaToken): value\("turnstileToken"\),\s*$/,"$1");
    if (/\.tsx$/.test(arquivo) && !/(?:\/\/|\/\*|<!--)/.test(linha)) {
      linha=linha.replace(/(<svg(?: viewBox="0 0 \d\d \d\d")?(?: aria-hidden="true")?><path d=")([mlML][mlMLzZ0-9 .-]{8,512})("\s*\/><\/svg>)/g,(todo,inicio,d,fim)=>{
        if (/(?:\d[ -]*){9}/.test(d) || !/\d\.\d/.test(d) || !/[zZ]$/.test(d)) return todo;
        const grupos=d.slice(1,-1).split(/[lL]/);
        let total=0;
        for (const grupo of grupos) {
          const numeros=grupo.trim().replaceAll("-", " -").trim().split(/ +/);
          if (numeros.length%2 || !numeros.every(n=>/^-?(?:\d{1,2}|\d{0,2}\.\d{1,2})$/.test(n))) return todo;
          total+=numeros.length;
        }
        return total>=6 ? inicio+fim : todo;
      });
    }
  }
  if (/(?:^|\/)progress\.jsonl$/.test(arquivo) && linha.startsWith("{")) {
    let registro;
    try { registro=JSON.parse(linha); } catch { return linha; }
    if (typeof registro.source==="string" && typeof registro.sha256==="string")
      fontes.add(registro.source.split("/").pop()+" "+registro.sha256);
    linha=linha.replace(/("ts":\s*")(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{1,7}(?:Z|[+-]\d\d:\d\d))"/g,
      (todo,k,v)=>Number.isFinite(Date.parse(v)) ? k+'"' : todo)
      .replace(/("sha256":\s*"|"proof":\s*"[^"\\]{0,50} aprovada )([a-f0-9]{64})(?=[",])/g,
        (todo,k,v)=>hashEstruturado(v) ? k+"hash" : todo);
  }
  if (/(?:^|\/)test\.sql$/.test(arquivo)) {
    linha=linha.replace(/^(-- Source: ([\w.-]+\.json) SHA256 )([a-f0-9]{64})$/,
      (todo,k,n,v)=>hashEstruturado(v) && fontes.has(n+" "+v) ? k+"hash" : todo)
      .replace(/^(\s*select )'11111111-1111-1111-1111-111111111111'::uuid /i,"$1uuid ")
      .replace(amostra,(todo,prefixo,n,ts,fim)=>par ? prefixo+"file"+fim : todo);
  }
  return linha;
}

// Os identificadores vêm de git diff --raw para o mesmo par de commits.
// Uma linha do hunk começa com espaço, + ou - e nunca é um índice Git.
export function validarDiff(diff, bruto) {
  demandar(typeof diff==="string" && Buffer.byteLength(diff)<=4*1024*1024 && !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(diff));
  // Verifique também atribuições com nome entre aspas, sem retirar aspas do pacote.
  if (/(?:senha|password|secret|token|api[-_]?key|authorization)["']\s*[:=]/i.test(diff))
    throw Object.assign(Error("Material protegido."),{code:"AZ_FILTRO"});
  const registros=bruto.split("\0");
  demandar(registros.pop()==="" && registros.length>0 && registros.length%2===0);
  let i=0, arquivo, indice;
  const fontes=new Set();
  const linhas=diff.split("\n");
  const copia=linhas.map((linha,pos)=>{
    if (linha.startsWith("diff --git ")) {
      demandar(!indice && i<registros.length);
      const m=/^:(000000|100644|100755) (000000|100644|100755) ([a-f0-9]{4,64}) ([a-f0-9]{4,64}) [AMD]$/.exec(registros[i++]);
      arquivo=registros[i++];
      demandar(m && arquivo && linha==="diff --git a/"+arquivo+" b/"+arquivo);
      indice="index "+m[3]+".."+m[4]+(m[1]===m[2] ? " "+m[1] : "");
      return linha;
    }
    if(linha.startsWith("index ")) {
      demandar(linha===indice);
      indice=null;
      return "index";
    }
    if(!arquivo || indice) return linha;
    if(/^[ +-]/.test(linha)) {
      const conteudo=linha.slice(1);
      let par=false;
      const a=/(?:^|\/)test\.sql$/.test(arquivo) && amostra.exec(conteudo);
      if (a && !/0[23478]\d{8}/.test(a[3])) {
        // A mesma amostra em casos de teste positivo e negativo no mesmo hunk.
        const passo=a[5]==="webp"?1:-1;
        for(let j=pos+passo;Math.abs(pos-j)<=20 && linhas[j]?.[0]===linha[0];j+=passo) {
          const b=amostra.exec(linhas[j].slice(1));
          if(!b || a[2]!==b[2] || a[3]!==b[3] || a[5]===b[5]) continue;
          par=a[6]!==b[6] && (a[5]==="webp")===(a[6]==="true");
          break;
        }
      }
      return linha[0]+inspecionarLinha(conteudo,arquivo,fontes,par);
    }
    if(linha.startsWith("@@ ")) return inspecionarLinha(linha,arquivo);
    return linha;
  }).join("\n");
  demandar(!indice && i===registros.length);
  inspecionarTexto(copia);
  return diff;
}

function origem(cwd, repo, local, offline) {
  const env = { ...process.env, GIT_TERMINAL_PROMPT: "0", GIT_NO_REPLACE_OBJECTS: "1", GIT_NO_LAZY_FETCH: "1" };
  for (const k of ["GIT_DIR","GIT_WORK_TREE","GIT_INDEX_FILE","GIT_COMMON_DIR"]) delete env[k];
  const run = (cmd, args, input, opts={}) => execFileSync(cmd, args, {
    cwd, env:{...env,...opts}, windowsHide:true, stdio:["pipe","pipe","pipe"], input,
    timeout:30000, maxBuffer:32*1024*1024,
  });
  const git = (args,input,opts) => run("git", ["-c","core.hooksPath="+(process.platform==="win32"?"NUL":"/dev/null"), ...args],input,opts);
  const str = (...args) => git(args).toString().trim();
  const url = str("remote","get-url","--all","origin");
  demandar(url === str("remote","get-url","--push","--all","origin") &&
    resolve(str("rev-parse","--show-toplevel")) === resolve(cwd));
  // Testes em repositório bare descartável: nenhum acesso ao cliente de IA real.
  if (local) demandar(resolve(local) === url && str("--git-dir="+url,"rev-parse","--is-bare-repository")==="true");
  else {
    demandar(["https://github.com/","git@github.com:","ssh://git@github.com/"].some(prefix =>
      [prefix+repo,prefix+repo+".git"].includes(url)));
    if (!offline) {
    const data = JSON.parse(run("gh",["api","--hostname","github.com","repos/"+repo]));
    demandar(data.private === true && data.full_name === repo && data.permissions?.push === true);
    }
  }
  const pasta = join(str("rev-parse","--path-format=absolute","--git-common-dir"),"az-monitor");
  return { git, str, pasta, url };
}

// Lê somente blobs regulares. Nunca importa scripts da fila ou materializa a árvore do projeto.
function ler(g, anterior) {
  const atual = () => g.str("ls-remote","--refs","--exit-code",g.url,ref).split("\t")[0];
  let pai = atual();
  // Só repita a leitura. Todo avanço precisa preservar o histórico e as reservas
  // desde a última fotografia validada, inclusive na confirmação de um push.
  for (let tentativa=0; tentativa<3; tentativa++) {
    const fila = lerFotografia(g, anterior, pai);
    const ponta = atual();
    if (ponta===pai) return fila;
    anterior=pai;
    pai=ponta;
  }
  demandar(false);
}

function lerFotografia(g, anterior, pai) {
  const {git,str,url} = g;
  demandar(candidato(pai));
  git(["fetch","-q","--no-tags","--no-write-fetch-head","--no-recurse-submodules","--no-auto-maintenance","--refmap=",url,pai]);
  if (anterior) {
    git(["merge-base","--is-ancestor",anterior,pai]);
    // Reservas são imutáveis. Uma remoção ou alteração posterior exige conciliação.
    demandar(!str("log","--full-history","-m","--format=%H","--no-renames","--diff-filter=MDT",anterior+".."+pai,"--",ledger));
  }
  const linhas = git(["ls-tree","-r","-z",pai,"--",base,ledger]).toString().split("\0").filter(Boolean);
  const tentativas=[], registros = [], itens = new Map();
  for (const linha of linhas) {
    const [info,path,...extra] = linha.split("\t");
    demandar(!extra.length && !path.endsWith(".json.tmp") && path !== base+"central.lock");
    if (path.startsWith(base) && !path.endsWith(".json")) continue;
    demandar(/^100644 blob [0-9a-f]{40}$/.test(info));
    registros.push([info.slice(-40),path]);
  }
  const data = git(["cat-file","--batch"],Buffer.from(registros.map(([blob])=>blob+"\n").join("")));
  let i=0, pausa=false;
  for (const [blob,path] of registros) {
    const fim = data.indexOf(10,i);
    const cab = data.toString("ascii",i,fim);
    const n = Number(cab.split(" ")[2]);
    demandar(Number.isSafeInteger(n) && n>0 && cab === blob+" blob "+n && data[fim+1+n]===10);
    const t=lerJson(data.subarray(fim+1,fim+1+n));
    i=fim+2+n;
    if (path.startsWith(ledger)) {
      tentativas.push([path.slice(ledger.length),t]);
      continue;
    }
    demandar(typeof t.id==="string" && idPattern.test(t.id) && path===base+t.id+".json");
    conferirFormato(t);
    const atual=check(t);
    if (atual.exclusiva) pausa=true;
    itens.set(t.id,{tarefa:t,atual});
  }
  const {reservas,finais,revisoes}=conferirTentativas(tentativas);
  for (const fim of finais.values()) {
    const r=reservas.get(fim.codigo);
    r.estado=fim.estado;
    if(fim.estado==="bloqueada" && categorias.has(fim.categoria))
      Object.assign(r,{categoria:fim.categoria},comMotivo(fim.categoria,fim.motivo));
  }
  demandar(i===data.length);
  if (!itens.size) demandar(str("show",pai+":"+base+"README.md")==="# Central Reversa AZ\n\nCoordenação exclusiva deste projeto.");
  return {pai,itens,reservas,revisoes,pausa};
}

const disputaEscrita = Symbol("disputa de escrita");
function publicar(g,fila,registro,tarefa) {
  const {git,str,url}=g;
  const dir=mkdtempSync(join(tmpdir(),"az-index-"));
  try {
    const env={GIT_INDEX_FILE:join(dir,"index"),GIT_AUTHOR_NAME:"Reversa AZ",GIT_COMMITTER_NAME:"Reversa AZ",
      GIT_AUTHOR_EMAIL:"monitor@example.invalid",GIT_COMMITTER_EMAIL:"monitor@example.invalid"};
    const gravar=(args,input)=>git(args,input,env).toString().trim();
    gravar(["read-tree",fila.pai]);
    function salvar(path,dados) {
      const blob=gravar(["hash-object","-w","--stdin"],Buffer.from(JSON.stringify(dados,null,2)+"\n"));
      gravar(["update-index","--add","--cacheinfo","100644,"+blob+","+path]);
    }
    if(registro) salvar(ledger+registro.codigo+(registro.estado==="iniciada"?".json":".fim.json"),registro);
    if (tarefa) salvar(base+tarefa.id+".json",tarefa);
    const tree=gravar(["write-tree"]);
    const mensagem=registro ? registro.estado+" "+registro.codigo.slice(0,12) : "encaminhar revisão local";
    const child=gravar(["commit-tree",tree,"-p",fila.pai,"-m","monitor: "+mensagem]);
    demandar(str("rev-parse",child+"^")===fila.pai);
    const alvo=child+":"+ref;
    try {
      git(["-c","push.followTags=false","push","--porcelain","--recurse-submodules=no",url,alvo],
        undefined,{...env,LC_ALL:"C"});
    } catch (erro) {
      // Aceite apenas a recusa do Git para esta referência. Falhas de transporte
      // podem ocorrer depois da gravação e não provam que a entrega foi recusada.
      const linhas=erro.stdout?.toString().split(/\r?\n/).filter(s=>s.includes("\t"));
      if (registro && registro.estado!=="iniciada" && erro.status===1 && !erro.signal && linhas?.length===1 &&
          ["fetch first","non-fast-forward"].some(m=>linhas[0]==="!\t"+alvo+"\t[rejected] ("+m+")"))
        throw disputaEscrita;
      throw erro;
    }
    return ler(g,child);
  } finally { rmSync(dir,{recursive:true,force:true}); }
}

function material(g,p) {
  const a=p.artefato;
  validarArtefato(a);
  demandar(/^\.reversa\/previas\/[a-zA-Z0-9_-]+\.(?:md|txt|html)$/.test(a.caminho));
  const info=g.str("--literal-pathspecs","ls-tree",a.commit,"--",a.caminho);
  const blob=/^100644 blob ([0-9a-f]{40})\t/.exec(info)?.[1];
  demandar(blob && info.endsWith("\t"+a.caminho) && Number(g.str("cat-file","-s",blob))<=65536);
  const bytes=g.git(["cat-file","blob",blob]);
  demandar(versao(bytes)===a.hash);
  const texto=new TextDecoder("utf-8",{fatal:true}).decode(bytes);
  return validarTexto(texto);
}

// O repositório nunca decide o que enviar. O aceite local vincula os bytes
// integrais da comparação, a reserva, a revisão e os dois destinos possíveis.
function pacote(g,s,p) {
  const base=s.colaboracao.analise?.base;
  demandar(candidato(base) && base!==p.sha && !s.colaboracao.analise.reconferir &&
    p.assunto.length>=30 && !p.artefato);
  g.git(["merge-base","--is-ancestor",base,p.sha]);
  const args=["diff","--no-ext-diff","--no-textconv","--no-renames","--ignore-submodules=none","--no-color"];
  const paths=g.git([...args,"--name-only","-z",base,p.sha,"--"]).toString().split("\0").filter(Boolean);
  demandar(paths.length && paths.every(path=>s.colaboracao.arquivos.includes(path) &&
    !/(?:^|\/)(?:\.env|\.git\/|\.npmrc|\.ssh\/)|credential|secret|password|(?:^|\/)id_rsa|\.(?:key|pem|pfx|p12|sqlite|db)$/i.test(path)));
  const raw=g.git([...args,"--unified=3","--src-prefix=a/","--dst-prefix=b/",base,p.sha,"--"]);
  if(raw.length>4*1024*1024) throw Object.assign(Error("Comparação fora do limite de inspeção."),{code:"AZ_LIMITE"});
  const diff=new TextDecoder("utf-8",{fatal:true}).decode(raw);
  demandar((diff.match(/^diff --git /gm)??[]).length===paths.length &&
    (diff.match(/^@@ /gm)??[]).length>=paths.length &&
    !/^(?:Binary files |GIT binary patch|(?:new file mode |deleted file mode |old mode |new mode |index .* )(?:120000|160000))/m.test(diff));
  const bruto=g.git([...args,"--raw","-z",base,p.sha,"--"]).toString("utf8");
  const inspecao=g.refs && g.refs(g.git([...args,"--raw","--no-abbrev","-z",base,p.sha,"--"]).toString("utf8"));
  validarDiff(inspecao?inspecao(diff):diff,bruto);
  const conteudo=JSON.stringify({requisitos:validarTexto(p.assunto),diff});
  return {conteudo,inspecao};
}

function pedidos(fila) {
  const lista=[];
  for (const [id,{tarefa:t,atual:s}] of fila.itens) {
    const v=s.colaboracao;
    for (const p of v?.pedidos ?? []) {
      if(p.evento!=="auditar" || p.resposta || !["claude","codex"].includes(cliente(p))) continue;
      const comum=!fila.pausa && t.estado==="aberta" && !s.espera && !t.ciclo &&
        v.titular.autor===p.autor && v.titular.plataforma===p.plataforma &&
        p.sha===t.refs.sha;
      const cruzada=p.plataforma===(cliente(p)==="codex"?"claude":"codex");
      const key=codigo(id,p.chave);
      if (!p.tecnico) {
        lista.push({id,p,key,pronto:comum && cruzada && !s.aguardar && p.destino.autor==="az87-"+cliente(p)});
        continue;
      }
      if (v.pedidoTecnico!==p.chave) continue;
      const rota=rotaTecnica(id,v,p);
      if(!rota) continue;
      const {origem,interna}=rota;
      const d=s.retomada.find(x=>x.acao===p.acao);
      const r=t.eventos.find(e=>e.tipo==="reserva" && e.acao===p.acao);
      // O aviso de retomada impede outra revisão, mas não a entrega de uma tentativa já paga.
      const entregavel=comum && t.rito===4 && s.seguinte==="revisao" && t.continuidade &&
        !v.transferencia?.entrega && !v.saida && !s.bloqueios.length && !s.dependencias.length &&
        d?.executor===p.destino.autor && ["reserva","progresso"].includes(d.situacao) &&
        s.titulares[p.acao]===p.autor && r?.acesso?.leitura===true && r.acesso.escrita===false &&
        !conflito(fila,id,{...v,transferencia:undefined},{tipo:"reserva",etapa:"revisao"});
      lista.push({id,p,key:codigo(id,origem.chave),origem,interna,entregavel:!!entregavel,pronto:!!entregavel && !v.transferencia,t,s,atividade:Math.max(Date.parse(p.at),Date.parse(d?.at??p.at))});
    }
  }
  return lista;
}

// A troca é publicada junto com a reserva de consumo. Clientes anteriores
// entendem cancelamento, novo pedido e nova reserva sem uma migração da fila.
function substituir(fila,item,key,motivo) {
  const {tarefa:t,atual:s}=item, v=s.colaboracao;
  const p=v.pedidos.find(x=>x.chave===v.pedidoTecnico);
  const anterior=t.eventos.find(x=>x.tipo==="reserva" && x.acao===p.acao);
  const at=new Date().toISOString(), prova="monitor/"+key;
  const autor=p.autor, executor="az89-interno-"+key.slice(0,24);
  const acao="revisao-"+key, chave="alternativa-"+key;
  const proxima="Conferir revisão alternativa";
  t.eventos.push({tipo:"cancelamento",autor,acao:p.acao,etapa:"revisao",at,prova:prova+"/"+motivo,proxima});
  t.continuidade.historico.push({evento:"substituir-executor",autor,at,acao,executor,anterior:p.acao,etapa:"revisao",
    sha:p.sha,motivo,versao:t.continuidade.versao,prova:prova+"/troca",proxima});
  const atual=check(t);
  registrar(t,{tipo:"colaboracao",evento:"auditar",chave,autor,plataforma:p.plataforma,
    assunto:p.assunto,sha:p.sha,tecnico:true,destino:{autor:executor,plataforma:outraCLI(p)},prova:prova+"/pedido"},atual,fila);
  const reserva={...anterior,at,executor,acao,pedido:chave,plataforma:outraCLI(p),modelo:"cli-local",
    acesso:{...anterior.acesso,prova:prova+"/leitura"},proxima};
  const abertas=[];
  for(const [id,i] of fila.itens) for(const d of i.atual.retomada) {
    if(id===t.id && d.acao===p.acao) continue;
    abertas.push({...i.tarefa.eventos.find(e=>e.tipo==="reserva" && e.acao===d.acao),refs:i.tarefa.refs});
  }
  item.atual=check(t);
  demandar(!restricaoFila({...fila,abertas},t,reserva));
  t.eventos.push(reserva);
  t.proxima=proxima;
  check(t);
}

function entregar(fila,item,p,resposta,reserva) {
  const {tarefa:t,atual:s}=item;
  const executor=p.destino.autor, prova="monitor/"+reserva.codigo;
  registrar(t,{tipo:"colaboracao",evento:"responder",chave:p.chave,sha:p.sha,plataforma:cliente(p),
    autor:executor,prova,...(p.tecnico?resposta:{assunto:resposta})},s,fila);
  if (p.tecnico) {
    t.eventos.push({tipo:"relato",situacao:"entrega",autor:executor,acao:p.acao,etapa:"revisao",
      skill:"controle-revisao",base:p.sha,sha:p.sha,prova,veredito:resposta.veredito,at:new Date().toISOString()});
    t.proxima="Conferir parecer independente e registrar retorno";
  }
  check(t);
}
// Os alertas descrevem a fila já conferida. Não participam da seleção de pedidos.
function alertas(fila,agora) {
  const lista=[];
  if (fila.pausa) return lista;
  for (const [id,{tarefa:t,atual:s}] of fila.itens) {
    if (!s.continuidade || (s.estado!=="aberta" && !s.retomada.length) || s.bloqueios.length || s.dependencias.length ||
      s.colaboracao?.transferencia || s.colaboracao?.saida || s.colaboracao?.acaoImpedida ||
      ["escopo","aceite-tela","drenagem"].includes(s.seguinte??s.etapa)) continue;
    if (s.espera) {
      if (!s.aguardar && s.espera==="Reconferir pergunta" && s.pergunta?.padrao && agora-Date.parse(s.pergunta.envio)>=60000)
        lista.push({id,estado:"reconferir-pergunta"});
      continue;
    }
    let ultima;
    for (const eventos of [t.eventos,t.colaboracao??[],s.continuidade.historico]) {
      for (const e of eventos) {
        const at=Date.parse(e.at);
        if (at<=agora && (ultima===undefined || at>ultima)) ultima=at;
      }
    }
    const v=s.colaboracao, pedido=v?.pedidos.find(p=>p.chave===v.pedidoTecnico);
    const rota=pedido && rotaTecnica(id,v,pedido);
    if(rota && agora-fila.revisoes[rota.codigo]<900000) continue;
    if (ultima!==undefined && agora-ultima>=900000)
      lista.push({id,estado:s.retomada.length?"reserva-a-conferir":"sem-progresso"});
  }
  return lista;
}

function selecionarModelos(padrao, escolhas = {}) {
  const modelos = {};
  for (const cli of ["codex", "claude"]) {
    const valor = escolhas[cli] === undefined ? padrao?.[cli] : escolhas[cli];
    if (valor === undefined || valor === "padrao") continue;
    demandar(modeloValido(cli, valor));
    modelos[cli] = valor;
  }
  return modelos;
}

// A reserva remota decide a disputa entre monitores. A janela local apenas
// distribui as chamadas já autorizadas e nunca gera um novo pedido.
function ocupacao(fila, lista) {
  const ativas={codex:0,claude:0};
  for(const x of lista) {
    if(!x.p.tecnico) continue;
    const r=fila.reservas.get(x.interna?alternativa(x.key):x.key);
    if(r?.estado==="iniciada") {
      demandar(r.plataforma===cliente(x.p));
      ativas[r.plataforma]++;
    }
  }
  return ativas;
}

async function drenar(grupos, vagas, ativas, executar) {
  const resultados=[];
  async function via(fila) {
    while(fila.length) {
      const alvo=fila.shift();
      try {
        const r=await executar(alvo);
        resultados.push({id:alvo.id,chave:alvo.chave,estado:r.estado??r.avisos?.[0]?.estado??"conferir"});
      } catch {
        resultados.push({id:alvo.id,chave:alvo.chave,estado:"conferir"});
      }
    }
  }
  await Promise.all(Object.entries(grupos).flatMap(([cli,f])=>{
    // Devoluções usam o resultado já salvo, sem pedir outra inferência.
    const livres=vagas==="sem-teto" ? f.length : Math.max(1,vagas-ativas[cli]);
    f.sort((a,b)=>Number(b.estado==="devolver")-Number(a.estado==="devolver"));
    return Array.from({length:Math.min(livres,f.length)},()=>via(f));
  }));
  return resultados;
}

export async function monitor({cwd=process.cwd(),repo,modo="consultar",id,chave,digest,pedido,local,modelo,agora,disponivel,limite:novoLimite,codex,claude,vagas:novaCapacidade,maxChamadas,revisaoLocal,autor,sha,oficial}) {
  demandar(modo==="encaminhar" || (autor===undefined && sha===undefined));
  demandar(maxChamadas===undefined || (modo==="autorizar" && Number.isSafeInteger(maxChamadas) && maxChamadas>=1 && maxChamadas<=17));
  demandar(revisaoLocal===undefined || (modo==="politica" && ["permitir","desativar"].includes(revisaoLocal)));
  demandar(novaCapacidade===undefined || modo==="paralelismo");
  const escolheu = codex !== undefined || claude !== undefined;
  demandar(!escolheu || modo==="modelos" || modo==="autorizar");
  demandar(/^[\w-]+\/[\w.-]+$/.test(repo) && !/^geovaneazevedo\/reversa-(az|pro)$/i.test(repo) &&
    ["ativar","configurar","paralelismo","modelos","autorizar","consultar","status","pausar","retomar","politica","encaminhar"].includes(modo));
  demandar(local ? typeof modelo==="function" : !modelo && agora===undefined && disponivel===undefined);
  const g=origem(cwd,repo,local,["pausar","retomar","modelos","paralelismo","politica"].includes(modo));
  if(oficial) g.refs=referenciasOficiais(oficial);
  const pausa=join(g.pasta,"pausa");
  const pausado=()=>existsSync(pausa);
  const arquivo=join(g.pasta,"adesao.json");
  const lerLocal=()=>lerJson(readFileSync(arquivo));
  const raw=existsSync(arquivo)?readFileSync(arquivo):null;
  const original=raw && versao(raw);
  const cfg=raw && lerJson(raw);
  const hora=()=>agora??Date.now();
  function salvar(dados) {
    const tmp=arquivo+".tmp";
    writeFileSync(tmp,JSON.stringify(dados),{mode:0o600,flag:"wx",flush:true});
    if (versao(readFileSync(arquivo))!==original) { rmSync(tmp); throw Error("Adesão alterada. Releia."); }
    renameSync(tmp,arquivo);
  }
  if (["pausar","retomar"].includes(modo)) {
    demandar(cfg?.repo===repo);
    if (modo==="pausar") writeFileSync(pausa,"pausa",{mode:0o600,flush:true});
    else rmSync(pausa,{force:true});
    return {pausa:pausado()};
  }
  if (modo!=="ativar") demandar(cfg?.repo===repo && candidato(cfg.base));
  if (modo==="politica") {
    demandar(novoLimite===undefined && ![id,chave,pedido,digest].some(v=>v!==undefined));
    if (revisaoLocal) salvar({...cfg,revisaoLocal});
    return {revisaoLocal:revisaoLocal??cfg.revisaoLocal??"desativar"};
  }
  const validoVagas=n=>Number.isSafeInteger(n) && n>=1 && n<=10;
  function capacidade(dados) {
    const n=dados?.vagas===undefined ? 10 : dados.vagas;
    demandar(validoVagas(n) && (dados?.vagasSemTeto===undefined || dados.vagasSemTeto===true));
    return dados?.vagasSemTeto ? "sem-teto" : n;
  }
  const vagas=capacidade(cfg);
  if(modo==="paralelismo") {
    demandar(novoLimite===undefined && ![id,chave,pedido,digest].some(v=>v!==undefined));
    if(novaCapacidade===undefined) return {vagas};
    // Clientes anteriores continuam lendo o limite numérico da adesão.
    if(novaCapacidade==="sem-teto") salvar({...cfg,vagas:cfg.vagas??10,vagasSemTeto:true});
    else {
      demandar(validoVagas(novaCapacidade));
      salvar({...cfg,vagas:novaCapacidade,vagasSemTeto:undefined});
    }
    return {vagas:novaCapacidade};
  }
  const modelos=selecionarModelos(cfg?.modelos,{codex,claude});
  if (modo==="modelos") {
    demandar(novoLimite===undefined && ![id,chave,pedido,digest].some(v=>v!==undefined));
    if (escolheu) salvar({...cfg,modelos});
    return {modelos};
  }
  if (pausado() && modo==="consultar") return {pausa:true,continuidade:[]};
  let fila=ler(g,cfg?.base);
  const lista=pedidos(fila);
  if(modo==="ativar") {
    demandar(!cfg);
    mkdirSync(g.pasta,{recursive:true,mode:0o700});
    const dados={repo,base:fila.pai,inicio:hora(),anteriores:lista.map(x=>x.key),aceites:{}};
    writeFileSync(arquivo,JSON.stringify(dados),{flag:"wx",flush:true,mode:0o600});
    return {base:fila.pai,anteriores:lista.length};
  }
  const limite=cfg.limite??3;
  const valido=n=>n==="sem-teto" || (Number.isSafeInteger(n) && n>=1 && n<=20);
  demandar(valido(limite));
  if (modo==="configurar") {
    demandar(valido(novoLimite));
    if(cfg.desde89===undefined) {
      cfg.desde89=hora();
      cfg.anteriores.push(...lista.filter(x=>x.p.tecnico).map(x=>x.key));
    }
    cfg.limite=novoLimite;
    salvar(cfg);
    return {limite:cfg.limite,desde89:cfg.desde89};
  }
  const imediato=modo==="consultar" && [id,chave,pedido,digest].some(v=>v!==undefined);
  const novos=lista.filter(x=>(!imediato && !["autorizar","encaminhar"].includes(modo)) || (x.id===id && x.p.chave===chave))
    .filter(({key,p,origem})=>!cfg.anteriores.includes(key) &&
    Date.parse((origem??p).at)>=(p.tecnico?cfg.desde89:cfg.inicio) && Date.parse(p.at)<=hora());
  for(const x of novos) {
    x.pedido=identidade(x.origem??x.p);
    x.digest=x.p.artefato?.hash;
    if (x.p.tecnico && x.entregavel) {
      x.elegivel=x.pronto;
      try {
        const pacoteAtual=pacote(g,x.s,x.p);
        x.conteudo=pacoteAtual.conteudo;
        x.plano=planejarRevisao(x.conteudo,pacoteAtual.inspecao);
        x.digest=versao(x.conteudo);
      } catch (erro) {
        x.bloqueio=["AZ_FILTRO","AZ_ORDEM","AZ_TAMANHO","AZ_LIMITE"].includes(erro.code)?erro.code:"AZ_INTEGRIDADE";
        x.pronto=x.entregavel=false;
      }
    }
  }
  function podeEncaminhar(x,semLogin) {
    return cfg.revisaoLocal==="permitir" && x?.elegivel && !x.interna &&
      (x.bloqueio==="AZ_TAMANHO" || (x.pronto && semLogin)) &&
      !fila.reservas.has(x.key) && !fila.reservas.has(alternativa(x.key));
  }
  const validadeAceite = 86400000;
  if(modo==="autorizar") {
    const x=novos.find(x=>x.id===id && x.p.chave===chave);
    demandar(!pausado() && x?.pronto && !x.interna && x.pedido===pedido &&
      !fila.reservas.has(x.key) && !fila.reservas.has(alternativa(x.key)) && x.digest===digest && digest);
    demandar(!escolheu || x.p.tecnico);
    if(maxChamadas!==undefined || (x.plano && x.plano.faixa!=="integral"))
      demandar(x.plano && maxChamadas===x.plano.chamadas);
    if(!x.p.tecnico) material(g,x.p);
    const velho=cfg.aceites[x.key];
    demandar(!velho || velho.fim<=hora() || velho.pedido!==pedido);
    cfg.aceites[x.key]={pedido,fim:hora()+validadeAceite,...(x.p.tecnico && {digest,modelos,maxChamadas})};
    salvar(cfg);
    if (!x.p.tecnico) return {id,chave,autorizada:true};
    // A autorização técnica é também o disparo. A agenda só recupera pendências.
    // Releia a fila, a pausa e o aceite exato. Não consuma a vez de outra tarefa.
    return monitor({cwd,repo,local,modelo,agora,disponivel,oficial,modo:"consultar",id,chave,pedido,digest});
  }
  if(imediato) {
    const alvo=novos.find(x=>x.id===id && x.p.chave===chave);
    demandar(alvo?.p.tecnico && alvo.pedido===pedido && alvo.digest===digest && digest);
    demandar(novos.length===1);
  }
  const contagem=hora();
  const usadas=[...fila.reservas.values()].filter(r=>dia(r.inicio)===dia(contagem)).reduce((n,r)=>n+(r.unidades??1),0);
  const avisos=novos.map(x=>{
    const {id,p,key,pronto,interna}=x;
    const r=fila.reservas.get(interna?alternativa(key):key), a=cfg.aceites[key];
    const salvo=r && existsSync(join(g.pasta,r.nonce+".retorno"));
    const pendente=p.tecnico && r && r.pedido===x.pedido && conciliacao(g.pasta,r.nonce);
    const marco=r?.estado==="iniciada"?marcoTentativa(r):r?.inicio??0;
    // O tempo bloqueado antes do primeiro aceite não é inatividade do revisor.
    // O aceite já guarda o vencimento. Não altere reservas nem migre o histórico.
    const aceite=p.tecnico && !r && !interna && a?.pedido===x.pedido && a.digest===x.digest && a.fim>contagem
      ? a.fim-validadeAceite : 0;
    const idle=hora()-Math.max(x.atividade,marco,aceite);
    const prazo=p.tecnico ? (idle>=900000?15:idle>=600000?10:idle>=300000?5:0) : undefined;
    if (p.tecnico && !interna && !salvo && !pendente && (!r || r.pedido===x.pedido)) {
      if(r?.estado==="bloqueada" && r.categoria!=="AZ_MODELO" && !r.unidades) x.trocar="falha";
      else if(prazo===15 && !r) x.trocar="sem-progresso";
    }
    const emCurso=x.entregavel && r?.estado==="iniciada" && r.pedido===x.pedido;
    const estado=!pronto && !emCurso ? "manual" : !a ? "aguarda-aceite"
      : a.fim<=hora() || a.pedido!==x.pedido || (p.tecnico && a.digest!==x.digest) ? "rever"
      : x.plano && x.plano.faixa!=="integral" && a.maxChamadas!==x.plano.chamadas ? "rever"
      : pendente || r?.categoria==="AZ_MODELO" || (r?.unidades && r.estado==="bloqueada") ? "reconciliar" : r && !x.trocar ? (r.estado==="iniciada" && r.pedido===a.pedido && salvo ? "devolver" :
        r.estado==="iniciada" && hora()-marco>300000 ? "reconciliar" : r.estado)
      : interna || fila.reservas.has(alternativa(key)) ? "reconciliar"
      : !cabe(limite,usadas+(x.plano?.chamadas??1)-1) ? "limite" : "pronta";
    return {id,chave:p.chave,destino:cliente(p),estado,pedido:x.pedido,digest:x.digest,
      ...(x.bloqueio && {bloqueio:x.bloqueio}),
      ...(x.plano && {bytes:x.plano.bytes,faixa:x.plano.faixa,chamadas:x.plano.chamadas}),
      ...(p.tecnico && {prazo,alternativa:x.trocar,modelos:a?selecionarModelos(a.modelos):modelos}),
      ...pendente,
      ...(!pendente && p.tecnico && categorias.has(r?.categoria) && {categoria:r.categoria,...comMotivo(r.categoria,r.motivo)})};
  });
  const ativas=ocupacao(fila,lista);
  const status={base:fila.pai,vagas,ativas,pausa:pausado() || fila.pausa,limite,usadas,avisos,modelos,continuidade:alertas(fila,hora())};
  function orientar(a,x) {
    if(!x.p.tecnico || status.pausa) return;
    a.esperaMs=Math.max(0,contagem-x.atividade);
    if(podeEncaminhar(x,a.estado==="login-pendente" && !login(a.destino)))
      a.revisaoLocal={sha:x.p.sha,independente:true,escrita:false,exigeCancelamento:true};
    if(modo!=="consultar" || ["pronta","devolver","iniciada","entregue"].includes(a.estado)) return;
    const motivo=a.bloqueio??a.categoria??a.estado;
    a.registrado=registrarMetrica(g.pasta,versao(x.key+x.pedido+motivo),
      {pedido:x.pedido,at:contagem,estado:a.estado,motivo,esperaMs:a.esperaMs,bytes:a.bytes,uso:[]});
  }
  const logins=new Map();
  function login(plat) {
    if(!logins.has(plat)) logins.set(plat,local ? (disponivel?.(plat)??true) : autenticado(plat));
    return logins.get(plat);
  }
  if(modo==="encaminhar") {
    const x=novos[0];
    demandar(pausado() && !fila.pausa && novos.length===1 && cfg.revisaoLocal==="permitir" &&
      x.pedido===pedido && x.p.sha===sha && x.p.autor===autor && !digest && novoLimite===undefined);
    const semLogin=avisos[0].estado==="pronta" && !login("codex") && !login("claude");
    demandar(podeEncaminhar(x,semLogin));
    const {acao}=x.p;
    const prova="monitor/local/"+pedido;
    x.t.eventos.push({tipo:"cancelamento",autor,acao,etapa:"revisao",at:new Date().toISOString(),prova,
      proxima:"Indicar revisor independente de leitura"});
    const estado=check(x.t);
    demandar(estado.canceladas.includes(acao) && !estado.colaboracao.pedidoTecnico &&
      pausado() && versao(readFileSync(arquivo))===original);
    // Sem reserva de consumo. O mesmo pai Git impede concorrer com uma chamada.
    const confirmada=publicar(g,fila,null,x.t).itens.get(id);
    demandar(confirmada.atual.canceladas.includes(acao) && confirmada.tarefa.refs.sha===sha);
    return {id,chave,pedido,sha,anterior:acao,estado:"aguarda-substituicao",prova};
  }
  if(modo==="status" || status.pausa) {
    for(const [i,a] of avisos.entries()) {
      const x=novos[i];
      if(a.estado==="pronta" && x.p.tecnico && !cabe(vagas,ativas[x.trocar?outraCLI(x.p):a.destino]))
        a.estado="aguardar-vaga";
      orientar(a,x);
    }
    return status;
  }
  for (const [i,x] of avisos.entries()) {
    if(x.estado!=="pronta") continue;
    const n=novos[i];
    if (!n.trocar && !login(x.destino)) {
      if(n.p.tecnico) n.trocar="login";
      else x.estado="login-pendente";
    }
    if(n.trocar && !login(outraCLI(n.p))) x.estado="login-pendente";
  }
  const grupos={codex:[],claude:[]};
  for(const [i,a] of avisos.entries()) {
    const x=novos[i];
    if(!x.p.tecnico || !["pronta","devolver"].includes(a.estado)) continue;
    const cli=x.trocar?outraCLI(x.p):a.destino;
    if(a.estado==="pronta" && !cabe(vagas,ativas[cli])) a.estado="aguardar-vaga";
    grupos[cli].push(a);
  }
  for(const [cli,grupo] of Object.entries(grupos)) {
    if(!cabe(vagas,ativas[cli]) && !grupo.some(a=>a.estado==="devolver")) grupo.length=0;
  }
  avisos.forEach((a,i)=>orientar(a,novos[i]));
  // O aceite imediato continua restrito ao pedido selecionado. A consulta
  // geral redespacha apenas chaves distintas numa fotografia finita da fila.
  if(!imediato && grupos.codex.length+grupos.claude.length>1) {
    const lote=await drenar(grupos,vagas,ativas,({id,chave,pedido,digest})=>
      monitor({cwd,repo,local,modelo,agora,disponivel,oficial,modo:"consultar",id,chave,pedido,digest}));
    return {...await monitor({cwd,repo,local,modelo,agora,disponivel,oficial,modo:"status"}),lote};
  }
  const idx=avisos.findIndex(x=>["pronta","devolver"].includes(x.estado));
  if (idx<0) return status;
  const x=novos[idx], {key,id:alvo,trocar}=x;
  const inicio=hora();
  const retomada=avisos[idx].estado==="devolver";
  const rota=trocar||x.interna?alternativa(key):key;
  const plataforma=trocar?outraCLI(x.p):cliente(x.p);
  // Um aceite antigo sem escolha continua usando os padrões das CLIs.
  const autorizados=selecionarModelos(cfg.aceites[key].modelos);
  const modeloSolicitado=x.p.tecnico ? autorizados[plataforma] : undefined;
  const reserva=retomada ? fila.reservas.get(rota) : {codigo:rota,nonce:randomUUID(),estado:"iniciada",inicio,pedido:x.pedido,plataforma,
    ...(cfg.aceites[key].maxChamadas && {unidades:x.plano.chamadas}),
    ...(x.p.tecnico && {modeloSolicitado:modeloSolicitado??null})};
  const total=usadas+(retomada?0:reserva.unidades??1);
  const conteudo=x.p.tecnico?x.conteudo:material(g,x.p);
  // Com aviso de retomada aberto, só a entrega continua valendo. Uma chamada nova, não.
  function vigente(entrega=false) {
    const c=lerLocal(), a=c.aceites[key];
    const atual=pedidos(fila).find(y=>y.key===key && (y.pronto || (entrega && y.entregavel)) && cliente(y.p)===plataforma);
    if(c.repo!==repo || pausado() || a?.pedido!==reserva.pedido || a.fim<=hora() ||
      (reserva.unidades && a.maxChamadas!==reserva.unidades) ||
      !atual || identidade(atual.origem??atual.p)!==a.pedido ||
      JSON.stringify(fila.reservas.get(rota))!==JSON.stringify(reserva)) return;
    if(x.p.tecnico && ((reserva.modeloSolicitado??undefined)!==modeloSolicitado ||
      JSON.stringify(selecionarModelos(a.modelos))!==JSON.stringify(autorizados) || a.digest!==x.digest || versao(pacote(g,atual.s,atual.p).conteudo)!==a.digest)) return;
    return atual.p;
  }
  if(!retomada) {
    if(pausado()) return {...status,pausa:true};
    const atual=lerLocal();
    demandar(atual.repo===repo && capacidade(atual)===vagas && (atual.limite??3)===limite &&
      JSON.stringify(atual.aceites[key])===JSON.stringify(cfg.aceites[key]) && cfg.aceites[key].fim>hora() &&
      !fila.reservas.has(rota) && dia(hora())===dia(inicio) && dia(inicio)===dia(contagem));

    if(x.p.tecnico) demandar(cabe(vagas,ativas[plataforma]));
    if(trocar) substituir(fila,fila.itens.get(alvo),rota,trocar);
    fila=publicar(g,fila,reserva,trocar?x.t:undefined);
  }
  const destino=join(g.pasta,reserva.nonce+".retorno");
  const validar=r=>x.p.tecnico?validarRevisao(r,lerJson(conteudo).diff):validarTexto(r);
  let resposta, categoria, motivo, modeloConfirmado=null, divergente=false;
  const uso=[];
  const confirmacoes=new Set();
  const informarModelo=valor=>{
    demandar(modeloValido(plataforma,valor));
    confirmacoes.add(uso.length);
    if ((modeloSolicitado && modeloSolicitado!==valor) || (modeloConfirmado && modeloConfirmado!==valor)) divergente=true;
    modeloConfirmado=valor;
  };
  function metricas(estado,causa) {
    if(!x.p.tecnico || retomada) return {};
    const dados={pedido:x.pedido,at:inicio,estado,motivo:causa,bytes:x.plano.bytes,plataforma,
      esperaMs:Math.max(0,inicio-x.atividade),duracaoMs:Math.max(0,hora()-inicio),reservadas:x.plano.chamadas,uso};
    return {metricas:{...dados,registrado:registrarMetrica(g.pasta,reserva.nonce,dados)}};
  }
  function reconciliar(erro,bruto) {
    const negativa=bruto?.veredito==="reprovado" || erro?.code==="AZ_REPROVACAO_FILTRADA";
    const causa=erro?.code==="AZ_REPROVACAO_FILTRADA" ? erro.regra : erro?.code;
    const categoria=erro?.code==="AZ_LIMPEZA" ? "AZ_LIMPEZA" : negativa ? "AZ_REPROVACAO_FILTRADA" :
      regras.has(causa) ? causa : "AZ_FORMATO";
    const regra=categoria==="AZ_REPROVACAO_FILTRADA" && regras.has(causa) && causa;
    let registrado=false;
    try {
      const opcoes={flag:"wx",mode:0o600,flush:true};
      // Escreva primeiro o marcador compatível. O detalhe local nunca contém texto do parecer.
      writeFileSync(join(g.pasta,reserva.nonce+".conciliacao"),categoria,opcoes);
      if(regra) writeFileSync(join(g.pasta,reserva.nonce+".regra"),regra,opcoes);
      registrado=true;
    } catch {} // Sem escrita, preserve a reserva e sinalize a ausência de prova persistente.
    return {id:alvo,chave:x.p.chave,estado:"reconciliar",categoria,...(regra && {regra}),registrado,
      ...metricas("reconciliar",categoria),limite,usadas:total,continuidade:alertas(fila,hora())};
  }
  if(retomada) {
    demandar(vigente(true));
    const salvo=lerJson(readFileSync(destino));
    demandar(salvo.codigo===rota && salvo.pedido===reserva.pedido && salvo.nonce===reserva.nonce);
    if(x.p.tecnico && salvo.modeloConfirmado!=null) informarModelo(salvo.modeloConfirmado);
    if(x.p.tecnico && salvo.divergenciaModelo===true) divergente=true;
    try { resposta=validar(salvo.resposta); }
    catch (erro) {
      if(!x.p.tecnico) throw erro;
      return reconciliar(erro,salvo.resposta);
    }
    demandar(x.p.tecnico || resposta.length<=540);
  } else {
    demandar(vigente() && dia(hora())===dia(inicio) && cabe(lerLocal().limite??3,total-1));
    function antes() {
      if(uso.length) {
        if(divergente) throw Object.assign(Error(),{code:"AZ_MODELO"});
        try {
          fila=ler(g,fila.pai);
          demandar(vigente() && dia(hora())===dia(inicio) && (lerLocal().limite??3)===limite);
        } catch {
          throw Object.assign(Error(),{code:pausado() || fila.pausa ? "AZ_PAUSA" : "AZ_CONFERENCIA"});
        }
      }
      demandar(uso.length<x.plano.chamadas);
      uso.push(null);
    }
    let bruto;
    try {
      bruto=x.p.tecnico
        ? await revisarPlano(x.plano,{plataforma,timeoutMs:120000,modeloSolicitado,informarModelo,
          informarUso:valor=>{ uso[uso.length-1]=usoMedido(valor); }},antes,modelo)
        : await (modelo??parecer)({plataforma,conteudo,timeoutMs:120000});
      resposta=validar(bruto);
      demandar(x.p.tecnico || resposta.length<=540);
    } catch (erro) {
      if(x.p.tecnico && (bruto?.veredito==="reprovado" || motivosLocais.has(erro?.code)))
        return reconciliar(erro,bruto);
      if(x.p.tecnico) {
        categoria=categorias.has(erro?.code)?erro.code:"AZ_CLI";
        motivo=erro?.motivo;
      }
      resposta=undefined;
    }
  }
  const divergenciaModelo=divergente && x.plano?.chamadas>1;
  if(divergenciaModelo || (!retomada && confirmacoes.size!==uso.length)) modeloConfirmado=null;
  const dadosModelo=x.p.tecnico ? {modeloSolicitado:modeloSolicitado??null,modeloConfirmado,...(divergenciaModelo && {divergenciaModelo})} : {};
  if (divergente && (divergenciaModelo || resposta?.veredito!=="reprovado")) {
    categoria="AZ_MODELO";
    if(resposta?.veredito!=="reprovado") resposta=undefined;
  }
  if (!retomada && resposta) {
    try {
      writeFileSync(destino,JSON.stringify({codigo:rota,pedido:reserva.pedido,nonce:reserva.nonce,resposta,...dadosModelo}),{flag:"wx",mode:0o600,flush:true});
    } catch {
      // Entregue a resposta em memória. Sem prova de publicação, concilie sem redisparar.
    }
  }
  // Uma disputa de escrita só repete a entrega, nunca a inferência.
  for(let n=0;n<3;n++) {
    try {
      const anterior=fila.pai;
      fila=ler(g,anterior);
      // Repetir exige avanço comprovado e uma fotografia válida da mesma reserva.
      if (n>0 && fila.pai===anterior) break;
      const p=vigente(true);
      if (!p) break;
      const item=fila.itens.get(alvo);
      if(resposta) entregar(fila,item,p,resposta,reserva);
      const estado=resposta?"entregue":"bloqueada";
      fila=publicar(g,fila,{...reserva,...dadosModelo,estado,...(categoria && {categoria}),...comMotivo(categoria,motivo)},resposta?item.tarefa:null);
      demandar(fila.reservas.get(rota)?.estado===estado);
      if(resposta) {
        demandar(fila.itens.get(alvo).atual.colaboracao.pedidos.some(q=>q.chave===p.chave && q.resposta?.prova==="monitor/"+rota));
        rmSync(destino,{force:true});
      }
      const resultado=categoria==="AZ_MODELO" || (reserva.unidades && !resposta) ? "reconciliar" : estado;
      return {id:alvo,chave:p.chave,estado:resultado,...dadosModelo,...(categoria && {categoria}),...comMotivo(categoria,motivo),plataforma,limite,usadas:total,...metricas(resultado,categoria),continuidade:alertas(fila,hora())};
    } catch (erro) { if (erro!==disputaEscrita) break; }
  }
  return {id:alvo,chave:x.p.chave,estado:"reconciliar",...metricas("reconciliar",categoria??"AZ_ENTREGA"),continuidade:alertas(fila,hora())};
}

// Só o tipo da falha sai do processo. A mensagem original pode conter caminhos e dados.
export function codigoFalha(erro) {
  if(erro?.code==="ETIMEDOUT" || erro?.signal==="SIGTERM") return "AZ_TEMPO";
  return Number.isInteger(erro?.status) || ["ENOENT","ENOBUFS"].includes(erro?.code) ? "AZ_COMANDO" : "AZ_CONFERENCIA";
}

// O agendador do Windows inicia abaixo do normal. Com a CPU ocupada, até o git passa do prazo.
export function prioridadeNormal(sistema=os) {
  try { if(sistema.getPriority()>0) sistema.setPriority(0); } catch {}
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  prioridadeNormal();
  try {
    const options=Object.fromEntries(["repo","modo","id","chave","digest","pedido","limite","codex","claude","vagas","max-chamadas","revisao-local","autor","sha"].map(k=>[k,{type:"string"}]));
    const {values}=parseArgs({options:{...options,oficial:{type:"string",multiple:true}}});
    if (values["max-chamadas"]!==undefined) values.maxChamadas=Number(values["max-chamadas"]);
    values.revisaoLocal=values["revisao-local"];
    if(values.vagas!==undefined && values.vagas!=="sem-teto") {
      demandar(/^(?:[1-9]|10)$/.test(values.vagas));
      values.vagas=Number(values.vagas);
    }
    if(values.limite!==undefined && values.limite!=="sem-teto") values.limite=Number(values.limite);
    console.log(JSON.stringify(await monitor(values)));
  } catch (erro) {
    console.error("Monitor indisponível ("+codigoFalha(erro)+"). Confira origem privada, adesão, autorização, concorrência e registro antes de repetir.");
    process.exitCode=1;
  }
}
