// Monitor opt-in. Só uma autorização local pode iniciar uma opinião textual.
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { check, versao } from "./check.mjs";
import { candidato, conferirFormato, idPattern, lerJson } from "./rito.mjs";
import { registrar, validarArtefato } from "./colaboracao.mjs";
import { autenticado, parecer } from "./parecer-ia.mjs";

const ref = "refs/heads/codex/reversa-central";
const base = ".reversa/central/";
const ledger = ".reversa/monitor/";
const dia = ms => new Date(ms + 8 * 3600000).toISOString().slice(0, 10);
const demandar = ok => { if (!ok) throw Error("Reconfira destino, versão, autorização e estado da Central."); };
const codigo = (id, chave) => versao(JSON.stringify([id, chave]));
const identidade = p => versao(JSON.stringify(p));
const cliente = p => p.destino?.plataforma;

export function validarTexto(texto) {
  demandar(typeof texto === "string" && texto.trim() && Buffer.byteLength(texto) <= 65536 &&
    !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]|[\w.+-]+@[\w.-]+\.\w+|(?:\+?\d[ ().-]*){9}|https?:|www\.|data:|bearer\s|authorization:|(?:senha|password|secret|token|api[-_]?key)\s*[:=]|-----BEGIN |gh[pousr]_|github_pat_|sk-[\w-]{12}|AKIA[A-Z0-9]{16}/i.test(texto));
  return texto;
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
  const {git,str,url} = g;
  const atual = () => str("ls-remote","--refs","--exit-code",url,ref).split("\t")[0];
  const pai = atual();
  demandar(candidato(pai));
  git(["fetch","-q","--no-tags","--no-write-fetch-head","--no-recurse-submodules","--no-auto-maintenance","--refmap=",url,ref]);
  if (anterior) {
    git(["merge-base","--is-ancestor",anterior,pai]);
    // Reservas são imutáveis. Uma remoção ou alteração posterior exige conciliação.
    demandar(!str("log","--full-history","-m","--format=%H","--no-renames","--diff-filter=MDT",anterior+".."+pai,"--",ledger));
  }
  const linhas = git(["ls-tree","-r","-z",pai,"--",base,ledger]).toString().split("\0").filter(Boolean);
  const finais=[], registros = [], itens = new Map(), reservas = new Map();
  for (const linha of linhas) {
    const [info,path,...extra] = linha.split("\t");
    demandar(!extra.length && !path.endsWith(".json.tmp") && path !== base+"central.lock");
    if (path.startsWith(base) && !path.endsWith(".json")) continue;
    demandar(/^100644 blob [0-9a-f]{40}$/.test(info));
    registros.push([info.slice(-40),path]);
  }
  const data = git(["cat-file","--batch"],Buffer.from(registros.map(([blob])=>blob+"\n").join("")));
  const nonces=new Set();
  let i=0, pausa=false;
  for (const [blob,path] of registros) {
    const fim = data.indexOf(10,i);
    const cab = data.toString("ascii",i,fim);
    const n = Number(cab.split(" ")[2]);
    demandar(Number.isSafeInteger(n) && n>0 && cab === blob+" blob "+n && data[fim+1+n]===10);
    const t=lerJson(data.subarray(fim+1,fim+1+n));
    i=fim+2+n;
    if (path.startsWith(ledger)) {
      demandar(/^[0-9a-f]{64}$/.test(t.codigo) && typeof t.nonce==="string" && /^[0-9a-f-]{36}$/.test(t.nonce) && Number.isSafeInteger(t.inicio));
      if (path===ledger+t.codigo+".json" && t.estado==="iniciada") {
        demandar(!nonces.has(t.nonce));
        nonces.add(t.nonce);
        reservas.set(t.codigo,t);
      }
      else {
        demandar(path===ledger+t.codigo+".fim.json" && ["entregue","bloqueada"].includes(t.estado));
        finais.push(t);
      }
      continue;
    }
    demandar(typeof t.id==="string" && idPattern.test(t.id) && path===base+t.id+".json");
    conferirFormato(t);
    const atual=check(t);
    if (atual.exclusiva) pausa=true;
    itens.set(t.id,{tarefa:t,atual});
  }
  for (const fim of finais) {
    const r=reservas.get(fim.codigo);
    demandar(r?.nonce===fim.nonce && r.inicio===fim.inicio && r.pedido===fim.pedido);
    r.estado=fim.estado;
  }
  demandar(i===data.length && atual()===pai);
  if (!itens.size) demandar(str("show",pai+":"+base+"README.md")==="# Central Reversa AZ\n\nCoordenação exclusiva deste projeto.");
  return {pai,itens,reservas,pausa};
}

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
    salvar(ledger+registro.codigo+(registro.estado==="iniciada"?".json":".fim.json"),registro);
    if (tarefa) salvar(base+tarefa.id+".json",tarefa);
    const tree=gravar(["write-tree"]);
    const child=gravar(["commit-tree",tree,"-p",fila.pai,"-m","monitor: "+registro.estado+" "+registro.codigo.slice(0,12)]);
    demandar(str("rev-parse",child+"^")===fila.pai);
    gravar(["-c","push.followTags=false","push","--porcelain","--recurse-submodules=no",url,child+":"+ref]);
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

function pedidos(fila) {
  const lista=[];
  for (const [id,{tarefa:t,atual:s}] of fila.itens) {
    for(const p of s.colaboracao?.pedidos ?? []) {
      if(p.evento!=="auditar" || p.resposta || p.tecnico || !["claude","codex"].includes(cliente(p))) continue;
      const pronto=!fila.pausa && t.estado==="aberta" && !s.aguardar && !s.espera && !t.ciclo &&
        s.colaboracao.titular.autor===p.autor && s.colaboracao.titular.plataforma===p.plataforma &&
        p.plataforma===(cliente(p)==="codex"?"claude":"codex") && p.sha===t.refs.sha && p.destino.autor==="az87-"+cliente(p);
      lista.push({id,p,pronto,key:codigo(id,p.chave)});
    }
  }
  return lista;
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
    if (ultima!==undefined && agora-ultima>=900000)
      lista.push({id,estado:s.retomada.length?"reserva-a-conferir":"sem-progresso"});
  }
  return lista;
}

export async function monitor({cwd=process.cwd(),repo,modo="consultar",id,chave,digest,pedido,local,modelo,agora}) {
  demandar(/^[\w-]+\/[\w.-]+$/.test(repo) && !/^geovaneazevedo\/reversa-(az|pro)$/i.test(repo) &&
    ["ativar","autorizar","consultar","status","pausar","retomar"].includes(modo));
  demandar(local ? typeof modelo==="function" : !modelo && agora===undefined);
  const g=origem(cwd,repo,local,["pausar","retomar"].includes(modo));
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
  const novos=lista.filter(({key,p})=>!cfg.anteriores.includes(key) && Date.parse(p.at)>=cfg.inicio && Date.parse(p.at)<=hora());
  if(modo==="autorizar") {
    const x=novos.find(x=>x.id===id && x.p.chave===chave);
    demandar(!pausado() && x?.pronto && identidade(x.p)===pedido && !fila.reservas.has(x.key) && x.p.artefato?.hash===digest && digest);
    material(g,x.p);
    const velho=cfg.aceites[x.key];
    demandar(!velho || velho.fim<=hora() || velho.pedido!==pedido);
    cfg.aceites[x.key]={pedido:identidade(x.p),fim:hora()+86400000};
    salvar(cfg);
    return {id,chave,autorizada:true};
  }
  const usadas=[...fila.reservas.values()].filter(r=>dia(r.inicio)===dia(hora())).length;
  const avisos=novos.map(({id,p,key,pronto})=>{
    const r=fila.reservas.get(key), a=cfg.aceites[key];
    const estado=r?.estado==="iniciada" && pronto && a?.pedido===identidade(p) && r.pedido===a.pedido && existsSync(join(g.pasta,r.nonce+".retorno")) && a.fim>hora() ? "devolver" : r ? (r.estado==="iniciada" && hora()-r.inicio>300000?"reconciliar":r.estado)
      : !pronto ? "manual" : !a ? "aguarda-aceite" : a.fim<=hora() || a.pedido!==identidade(p) ? "rever"
      : usadas>=3 ? "limite" : "pronta";
    return {id,chave:p.chave,destino:cliente(p),estado,pedido:identidade(p),digest:p.artefato?.hash};
  });
  const status={base:fila.pai,pausa:pausado() || fila.pausa,usadas,avisos,continuidade:alertas(fila,hora())};
  if (modo==="status" || status.pausa) return status;
  const logins=new Map();
  for (const x of avisos) {
    if (x.estado!=="pronta" || local) continue;
    if (!logins.has(x.destino)) logins.set(x.destino,autenticado(x.destino));
    if (!logins.get(x.destino)) x.estado="login-pendente";
  }
  const idx=avisos.findIndex(x=>["pronta","devolver"].includes(x.estado));
  if (idx<0) return status;
  const {key,p,id:alvo}=novos[idx];
  const inicio=hora();
  const retomada=avisos[idx].estado==="devolver";
  const reserva=retomada ? fila.reservas.get(key) : {codigo:key,nonce:randomUUID(),estado:"iniciada",inicio,pedido:identidade(p),plataforma:cliente(p)};
  const conteudo=material(g,p);
  function vigente() {
    const c=lerLocal();
    const a=c.aceites[key];
    return c.repo===repo && !pausado() && a?.pedido===reserva.pedido && a.fim>hora() &&
      pedidos(fila).some(x=>x.key===key && x.pronto && identidade(x.p)===a.pedido) &&
      JSON.stringify(fila.reservas.get(key))===JSON.stringify(reserva);
  }
  // O push de um único filho direto disputa a vaga ANTES de qualquer uso do modelo.
  if(!retomada) fila=publicar(g,fila,reserva);
  const destino=join(g.pasta,reserva.nonce+".retorno");
  let resposta;
  if(retomada) {
    demandar(vigente());
    const salvo=lerJson(readFileSync(destino));
    demandar(salvo.codigo===key && salvo.pedido===reserva.pedido && salvo.nonce===reserva.nonce);
    resposta=validarTexto(salvo.resposta);
    demandar(resposta.length<=540);
  } else try {
    demandar(vigente() && dia(hora())===dia(inicio));
    resposta=validarTexto(await (modelo??parecer)({plataforma:cliente(p),conteudo,timeoutMs:120000}));
    demandar(resposta.length<=540);
    writeFileSync(destino,JSON.stringify({codigo:key,pedido:reserva.pedido,nonce:reserva.nonce,resposta}),{flag:"wx",mode:0o600,flush:true});
  } catch { resposta=undefined; }
  // Uma disputa com outro escritor só repete a entrega, nunca a inferência.
  for(let n=0;n<3;n++) {
    fila=ler(g,fila.pai);
    if (!vigente()) break;
    const item=fila.itens.get(alvo);
    if(resposta) {
      const op={tipo:"colaboracao",evento:"responder",chave:p.chave,sha:p.sha,plataforma:cliente(p),
        autor:p.destino.autor,assunto:resposta,prova:"monitor/"+key};
      registrar(item.tarefa,op,item.atual,fila);
      check(item.tarefa);
    }
    const estado=resposta?"entregue":"bloqueada";
    try {
      fila=publicar(g,fila,{...reserva,estado},resposta?item.tarefa:null);
      demandar(fila.reservas.get(key)?.estado===estado);
      if(resposta) {
        demandar(fila.itens.get(alvo).atual.colaboracao.pedidos.some(q=>q.chave===p.chave && q.resposta?.prova==="monitor/"+key));
        rmSync(destino);
      }
      return {id:alvo,chave:p.chave,estado,usadas:usadas+(retomada?0:1),continuidade:alertas(fila,hora())};
    } catch { if(n===2) break; }
  }
  return {id:alvo,chave:p.chave,estado:"reconciliar",continuidade:alertas(fila,hora())};
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  try {
    const {values}=parseArgs({options:Object.fromEntries(["repo","modo","id","chave","digest","pedido"].map(k=>[k,{type:"string"}]))});
    console.log(JSON.stringify(await monitor(values)));
  } catch {
    console.error("Monitor indisponível. Confira origem privada, adesão, autorização, concorrência e registro antes de repetir.");
    process.exitCode=1;
  }
}
