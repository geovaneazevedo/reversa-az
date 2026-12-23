import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'

function setup(t) {
  const dir = mkdtempSync(join(tmpdir(), 'pro-manifest-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const put = (path, text) => writeFileSync(join(dir, path), text)
  const skill = 'payload/.agents/skills/reversa/SKILL.md'
  const engine = 'payload/.reversa/central/check.mjs'
  for (const folder of ['tools', 'payload/.agents/skills/reversa', 'payload/.reversa/central'])
    mkdirSync(join(dir, folder), { recursive: true })
  copyFileSync(new URL('../tools/manifest.mjs', import.meta.url), join(dir, 'tools/manifest.mjs'))
  put('VERSION', '1.2.3\n')
  put('payload/.reversa/version', '1.2.3\n')
  put(skill, '---\nname: reversa\nlicense: MIT\nmetadata:\n  author: exemplo\n---\n')
  put(engine, 'const value = 1\n')
  put('tools/files.txt', [skill.slice(8), '.reversa/version', engine.slice(8)].join('\n') + '\n')
  const run = (...args) => spawnSync(process.execPath, ['tools/manifest.mjs', ...args], { cwd: dir, encoding: 'utf8' })
  return { put, skill, engine, run, manifest: () => readFileSync(join(dir, 'manifest.json'), 'utf8') }
}

test('gera SHA-256 LF determinístico e verifica sem sobrescrever', t => {
  const { run, manifest, put, engine } = setup(t)
  const result = run()
  assert.equal(result.status, 0, result.stderr)
  const file = manifest()
  const { version, files } = JSON.parse(file)
  assert.equal(version, '1.2.3')
  assert.equal(files[engine.slice(8)], createHash('sha256').update('const value = 1\n').digest('hex'))
  assert.equal(run('--check').status, 0)
  put(engine, 'const value = 2\n')
  assert.match(run('--check').stderr, /manifest.json/)
  assert.equal(manifest(), file)
})

test('não incorpora estado, dados soltos ou módulos fora da lista', t => {
  const { put, run } = setup(t)
  put('payload/.reversa/central/tarefa.json', '{}')
  assert.match(run().stderr, /tarefa.json/)
})

test('rejeita versão divergente, skills sem MIT e possíveis credenciais', t => {
  const { put, run, skill, engine } = setup(t)
  put('VERSION', '3.0.0')
  assert.match(run().stderr, /versão/i)
  put('VERSION', '1.2.3')
  put(skill, '---\nlicense: Proprietary\n---\n')
  assert.match(run().stderr, /MIT/)
  put(skill, '---\nname: reversa\nlicense: MIT\nmetadata:\n  author: exemplo\n---\n')
  put(engine, 'ghp_' + 'a'.repeat(36))
  assert.match(run().stderr, /credencial/i)
})

test('guias instalados distinguem titular e executor e preservam as escolhas dos outros clientes', () => {
  const guia = file => readFileSync(new URL('../payload/' + file, import.meta.url), 'utf8')
  for (const file of ['AGENTS.md', 'CLAUDE.md', 'GEMINI.md', '.reversa/central/README.md']) {
    const texto = guia(file)
    for (const termo of ['Codex', 'Claude Code', 'Opus 5.6', 'Sonnet 5.6', 'Astra 6.3', 'Sol 6.1',
      'Gemini CLI', 'Antigravity', 'OpenCode', 'ciclo.despachos', 'titular', 'executor', 'subagentes']) {
      assert.ok(texto.includes(termo), file + ' sem ' + termo)
    }
    assert.doesNotMatch(texto, /No primeiro pedido de trabalho, respeite a preferência vigente ou recomende execução direta/)
  }
  const exemplos = guia('.reversa/central/README.md').split('\n').filter(linha => linha.startsWith('{"tipo":'))
  const diretos = exemplos.map(linha => JSON.parse(linha)).filter(a => a.modo === 'direto' || a.tipo === 'entrega-direta')
  assert.ok(diretos.length > 0)
  for (const a of diretos) assert.ok(!['claude', 'codex'].includes(a.plataforma))
})
