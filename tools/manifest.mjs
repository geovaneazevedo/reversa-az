import { createHash } from 'node:crypto'
import { lstatSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const args = process.argv.slice(2)
if (args.length && (args.length !== 1 || args[0] !== '--check'))
  throw Error('Use node tools/manifest.mjs [--check]')

function text(path) {
  const file = resolve(root, path)
  const info = lstatSync(file)
  if (!info.isFile() || info.nlink !== 1) throw Error('Arquivo irregular em ' + path)
  const value = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(readFileSync(file))
  if (value.includes('\0') || value.includes('\r')) throw Error('Use UTF-8 e LF em ' + path)
  return value
}

const version = text('VERSION').trim()
if (!/^(0|[1-9]\d{0,8})(\.(0|[1-9]\d{0,8})){2}$/.test(version)) throw Error('Versão inválida')
const pending = new Set(text('tools/files.txt').trim().split('\n'))
const files = {}
const credentials = /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----|gh[pousr]_[a-zA-Z0-9]{30,}|github_pat_\w{40,}|sk-(?:proj-)?[a-zA-Z0-9_-]{24,}|AKIA[A-Z0-9]{16}|https?:\/\/[^\s/:]+:[^\s/]+@/
function visit(folder) {
  const dir = resolve(root, 'payload', folder)
  if (!lstatSync(dir).isDirectory()) throw Error('Diretório irregular em ' + dir)
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = folder + entry.name
    if (entry.isDirectory()) {
      visit(path + '/')
      continue
    }
    if (!pending.delete(path)) throw Error('Fora da lista aprovada ' + path)
    const value = text('payload/' + path)
    if (credentials.test(value)) throw Error('Possível credencial em ' + path)
    if (path.endsWith('/SKILL.md')) {
      const metadata = value.match(/^---\n([\s\S]+?)\n---(?:\n|$)/)?.[1] ?? ''
      if (!/^license: MIT$/m.test(metadata) || !/^\s+author: \S+/m.test(metadata))
        throw Error('Exija MIT e autoria em ' + path)
    }
    files[path] = createHash('sha256').update(value).digest('hex')
  }
}
visit('')
if (pending.size) throw Error('Faltam arquivos aprovados ' + [...pending].join(', '))
if (!files['.reversa/version'] || text('payload/.reversa/version').trim() !== version)
  throw Error('Versão divergente em .reversa/version')
const manifest = JSON.stringify({ version, files: Object.fromEntries(Object.keys(files).sort().map(k => [k, files[k]])) }, null, 2) + '\n'
if (args.length) {
  if (text('manifest.json') !== manifest) throw Error('manifest.json divergente')
} else {
  const output = resolve(root, 'manifest.json')
  if (lstatSync(output, { throwIfNoEntry: false })) text('manifest.json')
  writeFileSync(output, manifest)
}
console.log('Reversa AZ', version, '-', Object.keys(files).length, 'arquivos')
