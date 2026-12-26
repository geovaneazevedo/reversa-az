import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { aberta, bancada, exec, haMin, hash, pedido, plano, tarefa, tarefaEmRevisao } from './apoio817.mjs'
import { comum, remoto, reserva, relato } from './remoto817.mjs'

const nova='chat-2', dest={autor:nova,plataforma:'claude'}
const {publicar}=await import('../payload/.reversa/central/publicar.mjs')
const url=n=>new URL('../payload/.reversa/central/'+n,import.meta.url).href
const sinais=(extra={})=>({ultima:haMin(20),agentes:0,maquina:'local',conferencia:'Conferido',...extra})
const pedir=(b,autor=nova,extra={},rc=0)=>b.colaborar('a',{evento:'pedir',autor,chave:'volta',destino:{autor,plataforma:'claude'},
  motivo:'Conversa fechada',origem:'Operador',prova:'pedir/'+autor,pedido:pedido(autor+'/aviso'),...extra},rc)
function recuar(b,aviso=3) {
  const o=b.ler('a'); for(const e of o.eventos) e.at=haMin(30); for(const e of o.colaboracao) e.at=haMin(30)
  o.colaboracao.at(-1).at=haMin(aviso); b.salvar(o)
}
const retomar=(b,extra={},rc=0)=>b.colaborar('a',{evento:'retomar',autor:nova,chave:'volta',executor:exec('a'),sinais:sinais(),
  pedido:pedido('chat-2/assuma'),prova:'retomar/1',...extra},rc)

test('8.17 conversa sem pedido não reserva tarefa pedida a outra, antes ou depois da abertura',t=>{
  const b=bancada(t,[])
  b.mudar('a',{tipo:'entrada',autor:'chat-1',plataforma:'claude',tarefa:tarefa('a'),pedido:pedido()})
  assert.match(b.reservar('a',nova,{},1),/pedido/i)
  b.reservar('a','chat-1')
})

test('8.17 transferência combinada também registra o pedido da sucessora',t=>{
  const b=bancada(t,[]); b.mudar('a',{tipo:'entrada',autor:'chat-1',plataforma:'claude',tarefa:tarefa('a'),pedido:pedido()}); b.abrir('a','chat-1')
  pedir(b)
  b.colaborar('a',{evento:'entregar',autor:'chat-1',chave:'volta',feito:'x',pendencias:'y',referencia:'z',prova:'ent/1'})
  const op={evento:'confirmar',autor:nova,chave:'volta',executor:exec('a'),prova:'conf/1'}
  b.colaborar('a',op)
  assert.equal(b.ler('a').pedidos.at(-1).conversa,nova)
})

for(const [nome,s] of [
  ['data numérica',{ultima:0}],['data sem hora',{ultima:'2026-01-01'}],['data que não existe',{ultima:'2025-02-31T00:00:00.000Z'}],
  ['atividade recente em outra máquina, mesmo confirmada',{maquina:'outra',ultima:haMin(1),confirmacao:'chat-2/ok'}],
  ['atividade recente local, mesmo confirmada',{ultima:haMin(5),confirmacao:'chat-2/ok'}],
  ['máquina desconhecida',{maquina:'x',confirmacao:'chat-2/ok'}],
]) test('8.17 sinal recusado: '+nome,t=>{
  const b=bancada(t,[tarefa('a',{colaboracao:aberta('a','chat-1')})]); b.reservar('a'); pedir(b); recuar(b)
  retomar(b,{sinais:sinais(s)},1)
})

test('8.17 retomar reserva com pendência libera nova tentativa',t=>{
  const b=bancada(t,[tarefa('a',{colaboracao:aberta('a','chat-1')})]); b.reservar('a')
  b.mudar('a',{tipo:'pendencia',autor:'chat-1',acao:'req-a',etapa:'requirements',proxima:'Rever',prova:'pend/1'},2)
  pedir(b,nova,{},2); recuar(b); retomar(b)
  b.colaborar('a',{evento:'recursos',autor:nova,arquivos:['docs/a'],modulos:['a'],prova:'rec/1'})
  b.mudar('a',{tipo:'continuidade',evento:'substituir-executor',autor:nova,plataforma:'claude',executor:'exec-novo',etapa:'requirements',
    anterior:'req-a',acao:'req-2',proxima:'Refazer',motivo:'Conversa anterior parada',origem:'Operador',prova:'sub/1'})
  b.reservar('a',nova,{acao:'req-2',executor:'exec-novo',acesso:{turno:'t2',area:'copia-a',escrita:true,git:true,testes:true,prova:'acesso/2'}})
  assert.equal(b.ler('a').eventos.at(-1).acao,'req-2')
})

test('8.17 conversa afastada só volta a pedir a tarefa com novo pedido do operador',t=>{
  const b=bancada(t,[]); b.mudar('a',{tipo:'entrada',autor:'chat-1',plataforma:'claude',tarefa:tarefa('a'),pedido:pedido()}); b.abrir('a','chat-1')
  pedir(b); recuar(b); retomar(b)
  const volta={chave:'de-volta',prova:'pedir/volta'}
  assert.match(pedir(b,'chat-1',{...volta,pedido:undefined},1),/pedido/i)
  assert.match(pedir(b,'chat-1',{...volta,pedido:pedido()},1),/novo pedido/i)
  pedir(b,'chat-1',{...volta,pedido:pedido('chat-1/pedido-2')})
})

test('8.17 titular anterior à versão abre a colaboração sem novo pedido e outra conversa não',t=>{
  const o=tarefa('a'); const b=bancada(t,[o]); b.reservar('a')
  assert.match(b.abrir('a',nova,{pedido:pedido('chat-2/x')},1),/titular anterior/i)
  b.abrir('a','chat-1'); assert.equal(b.ler('a').pedidos,undefined)
  const r=b.run(['check.mjs','--fila'],{plano:undefined,versao:undefined,planos:[plano],sessao:{autor:'chat-1',plataforma:'claude',intencao:'continuar',autorizadas:[{id:'a',...plano,prova:'plano/a'}]}},2)
  assert.doesNotMatch(JSON.stringify(r),/Fora do pedido/)
})

test('8.17 retomada por quem revisou não invalida a revisão anterior',async()=>{
  const {conferirRito}=await import('../payload/.reversa/central/rito.mjs')
  const at='2026-01-01T00:00:00.000Z', sha='b'.repeat(40), etapas=['requirements','escopo','tdd','implementacao','candidato','testes','revisao']
  let base=null; const eventos=[]
  for(const etapa of etapas) {
    if(etapa==='escopo') { eventos.push({at,tipo:'operador',etapa,origem:'Operador',prova:'ok'}); continue }
    if(etapa==='candidato') { base=sha; eventos.push({at,tipo:'candidato',etapa,sha}); continue }
    const skill=({requirements:'reversa-requirements',tdd:'reversa-tdd',implementacao:'reversa-coding'})[etapa]??'controle-'+etapa
    const comum={at,etapa,acao:etapa,skill,base}, prova=etapa==='tdd'?'vermelho: x':'p/'+etapa
    eventos.push({...comum,tipo:'reserva',executor:etapa==='revisao'?'revisor':'autor-a',plataforma:'claude',modelo:'demo'},
      {...comum,tipo:'relato',autor:etapa==='revisao'?'revisor':'autor-a',sha:base,situacao:'entrega',prova,comando:'x',total:1,veredito:'aprovado'},
      {...comum,tipo:'recibo',sha:base,provaEntrega:prova,prova:'c/'+etapa})
  }
  const o={...tarefa('a',{mudanca:'defeito',expresso:true,responsavel:'revisor',refs:{branch:'r',worktree:'w',sha}}),eventos}
  assert.equal(conferirRito({...o,colaboracao:[{evento:'retomar',executor:'revisor'}]}).seguinte,'ci')
  assert.throws(()=>conferirRito(o))
})

test('8.17 trava de morto é retomada por um só, sem apagar a de um vivo',async t=>{
  const pasta=mkdtempSync(join(tmpdir(),'az817-trava-')); t.after(()=>rmSync(pasta,{recursive:true,force:true}))
  const trava=join(pasta,'x.lock'), log=join(pasta,'log'); writeFileSync(log,'')
  const morrer=join(pasta,'morrer.mjs'), usar=join(pasta,'usar.mjs')
  writeFileSync(morrer,`import {ocupar} from ${JSON.stringify(url('trava.mjs'))};await ocupar([process.argv[2]],9000);process.exit(0)`)
  writeFileSync(usar,`import {ocupar} from ${JSON.stringify(url('trava.mjs'))};import {appendFileSync as a} from 'node:fs';const [,,x,l]=process.argv;
    for(let i=0;i<8;i++){const s=await ocupar([x],60000);if(!s){a(l,'?\\n');process.exit(1)}a(l,'+\\n');await new Promise(o=>setTimeout(o,3));a(l,'-\\n');s()}`)
  spawnSync(process.execPath,[morrer,trava]); assert.ok(existsSync(trava))
  await Promise.all(Array.from({length:5},()=>new Promise(ok=>spawn(process.execPath,[usar,trava,log],{windowsHide:true}).on('close',ok))))
  assert.equal(readFileSync(log,'utf8'),'+\n-\n'.repeat(40)); assert.equal(existsSync(trava),false)
  const {ocupar}=await import(url('trava.mjs')), soltar=await ocupar([trava],100)
  assert.equal(await ocupar([trava],200),undefined); assert.ok(existsSync(trava)); soltar(); assert.equal(existsSync(trava),false)
  assert.deepEqual(readdirSync(pasta).sort(),['log','morrer.mjs','usar.mjs'])
})

test('8.17 sem a trava a gravação para antes de tocar a Central',async t=>{
  const r=remoto(t), antes=r.ponta(), {ocupar}=await import(url('trava.mjs'))
  const soltar=await ocupar([join(r.cwd,'.git/az-gravar.lock')],1000)
  await assert.rejects(publicar({cwd:r.cwd,id:'a',ops:[reserva('a')],comum,esperaMs:300}),/outra gravação/i)
  soltar(); assert.equal(r.ponta(),antes)
})

test('8.17 recusa contexto extra e envio para outro endereço',async t=>{
  const r=remoto(t), antes=r.ponta()
  const {acao,...semAcao}=relato('a')
  for(const extra of [{comum:{...comum,acao},ops:[reserva('a'),semAcao]}])
    await assert.rejects(publicar({cwd:r.cwd,id:'a',ops:[reserva('a')],comum,...extra}),/contexto comum/i)
  r.git('remote','set-url','--push','origin',join(r.dir,'outro'))
  await assert.rejects(publicar({cwd:r.cwd,id:'a',ops:[reserva('a')],comum}),/mesmo endereço/i)
  r.git('config','--unset-all','remote.origin.pushurl'); r.git('config','--add','remote.origin.url',join(r.dir,'outro'))
  await assert.rejects(publicar({cwd:r.cwd,id:'a',ops:[reserva('a')],comum}),/mesmo endereço/i)
  assert.equal(r.ponta(),antes)
})

test('8.17 usa os validadores instalados junto do publicador, nunca os do remoto',async t=>{
  const r=remoto(t); r.git('rm','-q','.reversa/central/transition.mjs')
  writeFileSync(join(r.cwd,'.reversa/central/check.mjs'),'throw Error("codigo do remoto")'); r.git('add','-A'); r.git('commit','-qm','outro'); r.git('push','-q','origin','main')
  assert.equal((await publicar({cwd:r.cwd,id:'a',ops:[reserva('a')],comum})).vigente,true)
})

test('8.17 registro irregular na fila interrompe a gravação',async t=>{
  const r=remoto(t)
  r.gravar('b',r.ler('b'),'100755')
  await assert.rejects(publicar({cwd:r.cwd,id:'a',ops:[reserva('a')],comum}),/irregular/i)
  const n=remoto(t)
  await assert.rejects(publicar({cwd:n.cwd,id:'A',ops:[{tipo:'entrada',autor:'chat-1',plataforma:'claude',tarefa:tarefa('A'),pedido:pedido()}],comum}),/irregular/i)
  const s=remoto(t); s.gravar('A',s.ler('b'))
  await assert.rejects(publicar({cwd:s.cwd,id:'b',ops:[reserva('b')],comum}),/irregular/i)
})

test('8.17 avisa quando a tarefa já mudou depois do envio',async t=>{
  const r=remoto(t)
  const x=await publicar({cwd:r.cwd,id:'a',ops:[reserva('a')],comum,depoisDeEnviar:()=>r.gravar('a',{...r.ler('a'),proxima:'mudou'})})
  assert.equal(x.vigente,false); assert.equal(r.ler('a').proxima,'mudou')
  assert.equal((await publicar({cwd:r.cwd,id:'b',ops:[reserva('b')],comum})).vigente,true)
})

test('8.17 comando pesado por script preserva argumentos simples e recusa os que o Windows alteraria',{skip:process.platform!=='win32'},t=>{
  const pasta=mkdtempSync(join(tmpdir(),'az817 pes ')); t.after(()=>rmSync(pasta,{recursive:true,force:true}))
  mkdirSync(join(pasta,'v')); writeFileSync(join(pasta,'eco.mjs'),'console.log(JSON.stringify(process.argv.slice(2)))')
  writeFileSync(join(pasta,'eco.cmd'),'@"'+process.execPath+'" "%~dp0eco.mjs" %*\r\n')
  const rodar=(...a)=>spawnSync(process.execPath,[fileURLToPath(url('pesado.mjs')),'--',...a],{encoding:'utf8',windowsHide:true,
    env:{...Object.fromEntries(Object.entries(process.env).filter(([k])=>k.toUpperCase()!=='PATH')),AZ_PESADO:join(pasta,'v'),AZ_EXEMPLO:'trocado',PATH:pasta+';'+process.env.PATH}})
  for(const cmd of [join(pasta,'eco.cmd'),join(pasta,'eco').replaceAll('\\','/'),'eco']) {
    const r=rodar(cmd,'dois termos','a=b','--x'); assert.equal(r.status,0,r.stderr); assert.deepEqual(JSON.parse(r.stdout),['dois termos','a=b','--x'])
  }
  for(const a of ['%AZ_EXEMPLO%','a"b','a&b','a^b']) { const r=rodar('eco',a); assert.equal(r.status,1); assert.match(r.stderr,/argumento/i); assert.equal(r.stdout,'') }
  assert.deepEqual(JSON.parse(rodar(process.execPath,join(pasta,'eco.mjs'),'%AZ_EXEMPLO%','a"b').stdout),['%AZ_EXEMPLO%','a"b'])
  assert.equal(rodar('nao-existe-az').status,1)
})

test('8.17 retomar conversa fechada com impedimento de acesso libera a nova',t=>{
  const b=bancada(t,[tarefa('a',{colaboracao:aberta('a','chat-1')})])
  b.reservar('a','chat-1',{acesso:{turno:'t',area:'copia-a',escrita:false,git:true,testes:true,prova:'acesso/a'}},2)
  assert.equal(b.ler('a').eventos.at(-1).tipo,'impedimento')
  pedir(b,nova,{},2); recuar(b); retomar(b); assert.doesNotMatch(b.ler('a').proxima,/autorizar/i)
  b.colaborar('a',{evento:'recursos',autor:nova,arquivos:['docs/a'],modulos:['a'],prova:'rec/1'})
  b.reservar('a',nova,{acao:'req-2',executor:'exec-novo',acesso:{turno:'t2',area:'copia-a',escrita:true,git:true,testes:true,prova:'acesso/2'}})
  assert.equal(b.ler('a').estado,'aberta')
})

test('8.17 aviso abandonado cede lugar a novo pedido do operador, aviso recente ou entregue não',t=>{
  const b=bancada(t,[tarefa('a',{colaboracao:aberta('a','chat-1')})]); b.reservar('a'); pedir(b); recuar(b,10)
  const outro={chave:'terceira',prova:'pedir/3'}
  recuar(b,600); assert.match(pedir(b,'chat-3',{...outro,pedido:undefined},1),/pedido/i); recuar(b,10)
  pedir(b,'chat-3',outro,1); recuar(b,600); pedir(b,'chat-3',outro)
  assert.equal(b.run(['check.mjs','a'],{},2).colaboracao.transferencia.chave,'terceira')
  retomar(b,{},1)
  const c=bancada(t,[tarefa('a',{colaboracao:aberta('a','chat-1')})]); pedir(c)
  c.colaborar('a',{evento:'entregar',autor:'chat-1',chave:'volta',feito:'x',pendencias:'y',referencia:'z',prova:'ent/1'}); recuar(c,10)
  pedir(c,'chat-3',outro,1); recuar(c,600); pedir(c,'chat-3',outro)
  assert.equal(c.run(['check.mjs','a'],{},2).colaboracao.transferencia.entrega,undefined)
})

test('8.17 tarefa substituída não impede terminar e aponta a substituta aberta',async t=>{
  const b=bancada(t,[tarefa('a',{colaboracao:aberta('a','chat-1')}),tarefa('b')])
  b.mudar('a',{tipo:'continuidade',evento:'substituicao',autor:'chat-1',etapa:'requirements',por:'b',proxima:'Seguir em b',motivo:'Nova proposta',origem:'Operador',prova:'sub/1'})
  const r=b.run(['escopo.mjs','--minhas','chat-1'],{})
  assert.equal(r.tarefas[0].situacao,'substituida'); assert.equal(r.terminado,true); assert.equal(r.pendencias[0].sucessora,'b')
  assert.deepEqual(b.run(['escopo.mjs','--projeto'],{}).paradas,[])
})

test('8.17 registro de pedidos malformado e expresso fora da implementação são recusados',async()=>{
  const {check}=await import('../payload/.reversa/central/check.mjs'), {conferirFormato}=await import('../payload/.reversa/central/rito.mjs')
  const p={...pedido(),conversa:'chat-1',plataforma:'claude',at:haMin(1)}
  check(tarefa('a',{pedidos:[p]}))
  for(const pedidos of [{},[],[null],[{prova:1}],[{...p,origem:'Outro'}],[{...p,at:'x'}],[{...p,at:0}],[{...p,at:['2026']}],[{...p,at:'2025-02-31T00:00:00.000Z'}],[{...p,aviso:true}],[{...p,plataforma:undefined}]]) assert.throws(()=>check(tarefa('a',{pedidos})),/pedido/i)
  assert.throws(()=>conferirFormato({rito:3,tipo:'comando',expresso:true}),/expresso/i)
  assert.throws(()=>conferirFormato({rito:4,tipo:'comando',ciclo:true,expresso:true}),/expresso/i)
})

test('8.17 comandos funcionam por atalho de pasta em vez de sair sem fazer nada',t=>{
  const pasta=mkdtempSync(join(tmpdir(),'az817-jun-')); t.after(()=>rmSync(pasta,{recursive:true,force:true}))
  symlinkSync(fileURLToPath(new URL('../payload/.reversa/central',import.meta.url)),join(pasta,'c'),'junction')
  for(const [m,...a] of [['publicar.mjs'],['escopo.mjs','--projeto'],['atividade.mjs']]) {
    const r=spawnSync(process.execPath,[join(pasta,'c',m),...a],{input:'{}',encoding:'utf8',windowsHide:true})
    assert.notEqual(r.status,0,m); assert.ok(r.stderr,m)
  }
})

test('8.17 trava sobrevive a mudança de relógio e cai com o relógio monotônico reiniciado',async t=>{
  const pasta=mkdtempSync(join(tmpdir(),'az817-boot-')); t.after(()=>rmSync(pasta,{recursive:true,force:true}))
  const trava=join(pasta,'x.lock'), {ocupar}=await import(url('trava.mjs'))
  const soltar=await ocupar([trava],100), dono=join(trava,readdirSync(trava)[0]), d=new Date('2020-01-01T00:00:00Z')
  utimesSync(dono,d,d); assert.equal(await ocupar([trava],300),undefined); soltar()
  const morto=spawnSync(process.execPath,['-e','0']).pid; mkdirSync(trava); writeFileSync(join(trava,morto+'-'+crypto.randomUUID()),'')
  const velho=await ocupar([trava],500); assert.ok(velho); velho()
  mkdirSync(trava); writeFileSync(join(trava,process.pid+'-'+(process.hrtime.bigint()*2n)+'-'+crypto.randomUUID()),'')
  const outro=await ocupar([trava],500); assert.ok(outro); outro()
  // Outra thread ou outra cópia do módulo no mesmo processo continua dona.
  const {ocupar:copia}=await import(url('trava.mjs')+'?copia'), dela=await copia([trava],100)
  assert.equal(await ocupar([trava],300),undefined); dela()
  // O sistema pode dar a este processo o PID de um dono morto.
  mkdirSync(trava); writeFileSync(join(trava,process.pid+'-1-'+crypto.randomUUID()),'')
  const reuso=await ocupar([trava],500); assert.ok(reuso); reuso()
  mkdirSync(trava); writeFileSync(join(trava,morto+'-anotacoes'),'')
  assert.equal(await ocupar([trava],300),undefined); assert.deepEqual(readdirSync(trava),[morto+'-anotacoes'])
})

test('8.17 aviso recusado não prende a titular antiga nem troca o pedido mostrado',t=>{
  const b=bancada(t,[tarefa('a',{colaboracao:aberta('a','chat-1')})])
  for(const n of [1,2]) {
    pedir(b,nova,{chave:'k'+n,prova:'pedir/'+n,pedido:pedido('chat-2/'+n,{resumo:'Pedido alheio'})})
    b.colaborar('a',{evento:'recusar',autor:'chat-1',chave:'k'+n,motivo:'Em uso',prova:'nao/'+n})
  }
  assert.equal(b.run(['escopo.mjs','--minhas','chat-1'],{}).tarefas[0].pedido,undefined)
  assert.deepEqual(b.run(['escopo.mjs','--minhas',nova],{}).tarefas,[])
  assert.equal(typeof b.reservar('a',nova,{},1),'string'); b.reservar('a')
})

test('8.17 titular comprovada segue mesmo sem estar nos pedidos, gravada por versão anterior',t=>{
  const p={...pedido('chat-9/x'),conversa:'chat-9',plataforma:'claude',at:haMin(60)}
  const b=bancada(t,[tarefa('a',{colaboracao:aberta('a','chat-1'),pedidos:[p]})]); b.reservar('a')
})

function emRevisao(t,relatado) {
  const {sha,tarefa:o0}=tarefaEmRevisao(relatado), b=bancada(t,[o0])
  b.colaborar('a',{evento:'pedir',autor:nova,chave:'volta',destino:dest,motivo:'Fechada',origem:'Operador',prova:'pedir/1',pedido:pedido('chat-2/x')})
  const o=b.ler('a'); o.colaboracao.at(-1).at=haMin(3); b.salvar(o)
  return {b,sha}
}

test('8.17 reprovação respondida e ainda não relatada também sobrevive à retomada',t=>{
  const {b,sha}=emRevisao(t,false)
  assert.match(retomar(b,{executor:'revisor'},1),/revis/i)
  retomar(b); assert.equal(b.ler('a').eventos.at(-1).tipo,'transferencia')
  b.mudar('a',{tipo:'relato',autor:'revisor',etapa:'revisao',acao:'revisao',base:sha,sha,situacao:'entrega',skill:'controle-revisao',prova:'p/revisao',veredito:'reprovado'},2)
  b.mudar('a',{tipo:'retorno',autor:nova,executor:'revisor',acao:'revisao',etapa:'revisao',proxima:'Corrigir',sha,provaEntrega:'p/revisao',prova:'c/revisao'})
})

test('8.17 retomar com revisão reprovada preserva a reprovação e a nova conversa registra o recibo',t=>{
  const {b,sha}=emRevisao(t,true)
  assert.match(retomar(b,{executor:'revisor'},1),/revis/i)
  retomar(b)
  assert.equal(b.ler('a').eventos.at(-1).tipo,'transferencia')
  b.mudar('a',{tipo:'retorno',autor:nova,executor:'revisor',acao:'revisao',etapa:'revisao',proxima:'Corrigir',sha,provaEntrega:'p/revisao',prova:'c/revisao'})
  const r=b.run(['check.mjs','a'],{}); assert.notEqual(r.seguinte,'ci'); assert.equal(b.ler('a').eventos.filter(e=>e.veredito==='reprovado').length,1)
})

test('8.17 aviso recusado não autoriza outra sucessão',t=>{
  const recusado=()=>{ const b=bancada(t,[tarefa('a',{colaboracao:aberta('a','chat-1')})]); pedir(b)
    b.colaborar('a',{evento:'recusar',autor:'chat-1',chave:'volta',motivo:'Em uso',prova:'nao/1'}); return b }
  const b=recusado()
  b.colaborar('a',{evento:'sair',autor:'chat-1',chave:'saida',feito:'x',pendencias:'y',referencia:'z',proxima:'w',prova:'sair/1'})
  const op={evento:'assumir',autor:nova,chave:'saida',executor:exec('a'),autorizacao:'plano/a',prova:'assumir/1'}
  const ciclo=(prova,rc)=>JSON.stringify(b.run(['check.mjs','--fila'],{plano:undefined,versao:undefined,planos:[plano],
    sessao:{autor:nova,plataforma:'claude',intencao:'continuar',autorizadas:[{id:'a',...plano,prova:'plano/a',pedido:pedido(prova)}]}},rc))
  assert.match(ciclo('chat-2/aviso',2),/Fora do pedido/); assert.doesNotMatch(ciclo('chat-2/agora',0),/Fora do pedido/)
  assert.match(b.colaborar('a',op,1),/pedido/i)
  b.colaborar('a',{...op,pedido:pedido('chat-2/agora')})
  const c=recusado()
  c.colaborar('a',{evento:'pedir',autor:'chat-1',chave:'oferta',destino:dest,motivo:'Passar',prova:'pedir/of'})
  c.colaborar('a',{evento:'entregar',autor:'chat-1',chave:'oferta',feito:'x',pendencias:'y',referencia:'z',prova:'ent/1'})
  const conf={evento:'confirmar',autor:nova,chave:'oferta',executor:exec('a'),prova:'conf/1'}
  assert.match(c.colaborar('a',conf,1),/pedido/i)
  assert.match(c.colaborar('a',{...conf,pedido:{origem:'Operador',resumo:c.ler('a').pedidos[0].resumo,prova:c.ler('a').pedidos[0].prova}},1),/novo pedido/i)
  c.colaborar('a',{...conf,pedido:pedido('chat-2/agora')})
})

test('8.17 quem volta a ser titular mostra o pedido novo, não o antigo',t=>{
  const b=bancada(t,[]); b.mudar('a',{tipo:'entrada',autor:'chat-1',plataforma:'claude',tarefa:tarefa('a'),pedido:pedido('chat-1/p1',{resumo:'Antigo'})}); b.abrir('a','chat-1')
  pedir(b); recuar(b); retomar(b)
  const envelhecer=n=>{ const o=b.ler('a'); const antes=x=>new Date(Date.parse(x)-n*60000).toISOString()
    for(const e of [...o.eventos,...o.colaboracao]) { e.at=antes(e.at); if(e.sinais) e.sinais.ultima=antes(e.sinais.ultima) }
    b.salvar(o) }
  envelhecer(60)
  pedir(b,'chat-1',{chave:'k2',prova:'pedir/k2',pedido:pedido('chat-1/p2',{resumo:'Novo'})}); envelhecer(3)
  b.colaborar('a',{evento:'retomar',autor:'chat-1',chave:'k2',executor:exec('a'),sinais:sinais(),prova:'retomar/k2'})
  assert.equal(b.run(['escopo.mjs','--minhas','chat-1'],{}).tarefas[0].pedido,'Novo')
})

test('8.17 veredito solto na implementação não impede encerrar a reserva na retomada',t=>{
  const b=bancada(t,[tarefa('a',{colaboracao:aberta('a','chat-1')})]); b.reservar('a')
  b.relatar('a',{veredito:'reprovado'}); pedir(b); recuar(b); retomar(b)
  assert.equal(b.ler('a').eventos.at(-1).tipo,'cancelamento')
})

test('8.17 oferta da própria titular segue por entrega e não serve para retomar',t=>{
  const b=bancada(t,[tarefa('a',{colaboracao:aberta('a','chat-1')})]); b.reservar('a')
  b.colaborar('a',{evento:'pedir',autor:'chat-1',chave:'volta',destino:dest,motivo:'Passar',origem:'Operador',prova:'pedir/of'}); recuar(b)
  assert.match(retomar(b,{sinais:sinais({maquina:'outra',ultima:null,confirmacao:'chat-2/ok'})},1),/aviso/i)
})

test('8.17 atividade do executor conta mesmo com caixa e espaços diferentes no nome',t=>{
  for(const autor of [' exec-a ','EXEC-A']) {
    const b=bancada(t,[tarefa('a',{colaboracao:aberta('a','chat-1')})]); b.reservar('a'); pedir(b); recuar(b)
    b.relatar('a',{autor,situacao:'progresso',prova:'anda/1'})
    assert.match(retomar(b,{},1),/atividade recente/i)
  }
})

test('8.17 quem perde a vez em uma troca de aviso também é avisado',t=>{
  const outro={chave:'volta-3',destino:{autor:'chat-3',plataforma:'claude'},prova:'pedir/3'}
  const b=bancada(t,[tarefa('a',{colaboracao:aberta('a','chat-1')})]); pedir(b); recuar(b,20); pedir(b,'chat-3',outro)
  const sessoes=b.run(['check.mjs','a'],{},2).colaboracao.avisos.filter(a=>a.autor==='chat-3').map(a=>a.sessao)
  assert.deepEqual(sessoes.sort(),['chat-1','chat-2'])
})

test('8.17 ciclo confere o pedido apresentado mesmo quando a conversa já teve um válido',t=>{
  const efetivo={...pedido('chat-2/velho'),conversa:nova,plataforma:'claude',at:haMin(60)}
  const b=bancada(t,[tarefa('a',{colaboracao:aberta('a','chat-1'),pedidos:[efetivo]})]); pedir(b)
  b.colaborar('a',{evento:'recusar',autor:'chat-1',chave:'volta',motivo:'Em uso',prova:'nao/1'})
  b.colaborar('a',{evento:'sair',autor:'chat-1',chave:'saida',feito:'x',pendencias:'y',referencia:'z',proxima:'w',prova:'sair/1'})
  const ciclo=(p,rc)=>JSON.stringify(b.run(['check.mjs','--fila'],{plano:undefined,versao:undefined,planos:[plano],
    sessao:{autor:nova,plataforma:'claude',intencao:'continuar',autorizadas:[{id:'a',...plano,prova:'plano/a',...(p&&{pedido:p})}]}},rc))
  assert.match(ciclo(pedido('chat-2/aviso'),2),/Fora do pedido/)
  assert.match(ciclo({origem:'Operador',prova:'chat-2/z'},2),/Fora do pedido/)
  assert.doesNotMatch(ciclo(undefined,0),/Fora do pedido/)
})

test('8.17 retomar exige declarar os recursos antes da nova reserva',t=>{
  const b=bancada(t,[tarefa('a',{colaboracao:aberta('a','chat-1')})]); pedir(b); recuar(b); retomar(b)
  assert.match(b.reservar('a',nova,{},1),/recursos/i)
  b.colaborar('a',{evento:'recursos',autor:nova,arquivos:['docs/a'],modulos:['a'],prova:'rec/1'}); b.reservar('a',nova)
})

test('8.17 segunda retomada troca a indicação de executor que ninguém usou',t=>{
  const b=bancada(t,[tarefa('a',{colaboracao:aberta('a','chat-1')})]); b.reservar('a'); pedir(b); recuar(b); retomar(b)
  const troca=(autor,executor,acao,rc=0)=>b.mudar('a',{tipo:'continuidade',evento:'substituir-executor',autor,plataforma:'claude',executor,etapa:'requirements',
    anterior:'req-a',acao,proxima:'Refazer',motivo:'Conversa anterior parada',origem:'Operador',prova:'sub/'+executor+acao},rc)
  const recursos=autor=>b.colaborar('a',{evento:'recursos',autor,arquivos:['docs/a'],modulos:['a'],prova:'rec/'+autor})
  recursos(nova); troca(nova,'exec-b','req-b'); assert.equal(typeof troca(nova,'exec-x','req-x',1),'string')
  const o=b.ler('a'), antes=x=>new Date(Date.parse(x)-60*60000).toISOString()
  for(const e of [...o.eventos,...o.colaboracao,...o.continuidade.historico]) { e.at=antes(e.at); if(e.sinais) e.sinais.ultima=antes(e.sinais.ultima) }
  b.salvar(o); const d3={autor:'chat-3',plataforma:'claude'}
  pedir(b,'chat-3',{chave:'v3',destino:d3,prova:'pedir/3'}); const q=b.ler('a'); q.colaboracao.at(-1).at=haMin(3); b.salvar(q)
  b.colaborar('a',{evento:'retomar',autor:'chat-3',chave:'v3',executor:'exec-c',sinais:sinais(),prova:'retomar/3'})
  recursos('chat-3'); assert.match(troca('chat-3','exec-c','req-b',1),/nova chave/i); troca('chat-3','exec-c','req-c')
  b.reservar('a','chat-3',{acao:'req-c',executor:'exec-c',acesso:{turno:'t3',area:'copia-a',escrita:true,git:true,testes:true,prova:'acesso/3'}})
  assert.equal(b.ler('a').continuidade.historico.length,2)
  // Uma indicação descartada não volta depois de outro cancelamento.
  const c=b.ler('a'); c.eventos.push({tipo:'cancelamento',autor:'chat-3',acao:'req-c',etapa:'requirements',proxima:'Refazer',prova:'canc/c',at:new Date().toISOString()}); b.salvar(c)
  assert.match(b.mudar('a',{tipo:'continuidade',evento:'substituir-executor',autor:'chat-3',plataforma:'claude',executor:'exec-d',etapa:'requirements',
    anterior:'req-c',acao:'req-b',proxima:'Refazer',motivo:'Trocar',origem:'Operador',prova:'sub/d'},1),/nova chave/i)
})

test('8.17 campos novos recusam dado sensível e pendência malformada na entrada',t=>{
  const b=bancada(t,[tarefa('a',{colaboracao:aberta('a','chat-1'),pedidos:[{...pedido(),conversa:'chat-1',plataforma:'claude',at:haMin(60)}]})]); b.reservar('a')
  const ponto={feito:'x',falta:'y',decisoes:'Nenhuma',pasta:'password=FAKE',ramo:'ramo-a',commit:null}
  assert.match(b.relatar('a',{ponto},1),/ponto/i); b.relatar('a',{ponto:{...ponto,pasta:'C:\\dev\\copia a'}})
  const c=bancada(t,[tarefa('a',{colaboracao:aberta('a','chat-1')})]); c.reservar('a'); pedir(c); recuar(c)
  retomar(c,{sinais:sinais({confirmacao:{x:'password=FAKE'}})},1)
  assert.equal(typeof c.mudar('n',{tipo:'entrada',autor:'chat-1',plataforma:'claude',tarefa:tarefa('n',{pendencias:{}}),pedido:pedido('chat-1/n')},1),'string')
  assert.equal(existsSync(c.path('n')),false)
})

test('8.17 quem registrou saída deixa de responder pela tarefa',t=>{
  const b=bancada(t,[tarefa('a',{colaboracao:aberta('a','chat-1'),pedidos:[{...pedido(),conversa:'chat-1',plataforma:'claude',at:haMin(60)}]})])
  b.colaborar('a',{evento:'sair',autor:'chat-1',chave:'saida',feito:'x',pendencias:'y',referencia:'z',proxima:'w',prova:'sair/1'})
  assert.deepEqual(b.run(['escopo.mjs','--minhas','chat-1'],{}).tarefas,[])
  assert.deepEqual(b.run(['escopo.mjs','--projeto'],{}).livres.map(x=>x.id),['a'])
})

test('8.17 parecer da CLI entregue durante o aviso não conta como atividade da titular',t=>{
  const {tarefa:o}=tarefaEmRevisao(false,'az89-codex','codex'), resposta=o.colaboracao.pop(), b=bancada(t,[o])
  pedir(b); recuar(b); const x=b.ler('a'); x.colaboracao.push({...resposta,prova:'monitor/'+hash(JSON.stringify(['a','rev'])),at:haMin(1)}); b.salvar(x)
  const codigo=hash(JSON.stringify(['a','rev']))
  // Sem o registro de entrega do monitor, a mesma prova é atividade comum. Com a tentativa aberta, também.
  assert.match(retomar(b,{},1),/atividade recente/i)
  b.monitor={revisoes:{[codigo]:Date.now()-180000}}; assert.match(retomar(b,{},1),/atividade recente/i)
  const velha=JSON.parse(JSON.stringify(x)); velha.colaboracao.push(velha.colaboracao.splice(-2,1)[0]); velha.colaboracao.at(-2).at=haMin(25)
  const aberta1=bancada(t,[velha]); aberta1.monitor=b.monitor; assert.match(retomar(aberta1,{},1),/ainda não terminou/i)
  b.monitor={entregues:[codigo]}
  // O código de outra tentativa não serve.
  const falso=bancada(t,[JSON.parse(JSON.stringify(x).replaceAll(hash(JSON.stringify(['a','rev'])),'a'.repeat(64)))]); falso.monitor=b.monitor; assert.match(retomar(falso,{},1),/atividade recente/i)
  retomar(b); assert.equal(b.ler('a').colaboracao.at(-1).evento,'retomar')
})

test('8.17 falha do sistema traz só o código, sem caminho nem dado',t=>{
  const b=bancada(t,[tarefa('a')])
  assert.equal(b.run(['transition.mjs','sumiu','0'.repeat(64)],{tipo:'relato'},1),'Falha local (ENOENT). Releia a tarefa antes de prosseguir.\n')
})

test('8.17 nome parecido com o da CLI não dispensa a conferência de atividade',t=>{
  for(const [titular,executor] of [['az89-chat',exec('a')],['AZ89-lider',exec('a')]]) {
    const b=bancada(t,[tarefa('a',{colaboracao:aberta('a',titular)})]); b.reservar('a',titular,{executor}); pedir(b)
    const x=b.ler('a'); x.colaboracao.at(-1).at=haMin(3); x.eventos[0].at=haMin(4); b.salvar(x)
    assert.match(retomar(b,{},1),/atividade recente/i)
  }
})

test('8.17 fila inicial exige o commit legível',async()=>{
  const {filaInicial}=await import(url('rito.mjs')), arvore='100644 blob '+'a'.repeat(40)+'\t.reversa/central/README.md\n'
  const marcador='# Central Reversa AZ\n\nCoordenação exclusiva deste projeto.\n', commit='tree '+'b'.repeat(40)+'\nauthor x\n\nraiz\n'
  assert.equal(filaInicial({commit,arvore,marcador}),true); assert.equal(filaInicial({commit:'',arvore,marcador}),false)
  assert.equal(filaInicial({commit:commit.replace('\n','\nparent '+'c'.repeat(40)+'\n'),arvore,marcador}),false)
})

test('8.17 parecer aprovado já entregue passa para a nova titular sem outra revisão',t=>{
  for(const relatado of [true,false]) {
    const {sha,tarefa:o0}=tarefaEmRevisao(relatado), o=JSON.parse(JSON.stringify(o0).replaceAll('reprovado','aprovado')), b=bancada(t,[o])
    pedir(b); recuar(b); retomar(b)
    assert.equal(b.ler('a').eventos.at(-1).tipo,'transferencia')
    if(!relatado) b.mudar('a',{tipo:'relato',autor:'revisor',etapa:'revisao',acao:'revisao',base:sha,sha,situacao:'entrega',skill:'controle-revisao',prova:'p/revisao',veredito:'aprovado'},2)
    b.mudar('a',{tipo:'retorno',autor:nova,executor:'revisor',acao:'revisao',etapa:'revisao',proxima:'CI',sha,provaEntrega:'p/revisao',prova:'c/revisao'})
    b.colaborar('a',{evento:'recursos',autor:nova,arquivos:['docs/a'],modulos:['a'],prova:'rec/1'})
    assert.equal(b.run(['check.mjs','a'],{}).seguinte,'ci')
  }
})

// Revisão da CLI respondida e relatada, com acesso só de leitura.
function entregue(veredito) {
  const {sha,tarefa:o}=tarefaEmRevisao(false,'az89-codex','codex'), r=o.eventos.at(-1), resposta=o.colaboracao.at(-1)
  r.acesso={turno:'t',area:'copia-a',leitura:true,escrita:false,git:'dispensado',testes:'dispensado',prova:'ac/revisao'}; resposta.veredito=veredito
  o.eventos.push({at:r.at,autor:'az89-codex',etapa:'revisao',proxima:'x',acao:'revisao',skill:'controle-revisao',tipo:'relato',base:sha,sha,situacao:'entrega',prova:resposta.prova,veredito})
  return {sha,o}
}

test('8.17 aprovação contestada por pendência não prende a tarefa na retomada',t=>{
  const {o}=entregue('aprovado'), b=bancada(t,[o]), pend={tipo:'pendencia',autor:'chat-1',acao:'revisao',etapa:'revisao',proxima:'Rever',prova:'pend/1'}
  assert.match(b.mudar('a',pend,1),/registre o retorno/i)
  // Registro deixado por versão anterior.
  const manual=JSON.parse(JSON.stringify(tarefaEmRevisao(true).tarefa).replaceAll('reprovado','aprovado'))
  // Um relato posterior de progresso ou impedimento não desfaz a contestação.
  for(const antiga of [o,manual]) for(const situacao of [undefined,'progresso','impedimento']) {
    const x=JSON.parse(JSON.stringify(antiga)), {veredito,...entrega}=x.eventos.at(-1); x.eventos.push({...pend,at:entrega.at}); x.estado='aguardando'
    if(situacao) x.eventos.push({...entrega,situacao,prova:'p/depois'})
    const c=bancada(t,[x]); pedir(c,nova,{},2); recuar(c); retomar(c)
    assert.equal(c.ler('a').eventos.at(-1).tipo,'cancelamento')
    c.colaborar('a',{evento:'recursos',autor:nova,arquivos:['docs/a'],modulos:['a'],prova:'rec/1'})
    c.mudar('a',{tipo:'continuidade',evento:'substituir-executor',autor:nova,plataforma:'claude',executor:'revisor-2',etapa:'revisao',
      anterior:'revisao',acao:'rev-2',proxima:'Revisar',motivo:'Aprovação contestada',origem:'Operador',prova:'sub/1'})
    c.mudar('a',{tipo:'reserva',autor:nova,etapa:'revisao',acao:'rev-2',skill:'controle-revisao',executor:'revisor-2',plataforma:'claude',modo:'subagentes',
      modelo:'demo',natureza:'rotina',esforco:'medio',proxima:'x',acesso:{turno:'t2',area:'copia-a',leitura:true,escrita:false,git:'dispensado',testes:'dispensado',prova:'ac/2'}})
    assert.equal(c.ler('a').eventos.at(-1).acao,'rev-2')
  }
})

test('8.17 aprovação dada depois da pendência passa para a nova titular',t=>{
  const {sha,tarefa:o0}=tarefaEmRevisao(false), o=JSON.parse(JSON.stringify(o0).replaceAll('reprovado','aprovado')), at=o.eventos.at(-1).at
  o.eventos.push({tipo:'pendencia',autor:'chat-1',acao:'revisao',etapa:'revisao',proxima:'Rever',prova:'pend/1',at}); o.colaboracao.at(-1).posicao++; o.estado='aguardando'
  const b=bancada(t,[o]); pedir(b,nova,{},2); recuar(b); retomar(b)
  assert.equal(b.ler('a').eventos.at(-1).tipo,'transferencia')
  b.mudar('a',{tipo:'relato',autor:'revisor',etapa:'revisao',acao:'revisao',base:sha,sha,situacao:'entrega',skill:'controle-revisao',prova:'p/revisao',veredito:'aprovado'},2)
  b.mudar('a',{tipo:'retorno',autor:nova,executor:'revisor',acao:'revisao',etapa:'revisao',proxima:'CI',sha,provaEntrega:'p/revisao',prova:'c/revisao'})
})

test('8.17 parecer transferido não ocupa a CLI de outra tarefa',t=>{
  for(const veredito of ['aprovado','reprovado']) {
    const {o}=entregue(veredito), d=JSON.parse(JSON.stringify(entregue(veredito).o).replaceAll('b'.repeat(40),'c'.repeat(40)).replaceAll('ramo-a','ramo-d').replaceAll('copia-a','copia-d').replaceAll('docs/a','docs/d').replace('"modulos":["a"]','"modulos":["d"]'))
    d.id='d'; const acesso={...d.eventos.at(-2).acesso,prova:'ac/nova'}; d.eventos.splice(-2); d.colaboracao.pop()
    const b=bancada(t,[o,d]); pedir(b); recuar(b); retomar(b)
    b.mudar('d',{tipo:'reserva',autor:'chat-1',etapa:'revisao',acao:'rev-d',pedido:'rev',skill:'controle-revisao',executor:'az89-codex',plataforma:'codex',modo:'subagentes',
      modelo:'demo',natureza:'rotina',esforco:'medio',proxima:'x',acesso})
    assert.equal(b.ler('d').eventos.at(-1).tipo,'reserva')
  }
})

test('8.17 monitor e retomada reconhecem a mesma rota técnica',async()=>{
  const {rotaTecnica}=await import(url('colaboracao.mjs')), h=x=>hash(x), key=h(JSON.stringify(['a','rev'])), rota=h('az89/'+key)
  const p={tecnico:true,chave:'rev',autor:'chat-1',plataforma:'claude',assunto:'x',sha:'s',destino:{autor:'az89-codex',plataforma:'codex'}}
  const q={...p,chave:'alternativa-'+rota,destino:{autor:'az89-interno-'+rota.slice(0,24),plataforma:'claude'}}, v={pedidos:[p,q]}
  assert.equal(rotaTecnica('a',v,p).codigo,key); assert.equal(rotaTecnica('a',v,q).codigo,rota); assert.equal(rotaTecnica('a',v,q).origem,p)
  for(const x of [{...q,destino:{...q.destino,autor:'az89-interno-outro'}},{...q,chave:'alternativa-'+'a'.repeat(64)},{...p,destino:{autor:'az89-pessoa',plataforma:'codex'}},{...p,plataforma:'codex'}])
    assert.equal(rotaTecnica('a',v,x),undefined)
  const g={...p,destino:{autor:'az89-gemini',plataforma:'gemini'}}
  assert.equal(rotaTecnica('a',{pedidos:[g,q]},q),undefined)
})

test('8.17 resposta que repetiu a prova de outro relato ainda pode ser transcrita',t=>{
  for(const veredito of ['aprovado','reprovado']) for(const usada of ['p/revisao','p/testes']) {
    const {sha,tarefa:o0}=tarefaEmRevisao(false), o=JSON.parse(JSON.stringify(o0).replaceAll('reprovado',veredito)), r=o.eventos.at(-1), resposta=o.colaboracao.at(-1)
    resposta.prova=usada
    if(usada==='p/revisao') { o.eventos.push({at:r.at,autor:'revisor',etapa:'revisao',proxima:'x',acao:'revisao',skill:r.skill,tipo:'relato',base:sha,sha,situacao:'progresso',prova:usada}); resposta.posicao++ }
    const b=bancada(t,[o]); pedir(b); recuar(b); retomar(b)
    const relato=(extra,rc=1)=>b.mudar('a',{tipo:'relato',autor:'revisor',etapa:'revisao',acao:'revisao',base:sha,sha,situacao:'entrega',skill:'controle-revisao',prova:'p/nova',veredito,...extra},rc)
    assert.match(relato({veredito:veredito==='aprovado'?'reprovado':'aprovado'}),/confira a resposta/i)
    relato({},2)
    b.mudar('a',{tipo:'retorno',autor:nova,executor:'revisor',acao:'revisao',etapa:'revisao',proxima:'x',sha,provaEntrega:'p/nova',prova:'c/revisao'})
    assert.equal(b.ler('a').eventos.at(-1).tipo,'recibo')
  }
  // Com a prova da resposta ainda livre, a transcrição continua exigindo a mesma.
  const {sha,tarefa:o}=tarefaEmRevisao(false), b=bancada(t,[o])
  assert.match(b.mudar('a',{tipo:'relato',autor:'revisor',etapa:'revisao',acao:'revisao',base:sha,sha,situacao:'entrega',skill:'controle-revisao',prova:'p/outra',veredito:'reprovado'},1),/confira a resposta/i)
})

test('8.17 pendência depois da resposta ainda sem relato contesta a aprovação e preserva a reprovação',t=>{
  for(const [veredito,fim] of [['aprovado','cancelamento'],['reprovado','transferencia']]) {
    const o=JSON.parse(JSON.stringify(tarefaEmRevisao(false).tarefa).replaceAll('reprovado',veredito))
    o.eventos.push({tipo:'pendencia',autor:'chat-1',acao:'revisao',etapa:'revisao',proxima:'Rever',prova:'pend/1',at:o.eventos.at(-1).at}); o.estado='aguardando'
    const b=bancada(t,[o]); pedir(b,nova,{},2); recuar(b); retomar(b)
    assert.equal(b.ler('a').eventos.at(-1).tipo,fim)
  }
})

test('8.17 aprovação contestada não volta a valer com outra transcrição da mesma resposta',t=>{
  const {sha,o}=entregue('aprovado'), pend={tipo:'pendencia',autor:'chat-1',acao:'revisao',etapa:'revisao',proxima:'Rever',prova:'pend/1',at:o.eventos.at(-1).at}
  const relato={tipo:'relato',autor:'az89-codex',etapa:'revisao',acao:'revisao',base:sha,sha,situacao:'entrega',skill:'controle-revisao',prova:'p/nova',veredito:'aprovado'}
  // Já entregue e contestada em versão anterior: a mesma resposta não gera segunda entrega.
  const x=JSON.parse(JSON.stringify(o)); x.eventos.push(pend); x.estado='aguardando'
  assert.match(bancada(t,[x]).mudar('a',relato,1),/confira a resposta/i)
  // Contestada antes da primeira transcrição: transcrever depois não apaga a contestação.
  const y=JSON.parse(JSON.stringify(o)), entrega=y.eventos.pop(); y.eventos.push(pend,entrega); y.estado='aguardando'
  const b=bancada(t,[y]); pedir(b,nova,{},2); recuar(b); retomar(b)
  assert.equal(b.ler('a').eventos.at(-1).tipo,'cancelamento')
})

test('8.17 depois da resposta técnica só cabe o retorno, não a pendência',t=>{
  for(const veredito of ['aprovado','reprovado']) {
    const o=JSON.parse(JSON.stringify(tarefaEmRevisao(false).tarefa).replaceAll('reprovado',veredito)), b=bancada(t,[o])
    assert.match(b.mudar('a',{tipo:'pendencia',autor:'chat-1',acao:'revisao',etapa:'revisao',proxima:'Rever',prova:'pend/1'},1),/registre o retorno/i)
  }
  const {tarefa:o}=tarefaEmRevisao(false); o.colaboracao.pop()
  bancada(t,[o]).mudar('a',{tipo:'pendencia',autor:'chat-1',acao:'revisao',etapa:'revisao',proxima:'Rever',prova:'pend/1'},2)
})

// Antivírus e indexadores abrem o arquivo sem permitir a troca. No Windows isso devolve EPERM por um instante.
test('8.17 gravação espera quem segura o arquivo por um instante e desiste sem deixar restos',{skip:process.platform!=='win32'},async t=>{
  for(const [ms,rc] of [[900,0],[6000,1]]) {
    const b=bancada(t,[tarefa('a',{colaboracao:aberta('a','chat-1')})]), antes=readFileSync(b.path('a'))
    const dono=spawn('powershell',['-NoProfile','-Command',`$f=[IO.File]::Open('${b.path('a')}','Open','Read','Read'); 'pronto'; Start-Sleep -Milliseconds ${ms}; $f.Close()`],{windowsHide:true})
    const fim=new Promise(r=>dono.once('close',r))
    await new Promise((r,erro)=>{ dono.stdout.once('data',r); dono.once('error',erro) })
    const saida=b.reservar('a','chat-1',{},rc)
    if(rc) { assert.match(saida,/Falha local \((EPERM|EBUSY|EACCES)\)/); assert.deepEqual(readFileSync(b.path('a')),antes); dono.kill() }
    else assert.equal(b.ler('a').eventos.at(-1).tipo,'reserva')
    await fim
    assert.deepEqual(readdirSync(b.cwd).filter(n=>/\.(lock|tmp)$/.test(n)),[])
  }
})

test('8.18 tentativa da CLI sem desfecho segura a troca imediata',t=>{
  const {tarefa:o}=tarefaEmRevisao(false,'az89-codex','codex'); o.colaboracao.pop(); const b=bancada(t,[o]), d={autor:'chat-2',plataforma:'claude'}
  b.colaborar('a',{evento:'pedir',...d,chave:'t',destino:d,imediato:true,motivo:'Ordem',origem:'Operador',prova:'t/1',pedido:pedido('chat-2/assuma')})
  const assumir=rc=>b.colaborar('a',{evento:'retomar',...d,chave:'t',copia:{pasta:'nova',ramo:'claude/nova'},sinais:sinais(),prova:'t/2'},rc)
  b.monitor={revisoes:{[hash(JSON.stringify(['a','rev']))]:Date.now()-60000}}; assert.match(assumir(1),/ainda não terminou/i)
  b.monitor={revisoes:{}}; assumir()
})

test('8.18 conexão que cai depois do envio pede conferência antes de repetir',async t=>{
  const r=remoto(t); r.gravar('a',tarefa('a',{colaboracao:aberta('a','chat-1')}))
  await assert.rejects(publicar({cwd:r.cwd,id:'a',ops:[reserva('a')],comum,depoisDeEnviar:()=>r.git('remote','set-url','origin',join(r.dir,'sem-rede'))}),/Gravação não confirmada/)
})
