🛡️ GATE TDD — MODO LEVE (reversa-tdd; autoridade: .agents/skills/reversa-tdd/SKILL.md)

Antes da primeira linha de produção, UMA linha no chat ou no progress.jsonl:

  tdd: <forma> — <onde mora>      ou      sem teste: <motivo>

  Obrigatório:  conserto de defeito → reprodução VERMELHA
                regra de negócio    → teste que falha primeiro
                refator c/ muitos chamadores → ponte nas suítes tocadas (A/B, sem editar teste)
  Dispensado:   tela · layout · texto · config · cola sem lógica pura → declare e siga

Prova = comando + contagem final, uma vez (sem transcrição literal).
Rode as suítes tocadas e as verificações exigidas pelo projeto.
Não coube? Quebra DECLARADA no requirements.md.
