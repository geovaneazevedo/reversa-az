import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { chmodSync, rmSync } from 'node:fs'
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

test('8.17 sem o gancho de conferência em execução nada é enviado',async t=>{
  const r=remoto(t), antiga=r.ponta(); r.gravar('b',{...r.ler('b'),proxima:'mudou'})
  await assert.rejects(publicar({cwd:r.cwd,id:'a',ops:[reserva('a')],comum,antesDeEnviar:ganchos=>{
    const g=join(ganchos,'pre-push'); process.platform==='win32'?rmSync(g):chmodSync(g,0o644)
    remota(r,'update-ref',REF,antiga) }}),/gancho/i)
  assert.equal(r.ponta(),antiga)
})

test('8.17 fila com outra tarefa inválida ou vazia sem marcador não recebe gravação',async t=>{
  const r=remoto(t); await publicar({cwd:r.cwd,id:'a',ops:[reserva('a')],comum}); const antes=r.gravar('b',{id:'b'})
  await assert.rejects(publicar({cwd:r.cwd,id:'a',ops:[relato('a')],comum})); assert.equal(r.ponta(),antes)
  const inicio=(texto,modo='100644')=>{ const n=remoto(t)
    const b=execFileSync('git',['hash-object','-w','--stdin'],{cwd:n.cwd,input:texto,encoding:'utf8'}).trim()
    const arv=(nome,modo,tipo,sha)=>execFileSync('git',['mktree'],{cwd:n.cwd,input:modo+' '+tipo+' '+sha+'\t'+nome+'\n',encoding:'utf8'}).trim()
    const raiz=n.git('commit-tree',arv('.reversa','040000','tree',arv('central','040000','tree',arv('README.md',modo,'blob',b))),'-m','raiz')
    n.git('push','-q','-f','origin',raiz+':'+REF); return n }
  const ops=[{tipo:'entrada',autor:'chat-1',plataforma:'claude',tarefa:tarefa('n'),pedido:pedido()}]
  const ruim=inicio('# Outra coisa\n'); await assert.rejects(publicar({cwd:ruim.cwd,id:'n',ops,comum}),/marcador/i)
  for(const n of [inicio('# Central Reversa AZ\n\nCoordenação exclusiva deste projeto.'),inicio('# Central Reversa AZ\n\nCoordenação exclusiva deste projeto.\n','100755')])
    await assert.rejects(publicar({cwd:n.cwd,id:'n',ops,comum}),/marcador/i)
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
  const z=cli(r,'a',JSON.stringify({comum,ops:[op]})), repetida=JSON.parse(z.stdout)
  assert.equal(z.status,2,z.stderr); assert.equal(repetida.repetido,true); assert.equal(repetida.estado,'aguardando'); assert.ok(repetida.solicitacao)
  const n=remoto(t), w=cli(n,'a',JSON.stringify({comum,ops:[op,{tipo:'colaboracao',evento:'preferencia',autor:'chat-1',plataforma:'claude',preferencia:'claude',prova:'pref/1'}]}))
  assert.equal(w.status,2,w.stderr); assert.match(w.stderr,/nenhuma reserva/i)
})

test('8.17 retomada espera a tentativa de revisão que o monitor ainda não concluiu',async t=>{
  const {tarefa:o,tecnico}=tarefaEmRevisao(false,'az89-codex','codex'); o.colaboracao.pop()
  const nova='chat-2', nonce=randomUUID()
  o.colaboracao.push({evento:'pedir',autor:nova,plataforma:'claude',chave:'volta',destino:{autor:nova,plataforma:'claude'},motivo:'Fechada',origem:'Operador',prova:'pedir/1',posicao:o.eventos.length,at:haMin(3)})
  o.pedidos=[{...pedido('chat-2/x'),conversa:nova,plataforma:'claude',at:haMin(3),aviso:'volta'}]
  const montar=(minutos,fim,chave='rev')=>{ const r=remoto(t), codigo=hash(JSON.stringify(['a',chave]))
    r.gravar('a',JSON.parse(JSON.stringify(o).replaceAll('"'+tecnico[0].chave+'"',JSON.stringify(chave))))
    const reg={codigo,nonce,estado:'iniciada',inicio:Date.now()-minutos*60000,pedido:'p',plataforma:'codex'}
    if(minutos!==undefined) r.gravar(codigo,reg,'100644','.reversa/monitor/')
    if(fim) r.gravar(codigo+'.fim',{...reg,estado:'bloqueada',categoria:'AZ_TEMPO',...fim},'100644','.reversa/monitor/'); return r }
  const ops=(sinais={})=>[{tipo:'colaboracao',evento:'retomar',autor:nova,plataforma:'claude',chave:'volta',executor:'exec-novo',prova:'retomar/1',
    sinais:{ultima:haMin(40),agentes:0,maquina:'local',conferencia:'Conferido',...sinais}}]
  const revisao={revisao:'operador/conciliou-1'}
  const tentar=(r,s)=>publicar({cwd:r.cwd,id:'a',ops:ops(s),comum})
  const recente=montar(4), antes=recente.ponta()
  await assert.rejects(tentar(recente),/revis/i); await assert.rejects(tentar(recente,revisao),/revis/i); assert.equal(recente.ponta(),antes)
  for(const chave of ['alternativa-1','alternativa-'+'a'.repeat(64)]) await assert.rejects(tentar(montar(4,undefined,chave)),/revis/i)
  for(const fim of [{estado:'iniciada'},{nonce:randomUUID()},{pedido:'outro'}]) await assert.rejects(tentar(montar(4,fim)),/tentativa/i)
  const antiga=montar(60); await assert.rejects(tentar(antiga),/revis/i)
  assert.equal((await tentar(antiga,revisao)).vigente,true)
  assert.equal((await tentar(montar(60,{}))).vigente,true)
  // A tentativa de outra tarefa não segura esta, mesmo com o código igual à chave.
  const livre=montar(undefined,undefined,'c'.repeat(64)); livre.gravar('c'.repeat(64),{codigo:'c'.repeat(64),nonce,estado:'iniciada',inicio:Date.now(),pedido:'p',plataforma:'codex'},'100644','.reversa/monitor/')
  assert.equal((await tentar(livre)).vigente,true)
  assert.equal((await tentar(montar())).vigente,true)
  // O parecer entregue durante o aviso só é do monitor com o registro de entrega dele.
  const codigo=hash(JSON.stringify(['a','rev'])), prova='monitor/'+codigo, veredito='aprovado', sha=o.refs.sha, at=haMin(1)
  o.eventos.push({at,autor:'az89-codex',etapa:'revisao',proxima:'x',acao:'revisao',skill:'controle-revisao',tipo:'relato',base:sha,sha,situacao:'entrega',prova,veredito})
  o.colaboracao.push({evento:'responder',autor:'az89-codex',plataforma:'codex',chave:'rev',assunto:'Aprovar',sha,veredito,prova,posicao:o.eventos.length-1,at})
  await assert.rejects(tentar(montar()),/atividade recente/i)
  await assert.rejects(tentar(montar(4)),/atividade recente/i)
  const entregue=montar(4,{estado:'entregue',categoria:undefined}); assert.equal((await tentar(entregue)).vigente,true)
  assert.equal(entregue.ler('a').eventos.at(-1).tipo,'transferencia')
})
