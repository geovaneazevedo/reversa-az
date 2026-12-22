import test from "node:test";
import assert from "node:assert/strict";
import { restricaoFila } from "../payload/.reversa/central/rito.mjs";

const audit = { avaliacao: "produto", rodada: 1, origem: "Operador", prova: "pedido/123" };
function slot(autor, id, auditor = false) {
  return { autor, executor: "agent-" + id, refs: { worktree: "dir-" + id, branch: "branch-" + id, sha: "a".repeat(40) },
    ...(auditor && { auditoriaProduto: audit }) };
}
function check(abertas, autor, auditor = false, extra = {}, exclusiva) {
  const r = slot(autor, "next", auditor);
  const task = { rito: 3, tipo: "comando", etapa: "resultado", id: "next", refs: r.refs, responsavel: r.executor };
  return restricaoFila({ abertas, exclusiva }, task, { tipo: "reserva", etapa: "resultado", ...r, ...extra }, extra.sessaoDestino ?? autor);
}
const busy = Array.from({ length: 5 }, (_, i) =>
  Array.from({ length: 7 }, (_, j) => slot("chat-" + i, i + "-" + j, j >= 4))).flat();

test("cinco conversas com 35 reservas deixam outra conversa desenvolver e auditar", () => {
  for (const audit of [true, false]) assert.equal(check(busy, "sexta", audit), undefined);
});
test("mesma conversa bloqueia quinto desenvolvimento e quarta auditoria separadamente", () => {
  for (const audit of [true, false]) {
    assert.ok(check(busy, "CHAT-1", audit));
    assert.equal(check(busy.filter(r => r.executor !== "agent-1-" + (audit ? 4 : 0)), "chat-1", audit), undefined);
  }
});
test("uma retomada mede a capacidade da nova titular", () => {
  assert.equal(check(busy, "", false, { evento: "assumir", sessaoDestino: "sexta" }), undefined);
  assert.ok(check(busy, "", false, { evento: "assumir", sessaoDestino: "chat-1" }));
});
test("fila sem identidade, exclusividade e conflitos continuam protegidos", () => {
  assert.ok(check(busy, ""));
  assert.ok(check(busy, "sexta", false, {}, "outro"));
  assert.match(check(busy, "sexta", false, { executor: "agent-4-6" }), /executor ativo/);
  for (const key of ["branch", "worktree"]) {
    const r = slot("outra", "z");
    r.refs[key] = slot("sexta", "next").refs[key];
    assert.match(check([...busy, r], "sexta"), /reservado/);
  }
});

test('8.11 duas conversas podem reservar a mesma CLI, sem duplicar candidato ou confundir executor humano', () => {
  function item(id) {
    const refs = {sha:id.repeat(40),branch:'test-'+id,worktree:'demo/'+id}
    const titular={autor:'chat-'+id,plataforma:'codex'},destino={autor:'az89-claude',plataforma:'claude'}
    const p={...titular,chave:'pedido-'+id,tecnico:true,destino,sha:refs.sha}
    const colaboracao={titular,pedidoTecnico:p.chave,pedidos:[p],arquivos:[id],modulos:[]}
    const reserva={tipo:'reserva',etapa:'revisao',pedido:p.chave,autor:titular.autor,plataforma:'claude',
      executor:destino.autor,acesso:{leitura:true,escrita:false,git:'dispensado',testes:'dispensado'}}
    return {tarefa:{id,refs},atual:{colaboracao},reserva}
  }
  const a=item('a'), b=item('b')
  const fila={itens:new Map([['a',a],['b',b]]),abertas:[{...a.reserva,refs:a.tarefa.refs}]}
  const tentar=(extra={})=>restricaoFila(fila,b.tarefa,{...b.reserva,...extra})
  assert.equal(tentar(),undefined)
  assert.ok(tentar({pedido:'incorreto'}))
  assert.ok(tentar({acesso:{leitura:true,escrita:true}}))
  assert.ok(tentar({plataforma:'codex'}))
  b.tarefa.refs.sha=a.tarefa.refs.sha
  b.atual.colaboracao.pedidos[0].sha=b.tarefa.refs.sha
  assert.ok(tentar())
  b.tarefa.refs.sha='b'.repeat(40)
  b.atual.colaboracao.pedidos[0].sha=b.tarefa.refs.sha
  b.tarefa.refs.worktree=a.tarefa.refs.worktree
  assert.ok(tentar())
  b.tarefa.refs.worktree='demo/b'
  fila.abertas[0].executor='humano'
  assert.ok(tentar({executor:'humano'}))
})
