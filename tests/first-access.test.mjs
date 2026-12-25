import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

const html = () => readFileSync(new URL('../primeiro-acesso.html', import.meta.url), 'utf8')
function model() {
  const script = html().match(/<script id="modelo">([\s\S]*?)<\/script>/)[1]
  return runInNewContext(script + '\n;({ parseReport, checklist, centralPlan, newSession, agentRequest, recommendation })')
}
const fields = 'git node gh login projeto pacote instalacao politica remoto privado commit central'.split(' ')
const sample = {
  schema: 'reversa-az/1', versao: '8.14.2',
  ...Object.fromEntries(fields.map(field => [field, 'ok']))
}

const reviewed = { ...sample, origem: 'ok' }

test('arquivo offline sem dependências, armazenamento ou chamadas de rede', () => {
  const page = html()
  assert.match(page, /connect-src 'none'/)
  assert.doesNotMatch(page, /\b(?:src|href|onclick|onchange)=|\b(?:fetch|XMLHttpRequest|localStorage|sessionStorage|indexedDB|sendBeacon)\b/)
  assert.doesNotMatch(page, /Cenário simulado|Dados fictícios|Simular correções/)
})

test('aceita somente o contrato plano, limitado, sem duplicatas, texto livre ou segredos', () => {
  const { parseReport } = model()
  for (const node of ['ok', 'ausente', 'pendente', 'conflito']) {
    assert.equal(parseReport(JSON.stringify({ ...sample, node }, null, 2)).node, node)
  }
  const json = JSON.stringify(sample)
  for (const value of [
    null, [], { ...sample, git: undefined }, { ...sample, login: true },
    { ...sample, gh: ['ok'] }, { ...sample, schema: 'outro' }, { ...sample, versao: '8.3.0' },
    { ...sample, token: 'privado' }, { ...sample, central: '<script>alert(1)</script>' }
  ]) assert.throws(() => parseReport(JSON.stringify(value)))
  for (const text of ['{', ' '.repeat(4096) + json, json.replace('{', '{"git":"ok",'),
    json.replace('{', '{"\\u0067it":"privado",')]) assert.throws(() => parseReport(text))
})

test('bootstrapping aceita declarações e distingue o modo local de GitHub e sessões', () => {
  const { checklist } = model()
  const local = checklist(false, {}, {})
  assert.deepEqual([...local.missing].sort(), ['git', 'instalacao', 'node', 'origem', 'pacote', 'politica', 'projeto'])
  assert.equal(checklist(false, {}, sample).manual.length, 6)
  const mixed = checklist(false, { ...sample, git: 'conflito', node: 'ausente' }, sample)
  assert.deepEqual([...mixed.missing], ['git', 'node', 'origem'])
  assert.deepEqual([...checklist(true, sample, {}).missing], ['origem', 'a', 'b', 'comparacao'])
})

test('Central só sugere criação com ausência confirmada, pré-requisitos e decisão explícita', () => {
  const { centralPlan } = model()
  const absent = { ...reviewed, central: 'ausente' }
  assert.equal(centralPlan(reviewed, true), 'ler')
  assert.equal(centralPlan(absent, false), 'consultar')
  assert.equal(centralPlan(absent, true), 'propor')
  for (const field of fields) {
    for (const state of ['pendente', 'conflito']) {
      assert.equal(centralPlan({ ...absent, [field]: state }, true), 'consultar')
    }
  }
})

test('cada cliente recebe o guia e a caixa corretos, com identidade própria por conversa', () => {
  const { newSession, agentRequest } = model()
  for (const [index, name] of ['codex', 'claude', 'antigravity', 'gemini', 'opencode'].entries()) {
    const first = newSession(index, 'a', '123')
    const second = newSession(index, 'b', '123')
    assert.notEqual(first.id, second.id)
    const request = agentRequest(3, first, true, reviewed, false, false)
    assert.ok(request.includes('caixa.mjs ' + name + ' --sessao ' + first.id))
    assert.ok(request.includes(['AGENTS', 'CLAUDE', 'GEMINI', 'GEMINI', 'AGENTS'][index] + '.md'))
    assert.doesNotMatch(agentRequest(3, first, true, {}, false, false), /caixa\.mjs/)
  }
})

test('pedidos exigem origem aprovada e distinguem simulação, autorização e reconexão', () => {
  const { newSession, agentRequest } = model()
  const session = newSession(0, 'a', '123')
  const request = (step, states, shared = true) => agentRequest(step, session, shared, states, false, false)
  const local = request(0, {}, false)
  for (const part of ['geovaneazevedo/reversa-az', 'v8.14.2', 'git rev-parse HEAD', 'manifest.mjs --check', 'independente']) {
    assert.ok(local.includes(part))
  }
  assert.doesNotMatch(local, /--github|gh auth login/)
  assert.match(request(0, {}), /gh auth login --web/)
  for (const task of ['install', 'update', 'status']) assert.ok(request(1, sample).includes(task))
  for (const central of ['ok', 'pendente', 'ausente', 'conflito']) {
    assert.doesNotMatch(request(2, { ...sample, central }), /init-central\.mjs/)
  }
  const creation = agentRequest(2, session, true, { ...reviewed, central: 'ausente' }, true, false)
  assert.match(creation, /init-central\.mjs/)
  assert.doesNotMatch(creation, /--apply/)
})

test('manifesto íntegro não confirma origem e SHA por canal independente', () => {
  const { checklist, centralPlan, parseReport } = model()
  assert.throws(() => parseReport(JSON.stringify(reviewed)))
  const state = checklist(false, sample, {})
  assert.equal(state.values.pacote, 'ok')
  assert.deepEqual([...state.missing], ['origem'])
  assert.equal(centralPlan(sample, true), 'consultar')
  assert.equal(centralPlan({ ...sample, central: 'ausente' }, true), 'consultar')
  const checked = checklist(false, sample, { origem: 'ok' })
  assert.deepEqual([...checked.manual], ['origem'])
  assert.equal(checked.missing.length, 0)
})

test('erro ou ausência não autoriza propor outro repositório, commit ou envio', () => {
  const { newSession, agentRequest } = model()
  for (const field of ['login', 'remoto', 'privado', 'commit']) {
    for (const value of ['ausente', 'conflito', 'pendente']) {
      const request = agentRequest(2, newSession(0, 'a', '12'), true, { ...reviewed, [field]: value }, true, false)
      assert.doesNotMatch(request, /criar o repositório|fazer o primeiro commit|enviá-lo|init-central\.mjs/)
      assert.match(request, /intenção/)
      assert.match(request, /Não envie/)
    }
  }
})

test('uma proposta de criação da Central não passa à etapa de sessões', () => {
  const { newSession, agentRequest } = model()
  const request = agentRequest(3, newSession(0, 'a', '12'), true, { ...reviewed, central: 'ausente' }, true, false)
  assert.doesNotMatch(request, /init-central\.mjs|caixa\.mjs|criar a branch/)
  assert.match(request, /etapa Central/)
})

test('recomendação depende do diagnóstico e nunca infere criação de uma falha', () => {
  const { recommendation } = model()
  assert.equal(recommendation({}), null)
  assert.equal(recommendation({ ...sample, remoto: 'ausente', privado: 'pendente', commit: 'pendente', central: 'pendente' }), 'new')
  assert.equal(recommendation(sample), 'existing')
  for (const key of ['remoto', 'login', 'privado', 'projeto', 'central']) {
    assert.equal(recommendation({ ...sample, [key]: 'conflito' }), null)
  }
  assert.equal(recommendation({ ...sample, remoto: 'ausente' }), null)
})

test('três opções distintas pedem confirmação sem publicar o projeto', () => {
  const { agentRequest, newSession } = model()
  const session = newSession(0, 'a', '12')
  const missing = { ...reviewed, remoto: 'ausente', privado: 'pendente', commit: 'pendente', central: 'pendente' }
  const request = (route, values = missing) => agentRequest(2, session, route !== 'local', values, true, false, route)
  const create = request('new')
  assert.match(create, /gh repo create.*--private/)
  assert.match(create, /\.gitignore/)
  assert.match(create, /histórico/)
  assert.match(create, /separad/)
  assert.doesNotMatch(create, /--push|--public|--apply|init-central\.mjs/)
  assert.match(request('existing'), /git remote add origin/)
  assert.doesNotMatch(request('existing'), /gh repo create|--apply|init-central\.mjs/)
  assert.doesNotMatch(request('local'), /gh repo|ls-remote|init-central|--github|gh auth/)
  for (const key of ['git','login','privado','remoto','pacote','central']) {
    for (const mode of ['new', 'existing']) {
      assert.doesNotMatch(request(mode, { ...missing, [key]: 'conflito' }), /gh repo create|git remote add|init-central/)
    }
  }
  assert.doesNotMatch(request('new', { ...missing, login: 'pendente' }), /gh repo create/)
})

test('um origin configurado é preservado em ambos os caminhos, mesmo vazio', () => {
  const { newSession, agentRequest } = model()
  for (const mode of ['new','existing']) {
    const task = (values, first) => agentRequest(2, newSession(1,'a','123'), true, values, first, false, mode)
    const empty = task({ ...reviewed, commit: 'ausente', central: 'pendente' })
    assert.match(empty, /\.gitignore/)
    for (const msg of [task(reviewed, true), empty, task({ ...reviewed, central: 'ausente' }, false)]) {
      assert.doesNotMatch(msg, /gh repo create|git remote add|init-central|--apply/)
    }
    assert.match(task({ ...reviewed, central: 'ausente' }, true), /init-central\.mjs/)
  }
})

test('ausência confirmada não marca a presença do origin ou da Central', () => {
  const { checklist } = model()
  const report = { ...sample, remoto: 'pendente', central: 'pendente' }
  const declared = { remoto: 'ausente', central: 'ausente' }
  const state = checklist(true, report, declared)
  const render = runInNewContext(html().match(/function item\(key, state\)[\s\S]*?\n}/)[0] + '\nitem', {
    report, declared, sessions: [], icon: () => '', descriptions: { remoto: [], central: [] }, labels: {}
  })
  for (const key of ['remoto', 'central']) {
    assert.doesNotMatch(render(key, state), /type="checkbox"/)
    assert.match(render(key, state), /Ausente/)
    assert.match(render(key, checklist(true, report, {})), /type="checkbox"/)
  }
})

test('conectar em pasta sem raiz primeiro verifica se deve clonar o projeto', () => {
  const { agentRequest, newSession } = model()
  const project = (route, projeto) => agentRequest(1, newSession(0, 'a', '12'), true, { ...reviewed, projeto }, false, false, route)
  for (const status of ['ausente', 'pendente']) {
    const text = project('existing', status)
    assert.match(text, /clonar.*pasta separada/)
    assert.match(text, /novo diagnóstico/)
    assert.doesNotMatch(text, /git init|reversa-az\.mjs install/)
    assert.match(project('new', status), /git init/)
  }
  assert.match(project('existing', 'ok'), /reversa-az\.mjs install/)
})
