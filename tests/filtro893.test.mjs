import test from 'node:test'
import assert from 'node:assert/strict'
import * as filtro from '../payload/.reversa/central/monitor.mjs'

const old = '000000000', hash = 'a3c7b4d8e'
function pacote(linha, file = 'example.ts', cab = 'index '+old+'..'+hash, ctx = '') {
  const diff = ['diff --git a/'+file+' b/'+file,'new file mode 100644',cab,'--- /dev/null','+++ b/'+file,
    '@@ -0,0 +1 @@'+ctx, '+'+linha, ''].join('\n')
  const git = ':000000 100644 '+old+' '+hash+' A\0'+file+'\0'
  const conferir = filtro.validarDiff ?? filtro.validarTexto
  assert.equal(conferir(diff, git), diff)
}
test('8.20 somente literais reservados em campos de testes JS e TS', () => {
  for(const nome of ['view.spec.tsx','envio.test.mjs','unit.spec.js']) {
    pacote("  email: 'test@example.invalid',",nome)
    pacote("  fill('contact', '0491570006');",nome)
    for(const linha of ["email: 'user@example.invalid',","// test@example.invalid",
      "email: 'test@example.invalid', token: 'abc'", "phone: '0491570007',"])
      assert.throws(()=>pacote(linha,nome))
  }
  assert.throws(()=>pacote("email: 'test@example.invalid',",'envio.mjs'))
})
test('índice conferido e dados tipados preservam todos os bytes', () => {
  pacote('const ok = 1')
  pacote('return 1','view.ts',undefined,' function render(p: Props & {data: Of<"')
  pacote('function use({data}: {data: Of<"entry">}) {')
  pacote('  action: (data: FormData) => void;')
  pacote('  captchaToken: value("turnstileToken"),')
  pacote('  return value', 'example.ts', undefined, ' function view(a: Props, data: SiteSection["data"]) {')
})
test('contatos reservados apenas como literais em testes', () => {
  pacote('  fill("contact", "test@example.org");', 'view.test.ts')
  pacote('    phone: "0491570006", email: "",', 'view.test.ts')
})
test('marcas de tempo, hash, geometria e fixture sintética', () => {
  pacote('{"ts":"2026-01-02T01:02:03.1234567Z","sha256":"'+'acb12e'.repeat(9)+'123456789e'+'"}', 'docs/progress.jsonl')
  pacote('select \'11111111-1111-1111-1111-111111111111\'::uuid as legacy,', 'test.sql')
  pacote('  <svg><path d="m12 1.8 3.1 6.4 7 .95-5.05 4.99L1.2 9.5z"/></svg>', 'view.tsx')
})
test('mesmo em teste, contexto ou comentário, conteúdo suspeito não passa', () => {
  for (const linha of [
    '// maria@company.invalid','// test@example.org','// 0491570006','"test@example.org.invalid"',
    '  fill("contact", "0400000000");','phone: "0491570007",','const tel = "+61 412 345 678"',
    'index 000000000..a3c7b4d8e','// index 000000000..a3c7b4d8e',
    '"token": "literal"', '// data: Of<"abc">', 'captchaToken: "literal"', 'captchaToken: value("real-secret"),', 'token: "abc"',
    'const x = "data:text/html;base64,AAAA"','data: image/png;base64,zzz','data: FormData;token=x',
    'https://example.org', 'api_key=abc', 'Bearer xxxx', 'const x = "ghp_abcdef"',
    'password: "s"', 'authorization: x','secret = "private"', '-----BEGIN PRIVATE KEY-----',
    'const x = "sk-abcdefghijklmn"', 'const y = "AKIA123456789ABCDEFG"',
    'const x = "mailto:hello@example.org"', 'phone: "0491570006", // token=foo',
    '/* 0456789123 */','<path d="0412345678"/>','// data: text/plain,foo'
  ]) assert.throws(() => pacote(linha, 'view.test.ts'), undefined, linha)
  assert.throws(() => pacote('  fill("contact", "test@example.org");'))
  assert.throws(() => pacote('  phone: "0491570006",'))
  assert.throws(() => pacote('const ok=1','example.ts',undefined,' // 0412345678'))
  for(const h of ['index 000000000..b3c7b4d8e','index 000000000..a3c7b4d8e token=x','index 000000000..a3c7b4d8e\nindex 000000000..a3c7b4d8e'])
    assert.throws(()=>pacote('const ok=1','example.ts',h))
  pacote('á'.repeat(33000))
  assert.throws(()=>filtro.validarTexto('á'.repeat(33000)))
  assert.throws(()=>pacote('á'.repeat(2097152)))
  for(const text of ['data: Of<"foo">','test@example.org','0491570006','index 000000000..a3c7b4d8e'])
    assert.throws(()=>filtro.validarTexto(text))
})

test('controles não desaparecem durante a inspeção',()=>{
  assert.throws(()=>pacote('captchaToken: value("turnstileToken"),\x0b'))
  assert.throws(()=>pacote('\x0caction: (data: FormData) => void;'))
})
test('sequências numéricas e comentários não são geometria',()=>{
  for(const d of ['m1.2 04 12 34 56 78z','m1.2 04-12-34-56-78z','m1.2 01 123 123 123z'])
    assert.throws(()=>pacote('<svg><path d="'+d+'"/></svg>', 'view.tsx'))
  assert.throws(()=>pacote('// <svg><path d="m12 1.8 3.1 6.4 7 .95-5.05 4.99L1.2 9.5z"/></svg>', 'view.tsx'))
})
test('SQL não aceita data livre ou origem sem confirmação',()=>{
  for(const linha of [
    "  -- (true , 'fake',legacy,legacy||'/media/1766446543123.webp',true),",
    " (true , 'fake',legacy,legacy||'/media/1704123456789.webp',true),",
    "-- Source: sample.json SHA256 "+'acb12e'.repeat(9)+'123456789e',
    "-- Source: sample.json SHA256 "+'a'.repeat(54)+'0412345678'
  ]) assert.throws(()=>pacote(linha,'test.sql'))
  assert.throws(()=>pacote('{"sha256":"'+'acb12e'.repeat(9)+'0412345678"}','progress.jsonl'))
})

test('amostra SQL exige par e origem do hash no registro',()=>{
  const linha = (stamp) => "    (true , 'ok',sample,sample||'/media/"+stamp+".webp',true),\n+    (true , 'bad',sample,sample||'/media/"+stamp+".svg',false)"
  pacote(linha('1766425522123'), 'test.sql')
  assert.throws(()=>pacote(linha('1760412345678'), 'test.sql'))
  const sha='acb12e'.repeat(9)+'123456789e'
  const files=['progress.jsonl','test.sql']
  const git=files.map(f=>':000000 100644 '+old+' '+hash+' A\0'+f+'\0').join('')
  const diff=files.map((f,i)=>'diff --git a/'+f+' b/'+f+'\nnew file mode 100644\nindex '+old+'..'+hash+'\n--- /dev/null\n+++ b/'+f+'\n@@ -0,0 +1 @@\n+'+(i?'-- Source: cases.json SHA256 '+sha:JSON.stringify({source:'cases.json',sha256:sha}))+'\n').join('')
  assert.equal(filtro.validarDiff(diff,git),diff)
  assert.throws(()=>filtro.validarDiff(diff.replace('cases.json','other.json'),git))
})
