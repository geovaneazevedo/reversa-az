import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const cli = fileURLToPath(new URL('../bin/init-central.mjs', import.meta.url))
const repo = 'example/private-repo'
const ref = 'refs/heads/codex/reversa-central'

function fixture(t, remote = repo) {
  const cwd = mkdtempSync(join(tmpdir(), 'central '))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8' })
  git('init', '-q')
  git('remote', 'add', 'origin', 'git@github.com:' + remote + '.git')
  const log = join(cwd, 'calls.jsonl')
  // Intercept the entire GitHub boundary. Reject any command other than local Git reads.
  writeFileSync(join(cwd, 'mock.mjs'), [
    "import cp from 'node:child_process'",
    "import { syncBuiltinESMExports } from 'node:module'",
    "import { appendFileSync } from 'node:fs'",
    "const original = cp.execFileSync",
    "const scenario = process.env.MOCK_SCENARIO",
    "cp.execFileSync = (cmd, args, options) => {",
    "  if (cmd === 'git' && (args.includes('rev-parse') || args.includes('get-url'))) return original(cmd, args, options)",
    "  if (cmd !== 'gh' || args[0] !== 'api' || !args.includes('github.com')) throw Error('unexpected command')",
    "  const endpoint = args.find(arg => arg.startsWith('repos/'))",
    "  const body = options.input && JSON.parse(options.input)",
    "  appendFileSync('calls.jsonl', JSON.stringify({ endpoint, body }) + '\\n')",
    "  if (scenario === 'offline') throw Error('confidential error')",
    "  if (endpoint === 'repos/example/private-repo') return JSON.stringify({full_name: scenario === 'renamed' ? 'other/project' : 'example/private-repo', private: scenario !== 'public', default_branch: 'main'})",
    "  if (endpoint.endsWith('/git/ref/heads/main')) return JSON.stringify(scenario === 'empty' ? {} : {ref:'refs/heads/main',object:{type:'commit',sha:'c'.repeat(40)}})",
    "  if (endpoint.includes('/git/matching-refs/')) {",
    "    const ref = 'refs/heads/codex/reversa-central'",
    "    return JSON.stringify(({ exists: [{ref}], backup: [{ref:ref+'-backup'}], child: [{ref:ref+'/old'}], invalid: [{}], unrelated: [{ref:'refs/heads/main'}], malformed: {} })[scenario] ?? [])",
    "  }",
    "  if (endpoint.endsWith('/git/trees')) return JSON.stringify({sha:'a'.repeat(40)})",
    "  if (endpoint.endsWith('/git/commits')) return JSON.stringify({sha:'b'.repeat(40)})",
    "  if (endpoint.endsWith('/git/refs') && scenario !== 'race') return JSON.stringify({ref:body.ref,object:{sha:body.sha}})",
    "  throw Error('unexpected endpoint')",
    "}",
    "syncBuiltinESMExports()",
  ].join('\n'))
  function run({ dest = cwd, script = cli, args = ['--apply', '--repo', repo], scenario = 'ok', error } = {}) {
    rmSync(log, { force: true })
    const result = spawnSync(process.execPath, ['--import', './mock.mjs', script, '--target', dest, ...args], {
      cwd, encoding: 'utf8', env: { ...process.env, MOCK_SCENARIO: scenario },
    })
    assert.equal(result.status, error ? 1 : 0, result.stderr)
    if (error) assert.match(result.stderr, error)
    assert.doesNotMatch(result.stderr, /confidential/)
    return existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n').map(line => JSON.parse(line)) : []
  }
  return { cwd, git, run }
}

test('simulação local sem acesso ao GitHub e consentimento explícito para publicar', t => {
  const { run } = fixture(t)
  assert.deepEqual(run({ args: [] }), [])
  assert.deepEqual(run({ args: ['--apply'], error: /--repo/ }), [])
  assert.deepEqual(run({ args: ['--apply', '--repo', 'example/other'], error: /origin/ }), [])
})

test('recusa o próprio framework e URL de push distinta', t => {
  for (const suffix of ['AZ', 'Pro']) {
    const framework = 'GeovaneAzevedo/Reversa-' + suffix
    const protectedRepo = fixture(t, framework)
    assert.deepEqual(protectedRepo.run({ args: ['--apply', '--repo', framework], error: /framework/ }), [])
  }
  const { git, run } = fixture(t)
  git('remote', 'set-url', '--push', 'origin', 'https://github.com/example/private-repo.git')
  assert.deepEqual(run({ error: /push/ }), [])
})

test('sem prova de privacidade, branch padrão ou referência livre não há POST', t => {
  const { run } = fixture(t)
  for (const scenario of ['public', 'renamed', 'offline', 'empty', 'exists']) {
    const calls = run({ scenario, error: /GitHub|privado|existe|commit/i })
    assert.ok(calls.length > 0)
    assert.ok(calls.every(call => !call.body))
  }
})

test('publica só README estático em commit raiz e cria uma única referência', t => {
  const { run } = fixture(t)
  const writes = run().filter(call => call.body)
  assert.equal(writes.length, 3)
  const [tree, commit, branch] = writes
  assert.equal(tree.endpoint, 'repos/' + repo + '/git/trees')
  assert.deepEqual(Object.keys(tree.body), ['tree'])
  assert.equal(tree.body.tree.length, 1)
  const [file] = tree.body.tree
  assert.equal(file.path, '.reversa/central/README.md')
  assert.match(file.content, /^# Central Reversa AZ\n/)
  assert.equal(commit.endpoint, 'repos/' + repo + '/git/commits')
  assert.equal(commit.body.tree, 'a'.repeat(40))
  assert.deepEqual(commit.body.parents, [])
  assert.deepEqual(branch, { endpoint: 'repos/' + repo + '/git/refs', body: { ref, sha: 'b'.repeat(40) } })
  const race = run({ scenario: 'race', error: /GitHub/ })
  assert.equal(race.filter(call => call.endpoint.endsWith('/git/refs')).length, 1)
})

test('Central reconhece raiz Git com caixa diferente no Windows', { skip: process.platform !== 'win32' }, t => {
  const { cwd, run } = fixture(t)
  assert.deepEqual(run({ dest: cwd.toUpperCase(), args: [] }), [])
})

test('Central recusa junção e destino próprio', t => {
  const { cwd, run } = fixture(t)
  const link = join(cwd, 'alias')
  symlinkSync(cwd, link, 'junction')
  assert.deepEqual(run({ dest: link, args: [], error: /link/i }), [])
  mkdirSync(join(cwd, 'bin'))
  const script = join(cwd, 'bin/init-central.mjs')
  writeFileSync(script, readFileSync(cli))
  const dest = process.platform === 'win32' ? cwd.toUpperCase() : cwd
  assert.deepEqual(run({ dest, script, args: [], error: /separado/ }), [])
})

test('Central permite backup com prefixo e bloqueia subreferência ou resposta inválida', t => {
  const { run } = fixture(t)
  for (const scenario of ['child', 'invalid', 'unrelated', 'malformed']) {
    const calls = run({ scenario, error: /GitHub|ocupada/i })
    assert.ok(calls.every(call => !call.body))
  }
  const calls = run({ scenario: 'backup' })
  assert.equal(calls.at(-1).body.ref, ref)
})

for (const suffix of ['/', '.git/']) {
  test('Central aceita origin HTTPS com sufixo ' + suffix, t => {
    const { git, run } = fixture(t)
    git('remote', 'set-url', 'origin', 'https://github.com/' + repo + suffix)
    assert.equal(run().at(-1).body.ref, ref)
  })
}

test('Central recusa HTTPS com barras extras, caminhos ou várias origens', t => {
  const { git, run } = fixture(t)
  const url = 'https://github.com/' + repo
  for (const suffix of ['//', '.git//', '/extra/']) {
    git('remote', 'set-url', 'origin', url + suffix)
    assert.deepEqual(run({ error: /origin/ }), [])
  }
  git('remote', 'set-url', 'origin', url + '/')
  git('remote', 'set-url', '--add', 'origin', url + '.git/')
  assert.deepEqual(run({ error: /origin/ }), [])
})
