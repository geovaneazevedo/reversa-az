import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync, existsSync } from 'node:fs'
import os, { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { aberta, central, exec, plano, tarefa } from './apoio817.mjs'

const REF='refs/heads/codex/reversa-central'
const origem=fileURLToPath(central)
function remoto(t,ids=['a','b']) {
  const dir=mkdtempSync(join(tmpdir(),'az817-pub-')); t.after(()=>rmSync(dir,{recursive:true,force:true,maxRetries:5}))
  const bare=join(dir,'remoto'), cwd=join(dir,'cliente')
  const git=(...a)=>execFileSync('git',['-c','user.name=Teste','-c','user.email=demo@example.invalid','-c','commit.gpgsign=false','-c','core.autocrlf=false',...a],{cwd,encoding:'utf8',windowsHide:true,stdio:'pipe'}).trim()
  mkdirSync(join(cwd,'.reversa/central'),{recursive:true})
  for(const m of readdirSync(origem).filter(n=>n.endsWith('.mjs'))) cpSync(join(origem,m),join(cwd,'.reversa/central',m))
  execFileSync('git',['init','-q','--bare',bare],{windowsHide:true}); git('init','-q','-b','main'); git('remote','add','origin',bare)
  git('add','.'); git('commit','-qm','main'); git('push','-q','origin','main')
  git('checkout','-q','--orphan','codex/reversa-central'); git('rm','-rfq','--cached','.')
  for(const id of ids) writeFileSync(join(cwd,'.reversa/central',id+'.json'),JSON.stringify(tarefa(id,{colaboracao:aberta(id,'chat-1')}),null,2)+'\n')
  git('add','.reversa/central/*.json'); git('commit','-qm','fila'); git('push','-q','origin','HEAD:'+REF); git('checkout','-qf','main')
  const ponta=()=>git('--git-dir='+bare,'rev-parse',REF), ler=id=>JSON.parse(git('--git-dir='+bare,'show',REF+':.reversa/central/'+id+'.json'))
  const gravar=(id,o)=>{ // outra conversa grava direto no ramo
    const b=execFileSync('git',['hash-object','-w','--stdin'],{cwd,input:JSON.stringify(o,null,2)+'\n',encoding:'utf8'}).trim()
    const env={...process.env,GIT_INDEX_FILE:join(dir,'idx-'+Math.random())}, g=(...a)=>execFileSync('git',a,{cwd,env,encoding:'utf8'}).trim()
    g('fetch','-q','origin',REF); const pai=ponta(); g('read-tree',pai); g('update-index','--add','--cacheinfo','100644,'+b+',.reversa/central/'+id+'.json')
    const c=git('commit-tree',g('write-tree'),'-p',pai,'-m','outra'); git('push','-q','origin',c+':'+REF); return c }
  return {dir,bare,cwd,git,ponta,ler,gravar}
}
const reserva=(id,extra={})=>({tipo:'reserva',autor:'chat-1',etapa:'requirements',acao:'req-'+id,skill:'reversa-requirements',executor:exec(id),plataforma:'claude',
  modo:'subagentes',modelo:'demo',natureza:'rotina',esforco:'medio',proxima:'x',capacidade:{desenvolvimento:4,auditoria:0},
  acesso:{turno:'t',area:'copia-'+id,escrita:true,git:true,testes:true,prova:'acesso/'+id},...extra})
const relato=(id,prova='entrega/'+id)=>({tipo:'relato',autor:exec(id),etapa:'requirements',acao:'req-'+id,base:null,sha:null,situacao:'entrega',skill:'reversa-requirements',prova})
const recibo=id=>({tipo:'retorno',autor:'chat-1',executor:exec(id),acao:'req-'+id,etapa:'requirements',proxima:'x',sha:null,provaEntrega:'entrega/'+id,prova:'conferi/'+id})
const comum={...plano,pausa:false}
const carregar=()=>import('../payload/.reversa/central/publicar.mjs')

test('8.17 publica o lote num só commit filho e preserva relato e recibo separados',async t=>{
  const {publicar}=await carregar(), r=remoto(t), pai=r.ponta()
  await publicar({cwd:r.cwd,id:'a',ops:[reserva('a')],comum})
  const meio=r.ponta(); assert.equal(r.git('rev-parse',meio+'^'),pai)
  const x=await publicar({cwd:r.cwd,id:'a',ops:[relato('a'),recibo('a'),reserva('a',{etapa:'qualidade',skill:'reversa-quality',acao:'qual-a',acesso:{...reserva('a').acesso,prova:'acesso/2'}})],comum})
  assert.equal(x.sha,r.ponta()); assert.equal(r.git('rev-parse',x.sha+'^'),meio)
  assert.deepEqual(r.ler('a').eventos.map(e=>e.tipo),['reserva','relato','recibo','reserva'])
  assert.equal(r.git('diff','--name-only',meio,x.sha),'.reversa/central/a.json')
  assert.equal(r.git('status','--porcelain'),'')
})

test('8.17 recusa reservar e entregar a mesma ação no mesmo lote, sem gravar',async t=>{
  const {publicar}=await carregar(), r=remoto(t), antes=r.ponta()
  await assert.rejects(publicar({cwd:r.cwd,id:'a',ops:[reserva('a'),relato('a')],comum}),/reserva publicada/i)
  await assert.rejects(publicar({cwd:r.cwd,id:'a',ops:[relato('a')],comum}))
  await assert.rejects(publicar({cwd:r.cwd,id:'a',ops:[],comum}))
  await assert.rejects(publicar({cwd:r.cwd,id:'a',ops:[reserva('a')],comum:{...comum,versao:'9'}}))
  assert.equal(r.ponta(),antes)
})

test('8.17 outra tarefa avança durante o envio: refaz e preserva as duas',async t=>{
  const {publicar}=await carregar(), r=remoto(t); let n=0
  const x=await publicar({cwd:r.cwd,id:'a',ops:[reserva('a')],comum,antesDeEnviar:()=>{ if(!n++) r.gravar('b',{...r.ler('b'),proxima:'mudou'}) }})
  assert.equal(x.tentativas,2); assert.equal(r.ler('b').proxima,'mudou'); assert.equal(r.ler('a').eventos.length,1)
})

test('8.17 a própria tarefa mudou durante o envio: para sem gravar',async t=>{
  const {publicar}=await carregar(), r=remoto(t); let n=0, outra
  await assert.rejects(publicar({cwd:r.cwd,id:'a',ops:[reserva('a')],comum,antesDeEnviar:()=>{ if(!n++) outra=r.gravar('a',{...r.ler('a'),proxima:'mudou'}) }}),/tarefa mudou/i)
  assert.equal(r.ponta(),outra)
})

test('8.17 conversas simultâneas gravam em fila, sem perda nem trava esquecida',async t=>{
  const {publicar}=await carregar(), ids=['a','b','c'], r=remoto(t,ids)
  const rs=await Promise.all(ids.map(id=>publicar({cwd:r.cwd,id,ops:[reserva(id)],comum})))
  for(const id of ids) assert.equal(r.ler(id).eventos.length,1)
  assert.deepEqual(rs.map(x=>x.tentativas),[1,1,1])
  assert.equal(existsSync(join(r.cwd,'.git/az-gravar.lock')),false)
})

test('8.17 trava de processo encerrado não prende e histórico reescrito é recusado',async t=>{
  const {publicar}=await carregar(), r=remoto(t)
  const morto=spawnSync(process.execPath,['-e','0']).pid
  writeFileSync(join(r.cwd,'.git/az-gravar.lock'),String(morto))
  await publicar({cwd:r.cwd,id:'a',ops:[reserva('a')],comum})
  const raiz=r.git('rev-list','--max-parents=0',r.ponta()).split('\n')[0]
  r.git('--git-dir='+r.bare,'update-ref',REF,raiz)
  await assert.rejects(publicar({cwd:r.cwd,id:'b',ops:[reserva('b')],comum}),/histórico/i)
})

test('8.17 comandos pesados respeitam as vagas, a prioridade baixa e o código de saída',async t=>{
  const pasta=mkdtempSync(join(tmpdir(),'az817-pes-')); t.after(()=>rmSync(pasta,{recursive:true,force:true}))
  const log=join(pasta,'log'), alvo=join(pasta,'alvo.mjs'); writeFileSync(log,'')
  writeFileSync(alvo,"import {appendFileSync} from 'node:fs';import os from 'node:os';const l=process.argv[2];appendFileSync(l,'+'+os.getPriority()+'\\n');setTimeout(()=>{appendFileSync(l,'-\\n');process.exit(+process.argv[3])},300)")
  const rodar=cod=>new Promise(ok=>spawn(process.execPath,[join(origem,'pesado.mjs'),'--vagas','1','--',process.execPath,alvo,log,String(cod)],{env:{...process.env,AZ_PESADO:pasta},stdio:'ignore',windowsHide:true}).on('close',ok))
  assert.deepEqual(await Promise.all([rodar(0),rodar(7),rodar(0)]),[0,7,0])
  const linhas=readFileSync(log,'utf8').trim().split('\n')
  assert.deepEqual(linhas.map(l=>l[0]),['+','-','+','-','+','-'])
  for(const l of linhas.filter(l=>l[0]==='+')) assert.ok(Number(l.slice(1))>0)
  assert.deepEqual(readdirSync(pasta).filter(n=>n.endsWith('.lock')),[])
})

test('8.17 monitor sobe para a prioridade normal e informa o tipo da falha sem texto livre',async t=>{
  const {codigoFalha,prioridadeNormal}=await import('../payload/.reversa/central/monitor.mjs')
  assert.equal(codigoFalha(Object.assign(Error('segredo'),{code:'ETIMEDOUT'})),'AZ_TEMPO')
  assert.equal(codigoFalha(Object.assign(Error('segredo'),{status:128,spawnargs:[]})),'AZ_COMANDO')
  assert.equal(codigoFalha(Error('segredo')),'AZ_CONFERENCIA')
  let p=10; prioridadeNormal({getPriority:()=>p,setPriority:v=>{p=v}}); assert.equal(p,0)
  p=-5; prioridadeNormal({getPriority:()=>p,setPriority:v=>{p=v}}); assert.equal(p,-5)
  prioridadeNormal({getPriority(){throw Error()},setPriority(){}})
  const r=spawnSync(process.execPath,[join(origem,'monitor.mjs'),'--modo','status','--repo','demo/x'],{cwd:os.tmpdir(),encoding:'utf8',windowsHide:true})
  assert.equal(r.status,1); assert.match(r.stderr,/AZ_(COMANDO|CONFERENCIA)/)
})
