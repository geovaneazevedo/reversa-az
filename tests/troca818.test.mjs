import test from 'node:test'
import assert from 'node:assert/strict'
import { aberta, bancada, exec, haMin, pedido, tarefa } from './apoio817.mjs'

const nova='chat-2', dest={autor:nova,plataforma:'codex'}, copia={pasta:'copia-nova',ramo:'codex/a-nova'}
const avisar=(b,extra={},rc=0)=>b.colaborar('a',{evento:'pedir',autor:nova,plataforma:'codex',chave:'troca',destino:dest,imediato:true,
  motivo:'Ordem do operador',origem:'Operador',prova:'troca/1',pedido:pedido('chat-2/assuma'),...extra},rc)
const assumir=(b,extra={},rc=0)=>b.colaborar('a',{evento:'retomar',autor:nova,plataforma:'codex',chave:'troca',copia,
  sinais:{ultima:haMin(0),agentes:1,maquina:'local',conferencia:'Pasta e commits conferidos'},prova:'troca/2',...extra},rc)
const ativa=t=>{ const b=bancada(t,[tarefa('a',{colaboracao:aberta('a','chat-1')}),tarefa('b',{colaboracao:aberta('b','chat-3')})]); b.reservar('a'); return b }
const ponto=(extra={})=>({feito:'Requisitos',falta:'Plano',decisoes:'Nenhuma',pasta:'copia-a',ramo:'ramo-a',commit:null,...extra})
const editar=(b,f)=>{ const o=b.ler('a'); f(o); b.salvar(o) }

test('8.18 ordem do operador troca na hora mesmo com a titular ativa, entre plataformas',t=>{
  const b=ativa(t); avisar(b); assumir(b)
  const o=b.ler('a'), r=b.run(['check.mjs','a'],{},2)
  assert.deepEqual(r.colaboracao.titular,dest)
  assert.deepEqual(r.canceladas,['req-a']); assert.deepEqual(r.pendentes,[])
  assert.equal(o.refs.worktree,copia.pasta); assert.equal(o.refs.branch,copia.ramo)
  assert.ok(r.colaboracao.avisos.some(a=>a.evento==='retomar'&&a.sessao==='chat-1'&&a.destinatario==='claude'))
  assert.equal(o.pedidos.at(-1).conversa,nova); assert.equal(o.pedidos.at(-1).aviso,undefined)
})

test('8.18 depois da troca a conversa antiga e o executor dela não gravam mais',t=>{
  const b=ativa(t); avisar(b); assumir(b)
  const antes=b.ler('a')
  assert.equal(typeof b.relatar('a',{},1),'string')
  assert.equal(typeof b.reservar('a','chat-1',{acao:'req-2'},1),'string')
  assert.equal(typeof b.colaborar('a',{evento:'recursos',autor:'chat-1',arquivos:['docs/a'],modulos:[],prova:'r/1'},1),'string')
  assert.deepEqual(b.ler('a'),antes)
  b.colaborar('a',{evento:'recursos',autor:nova,plataforma:'codex',arquivos:['docs/a'],modulos:['a'],prova:'r/2'})
})

for(const [nome,op] of [
  ['sem pedido do operador',{pedido:undefined}],
  ['pedido de outra origem',{pedido:pedido('chat-2/x',{origem:'Agente'})}],
  ['aviso sem a origem do operador',{origem:'Agente'}],
  ['marca que não é verdadeira',{imediato:'sim'}],
]) test('8.18 troca imediata recusada: '+nome,t=>{
  const b=ativa(t), antes=b.ler('a'); avisar(b,op,1); assert.deepEqual(b.ler('a'),antes)
})

test('8.18 pedido já usado não autoriza outra troca',t=>{
  const b=ativa(t); avisar(b); assumir(b)
  avisar(b,{autor:'chat-1',plataforma:'claude',destino:{autor:'chat-1',plataforma:'claude'},chave:'volta',prova:'troca/3'},1)
})

for(const [nome,op] of [
  ['sem a cópia própria',{copia:undefined}],
  ['na pasta antiga',{copia:{...copia,pasta:'COPIA-A'}}],
  ['no ramo antigo',{copia:{...copia,ramo:'ramo-a'}}],
  ['na pasta de outra tarefa',{copia:{...copia,pasta:'copia-b'}}],
  ['no ramo de outra tarefa',{copia:{...copia,ramo:'refs/heads/ramo-b'}}],
  ['com campo a mais na cópia',{copia:{...copia,outro:'x'}}],
  ['sem conferência',{sinais:{ultima:null,agentes:0,maquina:'local',conferencia:''}}],
]) test('8.18 assumir recusado: '+nome,t=>{
  const b=ativa(t); avisar(b); const antes=b.ler('a'); assumir(b,op,1); assert.deepEqual(b.ler('a'),antes)
})

test('8.18 cópia própria só entra na troca imediata',t=>{
  const b=ativa(t); avisar(b,{imediato:undefined}); assumir(b,{},1)
  editar(b,o=>{ for(const e of o.eventos) e.at=haMin(40); o.colaboracao.at(-1).at=haMin(5) })
  const sinais={ultima:haMin(30),agentes:0,maquina:'local',conferencia:'Conferido'}
  assert.match(assumir(b,{sinais},1),/c[óo]pia/i)
  assumir(b,{sinais,copia:undefined})
  assert.equal(b.ler('a').refs.worktree,'copia-a')
})

test('8.18 ordem do operador vence um aviso recente e a oferta feita a outra conversa',t=>{
  const outro={autor:'chat-4',plataforma:'claude'}
  const b=bancada(t,[tarefa('a',{colaboracao:aberta('a','chat-1')})])
  b.colaborar('a',{evento:'pedir',autor:'chat-1',chave:'oferta',destino:outro,motivo:'Passar',prova:'o/1'})
  b.colaborar('a',{evento:'entregar',autor:'chat-1',chave:'oferta',feito:'x',pendencias:'y',referencia:'z',prova:'o/2'})
  avisar(b); assumir(b)
  const v=b.run(['check.mjs','a'],{},0).colaboracao
  assert.equal(v.titular.autor,nova)
  assert.ok(v.avisos.some(a=>a.sessao==='chat-4'&&a.chave==='troca'))
})

test('8.18 efeito externo declarado segura a troca até novo ponto ou confirmação',t=>{
  const b=ativa(t)
  b.relatar('a',{situacao:'progresso',prova:'prog/1',ponto:ponto({efeito:'Mudança no banco de teste'})})
  avisar(b); const antes=b.ler('a')
  assert.match(assumir(b,{},1),/efeito externo.*banco de teste/i)
  assert.deepEqual(b.ler('a'),antes)
  assumir(b,{sinais:{ultima:null,agentes:0,maquina:'local',conferencia:'Banco conferido',efeito:'prog/1',confirmacao:'chat-2/confirmo'}})
  const c=ativa(t)
  c.relatar('a',{situacao:'progresso',prova:'prog/1',ponto:ponto({efeito:'Mudança no banco'})})
  c.relatar('a',{situacao:'progresso',prova:'prog/2',ponto:ponto()})
  avisar(c); assumir(c)
})

test('8.18 a retomada comum continua com as mesmas esperas',t=>{
  const b=ativa(t); avisar(b,{imediato:undefined})
  assert.match(assumir(b,{copia:undefined},1),/atividade recente|dois minutos/i)
})

test('8.18 ponto exige decisões e vale também no relato de progresso',t=>{
  const b=ativa(t); editar(b,o=>{ o.pedidos=[{...pedido(),conversa:'chat-1',plataforma:'claude',at:haMin(5)}] })
  const { decisoes, ...antigo }=ponto()
  assert.match(b.relatar('a',{ponto:antigo},1),/decis/i)
  assert.match(b.relatar('a',{situacao:'progresso',prova:'p/1'},1),/ponto de retomada/i)
  assert.match(b.relatar('a',{situacao:'progresso',prova:'p/1',ponto:ponto({efeito:''})},1),/ponto de retomada/i)
  b.relatar('a',{situacao:'progresso',prova:'p/1',ponto:ponto()})
  b.relatar('a',{ponto:ponto()})
  assert.equal(b.ler('a').eventos.at(-1).ponto.decisoes,'Nenhuma')
})

test('8.18 ciclo lembra a reserva sem ponto há mais de trinta minutos',t=>{
  const b=ativa(t); editar(b,o=>{ o.pedidos=[{...pedido(),conversa:'chat-1',plataforma:'claude',at:haMin(5)}] })
  const ciclo=()=>b.run(['check.mjs','--ciclo'],{resumo:true,plano:undefined,versao:undefined,planos:[{plano:'demo',versao:'1'}],
    sessao:{autor:'chat-1',plataforma:'claude',intencao:'continuar',autorizadas:[{id:'a',plano:'demo',versao:'1',prova:'plano/a'}]}},2).ciclo.pontos
  assert.deepEqual(ciclo(),[])
  editar(b,o=>{ o.eventos.at(-1).at=haMin(31) })
  assert.deepEqual(ciclo(),[{id:'a',etapa:'requirements',acao:'req-a'}])
  b.relatar('a',{situacao:'progresso',prova:'p/1',ponto:ponto()})
  assert.deepEqual(ciclo(),[])
})

test('8.18 quem implementou antes da troca não revisa depois',t=>{
  const b=ativa(t); avisar(b)
  assumir(b,{executor:nova},1); assumir(b,{executor:'exec-novo'})
  assert.equal(b.ler('a').responsavel,'exec-novo')
})

test('8.18 efeito de uma parte não some com o ponto de outra e termina com a reserva',async()=>{
  const { esperaDaTroca }=await import('../payload/.reversa/central/colaboracao.mjs')
  const t={id:'a',eventos:[{acao:'x',ponto:ponto({efeito:'Mudança no banco'})},{acao:'y',ponto:ponto()}]}
  const atual=(...acoes)=>({retomada:acoes.map(acao=>({acao})),titulares:{},colaboracao:{pedidos:[]}})
  assert.match(esperaDaTroca(t,atual('x','y'),{}),/Mudança no banco/)
  assert.equal(esperaDaTroca(t,atual('y'),{}),undefined)
})

test('8.18 entrega com efeito externo aberto é recusada',t=>{
  const b=ativa(t), antes=b.ler('a')
  assert.match(b.relatar('a',{ponto:ponto({efeito:'Mudança no banco'})},1),/efeito/i)
  assert.deepEqual(b.ler('a'),antes)
})

test('8.18 a prova de outra tarefa não autoriza a troca imediata',t=>{
  const b=ativa(t), p=pedido('chat-2/uma')
  const o=b.ler('b'); o.pedidos=[{...p,conversa:'chat-2',plataforma:'codex',at:haMin(5)}]; b.salvar(o)
  const antes=b.ler('a'); avisar(b,{pedido:p},1); assert.deepEqual(b.ler('a'),antes)
})

const comEfeito=b=>b.relatar('a',{situacao:'progresso',prova:'prog/1',ponto:ponto({efeito:'Mudança no banco'})})
const confirmar=(efeito,confirmacao)=>({ultima:null,agentes:0,maquina:'local',conferencia:'Banco conferido',efeito,confirmacao})

test('8.18 confirmação de efeito vale só para o ponto indicado e uma única vez',async t=>{
  const b=ativa(t); comEfeito(b); avisar(b)
  assert.match(assumir(b,{sinais:confirmar(undefined,'conf/1')},1),/prog\/1/)
  assumir(b,{sinais:confirmar('outro/ponto','conf/1')},1)
  editar(b,o=>{ o.colaboracao.splice(1,0,{evento:'retomar',sinais:{confirmacao:'conf/1'}}) })
  const { esperaDaTroca }=await import('../payload/.reversa/central/colaboracao.mjs')
  {
    const o=b.ler('a'), atual={retomada:[{acao:'req-a'}],titulares:{},colaboracao:{pedidos:[]}}
    assert.match(esperaDaTroca(o,atual,{},confirmar('prog/1','conf/1')),/efeito externo/i)
    assert.equal(esperaDaTroca(o,atual,{},confirmar('prog/1','conf/2')),undefined)
    const fila={itens:new Map([['z',{tarefa:{colaboracao:[{evento:'retomar',sinais:{revisao:'conf/9'}}]}}]])}
    assert.match(esperaDaTroca(o,atual,{},confirmar('prog/1','conf/9'),fila),/efeito externo/i)
  }
})

test('8.18 a retomada comum também respeita o efeito externo',t=>{
  const b=ativa(t); comEfeito(b); avisar(b,{imediato:undefined})
  editar(b,o=>{ for(const e of o.eventos) e.at=haMin(40); o.colaboracao.at(-1).at=haMin(5) })
  const s={...confirmar(undefined,undefined),ultima:haMin(30)}
  assert.match(assumir(b,{copia:undefined,sinais:s},1),/efeito externo/i)
  assumir(b,{copia:undefined,sinais:{...s,efeito:'prog/1',confirmacao:'conf/1'}})
})

test('8.18 aprovação dada antes da troca não deixa a conversa antiga executar',t=>{
  const sha='c'.repeat(40), at=haMin(5), c={plataforma:'claude',posicao:0,at}
  const b=bancada(t,[tarefa('a',{refs:{branch:'ramo-a',worktree:'copia-a',sha},colaboracao:[...aberta('a','chat-1'),
    {...c,evento:'auditar',autor:'chat-1',chave:'p1',assunto:'Ver',sha,destino:{autor:'aud',plataforma:'claude'},prova:'s/1'},
    {...c,evento:'responder',autor:'aud',chave:'p1',assunto:'Ver',sha,prova:'s/2'},
    {...c,evento:'sugerir',autor:'aud',chave:'s1',assunto:'Mudar',parecer:'p1',revisao:1,tela:false,prova:'s/3'},
    {...c,evento:'decidir',autor:'chat-1',chave:'s1',revisao:1,origem:'Operador',aprovada:true,executar:'claude',prova:'s/4'}]})])
  avisar(b); assumir(b); b.colaborar('a',{evento:'recursos',autor:nova,plataforma:'codex',arquivos:['docs/a'],modulos:['a'],prova:'r/2'})
  const antes=b.ler('a')
  for(const autor of ['chat-1','outro']) assert.match(b.colaborar('a',{evento:'executar',autor,chave:'s1',revisao:1,prova:'s/5'},1),/mudou de conversa/)
  assert.deepEqual(b.ler('a'),antes)
})

test('8.18 depois da troca a nova titular pode redecidir a sugestão e executá-la',t=>{
  const sha='c'.repeat(40), c={plataforma:'claude',posicao:0,at:haMin(5)}
  const b=bancada(t,[tarefa('a',{refs:{branch:'ramo-a',worktree:'copia-a',sha},colaboracao:[...aberta('a','chat-1'),
    {...c,evento:'auditar',autor:'chat-1',chave:'p1',assunto:'Ver',sha,destino:{autor:'aud',plataforma:'claude'},prova:'s/1'},
    {...c,evento:'responder',autor:'aud',chave:'p1',assunto:'Ver',sha,prova:'s/2'},
    {...c,evento:'sugerir',autor:'aud',chave:'s1',assunto:'Mudar',parecer:'p1',revisao:1,tela:false,prova:'s/3'},
    {...c,evento:'decidir',autor:'chat-1',chave:'s1',revisao:1,origem:'Operador',aprovada:true,executar:'claude',prova:'s/4'}]})])
  const decidir=(prova,rc)=>b.colaborar('a',{evento:'decidir',autor:nova,plataforma:'codex',chave:'s1',revisao:1,origem:'Operador',aprovada:true,executar:'codex',prova},rc)
  avisar(b); assumir(b); b.colaborar('a',{evento:'recursos',autor:nova,plataforma:'codex',arquivos:['docs/a'],modulos:['a'],prova:'r/2'})
  decidir('s/6'); decidir('s/7',1)
  b.colaborar('a',{evento:'executar',autor:nova,plataforma:'codex',chave:'s1',revisao:1,prova:'s/8'})
  assert.equal(b.ler('a').colaboracao.filter(e=>e.evento==='decidir').length,2)
})

test('8.18 sem executor indicado a nova titular pode delegar a implementação',t=>{
  const b=ativa(t); avisar(b); assumir(b)
  assert.equal(b.ler('a').responsavel,nova)
})

test('8.18 confirmação já usada não serve a outra retomada comum',t=>{
  const s={ultima:null,agentes:0,maquina:'outra',conferencia:'Conferido',confirmacao:'conf/1'}
  const b=ativa(t), o=b.ler('b'); o.colaboracao.push({evento:'pedir',autor:'chat-9',plataforma:'claude',chave:'v',destino:{autor:'chat-9',plataforma:'claude'},motivo:'x',origem:'Operador',prova:'v/1',posicao:0,at:haMin(60)},
    {evento:'retomar',autor:'chat-9',plataforma:'claude',chave:'v',sinais:s,prova:'v/2',posicao:0,at:haMin(50)}); b.salvar(o)
  avisar(b,{imediato:undefined}); editar(b,o=>{ for(const e of o.eventos) e.at=haMin(40); o.colaboracao.at(-1).at=haMin(5) })
  assert.match(assumir(b,{copia:undefined,sinais:s},1),/confirma/i)
  assumir(b,{copia:undefined,sinais:{...s,confirmacao:'conf/2'}})
})

const comSugestao=(aprovada)=>{ const sha='c'.repeat(40), c={plataforma:'claude',posicao:0,at:haMin(5)}
  return tarefa('a',{refs:{branch:'ramo-a',worktree:'copia-a',sha},colaboracao:[...aberta('a','chat-1'),
    {...c,evento:'auditar',autor:'chat-1',chave:'p1',assunto:'Ver',sha,destino:{autor:'aud',plataforma:'claude'},prova:'s/1'},
    {...c,evento:'responder',autor:'aud',chave:'p1',assunto:'Ver',sha,prova:'s/2'},
    {...c,evento:'sugerir',autor:'aud',chave:'s1',assunto:'Mudar',parecer:'p1',revisao:1,tela:false,prova:'s/3'},
    {...c,evento:'decidir',autor:'chat-1',chave:'s1',revisao:1,origem:'Operador',aprovada,...(aprovada&&{executar:'claude'}),prova:'s/4'}]}) }
const redecidir=(b,rc)=>b.colaborar('a',{evento:'decidir',autor:nova,plataforma:'codex',chave:'s1',revisao:1,origem:'Operador',aprovada:true,executar:'claude',prova:'s/6'},rc)
const trocada=(t,aprovada)=>{ const b=bancada(t,[comSugestao(aprovada)]); avisar(b); assumir(b)
  b.colaborar('a',{evento:'recursos',autor:nova,plataforma:'codex',arquivos:['docs/a'],modulos:['a'],prova:'r/2'}); return b }

test('8.18 nova aprovação para a mesma ferramenta não devolve a execução à conversa antiga',t=>{
  const b=trocada(t,true); redecidir(b)
  assert.match(b.colaborar('a',{evento:'executar',autor:'chat-1',chave:'s1',revisao:1,prova:'s/7'},1),/mudou de conversa/)
  b.colaborar('a',{evento:'executar',autor:'chat-5',chave:'s1',revisao:1,prova:'s/8'})
})

test('8.18 sugestão recusada continua recusada depois da troca',t=>{ redecidir(trocada(t,false),1) })

test('8.18 nas outras ferramentas a nova titular também delega a implementação',t=>{
  const eventos=[], c=etapa=>({at:haMin(40),autor:'chat-1',etapa,proxima:'x'})
  for(const etapa of ['requirements','escopo','tdd']) {
    if(etapa==='escopo') { eventos.push({...c(etapa),tipo:'operador',origem:'Operador',prova:'ok'}); continue }
    const q={...c(etapa),acao:etapa,skill:etapa==='tdd'?'reversa-tdd':'reversa-requirements'}, prova=etapa==='tdd'?'vermelho: x':'p/1'
    eventos.push({...q,tipo:'reserva',base:null,executor:exec('a'),plataforma:'claude',modo:'subagentes',modelo:'demo',natureza:'rotina',esforco:'medio',acesso:{turno:'t',area:'copia-a',escrita:true,git:true,testes:true,prova:'ac/'+etapa}},
      {...q,tipo:'relato',autor:exec('a'),base:null,sha:null,situacao:'entrega',prova},{...q,tipo:'recibo',sha:null,provaEntrega:prova,prova:'c/'+etapa})
  }
  const g={autor:nova,plataforma:'gemini'}
  const b=bancada(t,[tarefa('a',{mudanca:'defeito',expresso:true,etapa:'implementacao',eventos,colaboracao:aberta('a','chat-1')})])
  avisar(b,{...g,destino:g}); assumir(b,g); b.colaborar('a',{evento:'recursos',...g,arquivos:['docs/a'],modulos:['a'],prova:'r/2'})
  b.reservar('a',nova,{plataforma:'gemini',etapa:'implementacao',acao:'imp',skill:'reversa-coding',executor:'sub-g',acesso:{turno:'t',area:copia.pasta,escrita:true,git:true,testes:true,prova:'ac/9'}})
})

test('8.18 quem já deu um parecer visual assume sem indicar executor',t=>{
  const sha='c'.repeat(40), c={plataforma:'claude',posicao:0,at:haMin(5),assunto:'Ver',sha,chave:'p1'}
  const b=bancada(t,[tarefa('a',{refs:{branch:'ramo-a',worktree:'copia-a',sha},colaboracao:[...aberta('a','chat-1'),
    {...c,evento:'auditar',autor:'chat-1',destino:dest,prova:'s/1'},{...c,evento:'responder',...dest,prova:'s/2'}]})])
  avisar(b); assumir(b); assert.equal(b.ler('a').responsavel,nova)
})

test('8.18 retomadas seguidas não refazem a responsabilidade das conversas do meio',t=>{
  const sha='c'.repeat(40), g=autor=>({autor,plataforma:'claude'}), si=n=>({ultima:null,agentes:0,maquina:'outra',conferencia:'ok',confirmacao:'cf/'+n})
  const troca=(autor,n,extra)=>[{evento:'pedir',...g(autor),chave:'v'+n,destino:g(autor),motivo:'x',origem:'Operador',prova:'v/'+n,posicao:0,at:haMin(90-20*n)},
    {evento:'retomar',...g(autor),chave:'v'+n,sinais:si(n),...extra,prova:'w/'+n,posicao:0,at:haMin(85-20*n)}]
  const m={chave:'p1',assunto:'Ver',sha,posicao:0,at:haMin(20)}
  const b=bancada(t,[tarefa('a',{responsavel:'caio',refs:{branch:'ramo-a',worktree:'copia-a',sha},colaboracao:[...aberta('a','chat-1'),
    ...troca('bia',1,{executor:'alex'}),...troca('caio',2),{evento:'recursos',...g('caio'),arquivos:['docs/a'],modulos:['a'],prova:'r/1',posicao:0,at:haMin(30)},
    {...m,evento:'auditar',...g('caio'),destino:g('alex'),prova:'s/1'},{...m,evento:'responder',...g('alex'),prova:'s/2'}]})])
  avisar(b); assumir(b); assert.equal(b.ler('a').responsavel,nova)
})

test('8.18 prova de ponto com efeito precisa poder ser confirmada depois',t=>{
  const b=ativa(t), com=(prova,rc)=>b.relatar('a',{situacao:'progresso',prova,ponto:ponto({efeito:'Mudança no banco'})},rc)
  assert.match(com('deploy/42\nlote 1',1),/prova curta/i); assert.match(com('x'.repeat(121),1),/prova curta/i); com('deploy/42')
})

test('8.18 quem trabalha em modo direto assume com reserva ativa e continua sem subagente',t=>{
  const b=ativa(t), g={autor:nova,plataforma:'gemini'}; avisar(b,{destino:g,...g}); assumir(b,g)
  b.colaborar('a',{evento:'recursos',...g,arquivos:['docs/a'],modulos:['a'],prova:'r/2'})
  const sub=(extra,rc=0)=>b.mudar('a',{tipo:'continuidade',evento:'substituir-executor',...g,executor:nova,etapa:'requirements',anterior:'req-a',acao:'req-b',
    proxima:'Refazer a etapa',motivo:'Troca pedida',origem:'Operador',prova:'troca/3',...extra},rc)
  sub({},1); sub({modo:'direto',executor:'outro'},1); sub({modo:'direto'})
  b.reservar('a',nova,{plataforma:'gemini',modo:'direto',executor:nova,acao:'req-b',acesso:{turno:'t',area:copia.pasta,escrita:true,git:true,testes:true,prova:'ac/9'}})
  assert.deepEqual(b.run(['check.mjs','a'],{},2).pendentes,['req-b'])
})

for(const plataforma of ['codex','claude']) test('8.18 '+plataforma+' não continua em modo direto depois da troca',t=>{
  const b=ativa(t), g={autor:nova,plataforma}; avisar(b,{destino:g,...g}); assumir(b,g)
  assert.match(b.mudar('a',{tipo:'continuidade',evento:'substituir-executor',...g,modo:'direto',executor:nova,etapa:'requirements',anterior:'req-a',acao:'req-b',
    proxima:'x',motivo:'Troca pedida',origem:'Operador',prova:'troca/3'},1),/delegar a um subagente/)
})

test('8.18 auditoria de produto em andamento muda de conversa e de auditor',t=>{
  const auditoriaProduto={origem:'Operador',prova:'demo/pedido',avaliacao:'demo',rodada:1}, sha='c'.repeat(40), a=tarefa('a',{tipo:'comando',rito:3,etapa:'resultado',mudanca:undefined,
    refs:{branch:'ramo-a',worktree:'copia-a',sha},colaboracao:aberta('a','chat-1')}); a.continuidade.auditoriaProduto=auditoriaProduto
  const b=bancada(t,[a]), acesso={turno:'t',area:'copia-a',escrita:true,git:true,testes:true,prova:'ac/1'}
  const reservar=(autor,plataforma,executor,acao,extra={},rc=0)=>b.reservar('a',autor,{plataforma,executor,acao,etapa:'resultado',skill:undefined,natureza:'auditoria',risco:'alto',motivoRisco:'Auditoria',esforco:'alto',auditoriaProduto,acesso,...extra},rc)
  reservar('chat-1','claude',exec('a'),'aud-1'); avisar(b)
  assert.match(assumir(b,{},1),/Indique o auditor/); assumir(b,{executor:'auditor-2'})
  b.colaborar('a',{evento:'recursos',autor:nova,plataforma:'codex',arquivos:['docs/a'],modulos:['a'],prova:'r/2'})
  const troca=(executor,extra={},rc=0)=>b.mudar('a',{tipo:'continuidade',evento:'substituir-executor',autor:nova,plataforma:'codex',executor,etapa:'resultado',anterior:'aud-1',acao:'aud-2',
    proxima:'Auditar',motivo:'Troca pedida',origem:'Operador',prova:'troca/3',...extra},rc)
  troca('auditor-3',{},1); troca('auditor-2'); reservar(nova,'codex','auditor-2','aud-2',{acesso:{...acesso,area:copia.pasta}})
  const o=b.ler('a'); assert.deepEqual(b.run(['check.mjs','a'],{},2).pendentes,['aud-2'])
  o.eventos.at(-1).executor='auditor-3'; b.salvar(o); b.run(['check.mjs','a'],{},1)
})

test('8.18 executor que a nova plataforma não aceita é recusado antes da troca',t=>{
  const b=ativa(t); avisar(b); const antes=b.ler('a')
  assert.match(assumir(b,{executor:'auditor.2'},1),/identidade real do subagente/)
  assert.match(assumir(b,{executor:'chat-3'},1),/titular não pode ser a executora/)
  assert.deepEqual(b.ler('a'),antes); assumir(b,{executor:'auditor-2'}); assert.equal(b.ler('a').responsavel,'auditor-2')
})

test('8.18 sinais da troca imediata só aceitam data, contagem e lugar',t=>{
  const b=ativa(t); avisar(b); const antes=b.ler('a'), s={ultima:haMin(0),agentes:1,maquina:'local',conferencia:'ok'}
  for(const x of [{maquina:'password=FAKE'},{ultima:'password=FAKE'},{agentes:'password=FAKE'},{agentes:{x:'y'}}]) assumir(b,{sinais:{...s,...x}},1)
  assert.deepEqual(b.ler('a'),antes); assumir(b,{sinais:{...s,ultima:'2026-01-01T00:00:00Z'}})
})

test('8.18 endereço com usuário e senha não é gravado em campo nenhum',t=>{
  const b=ativa(t), antes=b.ler('a'), url='DATABASE_URL=postgresql://app:FAKE@db:5432/app'
  const com=(p,extra={},rc=1)=>b.relatar('a',{situacao:'progresso',prova:'pr/1',ponto:ponto(p),...extra},rc)
  for(const r of [com({efeito:url}),com({falta:'redis://:FAKE@localhost/0'}),com({},{prova:url}),avisar(b,{pedido:pedido('chat-2/x',{resumo:url})},1)]) { assert.match(r,/usuário e senha/); assert.doesNotMatch(r,/FAKE/) }
  assert.deepEqual(b.ler('a'),antes)
  com({efeito:'Migração em ssh://git@servidor/app e http://localhost:3000/@ana'},{},2)
})

test('8.18 chave de acesso não é gravada e texto comum sobre senha continua aceito',t=>{
  const b=ativa(t), antes=b.ler('a'), n='A1b2C3d4E5'.repeat(4)
  const com=(p,extra={},rc=1)=>b.relatar('a',{situacao:'progresso',prova:'pr/1',ponto:ponto(p),...extra},rc)
  const chaves=['github_pat_'+n,'AKIA'+'ABCDEFGHIJKLMNOP','glpat-'+n.slice(0,20),'xoxb-'+n,'npm_'+n.slice(0,36),'AIza'+n.slice(0,35),'sbp_'+'0a1b'.repeat(10),'eyJ'+n+'.eyJ'+n]
  for(const x of chaves) { const r=com({efeito:'gh auth '+x}); assert.match(r,/chave de acesso/,x); assert.ok(!r.includes(x)) }
  for(const x of ['senha=FAKE','Senha : FAKE']) { const r=com({efeito:'Trocar '+x}); assert.match(r,/senha/i); assert.doesNotMatch(r,/FAKE/) }
  assert.match(com({},{prova:chaves[0]}),/chave de acesso/); assert.deepEqual(b.ler('a'),antes)
  com({feito:'Tela de senha em andamento'},{prova:'Tela de senha: validada'},2)
})

test('8.18 o que a troca precisa repetir nunca é recusado depois de aceito',t=>{
  const b=ativa(t), ramo='ajuste-senha=novo', com=(p,extra={},rc=2)=>b.relatar('a',{situacao:'progresso',prova:'deploy/42',ponto:ponto(p),...extra},rc)
  assert.match(com({efeito:'Mudança no banco'},{prova:'Tela de senha: validada'},1),/senha/i)
  com({ramo},{prova:'Tela de senha: validada'}); com({ramo,efeito:'Mudança no banco'}); avisar(b)
  assumir(b,{sinais:confirmar('deploy/42','chat-2/confirmo')})
})

test('8.18 texto que a tarefa já trazia da 8.17 nunca é recusado, só o novo é conferido',t=>{
  const chave='github_pat_'+'A1b2C3d4E5'.repeat(4), url='postgresql://app:FAKE@db/x'
  for(const plano of ['github_pat_rotation',chave,url]) {
    const b=bancada(t,[tarefa('a',{colaboracao:aberta('a','chat-1'),continuidade:{plano,versao:'1',prioridade:1,prova:'plano/a',historico:[]}})]), p={plano}
    b.reservar('a','chat-1',p); avisar(b,p); assumir(b,p)
    assert.match(avisar(b,{...p,chave:'outra',prova:'troca/9',motivo:'Usar '+chave+'x'},1),/chave de acesso/)
  }
})

test('8.18 prova nova é conferida mesmo quando o efeito se repete',t=>{
  const b=ativa(t), com=(prova,rc)=>b.relatar('a',{situacao:'progresso',prova,ponto:ponto({efeito:'Mudança no banco'})},rc)
  com('deploy/42',2); assert.match(com('deploy com senha=FAKE',1),/senha/i); com('deploy/43',2)
})
