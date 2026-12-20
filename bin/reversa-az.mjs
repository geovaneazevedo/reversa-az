#!/usr/bin/env node
import { execFileSync } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs'
import { dirname, join, parse, resolve, sep } from 'node:path'
import { parseArgs, TextDecoder } from 'node:util'

const root = realpathSync.native(resolve(import.meta.dirname, '..'))
const lock = '.reversa/reversa-pro.lock.json'
const versionFile = '.reversa/version'
const guides = ['AGENTS.md', 'CLAUDE.md', 'GEMINI.md']
const begin = '<!-- BEGIN REVERSA PRO -->'
const end = '<!-- END REVERSA PRO -->'
const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })
const lf = text => text.replaceAll('\r\n', '\n')
const hash = text => createHash('sha256').update(lf(text)).digest('hex')
const stat = path => lstatSync(path, { throwIfNoEntry: false })

function check(condition, message) {
  if (!condition) throw Error(message)
}

function project(input) {
  const path = resolve(input)
  for (let p = path; p !== dirname(p); p = dirname(p)) {
    check(!stat(p)?.isSymbolicLink(), 'Link no caminho do projeto ' + p)
  }
  const target = realpathSync.native(path)
  check(target !== parse(target).root && !stat(join(target, '.git'))?.isSymbolicLink(), 'Raiz Git inválida')
  const git = execFileSync('git', ['-C', target, 'rev-parse', '--show-toplevel'], {
    encoding: 'utf8', env: Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^GIT_/i.test(key))),
  })
  check(realpathSync.native(git.trimEnd()) === target, 'Indique a raiz do repositório Git')
  check(!(target + sep).startsWith(root + sep) && !(root + sep).startsWith(target + sep),
    'Use um projeto separado da distribuição')
  return target
}

// Inspect every component, including dangling links and case aliases on Windows.
function read(base, path) {
  let current = base
  const parts = path.split('/')
  for (const [i, name] of parts.entries()) {
    const names = readdirSync(current).filter(item => item.toLowerCase() === name.toLowerCase())
    if (!names.length) return null
    check(names.length === 1 && names[0] === name, 'Colisão no caminho ' + path)
    current = join(current, name)
    const info = stat(current)
    check(!info.isSymbolicLink(), 'Link recusado em ' + path)
    if (i < parts.length - 1) check(info.isDirectory(), 'Colisão no caminho ' + path)
    else check(info.isFile() && info.nlink === 1, 'Arquivo inválido ou hard link em ' + path)
  }
  const text = decoder.decode(readFileSync(current))
  check(!text.includes('\0'), 'Arquivo binário em ' + path)
  return text
}

function allowed(path) {
  if (guides.includes(path) || path === versionFile) return true
  if (/^\.reversa\/templates\/(actions|principles|quality|requirements|roadmap)-template\.md$/.test(path)) return true
  const parts = path.split('/')
  if (!parts.slice(2).every(part => /^[a-z0-9_-][a-z0-9_.-]*$/i.test(part) && !part.endsWith('.') &&
    !/^(con|prn|aux|nul|com[0-9]|lpt[0-9]|credentials|secrets?|state|queue|reversa-config)(\.|$)/i.test(part))) return false
  return /^\.reversa\/central\/[^/]+\.(mjs|md)$/.test(path) ||
    /^\.agents\/skills\/reversa(?:-[a-z0-9_-]+)?\/.+\.(feature|json|md|py|yaml)$/.test(path)
}

function validate(text, name) {
  check(text, 'Ausente ou vazio ' + name)
  let data
  try { data = JSON.parse(text) } catch { throw Error('JSON inválido em ' + name) }
  const { version, files } = data ?? {}
  check(typeof version === 'string' && /^(0|[1-9]\d{0,8})(\.(0|[1-9]\d{0,8})){2}$/.test(version),
    'Versão inválida em ' + name)
  check(files && typeof files === 'object' && !Array.isArray(files) && Object.hasOwn(files, versionFile),
    'Falta ' + versionFile + ' em ' + name)
  check(text.match(/"(?:[^"\\]|\\.)*"\s*:/g)?.length === Object.keys(files).length + 2,
    'Campos extras ou colisão de chaves em ' + name)
  const paths = new Map()
  for (const [path, digest] of Object.entries(files)) {
    check(allowed(path), 'Caminho recusado ' + path)
    check(typeof digest === 'string' && /^[0-9a-f]{64}$/.test(digest), 'SHA-256 inválido em ' + path)
    for (let p = path; p !== '.'; p = dirname(p)) {
      check(p === path || !Object.hasOwn(files, p), 'Colisão de caminho ' + path)
      const key = p.toLowerCase()
      check(!paths.has(key) || paths.get(key) === p, 'Colisão de caminho ' + path)
      paths.set(key, p)
    }
  }
  return { version, files }
}

function release() {
  const { version, files } = validate(read(root, 'manifest.json'), 'manifest.json')
  check(read(root, 'VERSION')?.trim() === version, 'VERSION diverge do manifesto')
  const contents = new Map()
  for (const [path, digest] of Object.entries(files)) {
    const raw = read(root, 'payload/' + path)
    check(raw !== null && hash(raw) === digest, 'Integridade inválida em ' + path)
    let value = lf(raw)
    if (guides.includes(path)) {
      check(value.trim() && !value.includes(begin) && !value.includes(end), 'Bloco inválido em ' + path)
      value = begin + '\n' + value + (value.endsWith('\n') ? '' : '\n') + end + '\n'
      files[path] = hash(value)
    }
    contents.set(path, value)
  }
  check(contents.get(versionFile).trim() === version, 'Versão incorreta em ' + versionFile)
  return { version, files, contents }
}

function instructions(path, text, digest, next) {
  const current = text ?? ''
  const newline = current.includes('\r\n') ? '\r\n' : '\n'
  const block = (next ?? '').replaceAll('\n', newline)
  if (!digest) {
    check(!current.includes(begin) && !current.includes(end), 'Bloco sem lock em ' + path)
    return current + (current && !current.endsWith('\n') ? newline : '') + block
  }
  const start = current.indexOf(begin)
  const finish = current.indexOf(end)
  check(start >= 0 && finish > start && start === current.lastIndexOf(begin) && finish === current.lastIndexOf(end),
    'Bloco alterado ou duplicado em ' + path)
  const after = finish + end.length
  const stop = after + (current.startsWith('\r\n', after) ? 2 : current[after] === '\n' ? 1 : 0)
  const old = current.slice(start, stop)
  check(hash(old) === digest, 'Alteração local em ' + path)
  if (next && hash(next) === digest) return current
  return current.slice(0, start) + block + current.slice(stop)
}

function plan(target, mode, pkg) {
  const previous = read(target, lock)
  const installed = previous === null ? null : validate(previous, lock)
  console.log('Instalado ' + (installed?.version ?? '—') + ' | pacote ' + pkg.version)
  check(mode !== 'install' || !installed, 'Já instalado. Use update')
  check(mode !== 'update' || installed, 'Sem lock. Use install')
  if (installed) {
    const rank = version => version.split('.').reduce((n, v) => n * 1000000000n + BigInt(v), 0n)
    check(rank(pkg.version) >= rank(installed.version), 'Downgrade recusado')
  }
  const changes = []
  for (const path of new Set([...Object.keys(installed?.files ?? {}), ...pkg.contents.keys()])) {
    const before = read(target, path)
    const digest = installed?.files[path]
    let after = pkg.contents.get(path) ?? null
    if (guides.includes(path)) {
      after = instructions(path, before, digest, after)
    } else {
      if (digest) {
        check(before !== null && hash(before) === digest, 'Alteração local ou arquivo ausente em ' + path)
        if (path === versionFile) check(before.trim() === installed.version, 'Lock diverge de ' + path)
      } else check(before === null, 'Colisão com arquivo local em ' + path)
      if (after !== null && digest === hash(after)) continue
    }
    if (before !== after) changes.push({ path, before, after })
  }
  const next = JSON.stringify({ version: pkg.version, files: pkg.files }, null, 2) + '\n'
  if (previous === null || lf(previous) !== next) changes.push({ path: lock, before: previous, after: next })
  return changes
}

// Replace files in their own directory. Restore only bytes still matching our write.
function apply(target, changes) {
  const directories = []
  const completed = []
  function write(path, before, after) {
    const file = join(target, path)
    check(read(target, path) === before, 'Alteração concorrente em ' + path)
    if (after === null) return unlinkSync(file)
    let dir = target
    for (const part of path.split('/').slice(0, -1)) {
      dir = join(dir, part)
      if (!stat(dir)) {
        mkdirSync(dir)
        directories.push(dir)
      }
    }
    const tmp = join(dir, '.reversa-' + randomUUID())
    try {
      writeFileSync(tmp, after, { flag: 'wx', mode: stat(file)?.mode ?? 0o644 })
      renameSync(tmp, file)
    } finally {
      if (stat(tmp)) unlinkSync(tmp)
    }
  }
  try {
    for (const change of changes) {
      write(change.path, change.before, change.after)
      completed.push(change)
    }
  } catch (error) {
    const failed = []
    for (const { path, before, after } of completed.reverse()) {
      try { write(path, after, before) } catch { failed.push(path) }
    }
    for (const dir of directories.reverse()) {
      try { rmdirSync(dir) } catch { failed.push(dir) }
    }
    if (failed.length) throw Error(error.message + '. Reversão incompleta em ' + failed.join(', '))
    throw error
  }
}

function main() {
  const { positionals, values } = parseArgs({
    options: { target: { type: 'string' }, apply: { type: 'boolean' } }, allowPositionals: true,
  })
  const [mode] = positionals
  check(positionals.length === 1 && ['install', 'update', 'status'].includes(mode) && values.target &&
    !(mode === 'status' && values.apply), 'Uso: node bin/reversa-az.mjs install|update|status --target <pasta> [--apply]')
  const target = project(values.target)
  const changes = plan(target, mode, release())
  console.log((values.apply ? 'Aplicar' : 'Simulação') + ' em ' + target)
  for (const { path, before, after } of changes) console.log(before === null ? '+' : after === null ? '-' : '~', path)
  if (values.apply) apply(target, changes)
  console.log(changes.length + ' arquivo(s) no plano.')
  if (!stat(join(target, '.reversa', 'reversa-config.json'))) {
    console.log('Configure .reversa/reversa-config.json localmente para definir permissões do projeto.')
  }
}

try { main() } catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
