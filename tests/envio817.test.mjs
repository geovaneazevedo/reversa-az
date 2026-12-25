import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { hash, haMin, pedido, tarefa, tarefaEmRevisao } from './apoio817.mjs'
import { REF, comum, relato, remoto, reserva } from './remoto817.mjs'

const {publicar}=await import('../payload/.reversa/central/publicar.mjs')
const cli=(r,id,entrada)=>spawnSync(process.execPath,[join(r.cwd,'.reversa/central/publicar.mjs'),id],{cwd:r.cwd,encoding:'utf8',windowsHide:true,input:entrada})
const remota=(r,...a)=>r.git('--git-dir='+r.bare,...a)

test('8.17 ramo que volta atrás ou some entre a leitura e o envio não é restaurado',async t=>{
  const r=remoto(t), antiga=r.ponta(); r.gravar('b',{...r.ler('b'),proxima:'mudou'})
  await assert.rejects(publicar({cwd:r.cwd,id:'a',ops:[reserva('a')],comum,antesDeEnviar:()=>remota(r,'update-ref',REF,antiga)}),/histórico/i)
  assert.equal(r.ponta(),antiga)
  const s=remoto(t)
  await assert.rejects(publicar({cwd:s.cwd,id:'a',ops:[reserva('a')],comum,antesDeEnviar:()=>remota(s,'update-ref','-d',REF)}))
  assert.equal(remota(s,'for-each-ref',REF),'')
})

test('8.17 fila com outra tarefa inválida ou vazia sem marcador não recebe gravação',async t=>{
  const r=remoto(t); await publicar({cwd:r.cwd,id:'a',ops:[reserva('a')],comum}); const antes=r.gravar('b',{id:'b'})
  await assert.rejects(publicar({cwd:r.cwd,id:'a',ops:[relato('a')],comum})); assert.equal(r.ponta(),antes)
  const inicio=(texto)=>{ const n=remoto(t)
    const b=execFileSync('git',['hash-object','-w','--stdin'],{cwd:n.cwd,input:texto,encoding:'utf8'}).trim()
    const arv=(nome,modo,tipo,sha)=>execFileSync('git',['mktree'],{cwd:n.cwd,input:modo+' '+tipo+' '+sha+'\t'+nome+'\n',encoding:'utf8'}).trim()
    const raiz=n.git('commit-tree',arv('.reversa','040000','tree',arv('central','040000','tree',arv('README.md','100644','blob',b))),'-m','raiz')
    n.git('push','-q','-f','origin',raiz+':'+REF); return n }
  const ops=[{tipo:'entrada',autor:'chat-1',plataforma:'claude',tarefa:tarefa('n'),pedido:pedido()}]
  const ruim=inicio('# Outra coisa\n'); await assert.rejects(publicar({cwd:ruim.cwd,id:'n',ops,comum}),/marcador/i)
  const bom=inicio('# Central Reversa AZ\n\nCoordenação exclusiva deste projeto.\n')
  assert.equal((await publicar({cwd:bom.cwd,id:'n',ops,comum})).vigente,true)
})

test('8.17 decisão preparada sobre versão antiga da tarefa é recusada',async t=>{
  const r=remoto(t), lida=hash(r.git('--git-dir='+r.bare,'show',REF+':.reversa/central/a.json')+'\n')
  r.gravar('b',{...r.ler('b'),proxima:'mudou'})
  await publicar({cwd:r.cwd,id:'a',ops:[reserva('a')],comum,esperado:lida})
  const antes=r.ponta(); await assert.rejects(publicar({cwd:r.cwd,id:'a',ops:[relato('a')],comum,esperado:lida}),/tarefa mudou/i)
  assert.equal(r.ponta(),antes)
})

test('8.17 linha de comando recusa chave repetida e distingue impedimento de reserva',t=>{
  const r=remoto(t), antes=r.ponta()
  const x=cli(r,'a',JSON.stringify({comum,ops:[reserva('a')]}).replace('"pausa":false','"pausa":true,"pausa":false'))
  assert.equal(x.status,1); assert.match(x.stderr,/duplicada/i); assert.equal(r.ponta(),antes)
  const op=reserva('a'); op.acesso.escrita=false
  const y=cli(r,'a',JSON.stringify({comum,ops:[op]})), s=JSON.parse(y.stdout)
  assert.equal(y.status,2,y.stderr); assert.match(y.stderr,/nenhuma reserva/i); assert.equal(s.estado,'aguardando'); assert.equal(s.avisar,true)
})

test('8.17 retomada espera a tentativa de revisão que o monitor ainda não concluiu',async t=>{
  const {tarefa:o,tecnico}=tarefaEmRevisao(false,'az89-codex','codex'); o.colaboracao.pop()
  const nova='chat-2', codigo=hash(JSON.stringify(['a',tecnico[0].chave])), nonce=randomUUID()
  o.colaboracao.push({evento:'pedir',autor:nova,plataforma:'claude',chave:'volta',destino:{autor:nova,plataforma:'claude'},motivo:'Fechada',origem:'Operador',prova:'pedir/1',posicao:o.eventos.length,at:haMin(3)})
  o.pedidos=[{...pedido('chat-2/x'),conversa:nova,plataforma:'claude',at:haMin(3),aviso:'volta'}]
  const montar=(minutos,fim)=>{ const r=remoto(t); r.gravar('a',o)
    const reg={codigo,nonce,estado:'iniciada',inicio:Date.now()-minutos*60000,pedido:'p',plataforma:'codex'}
    if(minutos!==undefined) r.gravar(codigo,reg,'100644','.reversa/monitor/')
    if(fim) r.gravar(codigo+'.fim',{...reg,estado:'bloqueada',categoria:'AZ_TEMPO'},'100644','.reversa/monitor/'); return r }
  const ops=(sinais={})=>[{tipo:'colaboracao',evento:'retomar',autor:nova,plataforma:'claude',chave:'volta',executor:'exec-novo',prova:'retomar/1',
    sinais:{ultima:haMin(40),agentes:0,maquina:'local',conferencia:'Conferido',...sinais}}]
  const revisao={revisao:'operador/conciliou-1'}
  const tentar=(r,s)=>publicar({cwd:r.cwd,id:'a',ops:ops(s),comum})
  const recente=montar(4), antes=recente.ponta()
  await assert.rejects(tentar(recente),/revis/i); await assert.rejects(tentar(recente,revisao),/revis/i); assert.equal(recente.ponta(),antes)
  const antiga=montar(60); await assert.rejects(tentar(antiga),/revis/i)
  assert.equal((await tentar(antiga,revisao)).vigente,true)
  assert.equal((await tentar(montar(60,true))).vigente,true)
  assert.equal((await tentar(montar())).vigente,true)
})
