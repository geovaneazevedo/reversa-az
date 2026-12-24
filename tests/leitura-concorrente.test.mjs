import test from 'node:test'
import assert from 'node:assert/strict'
import childProcess from 'node:child_process'
import { syncBuiltinESMExports } from 'node:module'
import { mkdirSync, readdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createHash } from 'node:crypto'
import { monitor } from '../payload/.reversa/central/monitor.mjs'

const ref = 'refs/heads/codex/reversa-central'
const arquivo = '.reversa/central/exemplo.json'
const hash = texto => createHash('sha256').update(texto).digest('hex')

async function preparar(t) {
  const dir = mkdtempSync(join(tmpdir(), 'az-leitura-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const cwd = join(dir, 'cliente'), local = join(dir, 'remoto')
  mkdirSync(join(cwd, '.reversa/central'), { recursive: true })
  mkdirSync(join(cwd, '.reversa/previas'))
  const executar = childProcess.execFileSync
  const git = (...args) => executar('git', ['-c', 'commit.gpgsign=false', '-c', 'core.autocrlf=false',
    '-c', 'core.hooksPath=' + join(dir, 'sem-hooks'), '-c', 'user.name=Teste',
    '-c', 'user.email=demo@example.invalid', ...args], { cwd, encoding: 'utf8', windowsHide: true }).trim()
  const remoto = (...args) => git('--git-dir=' + local, ...args)
  git('init', '-q', '--bare', local)
  git('init', '-q', '-b', 'codex/reversa-central')
  git('remote', 'add', 'origin', local)
  const caminho = '.reversa/previas/demo.md', texto = 'As duas opções de contato têm o mesmo título.'
  writeFileSync(join(cwd, caminho), texto)
  writeFileSync(join(cwd, '.reversa/central/README.md'), '# Central Reversa AZ\n\nCoordenação exclusiva deste projeto.\n')
  const publicar = () => {
    git('add', '.')
    git('commit', '-qm', 'Exemplo')
    git('push', '-q', 'origin', 'HEAD')
    return git('rev-parse', 'HEAD')
  }
  const sha = publicar(), agora = Date.now()
  const comum = { autor: 'titular', plataforma: 'codex', at: new Date(agora).toISOString(), posicao: 0 }
  const pedido = { ...comum, evento: 'auditar', chave: 'revisar', assunto: 'Opinião sobre o contato', sha,
    prova: 'demo/1', destino: { plataforma: 'claude', autor: 'az87-claude' }, artefato: { commit: sha, caminho, hash: hash(texto) } }
  let chamadas = 0
  const rodar = (op = {}) => monitor({ cwd, local, agora, repo: 'demo/project', modelo: async () => {
    chamadas++
    return 'Falta distinguir os dois canais de contato.'
  }, ...op })
  await rodar({ modo: 'ativar' })
  writeFileSync(join(cwd, arquivo), JSON.stringify({
    id: 'exemplo', estado: 'aberta', objetivo: 'Exemplo', responsavel: 'dev', tipo: 'implementacao', rito: 4,
    mudanca: 'regra', tela: false, etapa: 'requirements', proxima: 'Conferir',
    refs: { worktree: 'demo', branch: 'demo', sha }, eventos: [], decisoes: [], dependencias: [], bloqueios: [],
    colaboracao: [{ ...comum, evento: 'abrir', arquivos: ['docs/demo.md'], modulos: [], prova: 'demo/abrir' }, pedido]
  }))
  publicar()
  await rodar({ modo: 'autorizar', id: 'exemplo', chave: pedido.chave, digest: hash(texto), pedido: hash(JSON.stringify(pedido)) })
  const retornos = () => readdirSync(join(cwd, '.git/az-monitor')).filter(p => p.endsWith('.retorno'))
  return { rodar, remoto, retornos, chamadas: () => chamadas, executar, local }
}

// O segundo escritor muda o ramo bare depois que o monitor leu o primeiro SHA.
// Não há espera por relógio, processo auxiliar ou chamada a um serviço externo.
function disputar(t, f, tipo, quando = 1) {
  let envios = 0, disputas = 0
  const { executar, remoto, local } = f
  t.after(() => { childProcess.execFileSync = executar; syncBuiltinESMExports() })
  childProcess.execFileSync = (cmd, args, opts) => {
    const saida = executar(cmd, args, opts)
    if (cmd !== 'git' || !args.includes(local)) return saida
    if (args.includes('push')) envios++
    if (envios === quando && args.includes('ls-remote') && (!disputas || tipo === 'continua')) {
      assert.ok(++disputas <= 10, 'leitura sem limite')
      const pai = saida.toString().split('\t')[0]
      const arvore = remoto('rev-parse', pai + '^{tree}')
      const gravar = (tree, anterior) => remoto('commit-tree', tree, ...(anterior ? ['-p', anterior] : []), '-m', 'Outro escritor')
      let proximo
      if (tipo === 'historico') proximo = gravar(arvore)
      else if (tipo === 'remocao') {
        const semReserva = gravar(remoto('rev-parse', pai + '^^{tree}'), pai)
        proximo = gravar(arvore, semReserva)
      } else proximo = gravar(arvore, pai)
      remoto('update-ref', ref, proximo, pai)
    }
    return saida
  }
  syncBuiltinESMExports()
  return () => ({ envios, disputas })
}

for (const quando of [1, 2]) test('avanço legítimo durante a confirmação de ' +
  (quando === 1 ? 'reserva' : 'entrega') + ' não perde nem repete o parecer', async t => {
  const f = await preparar(t)
  const contagem = disputar(t, f, 'unica', quando)
  assert.equal((await f.rodar()).estado, 'entregue')
  assert.deepEqual(contagem(), { envios: 2, disputas: 1 })
  assert.equal(f.chamadas(), 1)
  const tarefa = JSON.parse(f.remoto('show', ref + ':' + arquivo))
  assert.equal(tarefa.colaboracao.filter(e => e.evento === 'responder').length, 1)
  assert.equal(f.remoto('ls-tree', '-r', '--name-only', ref, '--', '.reversa/monitor').split('\n').length, 2)
})

for (const tipo of ['continua', 'historico', 'remocao']) test('recusa a leitura após reserva em disputa ' + tipo, async t => {
  const f = await preparar(t)
  const contagem = disputar(t, f, tipo)
  await assert.rejects(f.rodar())
  const { envios, disputas } = contagem()
  assert.equal(envios, 1)
  assert.equal(disputas, tipo === 'continua' ? 4 : 1)
  assert.equal(f.chamadas(), 0)
})

// Intervenções só depois do parecer. Uma leitura incerta não é uma disputa de push.
function entrega(t, f, caso) {
  const { executar, remoto, local } = f
  let envios = 0, leituras = 0
  function avancar() {
    const pai = remoto('rev-parse', ref)
    const novo = remoto('commit-tree', pai + '^{tree}', '-p', pai, '-m', 'Outro escritor')
    remoto('update-ref', ref, novo, pai)
    return pai
  }
  t.after(() => { childProcess.execFileSync = executar; syncBuiltinESMExports() })
  childProcess.execFileSync = (cmd, args, opts) => {
    if (cmd !== 'git' || !args.includes(local)) return executar(cmd, args, opts)
    if (args.includes('push') && ++envios === 2) {
      if (caso === 'concorrente') avancar()
      if (caso === 'transporte') throw Error('Falha de transporte')
      if (caso === 'sem avanço') throw Object.assign(Error('Recusa simulada'), {
        status: 1, stdout: Buffer.from('!\t' + args.at(-1) + '\t[rejected] (fetch first)\n')
      })
    }
    if (!f.chamadas() || !args.includes('ls-remote') || (caso === 'após envio' && envios < 2))
      return executar(cmd, args, opts)
    leituras++
    const anterior = caso === 'recuo' && leituras === 1 && avancar()
    const saida = executar(cmd, args, opts)
    if (caso === 'instável' && leituras <= 3) avancar()
    if (anterior) remoto('update-ref', ref, anterior, saida.toString().split('\t')[0])
    if (caso === 'após envio' && leituras === 1) {
      const pai = saida.toString().split('\t')[0]
      remoto('update-ref', ref, pai + '^', pai)
    }
    return saida
  }
  syncBuiltinESMExports()
  return () => ({ envios, leituras })
}

for (const [caso, envios, leituras] of [
  ['instável', 1, 4], ['recuo', 1, 2], ['após envio', 2, 2],
  ['transporte', 2, 2], ['sem avanço', 2, 4]
]) test('conciliação preserva o retorno sem nova escrita · ' + caso, async t => {
  const f = await preparar(t)
  const contagem = entrega(t, f, caso)
  assert.equal((await f.rodar()).estado, 'reconciliar')
  assert.deepEqual(contagem(), { envios, leituras })
  assert.equal(f.chamadas(), 1)
  assert.equal(f.retornos().length, 1)
  assert.equal(f.remoto('ls-tree', '-r', '--name-only', ref, '--', '.reversa/monitor').split('\n').length, 1)
  const tarefa = JSON.parse(f.remoto('show', ref + ':' + arquivo))
  assert.ok(!tarefa.colaboracao.some(e => e.evento === 'responder'))
})

test('recusa Git por avanço concorrente comprovado permite entregar sem repetir o parecer', async t => {
  const f = await preparar(t)
  const contagem = entrega(t, f, 'concorrente')
  assert.equal((await f.rodar()).estado, 'entregue')
  assert.equal(contagem().envios, 3)
  assert.equal(f.chamadas(), 1)
  assert.equal(f.retornos().length, 0)
  const tarefa = JSON.parse(f.remoto('show', ref + ':' + arquivo))
  assert.equal(tarefa.colaboracao.filter(e => e.evento === 'responder').length, 1)
})
