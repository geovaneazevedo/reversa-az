#!/usr/bin/env node
import { execFileSync } from 'node:child_process'
import { lstatSync, realpathSync } from 'node:fs'
import { dirname, resolve, sep } from 'node:path'
import { parseArgs } from 'node:util'

const branch = 'codex/reversa-central'
const ref = 'refs/heads/' + branch
const marker = '# Central Reversa AZ\n\nCoordenação exclusiva deste projeto.\n'

function check(condition, message) {
  if (!condition) throw Error(message)
}

function origin(input) {
  const path = resolve(input)
  for (let p = path; p !== dirname(p); p = dirname(p)) {
    check(!lstatSync(p).isSymbolicLink(), 'Link no caminho do projeto')
  }
  const target = realpathSync.native(path)
  const root = realpathSync.native(resolve(import.meta.dirname, '..'))
  check(!(target + sep).startsWith(root + sep) && !(root + sep).startsWith(target + sep),
    'Use um projeto separado da distribuição')
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^GIT_/i.test(key)))
  function git(...args) {
    try {
      return execFileSync('git', ['-C', target, ...args], {
        encoding: 'utf8', env, stdio: ['ignore', 'pipe', 'pipe'],
      }).replace(/\r?\n$/, '')
    } catch { throw Error('Confira o projeto Git e o remoto origin') }
  }
  check(realpathSync.native(git('rev-parse', '--show-toplevel')) === target, 'Indique a raiz Git')
  const url = git('remote', 'get-url', '--all', 'origin')
  const push = git('remote', 'get-url', '--push', '--all', 'origin')
  check(push === url, 'URL de push diferente de origin')
  const remote = /^https:/i.test(url) && url.endsWith('/') ? url.slice(0, -1) : url
  const match = /^(?:https:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([a-z0-9-]+\/[a-z0-9_.-]+?)(?:\.git)?$/i.exec(remote)
  check(match && !/\/\.{1,2}$/.test(match[1]), 'Exige origin único do GitHub sem credenciais na URL')
  const repo = match[1].toLowerCase()
  check(!/^geovaneazevedo\/reversa-(?:az|pro)$/.test(repo), 'O framework não pode ser destino da Central')
  return repo
}

function initialise(repo) {
  function api(path, body) {
    const args = ['api', '--hostname', 'github.com', 'repos/' + repo + path]
    if (body) args.push('--method', 'POST', '--input', '-')
    try {
      return JSON.parse(execFileSync('gh', args, {
        encoding: 'utf8', input: JSON.stringify(body), stdio: ['pipe', 'pipe', 'pipe'],
      }))
    } catch { throw Error('Falha no GitHub em ' + (path || 'repos') + '. Confira acesso e estado da referência.') }
  }
  const metadata = api('')
  check(metadata.full_name?.toLowerCase() === repo && metadata.private === true, 'GitHub não confirmou o mesmo repositório privado')
  const main = metadata.default_branch
  check(typeof main === 'string' && main, 'Exige commit na branch padrão')
  const head = api('/git/ref/heads/' + main.split('/').map(encodeURIComponent).join('/'))
  const valid = sha => typeof sha === 'string' && /^[a-f0-9]{40}$/.test(sha)
  check(head.ref === 'refs/heads/' + main && head.object?.type === 'commit' && valid(head.object.sha),
    'Exige commit na branch padrão')
  const refs = api('/git/matching-refs/heads/' + branch)
  check(Array.isArray(refs) && refs.every(item => typeof item?.ref === 'string' && item.ref.startsWith(ref)),
    'Resposta inválida do GitHub para as referências da Central')
  check(!refs.some(item => item.ref === ref || item.ref.startsWith(ref + '/')),
    'A Central já existe ou a referência está ocupada')
  const tree = api('/git/trees', { tree: [
    { path: '.reversa/central/README.md', type: 'blob', mode: '100644', content: marker },
  ] })
  check(valid(tree.sha), 'Árvore inválida no GitHub')
  const commit = api('/git/commits', { message: 'Inicializa Central Reversa AZ', tree: tree.sha, parents: [] })
  check(valid(commit.sha), 'Commit inválido no GitHub')
  const created = api('/git/refs', { ref, sha: commit.sha })
  check(created.ref === ref && created.object?.sha === commit.sha, 'GitHub não confirmou a referência')
  console.log('Criada ' + ref + ' em ' + repo)
}

try {
  const { values } = parseArgs({ options: {
    target: { type: 'string' }, apply: { type: 'boolean' }, repo: { type: 'string' },
  } })
  check(values.target && (!values.apply || values.repo), 'Uso: node bin/init-central.mjs --target <pasta> [--apply --repo owner/name]')
  const repo = origin(values.target)
  check(values.repo === undefined || values.repo.toLowerCase() === repo, '--repo diverge de origin')
  if (values.apply) initialise(repo)
  else console.log('Simulação local. Criaria ' + ref + ' em ' + repo + ' após validar o GitHub privado.')
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
