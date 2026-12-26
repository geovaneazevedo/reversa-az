import test from 'node:test'
import assert from 'node:assert/strict'
import { aberta, bancada, pedido, plano, tarefa } from './apoio817.mjs'

const dono=(id,autor,extra={})=>tarefa(id,{colaboracao:aberta(id,autor),
  pedidos:[{...pedido(autor+'/pedido'),conversa:autor,plataforma:'claude',at:'2026-01-01T00:00:00.000Z'}],...extra})
const ciclo=(b,autorizadas,rc=0,autor='chat-1')=>b.run(['check.mjs','--ciclo'],{autor,resumo:true,
  sessao:{autor,plataforma:'claude',intencao:'continuar',autorizadas:autorizadas.map(a=>({...plano,prova:'plano/'+a.id,...a}))}},rc)
// Tarefa pronta para fechar, com o histórico mínimo de um comando.
const noFecho=(id,autor='chat-1')=>dono(id,autor,{ciclo:undefined})

test('8.17 abrir exige o pedido feito nesta conversa e o grava com autoria',t=>{
  const b=bancada(t,[tarefa('a')])
  assert.match(b.abrir('a','chat-1',{},1),/pedido do operador/i)
  for(const p of [pedido('p',{origem:'chat-1'}),pedido(''),{...pedido('p'),resumo:''},pedido('p',{extra:1}),pedido('p',{resumo:'fale com ana@exemplo.com'})])
    assert.match(b.abrir('a','chat-1',{pedido:p},1),/pedido do operador/i)
  b.abrir('a','chat-1',{pedido:pedido()})
  const [p]=b.ler('a').pedidos
  assert.equal(p.conversa,'chat-1'); assert.equal(p.plataforma,'claude'); assert.equal(p.resumo,'Ajustar a cor do botão')
  assert.equal(b.ler('a').colaboracao[0].pedido,undefined)
})

test('8.17 a prova de uma conversa não abre tarefa em outra, mas serve a várias da mesma',t=>{
  const b=bancada(t,[tarefa('a'),tarefa('b'),tarefa('c')])
  b.abrir('a','chat-1',{pedido:pedido()})
  assert.match(b.abrir('b','chat-2',{pedido:pedido('Chat-1/Pedido-1')},1),/outra conversa/i)
  b.abrir('b','chat-1',{pedido:pedido()})
  b.abrir('c','chat-2',{pedido:pedido('chat-2/x')})
})

test('8.17 entrada nova exige pedido e tarefa antiga continua com a titular',t=>{
  const b=bancada(t,[tarefa('velha',{colaboracao:aberta('velha','chat-1')})])
  const criar=(p,rc)=>b.mudar('nova',{tipo:'entrada',autor:'chat-1',plataforma:'claude',tarefa:tarefa('nova'),...(p&&{pedido:p})},rc)
  assert.match(criar(undefined,1),/pedido do operador/i)
  criar(pedido(),0)
  assert.equal(b.ler('nova').pedidos[0].conversa,'chat-1')
  assert.match(b.abrir('nova','chat-2',{},1),/pedido do operador/i)
  b.abrir('nova','chat-1')
  assert.equal(b.ler('nova').pedidos.length,1)
  b.reservar('velha')
})

test('8.17 ciclo oferece só o que esta conversa recebeu, mesmo com autorização copiada',t=>{
  const b=bancada(t,[dono('minha','chat-1'),dono('alheia','chat-2'),tarefa('livre')])
  const r=ciclo(b,[{id:'minha'},{id:'livre'},{id:'alheia'}])
  assert.deepEqual(r.elegiveis,['minha'])
  assert.match(r.tarefas.find(x=>x.id==='livre').motivo,/pedido/i)
  assert.deepEqual(ciclo(b,[{id:'livre',pedido:pedido('chat-1/novo')}]).elegiveis,['livre'])
  assert.deepEqual(ciclo(b,[{id:'livre',pedido:pedido('chat-2/pedido')}],2).elegiveis,[])
})

test('8.17 minhas mostra só o escopo e avisa quando terminou',t=>{
  const b=bancada(t,[dono('minha','chat-1'),dono('alheia','chat-2'),tarefa('livre')])
  const r=b.run(['escopo.mjs','--minhas','chat-1'],{})
  assert.deepEqual(r.tarefas.map(x=>x.id),['minha'])
  assert.equal(r.terminado,false)
  assert.doesNotMatch(JSON.stringify(r),/alheia|livre/)
  const vazio=b.run(['escopo.mjs','--minhas','chat-9'],{})
  assert.deepEqual([vazio.tarefas,vazio.terminado],[[],false])
})

test('8.17 terminado exige tudo concluído e devolve as pendências registradas',t=>{
  const fim={estado:'concluida',tipo:'comando',rito:3,mudanca:undefined,etapa:'resultado',decisoes:['ok'],refs:{branch:'r',worktree:'w',sha:'a'.repeat(40)},
    eventos:[{tipo:'prova',autor:'x',at:'2026-01-02T00:00:00.000Z',etapa:'resultado',prova:'ok',sha:'a'.repeat(40)}],
    pendencias:[{descricao:'Ligar para clientes',decisao:'Aguardar o operador'}]}
  const b=bancada(t,[dono('minha','chat-1',fim),tarefa('livre')])
  const r=b.run(['escopo.mjs','--minhas','chat-1'],{})
  assert.equal(r.terminado,true)
  assert.equal(r.pendencias[0].descricao,'Ligar para clientes')
  assert.deepEqual(ciclo(b,[{id:'minha'}],2).elegiveis,[])
})

test('8.17 projeto classifica e busca acha pelo assunto sem escolher no empate',t=>{
  const b=bancada(t,[dono('t1','chat-1',{objetivo:'Cotação com vários carros'}),dono('t2','chat-2',{objetivo:'Cotação por cômodo'}),
    tarefa('t3',{objetivo:'Página antiga'})])
  b.reservar('t1')
  const p=b.run(['escopo.mjs','--projeto'],{})
  assert.equal(p.andamento[0].id,'t1'); assert.equal(p.paradas[0].id,'t2'); assert.equal(p.livres[0].id,'t3'); assert.deepEqual(p.aguardando,[])
  const busca=s=>b.run(['escopo.mjs','--buscar',s],{})
  assert.deepEqual(busca('cotacao CARRO').map(x=>x.id),['t1'])
  assert.deepEqual(busca('cotação').map(x=>x.id).sort(),['t1','t2'])
  assert.deepEqual(busca('pagina antiga').map(x=>x.id),['t3'])
  assert.deepEqual(busca('inexistente'),[])
})

test('8.17 relato de tarefa com pedido traz o ponto de retomada',t=>{
  const b=bancada(t,[dono('a','chat-1'),tarefa('antiga',{colaboracao:aberta('antiga','chat-1')})])
  const ponto={feito:'Requisitos escritos',falta:'Plano',decisoes:'Nenhuma',pasta:'copia-a',ramo:'ramo-a',commit:null}
  b.reservar('a'); b.reservar('antiga')
  assert.match(b.relatar('a',{},1),/ponto de retomada/i)
  assert.match(b.relatar('a',{ponto:{...ponto,falta:''}},1),/ponto de retomada/i)
  assert.match(b.relatar('a',{ponto:{...ponto,feito:'password=abc'}},1),/ponto de retomada/i)
  b.relatar('a',{ponto})
  b.relatar('antiga')
  assert.deepEqual(b.ler('a').eventos.at(-1).ponto,ponto)
  assert.deepEqual(b.run(['escopo.mjs','--minhas','chat-1'],{}).tarefas.find(x=>x.id==='a').ponto,ponto)
})

// Histórico completo até o fecho, sem colaboração, para exercitar só a regra das pendências.
function ateFecho(id) {
  const sha='b'.repeat(40), base='a'.repeat(40); let n=0, atual=base
  const at=()=>new Date(Date.UTC(2026,0,1,0,0,n++)).toISOString(), ev=[]
  const nomes={requirements:'requirements',qualidade:'quality',esclarecimentos:'clarify',plano:'plan',acoes:'to-do',auditoria:'audit',tdd:'tdd',implementacao:'coding',adendo:'sync'}
  for(const etapa of ['requirements','qualidade','esclarecimentos','escopo','plano','acoes','auditoria','tdd','implementacao','impacto','regressao','adendo','candidato','testes','revisao','ci']) {
    const comum={autor:'chat-1',etapa,proxima:'x'}
    if(etapa==='escopo') { ev.push({...comum,at:at(),tipo:'operador',origem:'Operador',prova:'ok/escopo'}); continue }
    if(etapa==='candidato') { ev.push({...comum,at:at(),tipo:'candidato',sha,prova:'c'}); atual=sha; continue }
    const acao='z-'+etapa, executor=etapa==='revisao'?'revisor':'exec-'+id, skill=nomes[etapa]?'reversa-'+nomes[etapa]:'controle-'+etapa
    const prova=(etapa==='tdd'?'vermelho: ':'entrega ')+etapa
    ev.push({...comum,at:at(),tipo:'reserva',acao,executor,base:atual,skill,plataforma:'claude',modelo:'demo'})
    ev.push({at:at(),tipo:'relato',autor:executor,etapa,acao,base:atual,sha:atual,situacao:'entrega',prova,skill,
      ...(etapa==='testes'&&{comando:'node --test',total:3}),...(etapa==='revisao'&&{veredito:'aprovado'})})
    ev.push({...comum,at:at(),tipo:'recibo',acao,sha:atual,prova:'recibo '+etapa,provaEntrega:prova})
  }
  return tarefa(id,{eventos:ev,etapa:'ci',decisoes:['ok'],refs:{branch:'r',worktree:'w',sha}})
}

test('8.17 fechar exige declarar as pendências, cada uma com sucessora existente ou decisão',t=>{
  const b=bancada(t,[ateFecho('a'),tarefa('seguinte')])
  const fechar=(pendencias,rc=0)=>b.mudar('a',{tipo:'fechar',autor:'chat-1',etapa:'fecho',proxima:'Nada',prova:'merge/1',pendencias},rc)
  for(const p of [undefined,{},[{descricao:'x'}],[{descricao:'',sucessora:'seguinte'}],[{descricao:'x',sucessora:'não-existe'}],
    [{descricao:'x',sucessora:'a'}],[{descricao:'x',decisao:' '}],[{descricao:'x',decisao:'sim',outro:1}],['T021']])
    assert.match(fechar(p,1),/pend[eê]ncia/i)
  const lista=[{descricao:'T021 a T024',sucessora:'seguinte'},{descricao:'Ligar a tela',decisao:'Operador deixou para janeiro'}]
  fechar(lista)
  assert.equal(b.ler('a').estado,'concluida')
  assert.deepEqual(b.ler('a').pendencias,lista)
  b.run(['check.mjs','a'],{})
})

test('8.17 fechar aceita a declaração de que nada resta e a leitura aceita fecho antigo',t=>{
  const b=bancada(t,[ateFecho('a')])
  b.mudar('a',{tipo:'fechar',autor:'chat-1',etapa:'fecho',proxima:'Nada',prova:'merge/1',pendencias:[]})
  const o=b.ler('a'); assert.deepEqual(o.pendencias,[]); delete o.pendencias; b.salvar(o)
  b.run(['check.mjs','a'],{})
})

test('8.17 rito expresso encurta o pedido simples, mantém prova, revisão e CI, e recusa regra, tela e refatoração',async()=>{
  const {conferirRito}=await import('../payload/.reversa/central/rito.mjs')
  const curto=['requirements','escopo','tdd','implementacao','candidato','testes','revisao','ci']
  const monta=(etapas,extra={})=>{ const o=ateFecho('a'); o.eventos=o.eventos.filter(e=>etapas.includes(e.etapa)); return {...o,mudanca:'defeito',expresso:true,...extra} }
  assert.equal(conferirRito(monta(curto)).seguinte,'fecho')
  assert.equal(conferirRito(monta(curto.slice(0,-1))).seguinte,'ci')
  for(const falta of ['tdd','testes','revisao']) assert.throws(()=>conferirRito(monta(curto.filter(e=>e!==falta))),/fora de ordem/i)
  for(const extra of [{mudanca:'regra'},{mudanca:'refatoracao'},{tela:true},{expresso:'sim'}]) assert.throws(()=>conferirRito(monta(curto,extra)),/expresso/i)
  assert.throws(()=>conferirRito({...monta(curto),expresso:undefined}),/fora de ordem/i)
})
