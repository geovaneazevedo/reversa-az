import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

const lock = '.reversa/reversa-pro.lock.json'
const skill = '.agents/skills/reversa-example/SKILL.md'
const central = '.reversa/central/guide.md'
const versionFile = '.reversa/version'
const rules = ['AGENTS.md', 'CLAUDE.md', 'GEMINI.md']
const defaults = { [skill]: 'skill\n', [central]: 'guide\n', ...Object.fromEntries(rules.map(name => [name, 'pro\n'])) }
const hash = value => createHash('sha256').update(value).digest('hex')
const read = path => readFileSync(path, 'utf8')

function put(path, value) {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, value)
}

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'reversa az '))
  t.after(() => rmSync(dir, { force: true, recursive: true }))
  const pkg = path => join(dir, 'dist', path)
  const target = (path = '') => join(dir, 'target', path)
  execFileSync('git', ['init', '-q', target()])
  const cli = pkg('bin/reversa-az.mjs')
  put(cli, read(new URL('../bin/reversa-az.mjs', import.meta.url)))
  function release(version = '8.2.0', files = defaults) {
    const manifest = { version, files: {} }
    for (const [path, value] of Object.entries({ ...files, [versionFile]: version + '\n' })) {
      put(pkg('payload/' + path), value.replaceAll('\n', '\r\n'))
      manifest.files[path] = hash(value)
    }
    put(pkg('VERSION'), version + '\r\n')
    put(pkg('manifest.json'), JSON.stringify(manifest))
    return manifest
  }
  function run(mode, apply = false, { dest = target(), error, preload } = {}) {
    const args = [...(preload ? ['--import', './fault.mjs'] : []), cli, mode, '--target', dest]
    if (apply) args.push('--apply')
    const result = spawnSync(process.execPath, args, { cwd: dir, encoding: 'utf8' })
    assert.equal(result.status, error ? 1 : 0, result.stderr)
    if (error) assert.match(result.stderr, error)
    return result.stdout
  }
  function snapshot() {
    return Object.fromEntries(readdirSync(target(), { recursive: true, withFileTypes: true })
      .filter(item => item.isFile())
      .map(item => join(item.parentPath ?? item.path, item.name))
      .map(path => [path, hash(readFileSync(path))]))
  }
  const manifest = release()
  return { dir, pkg, target, run, release, snapshot, manifest }
}

test('simulação, status, instalação, CRLF, isolamento e repetição', t => {
  const { dir, target, run, snapshot } = fixture(t)
  const before = snapshot()
  assert.match(run('install'), /simula/i)
  assert.match(run('status'), /8\.2\.0/)
  assert.deepEqual(snapshot(), before)
  assert.match(run('install', true), /reversa-config\.json/)
  assert.equal(existsSync(target('.reversa/reversa-config.json')), false)
  assert.equal(read(target(skill)), defaults[skill])
  assert.equal(JSON.parse(read(target(lock))).files[skill], hash(defaults[skill]))
  put(target(skill), 'skill\r\n')
  const installed = snapshot()
  run('status')
  run('update', true)
  assert.deepEqual(snapshot(), installed)
  run('install', true, { error: /update/i })
  const other = join(dir, 'other')
  execFileSync('git', ['init', '-q', other])
  run('install', true, { dest: other })
  assert.deepEqual(snapshot(), installed)
})

test('projeto existente preserva regras, configuração e estado ao atualizar e retirar blocos', t => {
  const { target, run, release, snapshot } = fixture(t)
  const privateFiles = ['.reversa/reversa-config.json', '.reversa/state.json', '.reversa/queue.json', '.env', '.agents/skills/local/SKILL.md']
  for (const path of privateFiles) put(target(path), 'local')
  for (const path of rules) put(target(path), 'local\r\n')
  execFileSync('git', ['add', 'AGENTS.md'], { cwd: target() })
  run('install', true)
  for (const path of rules) {
    assert.match(read(target(path)), /^local\r\n[\s\S]*BEGIN REVERSA PRO[\s\S]*pro[\s\S]*END REVERSA PRO/)
    put(target(path), read(target(path)) + 'after\r\n')
  }
  release('8.10.0', { [skill]: 'next\n', 'AGENTS.md': 'new\n', '.reversa/central/tool.mjs': 'tool' })
  const before = snapshot()
  run('update')
  assert.deepEqual(snapshot(), before)
  run('update', true)
  assert.equal(read(target(skill)), 'next\n')
  assert.equal(existsSync(target(central)), false)
  assert.match(read(target('AGENTS.md')), /^local\r\n[\s\S]*new[\s\S]*after\r\n$/)
  assert.equal(read(target('CLAUDE.md')), 'local\r\nafter\r\n')
  for (const path of privateFiles) assert.equal(read(target(path)), 'local')
})

test('recusa colisão sem lock, downgrade e alterações locais sem aplicar parte do plano', t => {
  const { run, release, target, snapshot } = fixture(t)
  run('update', true, { error: /install/i })
  put(target(skill), 'mine')
  const before = snapshot()
  run('install', true, { error: /SKILL.md/ })
  assert.deepEqual(snapshot(), before)
  rmSync(target(skill))
  run('install', true)
  release('8.1.99')
  run('update', true, { error: /downgrade/i })
  release('8.2.1', { 'AGENTS.md': 'changed' })
  for (const path of [skill, central, 'AGENTS.md', lock]) {
    const value = read(target(path))
    put(target(path), value.replace('pro\n', 'mine\n') + (path === 'AGENTS.md' ? '' : 'changed'))
    const original = snapshot()
    run('update', true, { error: /.+/ })
    assert.deepEqual(snapshot(), original)
    put(target(path), value)
  }
})

test('integridade e limites do manifesto e do lock', t => {
  const { run, target, pkg, release, manifest, snapshot } = fixture(t)
  const original = snapshot()
  put(pkg('payload/' + skill), 'changed')
  run('install', true, { error: /SKILL.md/ })
  release()
  for (const path of ['../secret', '/abs', 'C:/abs', '.reversa/central/../../file.md', '.reversa/central/CON.md',
    '.reversa/central/test.md:stream', '.reversa/state.json', '.reversa/reversa-config.json', '.reversa/central/Guide.md',
    '.agents/skills/reversa/.env', '.agents/skills/reversa/.git/config', '.agents/skills/other/SKILL.md', '.agents\\skills\\reversa\\test']) {
    put(pkg('manifest.json'), JSON.stringify({ ...manifest, files: { ...manifest.files, [path]: hash('') } }))
    run('install', true, { error: /caminho|colis/i })
    assert.deepEqual(snapshot(), original)
  }
  put(pkg('manifest.json'), JSON.stringify({ ...manifest, files: {} }))
  run('install', true, { error: /version/i })
  release()
  run('install', true)
  put(target(lock), JSON.stringify({ ...manifest, files: { ...manifest.files, '.env': hash('') } }))
  put(target('.env'), '')
  run('update', true, { error: /caminho/i })
  assert.ok(existsSync(target('.env')))
})

test('recusa links no pacote e no alvo, inclusive junções e hard links', t => {
  const { run, target, pkg, dir } = fixture(t)
  put(join(dir, 'outside', 'a'), 'skill\n')
  symlinkSync(join(dir, 'outside'), target('.agents'), 'junction')
  run('install', true, { error: /link/i })
  assert.deepEqual(readdirSync(join(dir, 'outside')), ['a'])
  rmSync(target('.agents'))
  const source = pkg('payload/' + skill)
  rmSync(source)
  linkSync(join(dir, 'outside', 'a'), source)
  run('install', true, { error: /link/i })
})

test('falha de E/S ao gravar o lock reverte inclusão, remoção e edição', t => {
  const { run, dir, release, snapshot } = fixture(t)
  run('install', true)
  const original = snapshot()
  release('8.2.1', { [skill]: 'next\n', '.reversa/central/tool.mjs': 'new' })
  put(join(dir, 'fault.mjs'), [
    "import fs from 'node:fs'",
    "import { syncBuiltinESMExports } from 'node:module'",
    "const rename = fs.renameSync",
    "fs.renameSync = (from, to) => {",
    "  if (to.endsWith('reversa-pro.lock.json')) throw Error('fault injected')",
    "  return rename(from, to)",
    "}",
    "syncBuiltinESMExports()",
  ].join('\n'))
  run('update', true, { error: /fault injected/, preload: true })
  assert.deepEqual(snapshot(), original)
})

test('distribui os cinco modelos neutros de Forward exclusivamente', t => {
  const { run, target, release } = fixture(t)
  const paths = ['actions', 'principles', 'quality', 'requirements', 'roadmap'].map(name => '.reversa/templates/' + name + '-template.md')
  release('8.2.0', Object.fromEntries(paths.map(path => [path, 'template'])))
  run('install', true)
  for (const path of paths) assert.equal(read(target(path)), 'template')
  release('8.2.1', { '.reversa/templates/other-template.md': 'unexpected' })
  run('update', true, { error: /caminho/i })
})

test('recusa colisão entre arquivo e diretório já no plano', t => {
  const { run, pkg, manifest } = fixture(t)
  const stub = '.agents/skills/reversa/rules.md'
  Object.assign(manifest.files, { [stub]: hash(''), [stub + '/file.md']: hash('') })
  put(pkg('manifest.json'), JSON.stringify(manifest))
  run('install', false, { error: /colis/i })
})

test('recusa pacote sem manifesto, raiz errada, marcadores órfãos ou duplicados', t => {
  const { pkg, run, target, release, snapshot } = fixture(t)
  rmSync(pkg('manifest.json'))
  run('install', true, { error: /manifest\.json/ })
  release()
  put(target('sub/file.txt'), 'local')
  run('install', true, { dest: target('sub'), error: /raiz/ })
  put(target('AGENTS.md'), '<!-- BEGIN REVERSA PRO -->')
  run('install', true, { error: /AGENTS\.md/ })
  put(target('AGENTS.md'), 'local')
  run('install', true)
  put(target('AGENTS.md'), read(target('AGENTS.md')).repeat(2))
  const original = snapshot()
  run('update', true, { error: /AGENTS\.md/ })
  assert.deepEqual(snapshot(), original)
})

test('um lock malformado bloqueia a atualização sem revelar seu conteúdo', t => {
  const { run, target } = fixture(t)
  run('install', true)
  put(target(lock), 'private-value')
  run('update', true, { error: /^JSON inválido em \.reversa\/reversa-pro\.lock\.json\s*$/ })
})

test('instalador reconhece raiz Git com caixa diferente no Windows', { skip: process.platform !== 'win32' }, t => {
  const { run, target } = fixture(t)
  run('install', true, { dest: target().toUpperCase() })
  assert.ok(existsSync(target(lock)))
})

test('instalador recusa junção e destino próprio', t => {
  const { dir, run, target, pkg } = fixture(t)
  const link = join(dir, 'alias')
  symlinkSync(target(), link, 'junction')
  run('install', false, { dest: link, error: /link/i })
  execFileSync('git', ['init', '-q', pkg('')])
  const dest = process.platform === 'win32' ? pkg('').toUpperCase() : pkg('')
  run('install', false, { dest, error: /separado/ })
})
