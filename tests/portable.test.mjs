import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { test } from 'node:test'

const installer = resolve(import.meta.dirname, '../bin/reversa-az.mjs')
const platforms = ['codex', 'claude', 'gemini', 'opencode', 'antigravity']
const policies = [
  { version: 1, allowLegacyEdits: false },
  { version: 1, allowLegacyEdits: true, allowedPaths: ['docs/**'] },
]
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^GIT_/i.test(key)))
const read = path => readFileSync(path, 'utf8')

function node(cwd, args, body, expected = 0) {
  const result = spawnSync(process.execPath, args, { cwd, env, encoding: 'utf8', input: JSON.stringify(body) })
  assert.equal(result.status, expected, [args[0], body?.tipo, body?.etapa, result.stderr].join(' '))
  return expected === 1 ? result.stderr : result.stdout
}

function investigate(cwd) {
  const git = (...args) => execFileSync('git', args, { cwd, env, encoding: 'utf8' }).trim()
  writeFileSync(join(cwd, 'catalog.ts'), 'import { stock } from "./stock"\n')
  writeFileSync(join(cwd, 'stock.ts'), 'export function stock() { return 1 }\n')
  function commit() {
    git('-c', 'core.autocrlf=false', 'add', '--', 'catalog.ts', 'stock.ts')
    git('-c', 'core.hooksPath=.git/no-hooks', '-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '-q', '--no-gpg-sign', '-m', 'Fixture')
    return git('rev-parse', 'HEAD')
  }
  const base = commit()
  const report = JSON.parse(node(cwd, ['.reversa/central/impacto.mjs'], { base, entradas: ['catalog.ts'] }))
  assert.deepEqual(report.pendencias, [])
  const link = report.evidencias.find(e => e.arquivo === 'catalog.ts' && e.destino === 'stock.ts')
  assert.equal(link.contrato, 'servico-stock')
  writeFileSync(join(cwd, 'catalog.ts'), 'import { stock } from "./stock"\nconst available = stock()\n')
  const sha = commit()
  const input = { base, candidato: sha, entradas: ['catalog.ts'], arquivos: ['catalog.ts'] }
  const diff = JSON.parse(node(cwd, ['.reversa/central/impacto.mjs'], input))
  assert.deepEqual(diff.alterados, ['catalog.ts'])
  assert.equal(diff.candidato, sha)
  assert.match(node(cwd, ['.reversa/central/impacto.mjs'], { ...input, base: sha }, 1), /Análise incompleta/)
  return { sha, base, lerArquivos: [], lerModulos: [link.contrato], pendencias: [] }
}

// Each client starts with a separate, empty local queue and the installed engine.
function exercise(directory, project, plataforma, review, { sha, ...analysis }) {
  const central = join(project, '.reversa/central')
  mkdirSync(directory)
  for (const name of ['check.mjs', 'transition.mjs', 'rito.mjs', 'colaboracao.mjs']) {
    copyFileSync(join(central, name), join(directory, name))
  }
  const autor = 'session-' + plataforma
  const id = 'first'
  const path = join(directory, id + '.json')
  const plan = { plano: 'sample-' + plataforma, versao: 'v1' }
  const check = () => JSON.parse(node(directory, ['check.mjs', id]))
  const file = () => JSON.parse(read(path))
  const versions = {}
  function transition(operation, expected = 0, task = id) {
    const target = join(directory, task + '.json')
    const bytes = existsSync(target) ? readFileSync(target) : null
    const arquivos = {}
    for (const key of Object.keys(versions)) {
      const blob = readFileSync(join(directory, key + '.json'))
      arquivos[key] = createHash('sha1').update('blob ' + blob.length + '\0').update(blob).digest('hex')
    }
    const input = {
      autor, ...plan, pausa: false, capacidade: { desenvolvimento: 1, auditoria: 0 },
      fila: { pai: '1'.repeat(40), arquivos }, ...operation,
    }
    const result = node(directory, ['transition.mjs', task, versions[task] ?? 'nova'], input, expected)
    if (expected === 1) {
      assert.deepEqual(readFileSync(target), bytes)
      return result
    }
    versions[task] = JSON.parse(result).versao
  }

  const delegar = ['codex','claude'].includes(plataforma)
  const executor = delegar ? 'implementer' : autor
  const modo = delegar ? 'subagentes' : 'direto'
  const task = {
    id, rito: 4, tipo: 'implementacao', mudanca: 'regra', tela: false,
    responsavel: plataforma === 'codex' ? autor : 'implementer', objetivo: 'Local exercise', etapa: 'requirements', proxima: 'Plan', estado: 'aberta',
    refs: { branch: 'demo', worktree: 'sandbox', sha: null },
    continuidade: { ...plan, prioridade: 1, prova: 'fixture/plan', historico: [] },
    eventos: [], decisoes: ['Local exercise'], bloqueios: [], dependencias: [],
  }
  const pedido = { origem: 'Operador', resumo: 'Local exercise', prova: 'fixture/request-' + plataforma }
  transition({ tipo: 'entrada', plataforma, pedido, tarefa: task })
  assert.equal(check().versao, versions[id])
  assert.equal(file().politicaSelecao, '8.3')
  const analise = { ...plan, ...analysis }
  transition({ tipo: 'colaboracao', evento: 'abrir', plataforma, arquivos: ['catalog.ts'], modulos: [],
    analise, prova: 'fixture/open' })
  const other = 'other'
  const second = { ...task, id: other, refs: { branch: 'second', worktree: 'other', sha: null } }
  transition({ tipo: 'entrada', plataforma, pedido: { ...pedido, prova: 'fixture/other-request' }, autor: other, tarefa: second }, 0, other)
  const open = { tipo: 'colaboracao', evento: 'abrir', autor: other, plataforma, arquivos: ['stock.ts'], prova: 'fixture/other' }
  assert.match(transition({ ...open, modulos: ['servico-stock'] }, 1, other), /first.*servico-stock/)
  transition({ ...open, modulos: [], analise }, 0, other)
  const direct = {
    tipo: 'reserva', executor, plataforma, modo, modelo: 'fixture', esforco: 'medio',
    natureza: 'rotina', proxima: 'Check', acesso: {
      turno: 'sample', area: 'sandbox', git: true, escrita: true, testes: true, prova: 'fixture/access',
    },
  }
  function complete(etapa, skill, sha = null) {
    const action = { ...direct, etapa, skill, acao: etapa }
    if (etapa === 'auditoria') Object.assign(action, { natureza: 'auditoria', risco: 'rotina', motivoRisco: 'Sample' })
    const prova = etapa === 'tdd' ? 'vermelho: sample' : 'evidence/' + etapa
    if (etapa === 'implementacao' && task.responsavel !== autor) transition({ ...action, executor: 'another' }, 1)
    transition(action)
    transition({ ...action, autor: executor, tipo: 'relato', situacao: 'entrega', prova, base: sha, sha,
      ponto: { feito: etapa, falta: 'Next step', decisoes: 'None', pasta: 'sandbox', ramo: 'demo', commit: sha },
      ...(etapa === 'testes' && { comando: 'node --test', total: 1 }) }, 2)
    transition({ ...action, tipo: 'retorno', sha, provaEntrega: prova, prova: 'checked/' + etapa })
  }

  complete('requirements', 'reversa-requirements')
  const state = check()
  assert.equal(state.seguinte, 'qualidade')
  assert.equal(state.versao, versions[id])
  const [reservation, report] = file().eventos
  assert.equal(reservation.plataforma, plataforma)
  assert.equal(reservation.modo, modo)
  assert.equal(reservation.executor, executor)
  assert.equal(report.autor, executor)
  assert.equal(report.modeloEfetivo, undefined)
  if (!review) return

  complete('qualidade', 'reversa-quality')
  complete('esclarecimentos', 'reversa-clarify')
  transition({ tipo: 'operador', etapa: 'escopo', origem: 'Operador', prova: 'fixture/scope', proxima: 'Plan' })
  complete('plano', 'reversa-plan')
  complete('acoes', 'reversa-to-do')
  complete('auditoria', 'reversa-audit')
  complete('tdd', 'reversa-tdd')
  complete('implementacao', 'reversa-coding')
  complete('impacto', 'controle-impacto')
  complete('regressao', 'controle-regressao')
  complete('adendo', 'reversa-sync')
  transition({ tipo: 'candidato', etapa: 'candidato', sha, prova: 'fixture/candidate', proxima: 'Test' })
  complete('testes', 'controle-testes', sha)
  assert.equal(check().seguinte, 'revisao')

  const reviewAction = { ...direct, etapa: 'revisao', acao: 'review', skill: 'controle-revisao' }
  assert.notEqual(executor, autor)
  assert.match(transition({ ...reviewAction, executor: autor }, 1), /Revisão exige executor distinto da coordenação/)
  // A delegated implementer can differ from the task owner. In that case the
  // implementation history, rather than the owner check, rejects the reservation.
  assert.equal(transition(reviewAction, 1).trim(), task.responsavel === executor
    ? 'Revisão sem independência' : 'Confira skill, executor, unidade e modelo')
  const destino = { plataforma: 'gemini', autor: 'second-session' }
  const message = { tipo: 'colaboracao', chave: 'request', sha, assunto: 'Review sample' }
  const request = { ...message, evento: 'auditar', tecnico: true, plataforma, destino, prova: 'fixture/request' }
  for (const self of [autor, executor]) {
    assert.match(transition({ ...request, destino: { ...destino, autor: self } }, 1), /Confira o destino da mensagem/)
  }
  transition(request)
  const independent = { ...reviewAction, modo: 'subagentes', plataforma: destino.plataforma, executor: destino.autor, pedido: message.chave }
  transition({ ...independent, pedido: undefined, plataforma, executor: 'third-session' }, 1)
  transition({ ...independent, pedido: 'other-request' }, 1)
  transition({ ...independent, executor: 'third-session' }, 1)
  assert.equal(check().seguinte, 'revisao')
  transition(independent)
  assert.equal(file().eventos.at(-1).executor, destino.autor)
  const verdict = { veredito: 'aprovado', prova: 'fixture/verdict' }
  const response = { ...message, ...destino, ...verdict, evento: 'responder' }
  transition({ ...response, autor }, 1)
  transition({ ...response, autor: 'third-session' }, 1)
  transition({ ...independent, ...verdict, autor: destino.autor, tipo: 'relato', situacao: 'entrega', base: sha, sha }, 1)
  transition(response)
  transition({ ...independent, ...verdict, autor: destino.autor, tipo: 'relato', situacao: 'entrega', base: sha, sha }, 2)
  transition({ ...independent, tipo: 'retorno', sha, provaEntrega: verdict.prova, prova: 'checked/review' })
  assert.equal(check().seguinte, 'ci')
  complete('ci', 'controle-ci', sha)
  assert.equal(check().seguinte, 'fecho')

  for (const evento of ['enfileirar', 'reconferir', 'integrar']) {
    for (const base of [sha, analise.base]) {
      const impacto = 'fixture/analysis/' + evento + '/' + base
      transition({ tipo: 'colaboracao', plataforma, evento: 'recursos', arquivos: ['catalog.ts'],
        modulos: [], analise: { ...analise, base }, prova: impacto })
      const op = { tipo: 'colaboracao', plataforma, evento, base, sha, impacto, prova: 'fixture/diff/' + evento }
      if (base === sha) assert.match(transition(op, 1), /Reconfira análise, base e candidato/)
      else transition(op)
    }
    assert.equal(check().colaboracao.integracao.evento, evento)
  }
}

test('pacote real em dois projetos isolados, cinco plataformas e revisão independente', async t => {
  const root = mkdtempSync(join(realpathSync.native(tmpdir()), 'portable-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const projects = policies.map((policy, index) => {
    const cwd = join(root, 'project-' + index)
    execFileSync('git', ['init', '-q', cwd], { cwd: root, env })
    mkdirSync(join(cwd, '.reversa'))
    writeFileSync(join(cwd, '.reversa/reversa-config.json'), JSON.stringify(policy))
    const run = (...args) => node(cwd, [installer, ...args, '--target', cwd])
    run('install', '--apply')
    assert.match(run('status'), /^0 arquivo/m)
    assert.equal(read(join(cwd, '.reversa/version')).trim(), read(resolve(import.meta.dirname, '../VERSION')).trim())
    return { cwd, run, analysis: investigate(cwd) }
  })
  for (const [index, { cwd, run, analysis }] of projects.entries()) {
    for (const platform of platforms) {
      await t.test('project-' + index + ' / ' + platform, () => {
        exercise(join(root, index + '-' + platform), cwd, platform, platform === platforms[index], analysis)
      })
    }
    assert.match(run('update', '--apply'), /^0 arquivo/m)
    assert.match(run('status'), /^0 arquivo/m)
  }
  for (const [index, { cwd }] of projects.entries()) {
    assert.equal(read(join(cwd, '.reversa/reversa-config.json')), JSON.stringify(policies[index]))
    assert.equal(existsSync(join(cwd, '.reversa/central/first.json')), false)
  }
})
