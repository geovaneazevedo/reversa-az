import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

function demo(t,plataforma='claude',ids=['a','b','c']) {
  const cwd=mkdtempSync(join(tmpdir(),'az88-'))
  t.after(()=>rmSync(cwd,{recursive:true,force:true}))
  for (const m of ['check','transition','rito','colaboracao'])
    copyFileSync(new URL('../payload/.reversa/central/'+m+'.mjs',import.meta.url),join(cwd,m+'.mjs'))
  const plano={plano:'demo',versao:'1'}
  const path=id=>join(cwd,id+'.json')
  const inicio=Date.UTC(2026,0,1)
  const ler=id=>JSON.parse(readFileSync(path(id)))
  const salvar=o=>writeFileSync(path(o.id),JSON.stringify(o))
  const autor='chat-1'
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
  return {ciclo,gravar,ler,salvar,sessao,sha,run}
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

// 8.12 mantém a reserva publicada e os dois eventos auditáveis da execução direta.
const etapa812={etapa:'requirements',acao:'req',skill:'reversa-requirements',executor:'chat-1'}
const reserva812={...etapa812,tipo:'reserva',modo:'direto',modelo:'demo',natureza:'rotina',esforco:'medio',
  acesso:{turno:'t',area:'copia-a',escrita:true,git:true,testes:true,prova:'acesso/1'}}
const par812={...etapa812,tipo:'entrega-direta',situacao:'entrega',base:null,sha:null,provaEntrega:'entrega/1',prova:'conferencia/1'}

test('8.12 uma publicação direta conserva relato, conferência e histórico equivalentes',t=>{
  const {gravar,ler,salvar,sha,run}=demo(t,'gemini')
  gravar(reserva812)
  const inicial=ler('a'),versao=sha('a')
  const r=gravar(par812,7)
  const final=ler('a')
  assert.equal(r.seguinte,'qualidade')
  assert.deepEqual(final.eventos.map(e=>e.tipo),['reserva','relato','recibo'])
  gravar(par812,8,1,versao)
  gravar(par812,8,1)
  assert.deepEqual(ler('a'),final)
  const tempos=run(['check.mjs','--tempos','a'],{},10,0)
  assert.deepEqual(tempos.etapas,[{etapa:'requirements',execucaoMs:7000,conferenciaMs:0}])
  assert.ok(!JSON.stringify(tempos).includes('entrega/1'))
  salvar(inicial)
  gravar({...par812,tipo:'relato',prova:par812.provaEntrega},7,2)
  gravar({...par812,tipo:'retorno'},7)
  assert.deepEqual(ler('a'),final)
})

test('8.12 par inválido não grava nem o primeiro evento',t=>{
  const {gravar,sha}=demo(t,'gemini')
  gravar(par812,1,1)
  gravar(reserva812)
  const v=sha('a')
  for(const extra of [{pausa:true},{fila:{}},{versao:'outra'},{autor:'outro'},{executor:'outro'},
    {plataforma:'codex'},{prova:par812.provaEntrega},{provaEntrega:''},{situacao:'progresso'},
    {sha:'a'.repeat(40)},{etapa:'revisao'},{acao:'outra'},{skill:'reversa-coding'},{veredito:'aprovado'}]){
    gravar({...par812,...extra},2,1)
    assert.equal(sha('a'),v)
  }
})

test('8.12 entrega de subagente tem prioridade sem recibo automático nem acesso de outra sessão',t=>{
  const {gravar,ciclo,sessao,sha}=demo(t)
  const e={...reserva812,executor:'exec-a',modo:'subagentes'}
  gravar(e)
  gravar({...par812,executor:'exec-a'},1,1)
  gravar({...par812,autor:'exec-a',executor:'exec-a',tipo:'relato',prova:'entrega/1'},2,2)
  const antes=sha('a')
  const r=ciclo(3,0,{resumo:true})
  assert.deepEqual(r.ciclo.retornos,[{id:'a',etapa:'requirements',acao:'req'}])
  assert.deepEqual(r.ciclo.acompanhar,['a'])
  assert.equal(r.ciclo.proxima,'b')
  assert.deepEqual(r.tarefas.map(t=>t.id),['a','b'])
  assert.equal(r.recomendacao.id,'b')
  assert.ok(!JSON.stringify(r).includes('entrega/1'))
  assert.equal(ciclo(4,2,{pausa:true}).ciclo.retornos.length,0)
  assert.equal(ciclo(4,2,{sessao:{...sessao,autor:'outro'},autor:'outro'}).ciclo.retornos.length,0)
  assert.equal(ciclo(4,0,{sessao:{...sessao,autorizadas:sessao.autorizadas.slice(1)}}).ciclo.retornos.length,0)
  assert.equal(sha('a'),antes)
})

test('8.12 entrega pronta interrompe a espera técnica sem encurtar prazo nem aceitar a revisão',t=>{
  const {gravar,ler,salvar,run,sessao}=demo(t)
  gravar(auto)
  gravar(envio)
  const b=ler('b'), at=new Date(Date.UTC(2026,0,1)).toISOString()
  const e={at,etapa:'requirements',acao:'req',skill:'reversa-requirements',base:null}
  b.eventos.push({...e,tipo:'reserva',autor:'chat-1',executor:'exec-b',plataforma:'claude',modelo:'demo'},
    {...e,tipo:'relato',autor:'exec-b',situacao:'entrega',sha:null,prova:'entregue'})
  salvar(b)
  const r=run(['check.mjs','--aguardar'],{sessao},59,2)
  assert.equal(r.ciclo.esperaMs,1000)
  assert.equal(r.ciclo.retornos[0].id,'b')
  assert.equal(r.ciclo.podeParar,false)
  assert.deepEqual(ler('b'),b)
})

test('8.12 preserva a análise global, o limite de etapas e a espera por autorização',t=>{
  const {gravar,ler,salvar,sha,ciclo}=demo(t,'gemini')
  gravar(reserva812)
  const b=ler('b')
  b.colaboracao[0].arquivos=['docs/a']
  salvar(b)
  const v=sha('a')
  gravar(par812,1,1)
  assert.equal(sha('a'),v)
  b.colaboracao[0].arquivos=['docs/b']
  salvar(b)
  gravar(par812,1)
  for(const [etapa,nome] of [['qualidade','quality'],['esclarecimentos','clarify']]){
    const e={etapa,acao:etapa,skill:'reversa-'+nome}
    gravar({...reserva812,...e},2)
    gravar({...par812,...e,provaEntrega:'prova/'+nome,prova:'conferida/'+nome},2)
  }
  assert.equal(ciclo(3,0,{resumo:true}).tarefas[0].motivo,'Aguardar aceite de Operador')
  gravar({...par812,etapa:'escopo'},3,1)
  assert.equal(ler('a').eventos.length,9)
  salvar({...ler('c'),estado:'invalido'})
  ciclo(4,1,{resumo:true})
})

for(const plataforma of ['claude','codex']){
  test('8.13 '+plataforma+' só delega execução com identidade distinta e mantém decisões e recibos',t=>{
    const {gravar,ler,salvar,sha,ciclo}=demo(t,plataforma)
    const b=ler('b')
    b.colaboracao[0].autor='outra-titular'
    salvar(b)
    const v=sha('a')
    for(const extra of [{},{modo:undefined},{modo:'subagentes'},{executor:'chat-1 ',modo:undefined},
      ...['CHAT-1','CHAT_1','outra-titular','az89-claude','az89-codex','exec a','-agente'].map(executor=>({executor,modo:'subagentes'}))]){
      gravar({...reserva812,...extra},0,1)
      assert.equal(sha('a'),v)
    }
    gravar({...reserva812,executor:'exec-a',modo:'subagentes'})
    gravar({...par812,tipo:'relato',situacao:'entrega',executor:'exec-a'},1,1)
    gravar({...par812,tipo:'relato',autor:'exec-a',executor:'exec-a',prova:par812.provaEntrega},1,2)
    gravar({...par812,tipo:'retorno',executor:'exec-a'},2)
    assert.equal(ciclo(3).ciclo.despachos[0].modeloSugerido,plataforma==='claude'?'Sonnet 5.6':'Sol 6.1')
  })

  test('8.13 '+plataforma+' reconhece reserva direta histórica, sem liberar ação seguinte direta',t=>{
    const {gravar,ler,salvar,sha}=demo(t,plataforma)
    const a=ler('a')
    a.eventos.push({...reserva812,autor:'chat-1',plataforma,base:null,at:new Date(Date.UTC(2026,0,1)).toISOString()})
    salvar(a)
    gravar(par812,1)
    assert.deepEqual(ler('a').eventos[0],a.eventos[0])
    const v=sha('a')
    const e={...reserva812,acao:'q',etapa:'qualidade',skill:'reversa-quality'}
    gravar(e,2,1)
    assert.equal(sha('a'),v)
    gravar({...e,modo:undefined,executor:'exec-a'},2)
  })

  test('8.13 '+plataforma+' planeja frentes em ordem sem reservar nem cruzar acesso, autorização e vagas',t=>{
    const ids=Array.from('abcdefghij')
    const {ciclo,sessao,ler,salvar,sha,gravar}=demo(t,plataforma,ids)
    for(const id of ids){
      const a=ler(id)
      if(id>='g'){
        a.tipo='comando'
        a.rito=3
        a.etapa='resultado'
        a.refs.sha='b'.repeat(40)
        a.continuidade.auditoriaProduto={origem:'Operador',prova:'demo/pedido',avaliacao:'demo',rodada:1}
      }
      if(id==='b')a.continuidade.prioridade=0
      salvar(a)
    }
    const opts={capacidade:{desenvolvimento:9,auditoria:9},resumo:true,
      sessao:{...sessao,autorizadas:ids.map(id=>({id,plano:'demo',versao:'1',prova:'plano/'+id}))}}
    const plano=()=>ciclo(0,0,opts).ciclo.despachos
    const antes=ids.map(sha)
    assert.deepEqual(plano().map(d=>d.id),Array.from('bacdghi'))
    assert.ok(plano().every(d=>d.modo==='subagentes' && d.modeloSugerido===(plataforma==='claude'?'Opus 5.6':'Astra 6.3')))
    assert.deepEqual(ids.map(sha),antes)
    assert.deepEqual(ciclo(0,2,{...opts,pausa:true}).ciclo.despachos,[])
    assert.deepEqual(ciclo().ciclo.despachos.map(d=>d.id),['b'])
    for(const [id,field] of [['a','branch'],['c','worktree']]){
      const a=ler(id)
      a.refs[field]=ler('b').refs[field]
      salvar(a)
    }
    assert.deepEqual(plano().map(d=>d.id),Array.from('bdefghi'))
    for(const id of ['a','b','c'])salvar({...ler(id),responsavel:'chat-1'})
    gravar({...reserva812,executor:'exec-a',modo:'subagentes'})
    assert.deepEqual(plano().map(d=>d.id),Array.from('cdeghi'))
    assert.deepEqual(ciclo(0,0,{...opts,capacidade:{desenvolvimento:1,auditoria:1}}).ciclo.despachos.map(d=>d.id),['c','g'])
  })
}

const delegada813={...reserva812,modo:'subagentes',executor:'exec-a',
  acesso:{...reserva812.acesso,prova:'acesso/2'}}
test('8.13 impedimento direto legado só vira delegação na mesma ação com acesso reconferido',t=>{
  const {ler,salvar,sha,gravar}=demo(t)
  const a=ler('a')
  a.estado='aguardando'
  a.bloqueios=['Acesso da sessão pendente']
  const evento={...etapa812,tipo:'impedimento',autor:'chat-1',at:new Date(Date.UTC(2026,0,1)).toISOString(),
    prova:'acesso/1',proxima:'Conferir acesso',faltas:['escrita'],
    escopo:{modo:'direto',plataforma:'claude',modelo:'demo',natureza:'rotina',esforco:'medio',
      skill:'reversa-requirements',area:'copia-a',branch:'ramo-a',base:null,git:true,testes:true}}
  a.eventos.push(evento)
  salvar(a)
  const v=sha('a')
  for(const extra of [reserva812,{acao:'outra'},{autor:'outra'},{plataforma:'codex'},{modo:undefined},
    {acesso:{...delegada813.acesso,escrita:false}},{acesso:{...delegada813.acesso,git:'dispensado'}},
    {modelo:'outro'},{executor:'chat-1'}]){
    gravar({...delegada813,...extra},1,1)
    assert.equal(sha('a'),v)
  }
  gravar({...delegada813,acesso:reserva812.acesso},1,2)
  assert.equal(sha('a'),v)
  for(const campo of ['branch','base','area']){
    salvar({...a,eventos:[{...evento,escopo:{...evento.escopo,[campo]:'d'.repeat(40)}}]})
    gravar(delegada813,1,1)
  }
  salvar(a)
  gravar(delegada813,1)
  const final=ler('a')
  assert.deepEqual(final.eventos[0],evento)
  assert.equal(final.eventos[1].executor,'exec-a')
  assert.deepEqual(final.bloqueios,[])
})

test('8.13 titular anterior de tarefa ainda aberta é protegida mesmo com a última ação encerrada',t=>{
  const {ler,salvar,gravar,sha}=demo(t)
  const b=ler('b'),autor='titular-b',at=new Date(Date.UTC(2026,0,1)).toISOString()
  delete b.colaboracao
  b.eventos.push({...reserva812,autor,executor:autor,at,plataforma:'claude',base:null},
    {...par812,tipo:'relato',autor,executor:autor,at,prova:'entrega/1'},
    {...par812,tipo:'recibo',autor,executor:autor,at,proxima:'Conferir'})
  salvar(b)
  const v=sha('a')
  gravar({...delegada813,executor:autor},0,1)
  assert.equal(sha('a'),v)
  gravar(delegada813)
})

test('8.13 uma credencial sintética não é uma identidade de subagente',t=>{
  const {gravar,sha}=demo(t,'codex')
  const v=sha('a')
  gravar({...delegada813,executor:'gh'+'p_'+'x'.repeat(36)},0,1)
  assert.equal(sha('a'),v)
})

test('8.13 titular de outra conversa não pode ocupar uma indicação de auditoria',t=>{
  const {ler,salvar,ciclo,sessao}=demo(t)
  const b=ler('b')
  b.colaboracao[0].autor='outro'
  salvar(b)
  for(const id of ['a','c']){
    const a=ler(id)
    a.tipo='comando'
    a.rito=3
    a.etapa='resultado'
    a.refs.sha='b'.repeat(40)
    a.continuidade.auditoriaProduto={origem:'Operador',prova:'demo/pedido',avaliacao:'demo',rodada:1}
    if(id==='a') a.responsavel='outro'
    salvar(a)
  }
  const opts={capacidade:{desenvolvimento:1,auditoria:1},sessao:{...sessao,
    autorizadas:[...sessao.autorizadas,{id:'c',plano:'demo',versao:'1',prova:'plano/c'}]}}
  const r=ciclo(0,0,opts)
  assert.equal(r.ciclo.proxima,'c')
  assert.deepEqual(r.elegiveis,['c'])
  assert.deepEqual(r.ciclo.despachos.map(d=>d.id),['c'])
})
