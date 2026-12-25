import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { aberta, bancada, exec, haMin, pedido, plano, tarefa } from './apoio817.mjs'
import { comum, remoto, reserva, relato } from './remoto817.mjs'

const nova='chat-2', dest={autor:nova,plataforma:'claude'}
const {publicar}=await import('../payload/.reversa/central/publicar.mjs')
const url=n=>new URL('../payload/.reversa/central/'+n,import.meta.url).href
const sinais=(extra={})=>({ultima:haMin(20),agentes:0,maquina:'local',conferencia:'Conferido',...extra})
const pedir=(b,autor=nova,extra={},rc=0)=>b.colaborar('a',{evento:'pedir',autor,chave:'volta',destino:{autor,plataforma:'claude'},
  motivo:'Conversa fechada',origem:'Operador',prova:'pedir/'+autor,...extra},rc)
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
  assert.match(b.colaborar('a',op,1),/pedido/i)
  b.colaborar('a',{...op,pedido:pedido('chat-2/assuma')})
  assert.equal(b.ler('a').pedidos.at(-1).conversa,nova)
})

for(const [nome,s] of [
  ['data numérica',{ultima:0}],['data sem hora',{ultima:'2026-01-01'}],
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
  assert.match(pedir(b,'chat-1',volta,1),/novo pedido/i)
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

test('8.17 recusa a Central como fonte de código, contexto extra e envio para outro endereço',async t=>{
  const r=remoto(t), antes=r.ponta()
  const {acao,...semAcao}=relato('a')
  for(const extra of [{principal:'codex/reversa-central'},{principal:'Codex/Reversa-Central'},{comum:{...comum,acao},ops:[reserva('a'),semAcao]}])
    await assert.rejects(publicar({cwd:r.cwd,id:'a',ops:[reserva('a')],comum,...extra}),/ramo principal|contexto comum/i)
  r.git('remote','set-url','--push','origin',join(r.dir,'outro'))
  await assert.rejects(publicar({cwd:r.cwd,id:'a',ops:[reserva('a')],comum}),/mesmo endereço/i)
  assert.equal(r.ponta(),antes)
})

test('8.17 registro irregular na fila interrompe a gravação',async t=>{
  const r=remoto(t)
  r.gravar('b',r.ler('b'),'100755')
  await assert.rejects(publicar({cwd:r.cwd,id:'a',ops:[reserva('a')],comum}),/irregular/i)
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
  for(const cmd of [join(pasta,'eco.cmd'),'eco']) {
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
  pedir(b,nova,{},2); recuar(b); retomar(b)
  b.colaborar('a',{evento:'recursos',autor:nova,arquivos:['docs/a'],modulos:['a'],prova:'rec/1'})
  b.reservar('a',nova,{acao:'req-2',executor:'exec-novo',acesso:{turno:'t2',area:'copia-a',escrita:true,git:true,testes:true,prova:'acesso/2'}})
  assert.equal(b.ler('a').estado,'aberta')
})

test('8.17 aviso abandonado cede lugar a novo pedido do operador, aviso recente ou entregue não',t=>{
  const b=bancada(t,[tarefa('a',{colaboracao:aberta('a','chat-1')})]); b.reservar('a'); pedir(b); recuar(b,10)
  const outro={chave:'terceira',prova:'pedir/3'}
  pedir(b,'chat-3',outro,1); recuar(b,600); pedir(b,'chat-3',outro)
  assert.equal(b.run(['check.mjs','a'],{},2).colaboracao.transferencia.chave,'terceira')
  retomar(b,{},1)
  const c=bancada(t,[tarefa('a',{colaboracao:aberta('a','chat-1')})]); pedir(c)
  c.colaborar('a',{evento:'entregar',autor:'chat-1',chave:'volta',feito:'x',pendencias:'y',referencia:'z',prova:'ent/1'}); recuar(c,600)
  pedir(c,'chat-3',outro,1)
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
  for(const pedidos of [{},[null],[{prova:1}]]) assert.throws(()=>check(tarefa('a',{pedidos})),/pedido/i)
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

test('8.17 trava de antes da última inicialização é abandonada mesmo com o PID em uso',async t=>{
  const pasta=mkdtempSync(join(tmpdir(),'az817-boot-')); t.after(()=>rmSync(pasta,{recursive:true,force:true}))
  const trava=join(pasta,'x.lock'), dono=join(trava,process.pid+'-velho'), {ocupar}=await import(url('trava.mjs'))
  mkdirSync(trava); writeFileSync(dono,''); assert.equal(await ocupar([trava],200),undefined)
  const d=new Date('2020-01-01T00:00:00Z'); utimesSync(dono,d,d); const soltar=await ocupar([trava],500); assert.ok(soltar); soltar()
})
