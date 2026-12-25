import { execFileSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { aberta, central, exec, plano, tarefa } from './apoio817.mjs'

export const REF='refs/heads/codex/reversa-central'
export const origem=fileURLToPath(central)
export function remoto(t,ids=['a','b']) {
  const dir=mkdtempSync(join(tmpdir(),'az817-pub-')); t.after(()=>rmSync(dir,{recursive:true,force:true,maxRetries:5}))
  const bare=join(dir,'remoto'), cwd=join(dir,'cliente')
  const git=(...a)=>execFileSync('git',['-c','user.name=Teste','-c','user.email=demo@example.invalid','-c','commit.gpgsign=false','-c','core.autocrlf=false',...a],{cwd,encoding:'utf8',windowsHide:true,stdio:'pipe'}).trim()
  mkdirSync(join(cwd,'.reversa/central'),{recursive:true})
  for(const m of readdirSync(origem).filter(n=>n.endsWith('.mjs'))) cpSync(join(origem,m),join(cwd,'.reversa/central',m))
  execFileSync('git',['init','-q','--bare',bare],{windowsHide:true}); git('init','-q','-b','main'); git('remote','add','origin',bare)
  git('add','.'); git('commit','-qm','main'); git('push','-q','origin','main')
  git('checkout','-q','--orphan','codex/reversa-central'); git('rm','-rfq','--cached','.')
  for(const id of ids) writeFileSync(join(cwd,'.reversa/central',id+'.json'),JSON.stringify(tarefa(id,{colaboracao:aberta(id,'chat-1')}),null,2)+'\n')
  git('add','.reversa/central/*.json'); git('commit','-qm','fila'); git('push','-q','origin','HEAD:'+REF); git('checkout','-qf','main')
  const ponta=()=>git('--git-dir='+bare,'rev-parse',REF), ler=id=>JSON.parse(git('--git-dir='+bare,'show',REF+':.reversa/central/'+id+'.json'))
  const gravar=(id,o,modo='100644',base='.reversa/central/')=>{ // outra conversa grava direto no ramo
    const b=execFileSync('git',['hash-object','-w','--stdin'],{cwd,input:JSON.stringify(o,null,2)+'\n',encoding:'utf8'}).trim()
    const env={...process.env,GIT_INDEX_FILE:join(dir,'idx-'+Math.random())}, g=(...a)=>execFileSync('git',a,{cwd,env,encoding:'utf8'}).trim()
    g('fetch','-q','origin',REF); const pai=ponta(); g('read-tree',pai); g('update-index','--add','--cacheinfo',modo+','+b+','+base+id+'.json')
    const c=git('commit-tree',g('write-tree'),'-p',pai,'-m','outra'); git('push','-q','origin',c+':'+REF); return c }
  return {dir,bare,cwd,git,ponta,ler,gravar}
}
export const reserva=(id,extra={})=>({tipo:'reserva',autor:'chat-1',etapa:'requirements',acao:'req-'+id,skill:'reversa-requirements',executor:exec(id),plataforma:'claude',
  modo:'subagentes',modelo:'demo',natureza:'rotina',esforco:'medio',proxima:'x',capacidade:{desenvolvimento:4,auditoria:0},
  acesso:{turno:'t',area:'copia-'+id,escrita:true,git:true,testes:true,prova:'acesso/'+id},...extra})
export const relato=(id,prova='entrega/'+id)=>({tipo:'relato',autor:exec(id),etapa:'requirements',acao:'req-'+id,base:null,sha:null,situacao:'entrega',skill:'reversa-requirements',prova})
export const comum={...plano,pausa:false}
