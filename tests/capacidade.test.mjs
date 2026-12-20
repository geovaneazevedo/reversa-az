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
