import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync, existsSync } from 'node:fs'
import os, { tmpdir } from 'node:os'
import { join } from 'node:path'
import { exec } from './apoio817.mjs'
import { REF, comum, origem, relato, remoto, reserva } from './remoto817.mjs'


const recibo=id=>({tipo:'retorno',autor:'chat-1',executor:exec(id),acao:'req-'+id,etapa:'requirements',proxima:'x',sha:null,provaEntrega:'entrega/'+id,prova:'conferi/'+id})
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
  mkdirSync(join(r.cwd,'.git/az-gravar.lock')); writeFileSync(join(r.cwd,'.git/az-gravar.lock',morto+'-1-'+crypto.randomUUID()),'')
  await publicar({cwd:r.cwd,id:'a',ops:[reserva('a')],comum})
  const raiz=r.git('rev-list','--max-parents=0',r.ponta()).split('\n')[0]
  r.git('--git-dir='+r.bare,'update-ref',REF,raiz)
  await assert.rejects(publicar({cwd:r.cwd,id:'b',ops:[reserva('b')],comum}),/histórico/i)
})

test('8.17 comandos pesados respeitam as vagas, mantêm a prioridade e devolvem o código de saída',async t=>{
  const pasta=mkdtempSync(join(tmpdir(),'az817-pes-')); t.after(()=>rmSync(pasta,{recursive:true,force:true}))
  const log=join(pasta,'log'), alvo=join(pasta,'alvo.mjs'); writeFileSync(log,'')
  writeFileSync(alvo,"import {appendFileSync} from 'node:fs';import os from 'node:os';const l=process.argv[2];appendFileSync(l,'+'+os.getPriority()+'\\n');setTimeout(()=>{appendFileSync(l,'-\\n');process.exit(+process.argv[3])},300)")
  const rodar=cod=>new Promise(ok=>spawn(process.execPath,[join(origem,'pesado.mjs'),'--vagas','1','--',process.execPath,alvo,log,String(cod)],{env:{...process.env,AZ_PESADO:pasta},stdio:'ignore',windowsHide:true}).on('close',ok))
  assert.deepEqual(await Promise.all([rodar(0),rodar(7),rodar(0)]),[0,7,0])
  const linhas=readFileSync(log,'utf8').trim().split('\n')
  assert.deepEqual(linhas.map(l=>l[0]),['+','-','+','-','+','-'])
  for(const l of linhas.filter(l=>l[0]==='+')) assert.equal(Number(l.slice(1)),os.getPriority())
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
