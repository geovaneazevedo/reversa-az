import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { aberta, haMin, pedido, tarefa } from './apoio817.mjs'
import { remoto } from './remoto817.mjs'

const ordem=(extra={})=>({autor:'chat-2',plataforma:'codex',pedido:pedido('chat-2/assuma'),conferencia:'Pedido claro no chat',...extra})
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

test('8.18 tentativa da CLI de revisão em curso aparece na busca e segura a troca',t=>{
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
