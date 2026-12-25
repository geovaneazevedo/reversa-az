import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { restricaoFila } from '../payload/.reversa/central/rito.mjs'

const pedido=(n,prova='chat/pedido-'+n)=>({origem:'Operador',desenvolvimento:n,prova})
const vaga=(autor,n)=>({autor,executor:'agente-'+autor+n,refs:{worktree:'copia-'+autor+n,branch:'ramo-'+autor+n,sha:null}})
const ativas=(n,autor='chat-1')=>Array.from({length:n},(_,i)=>vaga(autor,i))
function reservar(abertas,vagasAutorizadas,autor='chat-1',extra={}) {
  const r={...vaga(autor,'nova'),...(extra.refs && {refs:extra.refs})}
  const t={rito:3,tipo:'comando',etapa:'resultado',id:'nova',refs:r.refs,responsavel:r.executor}
  return restricaoFila({abertas},t,{tipo:'reserva',etapa:'resultado',...r,vagasAutorizadas,...extra})
}

test('8.16 padrão de quatro muda só com o pedido e respeita o número pedido',()=>{
  assert.equal(reservar(ativas(3)),undefined)
  assert.ok(reservar(ativas(4)))
  assert.equal(reservar(ativas(4),pedido(10)),undefined)
  assert.equal(reservar(ativas(9),pedido(10)),undefined)
  assert.ok(reservar(ativas(10),pedido(10)))
  assert.equal(reservar(ativas(14),pedido(15)),undefined)
  assert.ok(reservar(ativas(15),pedido(15)))
  assert.ok(reservar(ativas(9)))
})

for(const [nome,v] of Object.entries({
  dezesseis:pedido(16),quatro:pedido(4),zero:pedido(0),fração:pedido(10.5),texto:pedido('10'),
  'origem do agente':{...pedido(10),origem:'chat-1'},'sem origem':{desenvolvimento:10,prova:'chat/1'},
  'prova vazia':pedido(10,' '),'sem prova':{origem:'Operador',desenvolvimento:10},
  'campo extra':{...pedido(10),auditoria:9},nulo:null,lista:[10],número:10,
})) test('8.16 recusa pedido inválido: '+nome,()=>{
  assert.throws(()=>reservar(ativas(1),v),/pedido de vagas/)
})

test('8.16 auditoria de produto continua em três e recusa o pedido de desenvolvimento',()=>{
  const auditoriaProduto={avaliacao:'produto',rodada:1,origem:'Operador',prova:'pedido/123'}
  const refs={worktree:'copia-chat-1nova',branch:'ramo-chat-1nova',sha:'a'.repeat(40)}
  const abertas=ativas(3).map(r=>({...r,auditoriaProduto}))
  assert.ok(reservar(abertas,undefined,'chat-1',{auditoriaProduto,refs}))
  assert.equal(reservar(ativas(2).map(r=>({...r,auditoriaProduto})),undefined,'chat-1',{auditoriaProduto,refs}),undefined)
  assert.throws(()=>reservar([],pedido(10),'chat-1',{auditoriaProduto,refs}),/pedido de vagas/)
})

test('8.16 pedido não dispensa conflitos de cópia, ramo e executor',()=>{
  for(const conflito of [{executor:'agente-chat-1nova'},{refs:{...vaga('x',1).refs,worktree:'copia-chat-1nova'}},
    {refs:{...vaga('x',1).refs,branch:'ramo-chat-1nova'}}])
    assert.ok(reservar([...ativas(4),{...vaga('chat-2',9),...conflito}],pedido(10)))
})

const ids=Array.from({length:16},(_,i)=>'t'+String(i+1).padStart(2,'0'))
function fila(t,modulos=new URL('../payload/.reversa/central/',import.meta.url)) {
  const cwd=mkdtempSync(join(tmpdir(),'az816-'))
  t.after(()=>rmSync(cwd,{recursive:true,force:true}))
  for(const m of ['check','transition','rito','colaboracao']) copyFileSync(new URL(m+'.mjs',modulos),join(cwd,m+'.mjs'))
  const path=id=>join(cwd,id+'.json'), ler=id=>JSON.parse(readFileSync(path(id)))
  const salvar=o=>writeFileSync(path(o.id),JSON.stringify(o))
  const plano={plano:'demo',versao:'1'}
  for(const id of ids) salvar({id,estado:'aberta',tipo:'implementacao',rito:4,mudanca:'regra',tela:false,
    responsavel:'exec-'+id,objetivo:'Ensaio',etapa:'requirements',proxima:'Conferir',eventos:[],bloqueios:[],dependencias:[],decisoes:[],
    refs:{branch:'ramo-'+id,worktree:'copia-'+id,sha:null},continuidade:{...plano,prioridade:1,prova:'plano/'+id,historico:[]},
    colaboracao:[{evento:'abrir',autor:id==='t16'?'chat-2':'chat-1',plataforma:'claude',posicao:0,at:'2026-01-01T00:00:00.000Z',
      arquivos:['docs/'+id],modulos:[id],prova:'demo/'+id}]})
  const sha=(id,h='sha256',pre=b=>'')=>{const b=readFileSync(path(id));return createHash(h).update(pre(b)).update(b).digest('hex')}
  function run(args,op,rc) {
    const arquivos=Object.fromEntries(ids.map(id=>[id,sha(id,'sha1',b=>'blob '+b.length+'\0')]))
    const r=spawnSync(process.execPath,args,{cwd,encoding:'utf8',windowsHide:true,
      input:JSON.stringify({...plano,pausa:false,capacidade:{desenvolvimento:15,auditoria:3},fila:{pai:'a'.repeat(40),arquivos},...op})})
    assert.equal(r.status,rc,r.stderr||r.stdout)
    return rc===1?r.stderr:JSON.parse(r.stdout)
  }
  const reserva=(id,extra={},rc=0,autor='chat-1')=>run(['transition.mjs',id,sha(id)],{tipo:'reserva',autor,etapa:'requirements',
    acao:'req-'+id,skill:'reversa-requirements',executor:'exec-'+id,plataforma:'claude',modo:'subagentes',modelo:'demo',
    natureza:'rotina',esforco:'medio',proxima:'Conferir',acesso:{turno:'t',area:'copia-'+id,escrita:true,git:true,testes:true,prova:'acesso/'+id},...extra},rc)
  const ciclo=(extra={},rc=0)=>run(['check.mjs','--ciclo'],{autor:'chat-1',resumo:true,sessao:{autor:'chat-1',plataforma:'claude',
    intencao:'continuar',autorizadas:ids.slice(0,15).map(id=>({...plano,id,prova:'plano/'+id}))},...extra},rc)
  return {cwd,ler,salvar,run,reserva,ciclo}
}

test('8.16 a reserva grava o pedido, exige-o acima da quarta e o prende à conversa e à quantidade',t=>{
  const {ler,reserva}=fila(t)
  for(const id of ids.slice(0,4)) reserva(id)
  assert.equal(ler('t01').eventos[0].vagasAutorizadas,undefined)
  reserva('t05',{},1)
  assert.deepEqual(ler('t05').eventos,[])
  reserva('t05',{vagasAutorizadas:pedido(6,'chat/p')})
  assert.deepEqual(ler('t05').eventos[0].vagasAutorizadas,pedido(6,'chat/p'))
  assert.match(reserva('t06',{vagasAutorizadas:pedido(9,'chat/p')},1),/pedido de vagas/)
  assert.match(reserva('t16',{vagasAutorizadas:pedido(6,'chat/p')},1,'chat-2'),/pedido de vagas/)
  reserva('t06',{vagasAutorizadas:pedido(6,'chat/p')})
  reserva('t07',{vagasAutorizadas:pedido(6,'chat/p')},1)
  reserva('t07',{vagasAutorizadas:pedido(7,'chat/p2')})
  reserva('t08',{vagasAutorizadas:pedido(9,'chat/p3'),capacidade:{desenvolvimento:0,auditoria:0}},1)
})

test('8.16 consulta sugere até o limite autorizado, sem passar da capacidade informada',t=>{
  const {ciclo}=fila(t), total=extra=>ciclo(extra).ciclo.despachos.length
  assert.equal(total(),4)
  assert.equal(total({vagasAutorizadas:pedido(10)}),10)
  assert.equal(total({vagasAutorizadas:pedido(15)}),15)
  assert.equal(total({vagasAutorizadas:pedido(10),capacidade:{desenvolvimento:6,auditoria:0}}),6)
  assert.match(ciclo({vagasAutorizadas:pedido(16)},1),/pedido de vagas/)
})

test('8.16 pedido adulterado no histórico é recusado na leitura',t=>{
  const {ler,salvar,reserva,run}=fila(t)
  reserva('t01',{vagasAutorizadas:pedido(10)})
  const original=ler('t01')
  run(['check.mjs','t01'],{},2)
  for(const v of [pedido(40),{...pedido(10),origem:'chat-1'},null]) {
    const a=structuredClone(original)
    a.eventos[0].vagasAutorizadas=v
    salvar(a)
    assert.match(run(['check.mjs','t01'],{},1),/pedido de vagas/)
  }
})

test('8.16 pedido exige a identidade da conversa com mensagem clara',t=>{
  const {run,reserva}=fila(t), consulta=extra=>run(['check.mjs','--fila'],{vagasAutorizadas:pedido(10),...extra},extra.autor?0:1)
  assert.match(consulta({}),/Informe a conversa/)
  reserva('t01',{vagasAutorizadas:pedido(10)})
  assert.match(consulta({}),/Informe a conversa/)
  consulta({autor:'chat-1'})
})

test('8.16 a mesma prova com outra caixa não serve a outra conversa',t=>{
  const {reserva}=fila(t)
  reserva('t01',{vagasAutorizadas:pedido(10,'chat/p')})
  assert.match(reserva('t16',{vagasAutorizadas:pedido(10,' Chat/P ')},1,'chat-2'),/pedido de vagas/)
})

test('8.16 campo solto em outro evento não trava as conversas com pedido',t=>{
  const {ler,salvar,reserva}=fila(t)
  reserva('t01')
  const a=ler('t01')
  a.eventos.push({tipo:'relato',autor:'exec-t01',at:new Date().toISOString(),etapa:'requirements',acao:'req-t01',base:null,sha:null,
    situacao:'progresso',prova:'entrega/1',skill:'reversa-requirements',vagasAutorizadas:{}})
  salvar(a)
  reserva('t02',{vagasAutorizadas:pedido(10)})
})

test('8.17 fila vazia também recusa pedido de vagas inválido',t=>{
  const {cwd}=fila(t)
  for(const id of ids) rmSync(join(cwd,id+'.json'))
  const r=spawnSync(process.execPath,['check.mjs','--fila'],{cwd,encoding:'utf8',windowsHide:true,input:JSON.stringify({plano:'demo',versao:'1',pausa:false,
    autor:'chat-1',capacidade:{desenvolvimento:4,auditoria:0},vagasAutorizadas:pedido(16),fila:{pai:'a'.repeat(40),arquivos:{}}})})
  assert.equal(r.status,1); assert.match(r.stderr,/pedido de vagas/)
})
