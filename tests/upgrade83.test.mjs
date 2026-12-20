import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { appendFileSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import test from 'node:test'
import { createHash } from 'node:crypto'

const root = resolve(import.meta.dirname, '..')
const version = readFileSync(join(root, 'VERSION'), 'utf8').trim()
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^GIT_/i.test(key)))
const impact = '.reversa/central/impacto.mjs'
const guides = ['AGENTS.md', 'CLAUDE.md', 'GEMINI.md']
const local = {
  'primeiro-acesso.html': '<p>Local</p>\n',
  'bin/diagnostico.mjs': '// Local\n',
  '.reversa/reversa-config.json': '{"version":1,"allowLegacyEdits":true,"allowedPaths":["docs/**"]}\r\n',
  '.reversa/state.json': '{"project":"fixture-83"}\n',
  '.reversa/central/sample.json': '{"historico":["fixture-83"]}\n',
  '_reversa_forward/sample/progress.jsonl': '{"step":"fixture-83"}\n',
}

function setup(t) {
  const dir = mkdtempSync(join(realpathSync.native(tmpdir()), 'pro83-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const cwd = join(dir, 'project')
  const git = (...args) => execFileSync('git', args, { cwd: root, env, encoding: 'utf8' }).trim()
  git('init', '-q', cwd)
  const run = (dist, ...args) => execFileSync(process.execPath,
    [join(dist, 'bin/reversa-az.mjs'), ...args, '--target', cwd], { cwd, env, encoding: 'utf8' })
  const read = path => readFileSync(join(cwd, path), 'utf8')
  function checkRelease() {
    const [major, minor] = version.split('.').map(Number)
    assert.ok(major > 8 || (major === 8 && minor >= 3), version)
    assert.equal(read('.reversa/version').trim(), version)
    const lock = JSON.parse(read('.reversa/reversa-pro.lock.json'))
    assert.equal(lock.version, version)
    for (const path of [impact, '.reversa/central/monitor.mjs', '.reversa/central/parecer-ia.mjs']) {
      assert.ok(lock.files[path], path)
      assert.equal(read(path), readFileSync(join(root, 'payload', path), 'utf8'))
    }
    assert.match(run(root, 'update', '--apply'), /^0 arquivo/m)
    assert.match(run(root, 'status'), /^0 arquivo/m)
  }
  return { cwd, dir, run, read, checkRelease }
}

test('instalação limpa entrega a ferramenta de impacto sem dados de projeto', t => {
  const { cwd, run, checkRelease } = setup(t)
  run(root, 'install', '--apply')
  checkRelease()
  for (const path of Object.keys(local)) assert.equal(existsSync(join(cwd, path)), false, path)
})

// Construct a minimal old layout offline. No prior repository or tags required.
function upgrade(t, from) {
  const { cwd, dir, run, read, checkRelease } = setup(t)
  const previous = join(dir, 'previous')
  mkdirSync(join(previous, 'bin'), { recursive: true })
  copyFileSync(join(root, 'bin/reversa-az.mjs'), join(previous, 'bin/reversa-az.mjs'))
  const files = {}
  for (const path of [...guides, '.reversa/version', ...(from === '8.2.0' ? [] : [impact])]) {
    const text = (path === '.reversa/version' ? from : 'fixture ' + from) + '\n'
    const target = join(previous, 'payload', path)
    mkdirSync(join(target, '..'), { recursive: true })
    writeFileSync(target, text)
    files[path] = createHash('sha256').update(text).digest('hex')
  }
  writeFileSync(join(previous, 'VERSION'), from + '\n')
  writeFileSync(join(previous, 'manifest.json'), JSON.stringify({ version: from, files }))
  for (const guide of guides) writeFileSync(join(cwd, guide), 'Before ' + guide + '\r\n')
  run(previous, 'install', '--apply')
  for (const guide of guides) appendFileSync(join(cwd, guide), 'After ' + guide + '\r\n')
  mkdirSync(join(cwd, 'bin'))
  mkdirSync(join(cwd, '.reversa/central'), { recursive: true })
  mkdirSync(join(cwd, '_reversa_forward/sample'), { recursive: true })
  for (const [path, value] of Object.entries(local)) writeFileSync(join(cwd, path), value)

  const plan = run(root, 'update')
  assert.equal(read('.reversa/version').trim(), from)
  assert.equal(JSON.parse(read('.reversa/reversa-pro.lock.json')).version, from)
  assert.ok(plan.includes('~ .reversa/version'), plan)
  if (from === '8.2.0') {
    assert.equal(existsSync(join(cwd, impact)), false)
    assert.ok(plan.includes('+ ' + impact), plan)
  }
  run(root, 'update', '--apply')
  checkRelease()
  for (const guide of guides) {
    assert.ok(read(guide).startsWith('Before ' + guide + '\r\n<!-- BEGIN REVERSA PRO -->'))
    assert.ok(read(guide).endsWith('<!-- END REVERSA PRO -->\r\nAfter ' + guide + '\r\n'))
  }
  for (const [path, value] of Object.entries(local)) assert.equal(read(path), value, path)
}

for (const version of ['8.2.0', '8.3.0', '8.4.0', '8.5.1', '8.6.0', '8.7.0', '8.7.1']) {
  test('atualiza instalação simulada ' + version + ' preservando regras e histórico', t => upgrade(t, version))
}
