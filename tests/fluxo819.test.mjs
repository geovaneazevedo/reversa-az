import test from 'node:test'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {execFileSync,spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {copyFileSync,mkdirSync,readFileSync,readdirSync,writeFileSync,symlinkSync} from 'node:fs'
import {join} from 'node:path'
import {bancada,tarefa,tarefaEmRevisao,aberta,central,plano,haMin} from './apoio817.mjs'

const autor='chat-1'
const op={autor,sessao:{autor,plataforma:'claude',intencao:'continuar',autorizadas:[{id:'a',...plano,prova:'plano/a'}]}}
const ciclo=(b,extra={},rc=2)=>b.run(['check.mjs','--ciclo'],{...op,...extra},rc)
function gitDemo(b){
  const git=(...args)=>execFileSync('git',['-c','user.name=Demo','-c','user.email=demo@example.invalid','-c','commit.gpgsign=false',...args],{cwd:b.cwd,encoding:'utf8'}).trim()
  git('init','-q')
  return git
}
function cli(b,script,args,ctx,rc=0){
  const arquivo=script==='consulta'?join(b.raiz??b.cwd,'.reversa','central','consulta.mjs'):fileURLToPath(new URL(script+'.mjs',central))
  const r=spawnSync(process.execPath,[arquivo,...args],
    {cwd:b.cwd,env:b.env,encoding:'utf8',input:JSON.stringify(ctx)})
  assert.equal(r.status,rc,r.stderr||r.stdout)
  if(rc===1){assert.equal(r.stdout,'');return r.stderr}
  return JSON.parse(r.stdout)
}

test('8.19 resumo padrão conserva retorno e não expõe o histórico da fila',t=>{
  const b=bancada(t,[tarefaEmRevisao(true).tarefa,tarefa('b')])
  const curto=ciclo(b),longo=ciclo(b,{resumo:false})
  assert.deepEqual(curto,ciclo(b,{resumo:true}))
  assert.deepEqual(curto.ciclo,longo.ciclo)
  assert.deepEqual(curto.ciclo.retornos,[{id:'a',etapa:'revisao',acao:'revisao'}])
  assert.deepEqual(curto.tarefas.map(x=>x.id),['a'])
  assert.equal(longo.tarefas.length,2)
  assert.deepEqual(curto.ciclo.alertas,[])
  assert.ok(!JSON.stringify(curto).includes('p/revisao'))
  assert.equal(b.run(['check.mjs','--parar'],op,3).tarefas.length,1)
  assert.equal(b.run(['check.mjs','--aguardar'],op,2).tarefas.length,1)
})

test('8.19 revisão sem entrega há 15 minutos só avisa a titular e respeita a pausa',t=>{
  const {tarefa:x}=tarefaEmRevisao(true)
  x.eventos.pop()
  const b=bancada(t,[x])
  const antes=readFileSync(b.path('a'))
  assert.deepEqual(ciclo(b).ciclo.alertas,[{id:'a',etapa:'revisao',motivo:'conferir-monitor'}])
  assert.deepEqual(ciclo(b,{pausa:true}).ciclo.alertas,[])
  assert.deepEqual(ciclo(b,{sessao:{...op.sessao,autorizadas:[]}}).ciclo.alertas,[])
  assert.deepEqual(antes,readFileSync(b.path('a')))
  x.eventos.at(-1).at=haMin(1)
  b.salvar(x)
  assert.deepEqual(ciclo(b).ciclo.alertas,[])
})

test('8.20 ciclo considera prazo da série no Git e volta a alertar após expiração',t=>{
  const {tarefa:x}=tarefaEmRevisao(false,'az89-codex','codex')
  x.colaboracao.pop()
  const b=bancada(t,[x]),git=gitDemo(b)
  const dir=join(b.cwd,'.reversa','central'), mon=join(b.cwd,'.reversa','monitor')
  mkdirSync(dir,{recursive:true});mkdirSync(mon)
  writeFileSync(join(dir,'a.json'),JSON.stringify(x))
  const codigo=createHash('sha256').update(JSON.stringify(['a','rev'])).digest('hex')
  instalarLeitor(dir)
  function alertas(minutos){
    const r={codigo,inicio:Date.now()-minutos*60000,unidades:17,estado:'iniciada',nonce:'b'.repeat(36)}
    writeFileSync(join(mon,codigo+'.json'),JSON.stringify(r))
    git('add','.reversa/central/a.json','.reversa/monitor')
    git('commit','-qm','demo');git('update-ref','refs/remotes/origin/codex/reversa-central','HEAD')
    const ctx={...op,...plano,pai:git('rev-parse','HEAD'),capacidade:{desenvolvimento:4,auditoria:3},pausa:false}
    return cli(b,'consulta',['--ciclo'],ctx,2).ciclo.alertas
  }
  assert.deepEqual(alertas(32),[])
  assert.equal(alertas(80)[0].motivo,'conferir-monitor')
})

function confirmar(x){
  const r=x.eventos.at(-1)
  x.eventos.push({tipo:'recibo',etapa:r.etapa,at:r.at,autor,acao:r.acao,sha:r.sha,provaEntrega:r.prova,prova:'ok/'+r.acao,proxima:'x'})
}
function duasRodadas(){
  const {tarefa:x,sha}=tarefaEmRevisao(true)
  confirmar(x)
  const novos=x.eventos.slice(x.eventos.findIndex(e=>e.etapa==='implementacao'))
  const outro='c'.repeat(40),inicio=Date.parse(x.eventos.find(e=>e.tipo==='candidato').at)
  for(const e of novos){
    // O recibo chega mais tarde e não entra no intervalo entre candidatos.
    const depois=['testes','revisao'].includes(e.etapa)?30000:0
    const copia={...e,at:new Date(inicio+1200000+depois).toISOString()}
    if(e.acao)copia.acao+='2'
    if(e.prova)copia.prova+='2'
    if(e.provaEntrega)copia.provaEntrega+='2'
    if('base' in e)copia.base=e.etapa==='implementacao'?sha:outro
    if('sha' in e)copia.sha=e.etapa==='implementacao'?sha:outro
    x.eventos.push(copia)
  }
  x.refs.sha=outro
  x.etapa='implementacao'
  return x
}
test('8.19 duas negativas confirmadas orientam retrabalho, sem reusar aprovação nem contar pendência',t=>{
  const x=duasRodadas(),b=bancada(t,[x])
  assert.deepEqual(ciclo(b,{},0).ciclo.alertas,[{id:'a',etapa:'implementacao',motivo:'rever-causa',reprovacoes:2}])
  const tempos=b.run(['check.mjs','--tempos','a'],{})
  assert.equal(tempos.candidatos,2)
  assert.equal(tempos.reprovacoes,2)
  assert.equal(tempos.integracaoMs,null)
  assert.equal(tempos.entreCandidatosMs,1200000)
  assert.ok(!JSON.stringify(tempos).includes('p/testes'))
  x.eventos.pop()
  x.etapa='revisao'
  b.salvar(x)
  assert.deepEqual(ciclo(b).ciclo.alertas,[])
  assert.equal(b.run(['check.mjs','--tempos','a'],{}).reprovacoes,1)
})

test('8.19 as provas apontam só para recibos do candidato corrente e separam o TDD',t=>{
  const {tarefa:x,sha}=tarefaEmRevisao(true)
  const b=bancada(t,[x])
  const r=b.run(['check.mjs','a'],{},2)
  assert.deepEqual(r.evidencias,{tdd:'tdd',candidato:sha,testes:{acao:'testes',total:1}})
  x.eventos.splice(-2)
  x.refs.sha='d'.repeat(40)
  x.eventos.push({tipo:'candidato',etapa:'candidato',at:haMin(1),autor,sha:x.refs.sha,prova:'nova',proxima:'x'})
  x.etapa='testes'
  b.salvar(x)
  assert.deepEqual(b.run(['check.mjs','a'],{}).evidencias,{tdd:'tdd',candidato:x.refs.sha})
})

function instalarLeitor(dir){
  for(const nome of ['consulta.mjs','check.mjs','rito.mjs','colaboracao.mjs'])
    copyFileSync(new URL(nome,central),join(dir,nome))
}

test('8.19 lê o marcador e ignora módulos históricos sem os executar',t=>{
  const b=bancada(t,[tarefa('a')]),git=gitDemo(b),dir=join(b.cwd,'.reversa','central')
  mkdirSync(dir,{recursive:true})
  writeFileSync(join(dir,'a.json'),readFileSync(b.path('a')))
  writeFileSync(join(dir,'README.md'),'Central de ensaio')
  for(const nome of ['check.mjs','check.test.mjs'])writeFileSync(join(dir,nome),'throw Error("nunca executar")')
  git('add','.reversa');git('commit','-qm','legado')
  const pai=git('rev-parse','HEAD'),ref='refs/remotes/origin/codex/reversa-central'
  git('update-ref',ref,pai)
  instalarLeitor(dir)
  assert.equal(cli(b,'consulta',['a'],{pai}).versao,b.run(['check.mjs','a'],{}).versao)
  git('update-index','--chmod=+x','.reversa/central/check.test.mjs')
  git('commit','-qm','modo irregular');git('update-ref',ref,'HEAD')
  cli(b,'consulta',['a'],{pai:git('rev-parse','HEAD')},1)
})

test('8.19 recusa consulta fora da raiz instalada e ignora redirecionamento do Git',t=>{
  const b=bancada(t,[tarefa('a')]),git=gitDemo(b),dir=join(b.cwd,'.reversa','central')
  mkdirSync(dir,{recursive:true})
  writeFileSync(join(dir,'a.json'),readFileSync(b.path('a')))
  git('add','.reversa');git('commit','-qm','base');git('update-ref','refs/remotes/origin/codex/reversa-central','HEAD')
  instalarLeitor(dir)
  const pai=git('rev-parse','HEAD')
  cli({raiz:b.cwd,cwd:dir},'consulta',['a'],{pai},1)
  const env={...process.env,GIT_DIR:join(b.cwd,'outro.git')}
  assert.equal(cli({...b,env},'consulta',['a'],{pai}).versao,b.run(['check.mjs','a'],{}).versao)
})

test('8.19 lê a posição Git completa em memória, recusa pai antigo e registro oculto inválido',t=>{
  const b=bancada(t,[tarefa('a',{colaboracao:aberta('a',autor)}),tarefa('b')]),git=gitDemo(b)
  const dir=join(b.cwd,'.reversa','central')
  mkdirSync(dir,{recursive:true})
  for(const id of ['a','b'])writeFileSync(join(dir,id+'.json'),readFileSync(b.path(id)))
  const ref='refs/remotes/origin/codex/reversa-central'
  function publicar(){
    git('add','.reversa',':!.reversa/central/*.mjs')
    git('commit','-qm','demo');git('update-ref',ref,'HEAD')
    return git('rev-parse','HEAD')
  }
  const pai=publicar(),ctx={...op,...plano,pai,capacidade:{desenvolvimento:4,auditoria:3},pausa:false}
  instalarLeitor(dir)
  const antes=readdirSync(b.cwd)
  const r=cli(b,'consulta',['--ciclo'],ctx)
  assert.deepEqual(r,ciclo(b,{},0))
  assert.deepEqual(cli(b,'consulta',['--parar'],ctx,3),r)
  assert.deepEqual(cli(b,'consulta',['--tempos','a'],{pai}),b.run(['check.mjs','--tempos','a'],{}))
  assert.equal(cli(b,'consulta',['--ciclo'],{...ctx,resumo:false}).tarefas.length,2)
  cli(b,'consulta',['--ciclo'],{...ctx,fila:{}},1)
  assert.equal(cli(b,'consulta',['a'],ctx).versao,b.run(['check.mjs','a'],{}).versao)
  assert.deepEqual(readdirSync(b.cwd),antes)
  writeFileSync(join(dir,'b.json'),'{"id":"b","id":"segredo"}')
  const novo=publicar()
  assert.match(cli(b,'consulta',['--ciclo'],ctx,1),/posição/i)
  assert.doesNotMatch(cli(b,'consulta',['--ciclo'],{...ctx,pai:novo},1),/segredo/)
  cli(b,'consulta',['a'],{...ctx,pai:novo},1)
  writeFileSync(join(dir,'b.json'),JSON.stringify(tarefa('irregular')))
  git('mv','-f','.reversa/central/b.json','.reversa/central/irregular.JSON')
  cli(b,'consulta',['--ciclo'],{...ctx,pai:publicar()},1)
})

test('8.19 simula o espaço sem seguir junções ou ler dados de outros diretórios',t=>{
  const b=bancada(t,[]),git=gitDemo(b)
  writeFileSync(join(b.cwd,'.gitignore'),'.next/\nnode_modules/\n')
  git('add','.gitignore');git('commit','-qm','base')
  const pasta=join(b.cwd,'.next')
  mkdirSync(pasta);writeFileSync(join(pasta,'gerado'),'12345')
  const outro=join(b.cwd,'protegido')
  mkdirSync(outro);writeFileSync(join(outro,'privado'),'abcdef')
  symlinkSync(outro,join(pasta,'link'),process.platform==='win32'?'junction':'dir')
  const r=cli(b,'espaco',[],{})
  assert.equal(r.simulacao,true)
  assert.equal(r.areas[0].bytesLogicos,5)
  assert.equal(r.areas[0].vinculos,1)
  assert.equal(r.areas[0].protegida,true)
  assert.equal(r.alteracoes,true)
  assert.ok(!JSON.stringify(r).includes('privado'))
  cli(b,'espaco',['--aplicar'],{},1)
  assert.equal(readFileSync(join(pasta,'gerado'),'utf8'),'12345')
  assert.equal(readFileSync(join(outro,'privado'),'utf8'),'abcdef')
})

test('8.19 área ignorada com banco, segredo ou repositório interno permanece protegida',t=>{
  const b=bancada(t,[]),git=gitDemo(b)
  writeFileSync(join(b.cwd,'.gitignore'),'.next/\nbuild/\ndist/\ncoverage/\n')
  git('add','.gitignore');git('commit','-qm','base')
  const local={cwd:join(b.cwd,'secundaria')}
  git('worktree','add','--detach',local.cwd,'HEAD')
  for(const [nome,item] of [['.next','PG_VERSION'],['dist','.env.local'],['build','.git'],['coverage','relatorio.txt']]){
    mkdirSync(join(local.cwd,nome))
    writeFileSync(join(local.cwd,nome,item),'controle')
  }
  const r=cli(local,'espaco',[],{})
  assert.equal(r.principal,false)
  assert.equal(r.alteracoes,false)
  assert.deepEqual(r.areas.map(a=>[a.nome,a.protegida]),[['.next',true],['dist',true],['build',true],['coverage',false]])
})

test('8.19 alerta para CI atrasada respeita progresso e não equivale a recibo',t=>{
  const {tarefa:x,sha}=tarefaEmRevisao(true)
  x.eventos.at(-1).veredito='aprovado'
  confirmar(x)
  const r=x.eventos.find(e=>e.tipo==='reserva'&&e.etapa==='testes')
  x.eventos.push({...r,etapa:'ci',acao:'ci',skill:'controle-ci',at:haMin(20)})
  x.etapa='ci'
  const b=bancada(t,[x])
  assert.deepEqual(ciclo(b).ciclo.alertas,[{id:'a',etapa:'ci',motivo:'conferir-ci'}])
  x.eventos.push({tipo:'relato',etapa:'ci',acao:'ci',skill:'controle-ci',at:haMin(2),autor:r.executor,base:sha,sha,situacao:'progresso',prova:'andamento'})
  b.salvar(x)
  const c=ciclo(b).ciclo
  assert.deepEqual(c.alertas,[])
  assert.deepEqual(c.retornos,[])
  assert.equal(c.podeParar,false)
})

test('8.19 mede até a confirmação da integração na fila',t=>{
  const {tarefa:x,sha}=tarefaEmRevisao(true),base='a'.repeat(40)
  x.eventos.at(-1).veredito='aprovado'
  confirmar(x)
  const r=x.eventos.find(e=>e.tipo==='reserva'&&e.etapa==='testes')
  x.eventos.push({...r,etapa:'ci',acao:'ci',skill:'controle-ci',at:haMin(20)},
    {tipo:'relato',etapa:'ci',acao:'ci',skill:'controle-ci',at:haMin(2),autor:r.executor,base:sha,sha,situacao:'entrega',prova:'ci/entrega'})
  confirmar(x)
  x.etapa='fecho'
  const b=bancada(t,[x])
  for(const evento of ['enfileirar','integrar','integrado'])
    b.colaborar('a',{autor,evento,base,sha,prova:'demo/'+evento,...(evento==='integrado'?{resultado:'c'.repeat(40)}:{})})
  const fim=b.ler('a').colaboracao.at(-1).at
  assert.equal(b.run(['check.mjs','--tempos','a'],{}).integracaoMs,Date.parse(fim)-Date.parse(x.eventos[0].at))
})
