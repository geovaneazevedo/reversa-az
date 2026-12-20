import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

function demo(t) {
  const cwd=mkdtempSync(join(tmpdir(),'az88-'))
  t.after(()=>rmSync(cwd,{recursive:true,force:true}))
  for (const m of ['check','transition','rito','colaboracao'])
    copyFileSync(new URL('../payload/.reversa/central/'+m+'.mjs',import.meta.url),join(cwd,m+'.mjs'))
  const plano={plano:'demo',versao:'1'}, ids=['a','b','c']
  const path=id=>join(cwd,id+'.json')
  const inicio=Date.UTC(2026,0,1)
  const ler=id=>JSON.parse(readFileSync(path(id)))
  const salvar=o=>writeFileSync(path(o.id),JSON.stringify(o))
  const autor='chat-1',plataforma='claude'
  for (const id of ids) salvar({id,estado:'aberta',tipo:'implementacao',rito:4,mudanca:'regra',tela:false,
    responsavel:'exec-'+id,objetivo:'Ensaio',etapa:'requirements',proxima:'Conferir',eventos:[],bloqueios:[],dependencias:[],decisoes:[],
    refs:{branch:'ramo-'+id,worktree:'copia-'+id,sha:null},
    continuidade:{...plano,prioridade:1,prova:'plano/'+id,historico:[]},
    colaboracao:[{evento:'abrir',autor,plataforma,posicao:0,at:new Date(inicio).toISOString(),arquivos:['docs/'+id],modulos:[id],prova:'demo/'+id}]})
  const sha=id=>createHash('sha256').update(readFileSync(path(id))).digest('hex')
  function run(args,op,s,rc){
    const arquivos={}
    for(const id of ids){
      const buf=readFileSync(path(id))
      arquivos[id]=createHash('sha1').update('blob '+buf.length+'\0').update(buf).digest('hex')
    }
    const clock='const n='+ (inicio+s*1000)+';globalThis.Date=class extends Date{constructor(...a){super(...(a.length?a:[n]))}static now(){return n}}'
    const r=spawnSync(process.execPath,['--import','data:text/javascript,'+encodeURIComponent(clock),...args],{cwd,
      input:JSON.stringify({autor,plataforma,...plano,pausa:false,capacidade:{desenvolvimento:1,auditoria:0},fila:{pai:'a'.repeat(40),arquivos},...op}),encoding:'utf8',windowsHide:true})
    assert.equal(r.status,rc,r.stderr||args.join(' '))
    if(rc!==1)return JSON.parse(r.stdout)
  }
  const sessao={autor,plataforma,intencao:'continuar',autorizadas:ids.slice(0,2).map(id=>({...plano,id,prova:'plano/'+id}))}
  const ciclo=(s=0,rc=0,op={},cmd='--ciclo')=>run(['check.mjs',cmd],{sessao,...op},s,rc)
  const gravar=(op,s=0,rc=0,base=sha('a'))=>run(['transition.mjs','a',base],{tipo:'continuidade',pergunta:'q1',motivo:'Teste de fluxo',proxima:'Rever',...op},s,rc)
  return {ciclo,gravar,ler,salvar,sessao,sha}
}
const q={evento:'pergunta',assunto:'tecnica',prova:'chat/1',opcoes:['A','B'],recomendada:'B'}
const auto={...q,padrao:'B',opcional:true,reversivel:true,baixoRisco:true,delegacao:'chat/d'}
const envio={evento:'pergunta',confirmar:true,prova:'chat/envio'}
const decisao={evento:'padrao',prova:'registro/2',conferencia:'chat/2'}

test('pergunta salva gera alternativas com exatamente uma recomendação e justificativa',t=>{
  const {gravar,ler}=demo(t)
  for(const extra of [{recomendada:undefined},{recomendada:'C'},{opcoes:['A','A']},{opcoes:['B']},
    {opcoes:['A (Recommended)','B']},{opcoes:['A (recomendado)','B']},{...auto,padrao:'A'}])gravar({...q,...extra},0,1)
  const r=gravar(q)
  assert.deepEqual(r.cartao.opcoes,['A','B (recomendado)'])
  assert.ok(r.cartao.motivo)
  assert.equal(ler('a').continuidade.historico[0].recomendada,'B')
})
test('outra tarefa autorizada avança e o encerramento é recusado até a reconferência',t=>{
  const {gravar,ciclo,sha,ler}=demo(t)
  gravar(auto)
  gravar(envio)
  const v=sha('a')
  const r=ciclo(59,3,{},'--parar')
  assert.deepEqual(r.elegiveis,['b'])
  assert.equal(r.ciclo.proxima,'b')
  assert.equal(r.ciclo.esperaMs,1000)
  assert.equal(r.ciclo.podeParar,false)
  assert.deepEqual(r.ciclo.reconferir,[])
  gravar(decisao,59,1)
  assert.deepEqual(ciclo(60).ciclo.reconferir,['a'])
  assert.equal(sha('a'),v)
  gravar(decisao,60)
  assert.equal(ciclo(61).ciclo.proxima,'a')
  assert.equal(ciclo(61).ciclo.decisoes[0].resposta,'B')
  gravar(decisao,61,1,v)
  assert.deepEqual(ler('a').continuidade.historico.map(e=>e.evento),['pergunta','tecnica','padrao'])
})
test('decisão de produto continua obrigatória e a sessão não herda outro plano',t=>{
  const {gravar,ciclo,sessao}=demo(t)
  gravar({...auto,assunto:'escopo'},0,1)
  gravar({...q,assunto:'escopo'})
  gravar(decisao,120,1)
  const op={sessao:{...sessao,autorizadas:sessao.autorizadas.slice(0,1)}}
  assert.equal(ciclo(120,2,op,'--parar').ciclo.podeParar,true)
  assert.deepEqual(ciclo(120,2,op).ciclo.reconferir,[])
  ciclo(0,1,{sessao:undefined})
  ciclo(0,1,{sessao:{...sessao,intencao:'consultar'}})
})
test('pausa, outra sessão, mudança de versão e resposta real prevalecem sobre o prazo',t=>{
  const {gravar,ciclo,sessao,ler,salvar}=demo(t)
  gravar(auto)
  gravar(envio)
  assert.deepEqual(ciclo(61,2,{pausa:true}).ciclo.reconferir,[])
  assert.deepEqual(ciclo(61,2,{autor:'outro',sessao:{...sessao,autor:'outro'}}).ciclo.reconferir,[])
  const a=ler('a')
  salvar({...a,refs:{...a.refs,sha:'e'.repeat(40)}})
  gravar(decisao,61,1)
  salvar(a)
  gravar({evento:'resposta',origem:'Operador',resposta:'A',prova:'chat/2'},62)
  gravar(decisao,63,1)
  assert.deepEqual(ciclo(64).ciclo.reconferir,[])
})
test('prazo futuro ou vencido mantém o ciclo mesmo sem outra tarefa disponível',t=>{
  const {gravar,ciclo,sessao}=demo(t)
  gravar(auto)
  gravar(envio)
  const op={sessao:{...sessao,autorizadas:sessao.autorizadas.slice(0,1)}}
  for(const s of [1,60,90])assert.equal(ciclo(s,3,op,'--parar').ciclo.podeParar,false)
  assert.equal(ciclo(20,2,op).ciclo.esperaMs,40000)
})

test('sem outra tarefa o relógio desperta para conferir, sem escrever uma decisão',t=>{
  const {gravar,ciclo,sessao,sha}=demo(t)
  gravar(auto)
  gravar(envio)
  const op={sessao:{...sessao,autorizadas:sessao.autorizadas.slice(0,1)}}
  const before=sha('a')
  const inicio=Date.now()
  const r=ciclo(59.85,3,op,'--aguardar')
  assert.equal(r.ciclo.reler,true)
  assert.ok(Date.now()-inicio>=145)
  assert.equal(sha('a'),before)
})
test('é preciso reconferir a sessão e respeitar uma alteração de titular',t=>{
  const {gravar,ciclo}=demo(t)
  gravar(auto)
  gravar(envio)
  gravar({...decisao,plataforma:'codex'},60,1)
  assert.deepEqual(ciclo(61).ciclo.reconferir,['a'])
})
test('acesso a uma pergunta antiga sem opções mantém o bloqueio',t=>{
  const {ler,salvar,ciclo}=demo(t)
  const a=ler('a')
  a.continuidade.historico.push({evento:'pergunta',pergunta:'antiga',autor:'chat-1',motivo:'Revisar',
    prova:'chat/0',proxima:'Conferir',versao:'1',etapa:'requirements',sha:null,at:new Date(Date.UTC(2026,0,1)).toISOString(),assunto:'escopo'})
  salvar(a)
  assert.deepEqual(ciclo(120).elegiveis,['b'])
})

test('uma falha de envio não inicia o relógio e o prazo conta da confirmação',t=>{
  const {gravar,ciclo}=demo(t)
  gravar(auto)
  gravar(decisao,65,1)
  assert.deepEqual(ciclo(70).ciclo.confirmarEnvio,['a'])
  gravar(envio,80)
  gravar(envio,81,1)
  gravar(decisao,139,1)
  assert.equal(ciclo(139).ciclo.esperaMs,1000)
  gravar(decisao,140)
})
test('preferência automática exige titular confirmado antes da pergunta',t=>{
  const {gravar,ler,salvar}=demo(t)
  const a=ler('a')
  delete a.colaboracao
  salvar(a)
  gravar(auto,0,1)
})
test('pendência com entrega corrigida ainda exige acompanhamento',t=>{
  const {gravar,ciclo,sessao}=demo(t)
  const e={etapa:'requirements',acao:'req',skill:'reversa-requirements'}
  gravar({...e,tipo:'reserva',executor:'exec-a',modelo:'demo',natureza:'rotina',esforco:'medio',
    acesso:{turno:'t',area:'copia-a',escrita:true,git:true,testes:true,prova:'teste/1'}})
  const entrega={...e,tipo:'relato',autor:'exec-a',situacao:'entrega',base:null,sha:null}
  gravar({...entrega,prova:'v1'},1,2)
  gravar({...e,tipo:'pendencia',prova:'ajustar'},2,2)
  gravar({...entrega,prova:'v2'},3,2)
  const op={sessao:{...sessao,autorizadas:sessao.autorizadas.slice(0,1)}}
  assert.deepEqual(ciclo(4,3,op,'--parar').ciclo.acompanhar,['a'])
})
test('a titular deve declarar o impacto antes do TDD em vez de encerrar',t=>{
  const {gravar,ciclo,sessao,ler,salvar}=demo(t)
  salvar({...ler('a'),politicaSelecao:'8.3'})
  for(const [etapa,nome] of Object.entries({requirements:'requirements',qualidade:'quality',esclarecimentos:'clarify',
      escopo:null,plano:'plan',acoes:'to-do',auditoria:'audit'})){
    if(!nome){gravar({tipo:'operador',etapa,origem:'Operador',prova:'escopo/1'});continue}
    const e={etapa,acao:etapa,skill:'reversa-'+nome}
    gravar({...e,tipo:'reserva',executor:'exec-a',modelo:'demo',natureza:etapa==='auditoria'?'auditoria':'rotina',esforco:'medio',
      ...(etapa==='auditoria'?{risco:'rotina',motivoRisco:'teste'}:{}),acesso:{turno:'t',area:'copia-a',escrita:true,git:true,testes:true,prova:'teste/'+etapa}})
    gravar({...e,tipo:'relato',autor:'exec-a',situacao:'entrega',base:null,sha:null,prova:'v1/'+etapa},0,2)
    gravar({...e,tipo:'retorno',executor:'exec-a',sha:null,provaEntrega:'v1/'+etapa,prova:'v2/'+etapa})
  }
  const op={sessao:{...sessao,autorizadas:sessao.autorizadas.slice(0,1)}}
  assert.deepEqual(ciclo(4,3,op,'--parar').ciclo.conferir,['a'])
})
