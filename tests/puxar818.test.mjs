import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { aberta, haMin, pedido, tarefa } from './apoio817.mjs'
import { remoto } from './remoto817.mjs'

const ordem=(extra={})=>({autor:'chat-2',plataforma:'codex',pedido:pedido('chat-2/assuma'),conferencia:'Pedido claro no chat',de:'chat-1',...extra})
// A tarefa "a" tem uma cópia real, com trabalho salvo e não salvo.
function cena(t,{pasta='trabalho',ramo='claude/cotacao',objetivo='Página da cotação por blocos'}={}) {
  const r=remoto(t), onde=join(r.dir,pasta)
  r.git('config','core.autocrlf','false')
  r.git('worktree','add','-q','-b',ramo,onde,'main')
  const la=(...a)=>r.git('-C',onde,...a)
  for(const [n,c] of [['muda.txt','um\n'],['some.txt','x\n'],['.gitignore','ignorado.txt\n']]) writeFileSync(join(onde,n),c)
  la('add','.'); la('commit','-qm','parcial')
  r.gravar('a',tarefa('a',{objetivo,colaboracao:aberta('a','chat-1',haMin(3)),refs:{branch:ramo,worktree:onde,sha:null}}))
  const cli=(args,entrada)=>{ const s=spawnSync(process.execPath,['.reversa/central/puxar.mjs',...args],{cwd:r.cwd,encoding:'utf8',windowsHide:true,input:entrada?JSON.stringify(entrada):''})
    return {rc:s.status,erro:s.stderr,saida:s.stdout?JSON.parse(s.stdout):undefined} }
  return {...r,onde,la,cli,destino:{pasta:join(r.dir,'nova'),ramo:'codex/cotacao'}}
}
const sujar=c=>{ writeFileSync(join(c.onde,'muda.txt'),'dois\n'); rmSync(join(c.onde,'some.txt')); writeFileSync(join(c.onde,'novo.txt'),'novo\n')
  writeFileSync(join(c.onde,'ignorado.txt'),'local\n'); writeFileSync(join(c.onde,'preparado.txt'),'p\n'); c.la('add','preparado.txt') }

test('8.18 busca pelo assunto mostra com quem está, o ponto e se precisa esperar',t=>{
  const c=cena(t), antes=c.ponta()
  const {rc,saida}=c.cli(['--buscar','cotação blocos'])
  assert.equal(rc,0); assert.equal(saida.length,1)
  assert.equal(saida[0].id,'a'); assert.equal(saida[0].conversa,'chat-1'); assert.equal(saida[0].plataforma,'claude')
  assert.equal(saida[0].pasta,c.onde); assert.equal(saida[0].ramo,'claude/cotacao'); assert.equal(saida[0].espera,undefined)
  assert.equal(c.ponta(),antes)
  assert.deepEqual(c.cli(['--buscar','assunto inexistente']).saida,[])
})

test('8.18 assumir troca a titular num commit e leva o trabalho não salvo sem tocar na pasta antiga',t=>{
  const c=cena(t); sujar(c)
  const estado=()=>[c.la('status','--porcelain'),c.la('rev-parse','HEAD'),c.la('diff','--cached','--name-only')], antes=estado(), pai=c.ponta()
  const {rc,saida,erro}=c.cli(['a'],ordem({copia:c.destino}))
  assert.equal(rc,0,erro)
  assert.equal(c.git('rev-parse',c.ponta()+'^'),pai)
  const o=c.ler('a')
  assert.equal(o.colaboracao.at(-1).autor,'chat-2'); assert.equal(o.refs.worktree,c.destino.pasta)
  assert.deepEqual(estado(),antes)
  const n=f=>join(c.destino.pasta,f)
  assert.equal(readFileSync(n('muda.txt'),'utf8'),'dois\n'); assert.equal(readFileSync(n('novo.txt'),'utf8'),'novo\n')
  assert.equal(readFileSync(n('preparado.txt'),'utf8'),'p\n'); assert.equal(existsSync(n('some.txt')),false); assert.equal(existsSync(n('ignorado.txt')),false)
  const la=(...a)=>c.git('-C',c.destino.pasta,...a)
  assert.equal(la('rev-parse','HEAD'),antes[1]); assert.equal(la('branch','--show-current'),'codex/cotacao')
  assert.equal(saida.copia.situacao,'pronta'); assert.equal(saida.copia.naoSalvos,4)
})

test('8.18 sem pasta e ramo informados o comando escolhe os dois fora do projeto',t=>{
  const c=cena(t), {rc,saida,erro}=c.cli(['a'],ordem())
  assert.equal(rc,0,erro)
  assert.ok(existsSync(join(saida.copia.pasta,'muda.txt'))); assert.match(saida.copia.ramo,/^codex\/a-/)
  assert.equal(c.git('status','--porcelain'),'')
})

test('8.18 pasta antiga em outro ramo não empresta arquivos e isso é informado',t=>{
  const c=cena(t); c.la('checkout','-qb','outro'); sujar(c)
  const {rc,saida,erro}=c.cli(['a'],ordem({copia:c.destino}))
  assert.equal(rc,0,erro); assert.equal(saida.copia.naoSalvos,null); assert.match(saida.copia.aviso,/n[ãa]o foi salvo/i)
  assert.equal(readFileSync(join(c.destino.pasta,'muda.txt'),'utf8'),'um\n')
})

test('8.18 pasta antiga ausente segue do ramo salvo',t=>{
  const c=cena(t); c.git('worktree','remove','--force',c.onde)
  const {rc,saida,erro}=c.cli(['a'],ordem({copia:c.destino}))
  assert.equal(rc,0,erro); assert.equal(saida.copia.naoSalvos,null)
  assert.equal(readFileSync(join(c.destino.pasta,'muda.txt'),'utf8'),'um\n')
})

test('8.18 destino ocupado ou ramo existente para antes de trocar a titular',t=>{
  const c=cena(t), antes=c.ponta()
  assert.equal(c.cli(['a'],ordem({copia:{...c.destino,pasta:c.onde}})).rc,1)
  assert.equal(c.cli(['a'],ordem({copia:{...c.destino,ramo:'main'}})).rc,1)
  assert.equal(c.cli(['a'],ordem({copia:{...c.destino,ramo:'--force'}})).rc,1)
  assert.equal(c.ponta(),antes)
})

test('8.18 sem pedido válido nada é gravado nem copiado',t=>{
  const c=cena(t), antes=c.ponta()
  for(const p of [undefined,pedido('chat-2/x',{origem:'Agente'})]) assert.equal(c.cli(['a'],ordem({pedido:p,copia:c.destino})).rc,1)
  assert.equal(c.ponta(),antes); assert.equal(existsSync(c.destino.pasta),false)
})

test('8.18 integração em curso aparece na busca e segura a troca',t=>{
  const c=cena(t), o=c.ler('a')
  o.colaboracao.push({evento:'enfileirar',autor:'chat-1',plataforma:'claude',base:'a'.repeat(40),sha:'b'.repeat(40),ordem:1,prova:'f/1',posicao:0,at:haMin(2)},
    {evento:'integrar',autor:'chat-1',plataforma:'claude',base:'a'.repeat(40),sha:'b'.repeat(40),prova:'f/2',posicao:0,at:haMin(1)})
  c.gravar('a',o); const antes=c.ponta()
  assert.match(c.cli(['--buscar','cotação']).saida[0].espera,/integra/i)
  const r=c.cli(['a'],ordem({copia:c.destino})); assert.equal(r.rc,1); assert.match(r.erro,/integra/i)
  assert.equal(c.ponta(),antes); assert.equal(existsSync(c.destino.pasta),false)
})

test('8.18 falha na cópia depois da troca é refeita sem repetir a troca',t=>{
  const c=cena(t); sujar(c)
  c.cli(['a'],ordem({copia:c.destino})); const ponta=c.ponta()
  c.git('worktree','remove','--force',c.destino.pasta); c.git('branch','-D',c.destino.ramo)
  const r=c.cli(['--copiar','a','chat-2'])
  assert.equal(r.rc,0,r.erro); assert.equal(c.ponta(),ponta)
  assert.equal(readFileSync(join(c.destino.pasta,'novo.txt'),'utf8'),'novo\n')
  assert.equal(c.cli(['--copiar','a','chat-1']).rc,1)
})

test('8.18 a consulta devolve a versão que protege a gravação',t=>{
  const c=cena(t), {saida}=c.cli(['--buscar','cotação'])
  assert.match(saida[0].versao,/^[0-9a-f]{64}$/)
})

// Requisitos entregues: a próxima etapa é o aceite do operador.
const passarRequisitos=o=>{ const at=new Date().toISOString(), q={at,autor:'chat-2',etapa:'requirements',acao:'req',skill:'reversa-requirements',proxima:'x'}
  o.eventos.push({...q,tipo:'reserva',base:null,executor:'sub-1',plataforma:'codex',modo:'subagentes',modelo:'demo',natureza:'rotina',esforco:'medio',acesso:{turno:'t',area:o.refs.worktree,escrita:true,git:true,testes:true,prova:'ac/1'}},
    {...q,tipo:'relato',autor:'sub-1',base:null,sha:null,situacao:'entrega',prova:'p/1'},{...q,tipo:'recibo',sha:null,provaEntrega:'p/1',prova:'c/1'}) }
const direto=()=>import('../payload/.reversa/central/puxar.mjs')
const outraAssume=c=>{ const o=c.ler('a'); o.colaboracao[0].autor='chat-3'; c.gravar('a',o) }

test('8.18 outra conversa que assume no meio interrompe a troca',async t=>{
  const c=cena(t), { puxar }=await direto()
  await assert.rejects(puxar({cwd:c.cwd,id:'a',...ordem({copia:c.destino}),aoLer:vez=>vez===1&&outraAssume(c)}),/com quem/i)
  assert.equal(c.ler('a').colaboracao[0].autor,'chat-3'); assert.equal(existsSync(c.destino.pasta),false)
})

test('8.18 titular perdida logo depois da gravação não recebe a cópia',async t=>{
  const c=cena(t), { puxar }=await direto()
  const r=await puxar({cwd:c.cwd,id:'a',...ordem({copia:c.destino}),aoAssumir:()=>{ const o=c.ler('a'); o.colaboracao=aberta('a','chat-3',haMin(1)); c.gravar('a',o) }})
  assert.equal(r.copia.situacao,'pendente'); assert.match(r.copia.aviso,/outra conversa/i); assert.equal(existsSync(c.destino.pasta),false)
})

test('8.18 commit feito durante a fotografia entra na cópia',async t=>{
  const c=cena(t), { copiar }=await direto(); sujar(c); let feito=0
  const r=copiar(c.cwd,c.cwd,{id:'a',pasta:c.onde,ramo:'claude/cotacao'},c.destino,()=>{ if(!feito++){ c.la('add','-A'); c.la('commit','-qm','no meio') } })
  assert.equal(r.base,c.la('rev-parse','HEAD')); assert.equal(readFileSync(join(c.destino.pasta,'novo.txt'),'utf8'),'novo\n')
})

test('8.18 destino dentro de uma cópia existente é recusado',t=>{
  const c=cena(t), antes=c.ponta()
  for(const base of [c.onde,c.cwd,join(c.cwd,'.git')]) assert.equal(c.cli(['a'],ordem({copia:{...c.destino,pasta:join(base,'dentro','nova')}})).rc,1)
  assert.equal(c.ponta(),antes); assert.equal(c.la('status','--porcelain'),'')
})

test('8.18 merge em conflito fica na pasta antiga e é informado',t=>{
  const c=cena(t)
  c.la('checkout','-qb','lado'); writeFileSync(join(c.onde,'muda.txt'),'lado\n'); c.la('commit','-qam','lado')
  c.la('checkout','-q','claude/cotacao'); writeFileSync(join(c.onde,'muda.txt'),'aqui\n'); c.la('commit','-qam','aqui')
  assert.throws(()=>c.la('merge','lado'))
  const {rc,saida,erro}=c.cli(['a'],ordem({copia:c.destino}))
  assert.equal(rc,0,erro); assert.equal(saida.copia.naoSalvos,null); assert.match(saida.copia.aviso,/merge/i)
  assert.equal(readFileSync(join(c.destino.pasta,'muda.txt'),'utf8'),'aqui\n'); assert.match(c.la('status','--porcelain'),/^UU/)
})

test('8.18 nome com espaço no começo vai inteiro e expressão de ramo é recusada',async t=>{
  const c=cena(t), { copiar }=await direto(); writeFileSync(join(c.onde,' inicio.txt'),'x\n')
  copiar(c.cwd,c.cwd,{id:'a',pasta:c.onde,ramo:'claude/cotacao'},c.destino)
  assert.equal(readFileSync(join(c.destino.pasta,' inicio.txt'),'utf8'),'x\n')
  c.la('commit','-q','--allow-empty','-m','mais')
  assert.throws(()=>copiar(c.cwd,c.cwd,{id:'a',pasta:join(c.dir,'nada'),ramo:'claude/cotacao~1'},{pasta:join(c.dir,'n2'),ramo:'codex/n2'}),/encontrados/)
})

test('8.18 titular diferente da mostrada ao operador interrompe a troca',t=>{
  const c=cena(t), antes=c.ponta()
  for(const de of [undefined,'chat-7']) { const r=c.cli(['a'],ordem({de,copia:c.destino})); assert.equal(r.rc,1); assert.match(r.erro,/com quem/i) }
  assert.equal(c.ponta(),antes)
})

test('8.18 ramo publicado mais novo vence o local e o ponto da conversa anterior não é usado',async t=>{
  const c=cena(t), { copiar }=await direto()
  c.la('push','-q','origin','claude/cotacao'); const velho=c.la('rev-parse','HEAD')
  c.la('commit','-q','--allow-empty','-m','novo'); const novo=c.la('rev-parse','HEAD'); c.la('push','-q','origin','claude/cotacao'); c.la('reset','-q','--hard',velho); c.la('checkout','-q','--detach')
  const nada=join(c.dir,'nada')
  const r=copiar(c.cwd,c.cwd,{id:'a',pasta:nada,ramo:'claude/cotacao'},c.destino); assert.equal(r.base,novo)
  c.git('branch','-f','claude/cotacao',c.git('commit-tree',velho+'^{tree}','-p',velho,'-m','divergiu'))
  assert.throws(()=>copiar(c.cwd,c.cwd,{id:'a',pasta:nada,ramo:'claude/cotacao'},{pasta:join(c.dir,'n3'),ramo:'codex/n3'}),/divergiram/)
})

test('8.18 ponto anterior a outra retomada não indica a pasta',t=>{
  const c=cena(t), o=c.ler('a')
  const r=(extra)=>({autor:'exec-a',etapa:'requirements',acao:'req-a',proxima:'x',...extra})
  o.eventos=[r({tipo:'reserva',autor:'chat-1',skill:'reversa-requirements',base:null,executor:'exec-a',plataforma:'claude',modo:'subagentes',modelo:'demo',natureza:'rotina',esforco:'medio',at:haMin(50),acesso:{turno:'t',area:c.onde,escrita:true,git:true,testes:true,prova:'ac'}}),
    r({tipo:'relato',skill:'reversa-requirements',base:null,sha:null,situacao:'progresso',prova:'pg',at:haMin(45),ponto:{feito:'x',falta:'y',decisoes:'Nenhuma',pasta:c.onde,ramo:'claude/cotacao',commit:null}}),
    r({tipo:'cancelamento',autor:'chat-1',prova:'cx',at:haMin(44)})]
  c.gravar('a',o); assert.equal(c.cli(['--tarefa','a']).saida.pontoVigente.pasta,c.onde)
  o.colaboracao.push({evento:'pedir',autor:'chat-9',plataforma:'claude',chave:'v',destino:{autor:'chat-9',plataforma:'claude'},motivo:'x',origem:'Operador',prova:'v/1',posicao:3,at:haMin(40)},
    {evento:'retomar',autor:'chat-9',plataforma:'claude',chave:'v',sinais:{ultima:null,agentes:0,maquina:'outra',conferencia:'ok',confirmacao:'cf/1'},prova:'v/2',posicao:3,at:haMin(30)})
  c.gravar('a',o); assert.equal(c.cli(['--tarefa','a']).saida.pontoVigente,undefined)
})

test('8.18 operação do Git parada sem conflito também não entra na cópia',async t=>{
  const c=cena(t), { copiar }=await direto(); sujar(c); mkdirSync(c.la('rev-parse','--path-format=absolute','--git-path','rebase-apply'))
  const r=copiar(c.cwd,c.cwd,{id:'a',pasta:c.onde,ramo:'claude/cotacao'},c.destino)
  assert.equal(r.naoSalvos,null); assert.match(r.aviso,/pela metade/)
})

test('8.18 cópia incompleta é guardada inteira ao lado e outra é criada no lugar',t=>{
  const c=cena(t); sujar(c); c.cli(['a'],ordem({copia:c.destino})); const n=f=>join(c.destino.pasta,f), g=f=>join(c.destino.pasta+'-anterior-1',f)
  rmSync(n('novo.txt')); writeFileSync(n('muda.txt'),'meu\n'); writeFileSync(n('ignorado.txt'),'meu\n')
  mkdirSync(n('sdk')); c.git('init','-q',n('sdk')); writeFileSync(join(n('sdk'),'x.txt'),'meu\n'); c.git('-C',c.destino.pasta,'update-index','--assume-unchanged','.gitignore'); writeFileSync(n('.gitignore'),'ignorado.txt\nmeu\n')
  const r=c.cli(['--copiar','a','chat-2']); assert.equal(r.rc,0,r.erro); assert.equal(r.saida.situacao,'pronta'); assert.match(r.saida.aviso,/-anterior-1/)
  assert.equal(readFileSync(n('novo.txt'),'utf8'),'novo\n'); assert.equal(readFileSync(n('muda.txt'),'utf8'),'dois\n'); assert.equal(existsSync(n('ignorado.txt')),false)
  for(const f of ['muda.txt','ignorado.txt','sdk/x.txt']) assert.equal(readFileSync(g(f),'utf8'),'meu\n')
  assert.match(readFileSync(g('.gitignore'),'utf8'),/meu/)
  const la=(...a)=>c.git('-C',c.destino.pasta,...a); assert.equal(la('branch','--show-current'),c.destino.ramo)
  la('commit','-q','--allow-empty','-m','trabalho novo'); const h=la('rev-parse','HEAD')
  assert.equal(c.cli(['--copiar','a','chat-2']).rc,2); assert.equal(la('rev-parse','HEAD'),h); assert.equal(existsSync(c.destino.pasta+'-anterior-2'),false)
})

test('8.18 ramo novo que já existe só no remoto é recusado antes da troca',t=>{
  const c=cena(t), antes=c.ponta(); c.git('push','-q','origin','main:refs/heads/codex/cotacao'); c.git('update-ref','-d','refs/remotes/origin/codex/cotacao')
  const r=c.cli(['a'],ordem({copia:c.destino})); assert.equal(r.rc,1); assert.match(r.erro,/já existe/); assert.equal(c.ponta(),antes)
})

test('8.18 repetir a cópia usa a pasta que o último ponto indicava',t=>{
  const c=cena(t), movida=join(c.dir,'movida'); c.git('worktree','move',c.onde,movida); writeFileSync(join(movida,'novo.txt'),'novo\n')
  const o=c.ler('a'), r=extra=>({autor:'exec-a',etapa:'requirements',acao:'req-a',proxima:'x',...extra})
  o.eventos=[r({tipo:'reserva',autor:'chat-1',skill:'reversa-requirements',base:null,executor:'exec-a',plataforma:'claude',modo:'subagentes',modelo:'demo',natureza:'rotina',esforco:'medio',at:haMin(50),acesso:{turno:'t',area:c.onde,escrita:true,git:true,testes:true,prova:'ac'}}),
    r({tipo:'relato',skill:'reversa-requirements',base:null,sha:null,situacao:'progresso',prova:'pg',at:haMin(45),ponto:{feito:'x',falta:'y',decisoes:'Nenhuma',pasta:movida,ramo:'claude/cotacao',commit:null}})]
  c.gravar('a',o)
  assert.equal(c.cli(['a'],ordem({copia:c.destino})).saida.copia.naoSalvos,1)
  c.git('worktree','remove','--force',c.destino.pasta); c.git('branch','-D',c.destino.ramo)
  assert.equal(c.cli(['--copiar','a','chat-2']).saida.naoSalvos,1)
})

test('8.18 pasta atrás do ramo publicado não entrega versão velha',async t=>{
  const c=cena(t), { copiar }=await direto(), velho=c.la('rev-parse','HEAD'), a={id:'a',pasta:c.onde,ramo:'claude/cotacao'}
  c.la('commit','-q','--allow-empty','-m','novo'); const novo=c.la('rev-parse','HEAD'); c.la('push','-q','origin','claude/cotacao'); c.la('reset','-q','--hard',velho)
  c.git('config','status.showUntrackedFiles','no'); writeFileSync(join(c.onde,'solto.txt'),'x\n')
  let r=copiar(c.cwd,c.cwd,a,{pasta:join(c.dir,'n1'),ramo:'codex/n1'}); assert.match(r.aviso,/ficaram em/); rmSync(join(c.onde,'solto.txt')); sujar(c)
  r=copiar(c.cwd,c.cwd,a,c.destino)
  assert.equal(r.base,novo); assert.equal(r.naoSalvos,null); assert.match(r.aviso,/ficaram em/); assert.equal(existsSync(join(c.onde,'novo.txt')),true)
  c.la('commit','-q','--allow-empty','-m','outro'); const local=c.la('rev-parse','HEAD')
  r=copiar(c.cwd,c.cwd,a,{pasta:join(c.dir,'n2'),ramo:'codex/n2'})
  assert.equal(r.base,local); assert.equal(r.naoSalvos,3); assert.match(r.aviso,/divergiram/)
})

test('8.18 cópia de uma troca antiga não vale depois de outra entrega',t=>{
  const c=cena(t); c.cli(['a'],ordem({copia:c.destino})); assert.ok(c.cli(['--tarefa','a']).saida.copia)
  const o=c.ler('a'), p={plataforma:'claude',chave:'v',posicao:o.eventos.length}, d={autor:'chat-3',plataforma:'claude'}
  o.colaboracao.push({...p,evento:'pedir',...d,destino:d,motivo:'x',origem:'Operador',prova:'v/1',at:haMin(0)},
    {...p,evento:'entregar',autor:'chat-2',plataforma:'codex',feito:'x',pendencias:'y',referencia:'z',prova:'v/2',at:haMin(0)},
    {...p,evento:'confirmar',...d,prova:'v/3',at:haMin(0)})
  c.gravar('a',o)
  assert.equal(c.cli(['--tarefa','a']).saida.copia,undefined)
  const r=c.cli(['--copiar','a','chat-3']); assert.equal(r.rc,1); assert.match(r.erro,/Só a conversa/)
})

test('8.18 nome de ramo que briga com outro é recusado antes da troca',t=>{
  const c=cena(t), antes=c.ponta(), recusa=()=>{ const r=c.cli(['a'],ordem({copia:c.destino})); assert.equal(r.rc,1); assert.match(r.erro,/mesmo começo/); assert.equal(c.ponta(),antes) }
  c.git('branch','codex/cotacao/x','main'); recusa(); c.git('branch','-D','codex/cotacao/x')
  c.git('push','-q','origin','main:refs/heads/codex/cotacao/y'); recusa()
  c.git('push','-q','origin',':refs/heads/codex/cotacao/y','main:refs/heads/Codex/Cotacao'); c.git('update-ref','-d','refs/remotes/origin/Codex/Cotacao'); recusa(); c.git('push','-q','origin',':refs/heads/Codex/Cotacao')
  c.git('branch','foco','main'); c.destino.ramo='foco/x'; recusa(); c.destino.ramo='FOCO/x'; recusa(); c.destino.ramo='Claude'; recusa()
})

test('8.18 ramo do último ponto vem antes do ramo de abertura e commit ausente é avisado',async t=>{
  const c=cena(t), { copiar }=await direto(), nada=join(c.dir,'nada'), velho=c.la('rev-parse','HEAD')
  c.la('checkout','-qb','claude/cotacao-2'); c.la('commit','-q','--allow-empty','-m','novo'); const novo=c.la('rev-parse','HEAD'); c.la('checkout','-q','--detach')
  const a=(ramo,commit)=>({id:'a',pasta:nada,ramo:'claude/cotacao',pontoVigente:{pasta:nada,ramo,commit}})
  let r=copiar(c.cwd,c.cwd,a('claude/cotacao-2',novo),c.destino); assert.equal(r.base,novo); assert.doesNotMatch(r.aviso,/último ponto/)
  r=copiar(c.cwd,c.cwd,a('sumiu','d'.repeat(40)),{pasta:join(c.dir,'n2'),ramo:'codex/n2'}); assert.equal(r.base,velho); assert.match(r.aviso,/último ponto.*ddddddd/)
})

test('8.18 candidato registrado que ficou fora da cópia é avisado',async t=>{
  const c=cena(t), { copiar }=await direto(), nada=join(c.dir,'nada'), ponto=c.la('rev-parse','HEAD'); c.la('branch','imp')
  c.la('commit','-q','--allow-empty','-m','candidato'); const sha=c.la('rev-parse','HEAD'); c.la('checkout','-q','--detach')
  const r=copiar(c.cwd,c.cwd,{id:'a',pasta:nada,ramo:'claude/cotacao',sha,pontoVigente:{pasta:nada,ramo:'imp',commit:ponto}},c.destino)
  assert.equal(r.base,ponto); assert.match(r.aviso,new RegExp('candidato '+sha.slice(0,7)))
})

test('8.18 mudança escondida do Git e repositório interno ficam na pasta antiga e são avisados',async t=>{
  const c=cena(t), { copiar }=await direto(); c.la('update-index','--assume-unchanged','muda.txt'); c.la('update-index','--skip-worktree','some.txt','.gitignore')
  writeFileSync(join(c.onde,'muda.txt'),'dois\n'); writeFileSync(join(c.onde,'some.txt'),'local\n'); mkdirSync(join(c.onde,'sdk')); c.git('init','-q',join(c.onde,'sdk')); writeFileSync(join(c.onde,'sdk','x.txt'),'x\n')
  const r=copiar(c.cwd,c.cwd,{id:'a',pasta:c.onde,ramo:'claude/cotacao'},c.destino)
  assert.equal(readFileSync(join(c.destino.pasta,'muda.txt'),'utf8'),'um\n'); assert.equal(readFileSync(join(c.destino.pasta,'some.txt'),'utf8'),'x\n')
  assert.match(r.aviso,/sdk/); assert.match(r.aviso,/muda\.txt, some\.txt/); assert.doesNotMatch(r.aviso,/gitignore/)
  assert.match(c.la('ls-files','-v','muda.txt'),/^h /); assert.match(c.la('ls-files','-v','some.txt'),/^S /)
})

test('8.18 pasta atrás do publicado é sempre citada e a pasta guardada aparece mesmo se a nova cópia falhar',async t=>{
  const c=cena(t), { copiar }=await direto(), a={id:'a',pasta:c.onde,ramo:'claude/cotacao'}, velho=c.la('rev-parse','HEAD')
  const barra={...c.destino,pasta:c.destino.pasta+'/'}; copiar(c.cwd,c.cwd,a,barra); writeFileSync(join(c.destino.pasta,'meu.txt'),'meu\n')
  const r=copiar(c.cwd,c.cwd,a,barra); assert.match(r.aviso,/nova-anterior-1/); assert.equal(readFileSync(join(c.destino.pasta+'-anterior-1','meu.txt'),'utf8'),'meu\n')
  writeFileSync(join(c.onde,'novo.txt'),'n\n'); c.git('config','filter.quebra.smudge','false'); c.git('config','filter.quebra.clean','cat'); c.git('config','filter.quebra.required','true')
  writeFileSync(join(c.git('rev-parse','--path-format=absolute','--git-common-dir'),'info','attributes'),'novo.txt filter=quebra\n')
  assert.throws(()=>copiar(c.cwd,c.cwd,a,barra),/nova-anterior-2/)
  rmSync(join(c.git('rev-parse','--path-format=absolute','--git-common-dir'),'info','attributes')); rmSync(join(c.onde,'novo.txt'))
  c.la('commit','-q','--allow-empty','-m','novo'); c.la('push','-q','origin','claude/cotacao'); c.la('reset','-q','--hard',velho)
  c.la('update-index','--assume-unchanged','muda.txt'); writeFileSync(join(c.onde,'muda.txt'),'dois\n')
  const q=copiar(c.cwd,c.cwd,a,{pasta:join(c.dir,'n3'),ramo:'codex/n3'}); assert.ok(q.aviso.includes(c.onde))
})

test('8.18 falha depois da cópia ainda mostra onde a anterior foi guardada',async t=>{
  const c=cena(t), { recopiar }=await direto(); c.cli(['a'],ordem({copia:c.destino}))
  const r=await recopiar('a','chat-2',c.cwd,()=>c.git('remote','set-url','origin',join(c.dir,'sem-rede')))
  assert.equal(r.situacao,'pendente'); assert.match(r.aviso??r.motivo,/nova-anterior-1/)
})

test('8.18 configuração escondida que já estava preparada no Git também não vai na cópia',async t=>{
  const c=cena(t), { copiar }=await direto(), nomes=['c1','c2','c3','c4','c5','c6']
  writeFileSync(join(c.onde,'muda.txt'),'segredo\n'); for(const n of nomes) writeFileSync(join(c.onde,n),'segredo\n')
  c.la('add','muda.txt',...nomes); c.la('update-index','--assume-unchanged','muda.txt',...nomes)
  writeFileSync(join(c.onde,'some.txt'),'trabalho\n'); c.la('add','some.txt')
  const r=copiar(c.cwd,c.cwd,{id:'a',pasta:c.onde,ramo:'claude/cotacao'},c.destino), n=f=>join(c.destino.pasta,f)
  assert.equal(readFileSync(n('muda.txt'),'utf8'),'um\n'); assert.equal(existsSync(n('c1')),false); assert.equal(readFileSync(n('some.txt'),'utf8'),'trabalho\n')
  assert.match(r.aviso,/c1.*e mais 2/); assert.match(c.la('diff','--cached','--name-only'),/muda\.txt/); assert.match(c.la('ls-files','-v','muda.txt'),/^h /)
})

test('8.18 lugar do último ponto que não está aqui é avisado e não mistura alterações antigas',async t=>{
  const c=cena(t), { copiar }=await direto(), nada=join(c.dir,'nada'), n=(p,f)=>readFileSync(join(p,f),'utf8'); writeFileSync(join(c.onde,'muda.txt'),'velho\n')
  const a=ramo=>({id:'a',pasta:c.onde,ramo:'claude/cotacao',pontoVigente:{pasta:nada,ramo,commit:null}})
  let r=copiar(c.cwd,c.cwd,a('outro'),c.destino); assert.equal(n(c.destino.pasta,'muda.txt'),'um\n'); assert.match(r.aviso,/último ponto.*outro/)
  const d={pasta:join(c.dir,'n2'),ramo:'codex/n2'}; r=copiar(c.cwd,c.cwd,a('claude/cotacao'),d)
  assert.equal(n(d.pasta,'muda.txt'),'velho\n'); assert.ok(r.aviso.includes(nada))
  r=copiar(c.cwd,c.cwd,{...a('claude/cotacao'),pontoVigente:{pasta:c.onde,ramo:'claude/cotacao',commit:null}},{pasta:join(c.dir,'n3'),ramo:'codex/n3'}); assert.equal(r.aviso,undefined)
})

test('8.18 último ponto em unidade que não existe neste computador não derruba a cópia',async t=>{
  const c=cena(t), { copiar }=await direto(), letra=[...'QRSTUVWXYZ'].find(l=>!existsSync(l+':\\')), fora=letra+':\\dev\\projeto'; if(!letra) return t.skip('Sem letra de unidade livre'); writeFileSync(join(c.onde,'novo.txt'),'n\n')
  const r=copiar(c.cwd,c.cwd,{id:'a',pasta:c.onde,ramo:'claude/cotacao',pontoVigente:{pasta:fora,ramo:'claude/cotacao',commit:null}},c.destino)
  assert.ok(r.aviso.includes(fora)); assert.equal(readFileSync(join(c.destino.pasta,'novo.txt'),'utf8'),'n\n')
  if(process.platform==='win32') { const p=c.ponta(), x=c.cli(['a'],ordem({copia:{pasta:fora,ramo:'codex/q'}})); assert.equal(x.rc,1); assert.match(x.erro,/unidade/); assert.equal(c.ponta(),p) }
})

for(const [situacao,extra] of [['livre',{}],['aguardando',{etapa:'escopo'}]]) test('8.18 cópia não é refeita depois que a conversa saiu da tarefa: '+situacao,t=>{
  const c=cena(t); c.cli(['a'],ordem({copia:c.destino})); const o=c.ler('a'); if(extra.etapa) { o.mudanca='defeito'; o.expresso=true; passarRequisitos(o) }
  o.colaboracao.push({evento:'recursos',autor:'chat-2',plataforma:'codex',posicao:o.eventos.length,at:new Date().toISOString(),arquivos:['docs/a'],modulos:['a'],prova:'rec/1'},
    {evento:'sair',autor:'chat-2',plataforma:'codex',posicao:o.eventos.length,at:new Date().toISOString(),chave:'saida',feito:'x',pendencias:'y',referencia:'z',proxima:'w',prova:'sair/1'}); c.gravar('a',o)
  assert.equal(c.cli(['--tarefa','a']).saida?.situacao,situacao); assert.match(c.cli(['--copiar','a','chat-2']).erro,/Só a conversa que assumiu/); assert.equal(existsSync(c.destino.pasta+'-anterior-1'),false)
})

test('8.18 origem que é cópia de outra troca sem ponto pede conferir a pasta anterior',async t=>{
  const c=cena(t), { copiar }=await direto(), a={id:'a',pasta:c.onde,ramo:'claude/cotacao',veioDe:'pasta-de-antes'}
  assert.match(copiar(c.cwd,c.cwd,a,c.destino).aviso,/pasta-de-antes/)
  const r=copiar(c.cwd,c.cwd,{...a,pontoVigente:{pasta:c.onde,ramo:'claude/cotacao',commit:null}},{pasta:join(c.dir,'n2'),ramo:'codex/n2'}); assert.equal(r.aviso,undefined)
})

test('8.18 destino com letras corrompidas no envio é recusado antes da troca',t=>{
  const c=cena(t), antes=c.ponta(), ruins=[join(c.dir,'cota\ufffd\ufffdo'),...(process.platform==='win32'?[join(c.dir,'cota????o')]:[])]
  for(const pasta of ruins) { const r=c.cli(['a'],ordem({copia:{...c.destino,pasta}})); assert.equal(r.rc,1); assert.match(r.erro,/letras/); assert.equal(c.ponta(),antes) }
})

test('8.18 exemplo do guia envia acentos inteiros pelo PowerShell',{skip:process.platform!=='win32'},t=>{
  const c=cena(t), guia=readFileSync(new URL('../payload/.reversa/central/README.md',import.meta.url),'utf8')
  const exemplo=guia.match(/```powershell\n([^`]*pedido\.json[^`]*)```/)[1].replace('.reversa/central/puxar.mjs ID','eco.mjs')
  writeFileSync(join(c.dir,'pedido.json'),'{"pasta":"C:/dev/cotação"}'); writeFileSync(join(c.dir,'eco.mjs'),"import fs from 'node:fs'; fs.writeFileSync('saiu.json',fs.readFileSync(0))")
  const r=spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',exemplo],{cwd:c.dir,encoding:'utf8',windowsHide:true}); assert.equal(r.status,0,r.stderr)
  assert.equal(JSON.parse(readFileSync(join(c.dir,'saiu.json'),'utf8')).pasta,'C:/dev/cotação')
})

test('8.18 pasta anterior à troca é citada mesmo quando a origem não está aqui',async t=>{
  const c=cena(t), { copiar }=await direto(), nada=join(c.dir,'nada'), a={id:'a',pasta:nada,ramo:'claude/cotacao',veioDe:'pasta-de-antes'}
  assert.match(copiar(c.cwd,c.cwd,a,c.destino).aviso,/pasta-de-antes/)
  assert.throws(()=>copiar(c.cwd,c.cwd,{...a,ramo:'sumiu'},{pasta:join(c.dir,'n2'),ramo:'codex/n2'}),/pasta-de-antes/)
})

test('8.18 destino que não pode ser criado é recusado antes da troca, sem deixar restos',t=>{
  const c=cena(t), antes=c.ponta(), arquivo=join(c.dir,'arquivo'); writeFileSync(arquivo,'x')
  const recusa=copia=>{ const r=c.cli(['a'],ordem({copia:{...c.destino,...copia}})); assert.equal(r.rc,1); assert.equal(c.ponta(),antes); return r.erro }
  assert.match(recusa({pasta:join(arquivo,'nova')}),/não pode ser criada/)
  if(process.platform==='win32') assert.match(recusa({pasta:join(c.dir,'fundo','cotacao-14:30')}),/não pode ser criada/)
  assert.equal(existsSync(join(c.dir,'fundo')),false)
  assert.match(recusa({ramo:'codex/cota\ufffdo'}),/ramo/)
  const r=c.cli(['a'],ordem({copia:{...c.destino,pasta:join(c.dir,'fundo','nova')}})); assert.equal(r.rc,0,r.erro)
})

test('8.18 pasta anterior vem do último ponto de quem tinha a tarefa',t=>{
  const c=cena(t), o=c.ler('a'), at=haMin(2), q={at,autor:'chat-1',etapa:'requirements',acao:'req',skill:'reversa-requirements',proxima:'x'}
  o.eventos.push({...q,tipo:'reserva',base:null,executor:'sub-1',plataforma:'claude',modo:'subagentes',modelo:'demo',natureza:'rotina',esforco:'medio',acesso:{turno:'t',area:c.onde,escrita:true,git:true,testes:true,prova:'ac/1'}},
    {...q,tipo:'relato',autor:'sub-1',base:null,sha:null,situacao:'progresso',prova:'p/1',ponto:{feito:'x',falta:'y',decisoes:'Nenhuma',pasta:'pasta-mudada',ramo:'claude/cotacao',commit:null}}); c.gravar('a',o)
  const r=c.cli(['a'],ordem({copia:c.destino})); assert.equal(r.rc,0,r.erro)
  assert.equal(c.cli(['--tarefa','a']).saida.veioDe,'pasta-mudada')
})

test('8.18 ramo que o computador não consegue guardar é recusado antes da troca',{skip:process.platform!=='win32'},t=>{
  const c=cena(t), antes=c.ponta(), ramos=()=>c.git('for-each-ref','--format=%(refname)','refs/heads/'), eram=ramos()
  const r=c.cli(['a'],ordem({copia:{...c.destino,ramo:'codex/api->web'}})); assert.equal(r.rc,1); assert.match(r.erro,/ramo/); assert.equal(c.ponta(),antes); assert.equal(ramos(),eram)
})

test('8.18 pedido não substitui os sinais que o comando calcula',t=>{
  const c=cena(t), antes=c.ponta(), r=c.cli(['a'],ordem({copia:c.destino,sinais:{maquina:'outra'}}))
  assert.equal(r.rc,1); assert.match(r.erro,/efeito, confirmacao e revisao/); assert.equal(c.ponta(),antes)
})
