#!/usr/bin/env node
import { execFileSync } from 'node:child_process'
import { lstatSync, readFileSync, realpathSync } from 'node:fs'
import { dirname, join, resolve, sep } from 'node:path'
import { parseArgs } from 'node:util'

const root = realpathSync.native(new URL('..', import.meta.url))
const [major, minor] = process.versions.node.split('.').map(Number)
const report = {
  schema: 'reversa-az/1', versao: '8.11.0',
  git: 'pendente', node: major > 22 || (major === 22 && minor >= 14) ? 'ok' : 'conflito',
  gh: 'pendente', login: 'pendente', projeto: 'pendente', pacote: 'pendente',
  instalacao: 'pendente', politica: 'pendente', remoto: 'pendente', privado: 'pendente',
  commit: 'pendente', central: 'pendente',
}

// Always launch trusted tools from the distribution, never from the inspected project.
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(GIT_|NODE_OPTIONS$|GH_DEBUG$)/i.test(key)))
Object.assign(env, { GH_NO_UPDATE_NOTIFIER: '1', GH_NO_EXTENSION_UPDATE_NOTIFIER: '1', GH_PROMPT_DISABLED: '1' })
function run(cmd, ...args) {
  return execFileSync(cmd, args, {
    cwd: root, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 15000, windowsHide: true,
  }).replace(/\r?\n$/, '')
}

function tool(name) {
  try { return run(name, '--version').startsWith(name + ' version ') ? 'ok' : 'conflito' }
  catch (error) { return error.code === 'ENOENT' ? 'ausente' : 'conflito' }
}

function policy(target) {
  try {
    const dir = join(target, '.reversa')
    if (!lstatSync(dir).isDirectory()) return 'conflito'
    const file = join(dir, 'reversa-config.json')
    const info = lstatSync(file)
    if (!info.isFile() || info.nlink !== 1) return 'conflito'
    const { version, allowLegacyEdits, allowedPaths = [] } = JSON.parse(readFileSync(file, 'utf8'))
    return Number.isSafeInteger(version) && version > 0 && typeof allowLegacyEdits === 'boolean' &&
      Array.isArray(allowedPaths) && allowedPaths.every(path => typeof path === 'string') ? 'ok' : 'conflito'
  } catch (error) { return error.code === 'ENOENT' ? 'ausente' : 'conflito' }
}

function installation(target) {
  try {
    const status = run(process.execPath, 'bin/reversa-az.mjs', 'status', '--target', target)
    if (status.startsWith('Instalado — |')) return 'ausente'
    return /\n0 arquivo\(s\) no plano\.(?:\nConfigure [^\n]+)?$/.test(status) ? 'ok' : 'pendente'
  } catch { return 'conflito' }
}

function project(input) {
  try {
    const path = resolve(input)
    if (path === dirname(path)) return
    for (let p = path; p !== dirname(p); p = dirname(p)) {
      if (lstatSync(p).isSymbolicLink()) return
    }
    const target = realpathSync.native(path)
    if ((target + sep).startsWith(root + sep) || (root + sep).startsWith(target + sep)) return
    const gitDir = lstatSync(join(target, '.git'), { throwIfNoEntry: false })
    if (gitDir?.isSymbolicLink()) return
    if (!gitDir) report.projeto = 'ausente'
    const top = run('git', '-C', target, 'rev-parse', '--show-toplevel')
    if (gitDir && realpathSync.native(top) === target) return target
    report.projeto = 'conflito'
  } catch (error) {
    if (error.code === 'ENOENT') report.projeto = 'ausente'
  }
}

// Match init-central's single origin and push URL, without returning the URL in the report.
function origin(target) {
  const git = (...args) => run('git', '-C', target, 'remote', ...args)
  const remotes = git()
  if (!remotes.split(/\r?\n/).includes('origin')) {
    report.remoto = remotes ? 'conflito' : 'ausente'
    return
  }
  report.remoto = 'conflito'
  const url = git('get-url', '--all', 'origin')
  if (url !== git('get-url', '--push', '--all', 'origin')) return
  const remote = /^https:/i.test(url) && url.endsWith('/') ? url.slice(0, -1) : url
  const match = /^(?:https:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([a-z0-9-]+\/[a-z0-9_.-]+?)(?:\.git)?$/i.exec(remote)
  if (!match || /\/\.{1,2}$/.test(match[1])) return
  const repo = match[1].toLowerCase()
  if (/^geovaneazevedo\/reversa-(?:az|pro)$/.test(repo)) return
  report.remoto = 'ok'
  return repo
}

function github(repo) {
  const api = (path, ...args) => JSON.parse(run('gh', 'api', '--hostname', 'github.com', '--method', 'GET', path, ...args))
  try {
    const user = api('user', '--jq', '.id')
    if (!Number.isSafeInteger(user) || user < 1) return
    report.login = 'ok'
  } catch (error) {
    if (/gh auth login|HTTP 401/i.test(error.stderr)) report.login = 'ausente'
    return
  }
  const path = 'repos/' + repo
  const data = api(path)
  if (data?.full_name?.toLowerCase() !== repo || data.private !== true) {
    report.privado = 'conflito'
    return
  }
  report.privado = 'ok'
  const main = data.default_branch
  if (typeof main !== 'string' || main.split('/').some(part => !part || /^\.{1,2}$/.test(part))) {
    report.commit = 'conflito'
    return
  }
  const valid = item => item?.object?.type === 'commit' && typeof item.object.sha === 'string' && /^[a-f0-9]{40}$/.test(item.object.sha)
  try {
    const head = api(path + '/git/ref/heads/' + main.split('/').map(encodeURIComponent).join('/'))
    if (head?.ref !== 'refs/heads/' + main || !valid(head)) {
      report.commit = 'conflito'
      return
    }
    report.commit = 'ok'
  } catch (error) {
    if (/Git Repository is empty.*HTTP 409/i.test(error.stderr)) report.commit = 'ausente'
    return
  }
  const prefix = 'refs/heads/codex'
  const branch = prefix + '/reversa-central'
  const refs = api(path + '/git/matching-refs/heads/codex')
  report.central = 'conflito'
  if (!Array.isArray(refs) || !refs.every(item => valid(item) && typeof item.ref === 'string' && item.ref.startsWith(prefix))) return
  if (refs.some(item => item.ref === prefix || item.ref.startsWith(branch + '/'))) return
  if (refs.some(item => item.ref === branch)) report.central = 'ok'
  else if (data.permissions?.push === true) report.central = 'ausente'
}

function diagnose() {
  const { values } = parseArgs({ options: { target: { type: 'string', multiple: true }, github: { type: 'boolean' } } })
  if (values.target?.length !== 1 || !values.target[0]) return
  report.git = tool('git')
  report.gh = tool('gh')
  if (report.node === 'ok') {
    try {
      const result = run(process.execPath, 'tools/manifest.mjs', '--check')
      if (result.startsWith('Reversa AZ ' + report.versao + ' - ')) report.pacote = 'ok'
    } catch { report.pacote = 'conflito' }
  }
  if (report.git !== 'ok') return
  report.projeto = 'conflito'
  const target = project(values.target[0])
  if (!target) return
  report.projeto = 'ok'
  report.politica = policy(target)
  if (report.pacote === 'ok') report.instalacao = installation(target)
  const repo = origin(target)
  if (values.github && repo && report.gh === 'ok' && report.pacote === 'ok') github(repo)
}

// Never echo command output, exceptions, paths, account names or credential data.
try { diagnose() } catch { /* Unconfirmed checks stay pending. */ }
console.log(JSON.stringify(report))
