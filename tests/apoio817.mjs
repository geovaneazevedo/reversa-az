import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export const central=new URL('../payload/.reversa/central/',import.meta.url)
export const plano={plano:'demo',versao:'1'}
export const hash=(b,h='sha256',pre='')=>createHash(h).update(pre).update(b).digest('hex')
export const blob=b=>hash(b,'sha1','blob '+b.length+'\0')
export const pedido=(prova='chat-1/pedido-1',extra={})=>({resumo:'Ajustar a cor do botão',origem:'Operador',prova,...extra})
export const haMin=n=>new Date(Date.now()-n*60000).toISOString()
export const exec=id=>'exec-'+id
export function tarefa(id,extra={}) {
  return {id,estado:'aberta',tipo:'implementacao',rito:4,mudanca:'regra',tela:false,responsavel:exec(id),
    objetivo:'Ensaio '+id,etapa:'requirements',proxima:'Conferir',eventos:[],bloqueios:[],dependencias:[],decisoes:[],
    refs:{branch:'ramo-'+id,worktree:'copia-'+id,sha:null},continuidade:{...plano,prioridade:1,prova:'plano/'+id,historico:[]},...extra}
}
export const aberta=(id,autor,at='2026-01-01T00:00:00.000Z')=>[{evento:'abrir',autor,plataforma:'claude',posicao:0,at,
  arquivos:['docs/'+id],modulos:[id],prova:'demo/'+id}]

export function bancada(t,tarefas) {
  const cwd=mkdtempSync(join(tmpdir(),'az817-'))
  t.after(()=>rmSync(cwd,{recursive:true,force:true}))
  for(const m of ['check','transition','rito','colaboracao','escopo'])
    if(existsSync(new URL(m+'.mjs',central))) copyFileSync(new URL(m+'.mjs',central),join(cwd,m+'.mjs'))
  const path=id=>join(cwd,id+'.json'), ler=id=>JSON.parse(readFileSync(path(id)))
  const salvar=o=>writeFileSync(path(o.id),JSON.stringify(o))
  tarefas.forEach(salvar)
  function run(args,op,rc=0) {
    const arquivos=Object.fromEntries(readdirSync(cwd).filter(n=>n.endsWith('.json')).map(n=>[n.slice(0,-5),blob(readFileSync(join(cwd,n)))]))
    const r=spawnSync(process.execPath,args,{cwd,encoding:'utf8',windowsHide:true,
      input:JSON.stringify({...plano,pausa:false,capacidade:{desenvolvimento:4,auditoria:3},fila:{pai:'a'.repeat(40),arquivos},...op})})
    assert.equal(r.status,rc,r.stderr||r.stdout)
    return rc===1?r.stderr:r.stdout?JSON.parse(r.stdout):undefined
  }
  const mudar=(id,op,rc=0)=>run(['transition.mjs',id,existsSync(path(id))?hash(readFileSync(path(id))):'nova'],op,rc)
  const reservar=(id,autor='chat-1',extra={},rc=0)=>mudar(id,{tipo:'reserva',autor,etapa:'requirements',acao:'req-'+id,
    skill:'reversa-requirements',executor:exec(id),plataforma:'claude',modo:'subagentes',modelo:'demo',natureza:'rotina',esforco:'medio',
    proxima:'Conferir',acesso:{turno:'t',area:'copia-'+id,escrita:true,git:true,testes:true,prova:'acesso/'+id},...extra},rc)
  const relatar=(id,extra={},rc=2)=>mudar(id,{tipo:'relato',autor:exec(id),etapa:'requirements',acao:'req-'+id,base:null,sha:null,
    situacao:'entrega',skill:'reversa-requirements',prova:'entrega/'+id,...extra},rc)
  const colaborar=(id,op,rc=0)=>mudar(id,{tipo:'colaboracao',plataforma:'claude',...op},rc)
  const abrir=(id,autor,extra={},rc=0)=>colaborar(id,{evento:'abrir',autor,arquivos:['docs/'+id],modulos:[id],prova:'abrir/'+id+autor,...extra},rc)
  return {cwd,path,ler,salvar,run,mudar,reservar,relatar,colaborar,abrir}
}
