import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { aberta, bancada, exec, haMin, pedido, tarefa } from './apoio817.mjs'

const nova='chat-2', dest={autor:nova,plataforma:'claude'}
const sinais=(extra={})=>({ultima:haMin(20),agentes:0,maquina:'local',conferencia:'Arquivos, commits e PR conferidos',...extra})
const retomar=(b,extra={},rc=0,autor=nova)=>b.colaborar('a',{evento:'retomar',autor,chave:'volta',executor:exec('a'),
  sinais:sinais(),pedido:pedido('chat-2/assuma'),prova:'retomar/'+autor,...extra},rc)
// Aviso publicado há n minutos. O relógio do registro é ajustado só na bancada.
function parada(t,{aviso=3,reserva=true}={}) {
  const b=bancada(t,[tarefa('a',{colaboracao:aberta('a','chat-1')})])
  if(reserva) b.reservar('a')
  b.colaborar('a',{evento:'pedir',autor:nova,chave:'volta',destino:dest,motivo:'Conversa fechada',origem:'Operador',prova:'pedir/1',pedido:pedido('chat-2/aviso')})
  const o=b.ler('a')
  for(const e of o.eventos) e.at=haMin(30)
  o.colaboracao.at(-1).at=haMin(aviso)
  b.salvar(o)
  return b
}

test('8.17 conversa parada e avisada passa para a nova sem perder o histórico',t=>{
  const b=parada(t); retomar(b)
  const o=b.ler('a'), r=b.run(['check.mjs','a'],{},2)
  assert.equal(r.colaboracao.titular.autor,nova)
  assert.deepEqual(r.pendentes,[])
  assert.deepEqual(r.canceladas,['req-a'])
  assert.equal(o.eventos[0].tipo,'reserva'); assert.equal(o.pedidos.at(-1).conversa,nova)
  assert.equal(o.responsavel,exec('a'))
})

test('8.17 depois da retomada a nova conversa segue o rito e a antiga não grava',t=>{
  const b=parada(t,{reserva:false}); retomar(b)
  b.colaborar('a',{evento:'recursos',autor:nova,arquivos:['docs/a'],modulos:['a'],prova:'rec/1'})
  assert.equal(typeof b.reservar('a','chat-1',{},1),'string')
  b.reservar('a',nova)
  const c=parada(t); retomar(c)
  assert.equal(typeof c.relatar('a',{},1),'string')
  assert.equal(typeof c.mudar('a',{tipo:'retorno',autor:'chat-1',executor:exec('a'),acao:'req-a',etapa:'requirements',proxima:'x',sha:null,prova:'p'},1),'string')
  assert.equal(typeof c.colaborar('a',{evento:'recursos',autor:'chat-1',arquivos:['docs/a'],modulos:[],prova:'rec/2'},1),'string')
})

for(const [nome,op,caso] of [
  ['aviso há menos de dois minutos',{},{aviso:1}],
  ['atividade nos quinze minutos antes do aviso',{sinais:sinais({ultima:haMin(10)})}],
  ['agente ativo',{sinais:sinais({agentes:1})}],
  ['outro computador',{sinais:sinais({maquina:'outra'})}],
  ['sinal incerto',{sinais:sinais({ultima:null})}],
  ['sem conferência dos arquivos',{sinais:sinais({conferencia:''})}],
  ['pedido de outra origem',{pedido:pedido('chat-2/x',{origem:'Agente'})}],
  ['chave de outro aviso',{chave:'outra'}],
]) test('8.17 retomada recusada: '+nome,t=>{
  const b=parada(t,caso), antes=b.ler('a')
  retomar(b,op,1)
  assert.deepEqual(b.ler('a'),antes)
})

test('8.17 sinal duvidoso só passa com a confirmação expressa do operador',t=>{
  const b=parada(t)
  retomar(b,{sinais:sinais({ultima:null,confirmacao:'chat-2/confirmo-fechada'})})
  retomar(parada(t),{sinais:sinais({agentes:1,confirmacao:'chat-2/confirmo-fechada'})},1)
})

test('8.17 resposta ou registro da antiga depois do aviso impede a retomada',t=>{
  const b=parada(t)
  b.colaborar('a',{evento:'recusar',autor:'chat-1',chave:'volta',motivo:'Estou trabalhando',prova:'nao/1'})
  retomar(b,{},1)
  const c=parada(t)
  c.relatar('a')
  retomar(c,{},1)
})

test('8.17 integração em curso impede a retomada e uma segunda conversa não assume junto',t=>{
  const b=parada(t); retomar(b); retomar(b,{prova:'retomar/2'},1)
  retomar(b,{},1,'chat-3')
})

test('8.17 atividade lê somente datas das sessões deste computador',async t=>{
  const {atividade}=await import('../payload/.reversa/central/atividade.mjs')
  const casa=mkdtempSync(join(tmpdir(),'az817-casa-')); t.after(()=>rmSync(casa,{recursive:true,force:true}))
  const pasta=join(casa,'.claude/projects/p'), id='11111111-2222-3333-4444-555555555555'
  mkdirSync(join(pasta,id,'subagents'),{recursive:true})
  const por=(f,min)=>{writeFileSync(f,'segredo');const d=new Date(Date.now()-min*60000);utimesSync(f,d,d)}
  por(join(pasta,id+'.jsonl'),40)
  let r=atividade(id,{casa})
  assert.equal(r.estado,'parada'); assert.doesNotMatch(JSON.stringify(r),/segredo/)
  por(join(pasta,id,'subagents','agent-x.jsonl'),1)
  r=atividade(id,{casa}); assert.equal(r.estado,'ativa'); assert.equal(r.agentes,1)
  assert.equal(atividade('99999999-2222-3333-4444-555555555555',{casa}).estado,'incerto')
  assert.throws(()=>atividade('../x',{casa}))
  mkdirSync(join(casa,'.codex/sessions/2026/12/25'),{recursive:true})
  por(join(casa,'.codex/sessions/2026/12/25','rollout-2026-'+id.replace('1','7')+'.jsonl'),5)
  assert.equal(atividade(id.replace('1','7'),{casa}).estado,'ativa')
})
