import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'

const fields = 'git node gh login projeto pacote instalacao politica remoto privado commit central'.split(' ')
const expected = { schema: 'reversa-az/1', versao: '8.11.0',
  git: 'ok', node: 'ok', gh: 'ok', login: 'pendente', projeto: 'ok', pacote: 'ok',
  instalacao: 'ausente', politica: 'ausente', remoto: 'ok', privado: 'pendente', commit: 'pendente', central: 'pendente' }
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^GIT_|^GH_|^GITHUB_/i.test(key)))
const repo = 'sample/private-demo'
const branch = 'refs/heads/codex/reversa-central'
const ref = name => ({ ref: name, object: { type: 'commit', sha: 'a'.repeat(40) } })
const metadata = { full_name: repo, private: true, default_branch: 'main', permissions: { push: true } }
const answers = {
  user: 123, ['repos/' + repo]: metadata,
  ['repos/' + repo + '/git/ref/heads/main']: ref('refs/heads/main'),
  ['repos/' + repo + '/git/matching-refs/heads/codex']: [],
}

function fixture(t) {
  const root = mkdtempSync(join(realpathSync.native(tmpdir()), 'diagnostic-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const target = join(root, 'private folder')
  const dist = join(root, 'package')
  const git = (...args) => execFileSync('git', args, { cwd: root, env })
  git('init', '-q', target)
  git('-C', target, 'remote', 'add', 'origin', 'https://github.com/' + repo + '.git/')
  for (const dir of ['tools', 'bin', 'payload/.reversa']) mkdirSync(join(dist, dir), { recursive: true })
  for (const path of ['bin/reversa-az.mjs', 'tools/manifest.mjs', 'bin/diagnostico.mjs']) {
    copyFileSync(resolve(import.meta.dirname, '..', path), join(dist, path))
  }
  writeFileSync(join(dist, 'tools/files.txt'), '.reversa/version\nAGENTS.md\n')
  writeFileSync(join(dist, 'payload/AGENTS.md'), 'Fixture\n')
  function release(version) {
    for (const path of ['VERSION', 'payload/.reversa/version']) writeFileSync(join(dist, path), version + '\n')
    execFileSync(process.execPath, ['tools/manifest.mjs'], { cwd: dist, env })
  }
  release('8.11.0')
  const install = () => execFileSync(process.execPath, ['bin/reversa-az.mjs', 'install', '--target', target, '--apply'], { cwd: dist, env })
  const mock = join(root, 'mock.mjs')
  const log = join(root, 'calls.jsonl')
  writeFileSync(mock, [
    "import cp from 'node:child_process'",
    "import { syncBuiltinESMExports } from 'node:module'",
    "import { appendFileSync } from 'node:fs'",
    "const db = JSON.parse(process.env.ANSWERS)",
    "const original = cp.execFileSync",
    "if (db.old) Object.defineProperty(process.versions, 'node', { value: '22.13.0' })",
    "cp.execFileSync = (cmd, args, options) => {",
    "  appendFileSync(process.env.LOG, JSON.stringify([cmd, ...args]) + '\\n')",
    "  if (db.missing?.includes(cmd)) throw Object.assign(Error('private'), { code: 'ENOENT' })",
    "  if (cmd !== 'gh') return original(cmd, args, options)",
    "  if (args[0] === '--version') return 'gh version 2.0.0\\n'",
    "  const key = args.find(s => s === 'user' || s.startsWith('repos/'))",
    "  const value = db[key]",
    "  if (value === undefined || value?.error) throw Object.assign(Error('private'), { stderr: value?.error })",
    "  return JSON.stringify(value)",
    "}",
    "syncBuiltinESMExports()",
  ].join('\n'))
  function run({ dest = target, github = false, db = {}, args = [] } = {}) {
    writeFileSync(log, '')
    const result = spawnSync(process.execPath, ['--import', pathToFileURL(mock).href, join(dist, 'bin/diagnostico.mjs'),
      '--target', dest, ...(github ? ['--github'] : []), ...args], {
      cwd: target, encoding: 'utf8', env: { ...env, LOG: log, ANSWERS: JSON.stringify({ ...answers, ...db }) },
    })
    assert.equal(result.stderr, '')
    assert.equal(result.status, 0)
    const report = JSON.parse(result.stdout)
    assert.deepEqual(Object.keys(report).sort(), Object.keys(expected).sort())
    assert.equal(report.schema, expected.schema)
    assert.equal(report.versao, expected.versao)
    for (const key of fields) assert.ok(['ok', 'ausente', 'pendente', 'conflito'].includes(report[key]), key)
    const calls = readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map(line => JSON.parse(line))
    for (const [cmd, ...params] of calls) {
      if (cmd === 'gh' && params[0] !== '--version') {
        assert.ok(github && report.remoto === 'ok')
        assert.deepEqual(params.slice(0, 5), ['api', '--hostname', 'github.com', '--method', 'GET'])
        assert.ok(Object.hasOwn(answers, params[5]))
      } else if (cmd === 'git') {
        assert.ok(params[0] === '--version' || ['rev-parse', 'remote'].includes(params[2]))
        if (params[2] === 'remote') assert.ok(params.length === 3 || params[3] === 'get-url')
      } else if (cmd === process.execPath) {
        assert.ok(params.includes('--check') || params.includes('status'))
        assert.ok(!params.includes('--apply'))
      } else assert.deepEqual([cmd, ...params], ['gh', '--version'])
    }
    return report
  }
  return { run, target, dist, release, install, remote: (...args) => git('-C', target, 'remote', ...args) }
}

test('offline produz só o contrato, mesmo sem ferramentas, e não escreve no alvo', t => {
  const { run, target } = fixture(t)
  assert.deepEqual(run(), expected)
  const clean = run({ db: { missing: ['gh', 'git'], old: true } })
  assert.equal(clean.git, 'ausente')
  assert.equal(clean.gh, 'ausente')
  assert.equal(clean.node, 'conflito')
  assert.equal(clean.projeto, 'pendente')
  assert.deepEqual(run({ github: true, db: { missing: ['gh'] } }), { ...expected, gh: 'ausente' })
  assert.deepEqual(readdirSync(target), ['.git'])
})

test('instalação existente, atualização, conflito local e pacote inválido', t => {
  const { run, target, dist, release, install } = fixture(t)
  release('8.3.0')
  assert.equal(run().pacote, 'pendente')
  install()
  release('8.11.0')
  assert.equal(run().instalacao, 'pendente')
  writeFileSync(join(target, 'AGENTS.md'), 'private changes')
  assert.equal(run().instalacao, 'conflito')
  assert.equal(readFileSync(join(target, 'AGENTS.md'), 'utf8'), 'private changes')
  writeFileSync(join(dist, 'payload/AGENTS.md'), 'private error')
  assert.equal(run().pacote, 'conflito')
})

test('política válida restritiva permanece intacta, inválida ou ligada exige investigação', t => {
  const { run, target, dist, install } = fixture(t)
  install()
  const path = join(target, '.reversa/reversa-config.json')
  for (const policy of [{ version: 1, allowLegacyEdits: false }, { version: 1, allowLegacyEdits: true, allowedPaths: ['docs/**'] }]) {
    writeFileSync(path, JSON.stringify(policy))
    assert.deepEqual(run(), { ...expected, instalacao: 'ok', politica: 'ok' })
    assert.equal(readFileSync(path, 'utf8'), JSON.stringify(policy))
  }
  writeFileSync(path, '{"version":1,"allowLegacyEdits":"false"}')
  assert.equal(run().politica, 'conflito')
  rmSync(path)
  symlinkSync(dist, path, 'junction')
  assert.equal(run().politica, 'conflito')
  writeFileSync(join(target, '.reversa/reversa-pro.lock.json'), 'not a lock')
  assert.equal(run().instalacao, 'conflito')
})

test('não consulta GitHub para raiz inválida, URL com credencial, origin múltiplo ou push divergente', t => {
  const { target, run, remote, dist } = fixture(t)
  const github = true
  for (const dest of [dist, join(target, '.git')]) assert.notEqual(run({ github, dest }).projeto, 'ok')
  assert.equal(run({ github, dest: join(target, 'missing') }).projeto, 'ausente')
  remote('set-url', '--push', 'origin', 'git@github.com:sample/other.git')
  assert.equal(run({ github }).remoto, 'conflito')
  remote('remove', 'origin')
  assert.equal(run({ github }).remoto, 'ausente')
  remote('add', 'origin', 'https://' + ['fake-user', 'fake-pass'].join(':') + '@github.com/' + repo)
  assert.equal(run({ github }).remoto, 'conflito')
  remote('set-url', 'origin', 'git@github.com:' + repo + '.git')
  remote('set-url', '--add', 'origin', 'https://github.com/' + repo)
  assert.equal(run({ github }).remoto, 'conflito')
})

test('subpasta, link, distribuição e origem do framework nunca autorizam consulta', t => {
  const { target, run, remote, dist } = fixture(t)
  const subdir = join(target, 'subdir')
  mkdirSync(subdir)
  const alias = join(dist, '..', 'linked')
  symlinkSync(target, alias, 'junction')
  for (const dest of [subdir, alias, dist]) {
    assert.equal(run({ github: true, dest }).projeto, 'conflito')
  }
  for (const suffix of ['AZ', 'Pro']) {
    remote('set-url', 'origin', 'git@github.com:GeovaneAzevedo/Reversa-' + suffix + '.git')
    assert.equal(run({ github: true }).remoto, 'conflito')
  }
})

test('consulta autorizada exige login, identidade, privacidade, commit e escrita para confirmar ausência', t => {
  const { run } = fixture(t)
  const get = db => run({ github: true, db })
  assert.deepEqual(get({}), { ...expected, login: 'ok', privado: 'ok', commit: 'ok', central: 'ausente' })
  assert.equal(get({ user: { error: 'gh auth login' } }).login, 'ausente')
  assert.equal(get({ user: { error: 'temporary' } }).login, 'pendente')
  for (const change of [{ private: false }, { full_name: 'other/repo' }, { permissions: { push: false } }, { permissions: {} }]) {
    const result = get({ ['repos/' + repo]: { ...metadata, ...change } })
    assert.ok(['conflito', 'pendente'].includes(result.central))
  }
  for (const path of Object.keys(answers)) {
    const result = get({ [path]: { error: 'HTTP 404 private' } })
    assert.equal(result.central, 'pendente')
  }
  const empty = get({ ['repos/' + repo + '/git/ref/heads/main']: { error: 'Git Repository is empty. (HTTP 409)' } })
  assert.equal(empty.commit, 'ausente')
  assert.equal(empty.central, 'pendente')
})

test('Central existente, prefixo ocupado, resposta incompleta e falha transitória', t => {
  const { run } = fixture(t)
  const state = refs => run({ github: true, db: { ['repos/' + repo + '/git/matching-refs/heads/codex']: refs } }).central
  assert.equal(state([ref(branch)]), 'ok')
  assert.equal(state([ref(branch + '-backup')]), 'ausente')
  for (const name of ['refs/heads/codex', branch + '/child']) assert.equal(state([ref(name)]), 'conflito')
  for (const refs of [{ error: 'temporary' }, [{ ref: branch, object: { type: 'commit', sha: ['a'.repeat(40)] } }], [ref('refs/heads/main')], [{ ref: branch }], {}, null]) {
    assert.ok(['conflito', 'pendente'].includes(state(refs)))
  }
})

test('uma origem com outro nome exige conferência antes de sugerir criação', t => {
  const { run, remote } = fixture(t)
  remote('rename', 'origin', 'upstream')
  assert.equal(run().remoto, 'conflito')
  assert.equal(run({ github: true }).remoto, 'conflito')
})
