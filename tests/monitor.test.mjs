import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, execFile } from 'node:child_process'
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createHash } from 'node:crypto'
import { monitor, validarTexto } from '../payload/.reversa/central/monitor.mjs'

const ref = 'codex/reversa-central'
const now = Date.parse('2026-01-02T15:30:00Z')
const hash = text => createHash('sha256').update(text).digest('hex')
function fixture(t) {
  const root = mkdtempSync(join(tmpdir(),'az87-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const remote = join(root,'bare'), cwd = join(root,'client')
  const git = (...args) => execFileSync('git',['-c','commit.gpgsign=false','-c','user.name=Test','-c','user.email=test@example.invalid',...args], {cwd,encoding:'utf8',windowsHide:true}).trim()
  mkdirSync(cwd)
  git('init','-q','--bare',remote)
  git('init','-q','-b',ref)
  git('remote','add','origin',remote)
  const path = '.reversa/previas/demo.md'
  mkdirSync(join(cwd,'.reversa/previas'),{recursive:true})
  mkdirSync(join(cwd,'.reversa/central'))
  const text = 'Uma tela com opções de contato.'
  writeFileSync(join(cwd,path),text)
  git('add','.')
  git('commit','-qm','fixture')
  const sha = git('rev-parse','HEAD')
  const tasks=[]
  function add(id, plataforma='claude', extra={}) {
    const base = { autor:'titular', plataforma:plataforma==='claude'?'codex':'claude', at:new Date(now).toISOString(),posicao:0 }
    const task = {id,estado:'aberta',objetivo:'Demo',responsavel:'dev',tipo:'implementacao',rito:4,mudanca:'regra',tela:false,etapa:'requirements',proxima:'Conferir',
      refs:{worktree:'demo',branch:'demo',sha},eventos:[],decisoes:[],dependencias:[],bloqueios:[],colaboracao:[
        {...base,evento:'abrir',modulos:[],arquivos:['docs/demo.md'],prova:'abrir'},
        {...base,evento:'auditar',chave:'revisar',assunto:'Opinião sobre a tela',sha,prova:'chat/1',destino:{plataforma,autor:'az87-'+plataforma},
          artefato:{commit:sha,caminho:path,hash:hash(text)},...extra}]}
    tasks.push(task)
    return task
  }
  const file = id=>'.reversa/central/'+id+'.json'
  function push(){
    for(const task of tasks) writeFileSync(join(cwd,file(task.id)),JSON.stringify(task))
    git('add','.')
    git('commit','-qm','entrada')
    git('push','-q','origin','HEAD')
  }
  let calls=0
  const run = (opts={})=>monitor({cwd, repo:'demo/project', local:remote, agora:now, modelo:async ({conteudo})=>{
    calls++
    assert.ok(conteudo.includes(text))
    return 'Falta distinguir os dois canais de contato.'
  }, ...opts})
  const auth = (id,alteracoes={})=>run({modo:'autorizar',id,chave:'revisar',digest:hash(text),
    pedido:hash(JSON.stringify(tasks.find(task=>task.id===id).colaboracao[1])),...alteracoes})
  const get = id=>JSON.parse(git('--git-dir='+remote,'show',ref+':'+file(id)))
  return {cwd,remote,root,add,push,run,get,auth,git,calls:()=>calls}
}

test('opinião só após adesão e autorização exata, mesmo com dois leitores e um reinício', async t=>{
  const f=fixture(t)
  f.add('antiga')
  f.push()
  await f.run({modo:'ativar'})
  await assert.rejects(f.auth('antiga'))
  f.add('nova')
  f.push()
  await f.run()
  assert.equal(f.calls(),0)
  await assert.rejects(f.run({modo:'autorizar',id:'nova',chave:'revisar',digest:'a'.repeat(64)}))
  await f.auth('nova')
  const original=f.git('rev-parse','HEAD')
  await f.run({modo:'pausar'})
  await f.run()
  assert.equal(f.calls(),0)
  await f.run({modo:'retomar'})
  const results=await Promise.allSettled([f.run(),f.run()])
  assert.ok(results.some(r=>r.status==='fulfilled'), JSON.stringify(results.map(r=>r.reason?.stack)))
  await f.run()
  assert.equal(f.calls(),1)
  const r=f.get('nova').colaboracao
  assert.equal(r.length,3)
  assert.equal(r[2].evento,'responder')
  assert.equal(r[2].chave,'revisar')
  assert.equal(r[2].veredito,undefined)
  assert.equal(f.git('rev-parse','HEAD'),original)
  assert.equal(f.git('status','--porcelain'),'')
})

test('somente opinião autorizada, sem sessão alheia nem artefato trocado', async t=>{
  const f=fixture(t)
  f.add('inicio')
  f.push()
  await f.run({modo:'ativar'})
  f.add('geral','claude',{destino:{plataforma:'claude'}})
  const changed=f.add('trocado')
  const mesma=f.add('mesma')
  for(const e of mesma.colaboracao)e.plataforma='claude'
  f.add('pausa').bloqueios.push('Aguardar')
  f.push()
  for(const id of ['geral','pausa','mesma']) await assert.rejects(f.auth(id))
  await assert.rejects(f.auth('trocado',{pedido:'0'.repeat(64)}))
  await f.auth('trocado')
  changed.colaboracao[1].assunto='Outra finalidade'
  f.push()
  await f.run()
  assert.equal(f.calls(),0)
})

test('três tentativas juntas por dia, falha não repete, quarto espera meia-noite em Perth',async t=>{
  const f=fixture(t)
  f.add('primeira')
  f.push()
  await f.run({modo:'ativar'})
  for(const id of ['a','b','c','d'])f.add(id,id==='b'?'claude':'codex')
  f.push()
  for(const id of ['a','b','c','d'])await f.auth(id)
  let errors=0
  await f.run({modelo:async()=>{errors++;throw Error('interrompido')}})
  for(let i=0;i<3;i++)await f.run()
  assert.equal(errors,1)
  assert.equal(f.calls(),2)
  await f.run({agora:now+3600000})
  assert.equal(f.calls(),3)
  assert.equal(f.get('a').colaboracao.length,2)
})

test('bloqueia dados sensíveis, binários e entradas longas',()=>{
  for(const texto of ['test@example.invalid','password=abcd','\0','a'.repeat(65537),'https://demo.invalid','+61 400 111 222'])assert.throws(()=>validarTexto(texto))
})

test('falha após inferência permite entregar o retorno local sem usar outra chamada',async t=>{
  const f=fixture(t)
  f.add('exemplo')
  f.push()
  await f.run({modo:'ativar'})
  f.add('retomar')
  f.push()
  await f.auth('retomar')
  const r=await f.run({modelo:async()=>{
    await f.run({modo:'pausar'})
    return 'O texto não explica o custo.'
  }})
  assert.equal(r.estado,'reconciliar')
  assert.deepEqual(r.continuidade,[])
  await f.run({modo:'retomar'})
  const d=join(f.cwd,'.git','az-monitor')
  const ret=join(d,readdirSync(d).find(name=>name.endsWith('.retorno')))
  const original=readFileSync(ret,'utf8')
  writeFileSync(ret,JSON.stringify({codigo:'outro',resposta:'Parecer de outra tarefa.'}))
  await assert.rejects(f.run())
  writeFileSync(ret,original)
  assert.deepEqual((await f.run()).continuidade,[])
  assert.equal(f.calls(),0)
  assert.equal(f.get('retomar').colaboracao.at(-1).assunto,'O texto não explica o custo.')
})

test('dois processos iniciados juntos não repetem o parecer nem removem a reserva',async t=>{
  const f=fixture(t)
  f.add('inicio')
  f.push()
  await f.run({modo:'ativar'})
  f.add('nova')
  f.push()
  await f.auth('nova')
  const arquivo=join(f.root,'chamadas')
  const code = [
    'import {monitor} from '+JSON.stringify(new URL('../payload/.reversa/central/monitor.mjs',import.meta.url).href),
    'import {appendFileSync} from "node:fs"',
    'const opts='+JSON.stringify({cwd:f.cwd,local:f.remote,agora:now,repo:'demo/project'}),
    'await monitor({...opts,modelo:async()=>{appendFileSync('+JSON.stringify(arquivo)+',"X");return "Comparação pouco legível."}})'
  ].join(';')
  function run(){
    return new Promise(resolve=>execFile(process.execPath,['--input-type=module','-e',code],{windowsHide:true},e=>resolve(!e)))
  }
  const results=await Promise.all([run(),run()])
  assert.ok(results.some(Boolean))
  assert.equal(readFileSync(arquivo,'utf8'),'X')
  assert.equal(f.get('nova').colaboracao.at(-1).evento,'responder')
  f.git('fetch','-q','origin',ref)
  f.git('merge','--ff-only','-q','FETCH_HEAD')
  const pai=f.git('rev-parse','HEAD')
  const anterior=f.git('rev-parse','HEAD~2')
  const tree=f.git('rev-parse',anterior+'^{tree}')
  const ramo=f.git('commit-tree',tree,'-p',anterior,'-m','ramo')
  const merge=f.git('commit-tree',tree,'-p',pai,'-p',ramo,'-m','perda no merge')
  f.git('merge','--ff-only','-q',merge)
  f.git('push','-q','origin','HEAD')
  await assert.rejects(f.run())
})

test('recusa local preserva a tarefa recusada sem impedir outra opinião', async t=>{
  const f=fixture(t)
  f.add('inicio')
  f.push()
  await f.run({modo:'ativar'})
  const antiga=f.add('recusada')
  antiga.continuidade={plano:'demo',versao:'1',prova:'demo/plano',prioridade:1,historico:[
    {evento:'recusa', autor:'titular', motivo:'Preservar como histórico', prova:'demo/rejeitada',
      proxima:'Não implementar', versao:'1', etapa:'requirements', sha:antiga.refs.sha,
      at:new Date(now).toISOString(), origem:'Operador'}]}
  f.add('livre')
  f.push()
  assert.equal((await f.run({modo:'status'})).pausa,false)
  await assert.rejects(f.auth('recusada'))
  await f.auth('livre')
  await f.run()
  assert.equal(f.calls(),1)
  assert.equal(f.get('livre').colaboracao.at(-1).evento,'responder')
  assert.deepEqual(f.get('recusada'),antiga)
})

function acompanhada(f,id) {
  const t=f.add(id)
  t.colaboracao.pop()
  t.continuidade={plano:'demo',versao:'1',prova:'demo/plano',prioridade:1,historico:[]}
  return t
}

function decisao(t,evento,extra={}) {
  t.continuidade.historico.push({evento,autor:'titular',motivo:'Detalhe privado',prova:'demo/'+evento,
    proxima:'Ação privada',versao:'1',etapa:'requirements',sha:t.refs.sha,at:new Date(now).toISOString(),...extra})
}

test('alertas de continuidade usam a atividade mais recente e não alteram a fila',async t=>{
  const f=fixture(t)
  const livre=acompanhada(f,'livre')
  const ocupada=acompanhada(f,'ocupada')
  const reserva={tipo:'reserva',autor:'titular',executor:'dev',acao:'privada',etapa:'requirements',
    skill:'reversa-requirements',modelo:'demo',plataforma:'codex',base:ocupada.refs.sha,at:new Date(now).toISOString()}
  ocupada.eventos.push(reserva)
  const progresso=acompanhada(f,'progresso')
  const recente=new Date(now+1).toISOString()
  progresso.eventos.push(reserva,{...reserva,tipo:'relato',autor:'dev',situacao:'progresso',
    prova:'demo/progresso',sha:progresso.refs.sha,at:recente})
  decisao(acompanhada(f,'decisao'),'tecnica',{at:recente})
  const conversa=acompanhada(f,'conversa')
  decisao(conversa,'tecnica')
  conversa.colaboracao[0].at=recente
  delete acompanhada(f,'sem-data').colaboracao
  f.add('legado')
  f.push()
  await assert.rejects(f.run({modo:'status'}))
  await f.run({modo:'ativar'})
  const pai=f.git('--git-dir='+f.remote,'rev-parse',ref)
  assert.deepEqual((await f.run({modo:'status',agora:now+899999})).continuidade,[])
  assert.deepEqual((await f.run({agora:now+900000})).continuidade,[
    {id:'livre',estado:'sem-progresso'},{id:'ocupada',estado:'reserva-a-conferir'}])
  assert.deepEqual((await f.run({modo:'status',agora:now+900001})).continuidade,[
    {id:'conversa',estado:'sem-progresso'},{id:'decisao',estado:'sem-progresso'},
    {id:'livre',estado:'sem-progresso'},{id:'ocupada',estado:'reserva-a-conferir'},
    {id:'progresso',estado:'reserva-a-conferir'}])
  assert.equal(f.calls(),0)
  assert.equal(f.git('--git-dir='+f.remote,'rev-parse',ref),pai)
  assert.deepEqual(f.get('livre'),livre)
})

test('somente pergunta opcional delegada pede reconferência aos 60 s, sem decidir pelo operador',async t=>{
  const f=fixture(t)
  const dados={pergunta:'pergunta-privada',assunto:'tecnica',opcoes:['Opção privada','Outra'],recomendada:'Opção privada'}
  const delegada={...dados,padrao:dados.recomendada,opcional:true,baixoRisco:true,reversivel:true,delegacao:'demo/delegacao'}
  const tarefa=acompanhada(f,'opcional')
  decisao(tarefa,'pergunta',delegada)
  decisao(tarefa,'tecnica',{envioDe:dados.pergunta})
  decisao(acompanhada(f,'obrigatoria'),'pergunta',dados)
  decisao(acompanhada(f,'recusada'),'recusa',{origem:'Operador'})
  decisao(acompanhada(f,'pausada'),'pausa',{origem:'Operador'})
  decisao(acompanhada(f,'substituida'),'substituicao',{por:'opcional'})
  acompanhada(f,'bloqueada').bloqueios.push('Dados privados')
  acompanhada(f,'dependente').dependencias.push('obrigatoria')
  acompanhada(f,'aguardando').estado='aguardando'
  f.push()
  await f.run({modo:'ativar'})
  const pai=f.git('--git-dir='+f.remote,'rev-parse',ref)
  assert.deepEqual((await f.run({agora:now+59999})).continuidade,[])
  const alertas=[{id:'opcional',estado:'reconferir-pergunta'}]
  assert.deepEqual((await f.run({modo:'status',agora:now+60000})).continuidade,alertas)
  assert.deepEqual((await f.run({agora:now+900000})).continuidade,alertas)
  assert.equal(f.git('--git-dir='+f.remote,'rev-parse',ref),pai)
  assert.deepEqual(f.get('opcional'),tarefa)
  assert.equal(f.calls(),0)
})

test('vinte tentativas somadas e a próxima só roda com adesão sem teto ou no dia seguinte', async t=>{
  const f=fixture(t)
  f.add('inicio')
  f.push()
  await f.run({modo:'ativar'})
  await assert.rejects(f.run({modo:'configurar',limite:21}))
  await assert.rejects(f.run({modo:'configurar',limite:0}))
  await f.run({modo:'configurar',limite:20})
  f.add('ultima','claude')
  f.add('vigesimaprimeira','codex')
  const dir=join(f.cwd,'.reversa/monitor')
  mkdirSync(dir)
  for(let i=1;i<=19;i++){
    const codigo=hash('fixture-'+i)
    const r={codigo,nonce:'00000000-0000-4000-8000-'+String(i).padStart(12,'0'),estado:'iniciada',
      inicio:now-1000,pedido:hash('teste'+i),plataforma:i%2?'codex':'claude'}
    writeFileSync(join(dir,codigo+'.json'),JSON.stringify(r))
  }
  f.push()
  await f.auth('ultima')
  await f.auth('vigesimaprimeira')
  assert.equal((await f.run()).usadas,20)
  const s=await f.run()
  assert.equal(s.avisos[0].estado,'limite')
  assert.equal(f.calls(),1)
  await f.run({modo:'configurar',limite:'sem-teto'})
  const sem=await f.run()
  assert.equal(sem.limite,'sem-teto')
  assert.equal(sem.usadas,21)
  assert.equal((await f.run({modo:'status',agora:now+1800000})).usadas,0)
  assert.equal(f.calls(),2)
})
