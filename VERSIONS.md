# Histórico do Reversa AZ

O [framework original Reversa](https://github.com/sandeco/reversa) foi criado por [Sandeco](https://github.com/sandeco). As versões abaixo descrevem a distribuição independente Reversa AZ.

## v8.20.2

[Referências oficiais para revisão](payload/.reversa/central/README.md#referências-oficiais-8202). Um hash com nove algarismos seguidos podia bloquear o lock de uma atualização. As expressões de proteção também podiam ser confundidas com ordens. O monitor agora aceita referências locais a commits aprovados pelo operador e confere a origem, a tag, o manifesto, o caminho e os bytes. A comparação integral, seu digest, as reservas e o orçamento permanecem iguais.

**Migração.** Atualize o monitor e o adaptador juntos, inclusive nas cópias externas. Não há migração de fila nem cadastro automático de confiança. Informe as versões de origem e destino com `--oficial` na consulta, na autorização e na execução agendada que precisar delas. Sem essas referências prevalece a inspeção conservadora. Não reinicie uma chamada pendente nem altere o candidato para instalar o monitor.

## v8.20.1

Corrige o falso positivo `AZ_ORDEM` nos rótulos de auditoria em Markdown, incluindo `## Veredito`. A conferência distingue linhas literais de relatório de ordens ao revisor. A revisão continua recebendo a comparação completa, sem alterar o digest nem retirar a documentação. A filtragem de dados protegidos continua obrigatória.

**Migração.** Atualize o adaptador e os monitores externos antes de retomar. Não há migração da fila. Um bloqueio anterior ao envio permite [reexaminar o mesmo pedido](payload/.reversa/central/README.md#relatórios-e-retomada-8201) sem criar outro candidato ou substituir provas. A nova versão não dá consentimento para chamadas. Preserve resultados, tentativas e reservas existentes.

## v8.20.0

[Revisões grandes](payload/.reversa/central/README.md#revisões-grandes-820) usam o pacote inteiro até 512 KiB. Acima de 256 KiB a autorização precisa incluir a contagem exata de chamadas. Pacotes maiores que 512 KiB passam por partes completas e conferência global. As prévias continuam em 64 KiB. O monitor reconhece literais reservados em testes, registra esperas, bloqueios e uso informado pelas ferramentas e pode indicar revisão independente local por política expressa.

**Migração.** Pause o agendamento e confira tentativas abertas antes de atualizar. Atualize os leitores, monitor externo e adaptador em todas as máquinas antes de habilitar revisões grandes. Monitores antigos contam uma reserva como uma única chamada. Preserve adesões, retornos e a fila. O JSON ganha campos opcionais. Não há mudança de permissões, ativação automática de política local ou autorização para repetir uma chamada.

## v8.19.0

[Consultas em memória e encerramento](payload/.reversa/central/README.md#consulta-e-encerramento-819) reduzem a criação de temporários. O ciclo avisa sobre revisões e CI sem entrega e sugere conferir a causa após reprovações repetidas. A leitura individual identifica provas confirmadas, o diagnóstico mede retrabalho e o relatório de espaço é somente leitura.

**Migração.** Não há reescrita de tarefas. As consultas de ciclo, espera e parada usam resumo por padrão. Para a saída extensa, defina `"resumo":false`. A leitura individual e os tempos ganham campos. Atualize os consumidores de JSON estrito e os módulos da Central juntos, inclusive o adaptador de revisão externo. Preserve fila, reservas e conciliações em curso. O novo leitor requer uma referência Git local conferida com os objetos disponíveis na máquina. O procedimento anterior continua disponível. A versão não agenda serviços, não limpa cópias automaticamente e não concede novas permissões.

## v8.18.0

O operador pode [pedir que uma conversa assuma a tarefa de outra](payload/.reversa/central/README.md#troca-pedida-pelo-operador-818), entre ferramentas diferentes e mesmo com a anterior ativa. `puxar.mjs` localiza pelo assunto, troca a titular numa única gravação e cria pasta e ramo próprios com o trabalho que ainda não foi salvo. A pasta antiga não é alterada. A troca exige um pedido inédito do operador e só espera uma integração em curso, uma revisão da CLI sem desfecho ou um efeito externo declarado.

O `ponto` de retomada agora exige `decisoes` e vale também nos relatos de progresso de tarefas com `pedidos`. `ciclo.pontos` lembra as reservas sem ponto novo há mais de 30 minutos. A retomada comum de uma conversa fechada mantém os prazos, mas agora também espera um efeito externo declarado, recusa uma confirmação já usada e deixa a nova titular responsável quando nenhum `executor` é indicado. Numa auditoria de produto, `executor` é obrigatório. Uma sugestão aprovada antes de qualquer retomada pode ser decidida de novo pelo operador.

Sem reescrita da fila. **Clientes anteriores recusam a fila inteira se encontrarem `imediato`, `copia`, `efeito` nos sinais, uma sugestão decidida de novo ou uma auditoria de produto que trocou de auditor.** Atualize antes o monitor externo e todas as cópias em uso. Um relato no formato antigo é recusado com a lista do que falta.

Limites conhecidos: a Central não desliga o agente anterior nem impede ações dele fora dela, como um push. Um efeito externo só segura a troca se foi declarado. Se a pasta antiga está em outro computador, só vem o que está no ramo publicado. Acima de 2.000 arquivos novos ou 500 MB, os arquivos novos ficam na pasta antiga e o comando avisa. Submódulos e repositórios dentro da pasta não são copiados.

## v8.17.0

Cada conversa fica no [escopo pedido nela](payload/.reversa/central/README.md#escopo-retomada-e-ritmo-817). O pedido e o ponto de retomada ficam gravados, o fecho exige declarar as pendências e a busca é pelo assunto. Uma conversa fechada pode ser retomada por outra após aviso, espera e conferência. `publicar.mjs` junta gravações e resolve disputas, `pesado.mjs` limita os comandos demorados e o rito expresso atende pedidos simples. O monitor roda em prioridade normal e informa o tipo da falha.

Sem reescrita da fila. Tarefas em andamento continuam com a titular atual. **Novas entradas exigem `pedido` e novos fechos exigem `pendencias`.** Clientes anteriores leem esses campos, mas recusam a fila se encontrarem `retomar`, um aviso substituído, `expresso` ou um parecer transcrito com prova diferente da resposta. Atualize o monitor externo e as cópias em uso antes desses recursos. As cópias externas do monitor seguem com os mesmos arquivos. No Windows, a gravação espera até dois segundos quando outro programa segura o arquivo. `publicar.mjs` exige Git 2.36 ou mais novo. Em uma versão anterior ele para antes de enviar e informa o motivo.

Limites conhecidos, anteriores a esta versão: uma tarefa antiga sem titular e sem `pedidos` ainda aceita `reserva` direta de qualquer conversa, embora `--ciclo` responda “Fora do pedido desta conversa”. `check.mjs`, `monitor.mjs` e `vigia.mjs` não executam quando chamados por uma junção de pastas. Use o caminho real. Limites desta versão: se o aviso de retomada chegar logo depois da reserva de consumo, o modelo não é chamado, mas a tentativa conta no dia e pede conciliação. A troca automática para a rota alternativa conta como atividade da titular: repita o `pedir` depois de 15 minutos. Uma aprovação contestada em versão anterior, ainda sem `relato`, só é cancelada na retomada: a própria titular que a contestou ainda pode transcrevê-la e registrar o `retorno`, como antes. Se já havia `relato`, a saída é a retomada por outra conversa. Uma fila editada à mão que repita a chave de uma ação já indicada é recusada na leitura.

## v8.16.0

O operador pode [autorizar na conversa](payload/.reversa/central/README.md#vagas-autorizadas-na-conversa-816) até 15 subagentes de desenvolvimento. O padrão continua em quatro. O pedido fica registrado na reserva e vale só para aquela conversa. Auditores, revisões pela CLI e conflitos não mudam. Sem migração da fila. Clientes anteriores leem as novas reservas e mantêm o limite de quatro nas suas.

## v8.15.0

Um parecer técnico inconclusivo agora informa o [motivo](payload/.reversa/central/README.md#motivo-de-uma-inconclusão) por um código de uma lista fechada: `contexto`, `escopo`, `requisito`, `duvida`, `injecao` ou `erro`. O código vem na mesma resposta da CLI, sem outra chamada. Nenhum texto recebido é gravado ou exibido. A resposta antiga continua aceita. Orçamento, vagas, alternativa e conciliação não mudam. Sem migração da fila. Atualize também as cópias externas do monitor e do adaptador, juntas. Tentativas anteriores não recebem motivo.

## v8.14.2

O [filtro técnico](payload/.reversa/central/README.md#filtro-do-parecer-técnico) preserva ponto e vírgula entre orações, percentuais, soma, igualdade e crases ao redor de referências exatas. O filtro examina fragmentos separados por operadores e mantém o bloqueio de dados sensíveis, links, ordens e contradições. A opinião geral não muda. Atualize também as cópias externas do monitor e do adaptador. A atualização não reabre pedidos nem repete chamadas. Mantenha o protocolo de conciliação da 8.14.1.

## v8.14.1

**Substitua a 8.14.0 pela 8.14.1**, inclusive nos monitores externos. Na 8.14.0, a entrega podia reiniciar a leitura depois de esgotar as duas releituras ou encontrar um histórico inválido. Agora, se a leitura falhar antes ou depois do envio da resposta à Central, o monitor interrompe a entrega e indica `reconciliar`. Confira a reserva e a eventual resposta remota antes de prosseguir. Não há migração da fila, novo aceite ou mudança de vagas e orçamento.

## v8.14.0

O [paralelismo de revisões](payload/.reversa/central/README.md#revisões-técnicas-em-paralelo-811) aceita `--vagas sem-teto` por escolha explícita. O padrão permanece em dez vagas por CLI. O orçamento diário e os aceites não mudam. Quando outro processo avança a Central, o monitor pode reler a fila duas vezes e exige um histórico íntegro e estável. Atualize também as cópias externas. Clientes 8.13.3 mantêm o limite numérico. Use a versão nova para configurar vagas e iniciar revisões. Sem migração da fila.

## v8.13.3

O [filtro de pareceres técnicos](payload/.reversa/central/README.md#filtro-do-parecer-técnico) reconhece referências e medidas em contexto. O diagnóstico distingue uma resposta inconclusiva de uma justificativa incerta ou contraditória. Uma reprovação filtrada preserva o marcador local e pode registrar o código da regra. A retomada revalida o retorno salvo sem reenviar o material. Atualize o monitor externo junto com o perfil. Não há migração da fila, reescrita de pareceres nem reconstrução de motivos anteriores.

## v8.13.2

O filtro de pareceres técnicos descarta identificadores extraídos de texto SQL entre delimitadores de dólar, expressões regulares e prosa em Markdown. Em caso de dúvida, cite o nome exato do arquivo alterado, sem o caminho. Atualize o monitor externo junto com o perfil. A fila permanece intacta e as tentativas anteriores não são reenviadas.

## v8.13.1

O parecer técnico aceita nomes de arquivos SQL com prefixo de quatro dígitos e identificadores com sublinhado quando a referência exata consta no diff e passa pelos filtros de segurança. A regra também vale ao recuperar um parecer. Atualize o monitor externo junto com o perfil. Não há migração da fila nem reenvio de tentativas anteriores.

## v8.13.0

[Coordenação e execução](payload/.reversa/central/README.md#coordenação-813) separadas nas novas reservas do Codex e do Claude Code. O ciclo sugere despachos e modelos após a conferência dos retornos. As sessões preservam o histórico, as reservas existentes e a revisão independente. Gemini CLI, Antigravity e OpenCode mantêm a escolha de modo. Releia os guias atualizados na próxima transição segura.

## v8.12.0

[Fluxo rápido](payload/.reversa/central/README.md#ritmo-da-execução-812) com saída compacta opcional, entregas para conferir antes da espera, tempos por etapa e publicação atômica de relato e recibo no modo direto. Histórico e autorizações compatíveis, sem migração da fila. Recarregue as instruções e os módulos juntos. Não há aceite automático nem alteração de filtros, capacidade ou agenda.

## v8.11.0

Revisões técnicas independentes podem compartilhar a mesma CLI. O monitor distribui o lote autorizado, com até dez chamadas por plataforma por projeto. Configure de uma a dez vagas em cada máquina com `--modo paralelismo --vagas 10`. Atualize os monitores externos. Sem migração de fila, novos aceites ou alteração do orçamento diário. Consulte as [regras de concorrência](payload/.reversa/central/README.md#revisões-técnicas-em-paralelo-811).

## v8.10.1

Compatibilidade com o aviso de isolamento da CLI do Codex 0.179.0. O adaptador aceita o campo adicional `severity` somente com o valor `warning` no aviso conhecido antes do turno. Os demais erros continuam bloqueados. Sem migração de fila. Atualize também os monitores externos.

## v8.10.0

Modelos de revisão por projeto e por aceite técnico. A Central diferencia o ID solicitado do ID informado pela CLI. Divergências bloqueiam aprovações e preservam reprovações. Sem migração de fila. Atualize o monitor externo de cada máquina antes de selecionar modelos. Aceites anteriores continuam com as escolhas originais.

## v8.9.7

Guarda localmente uma categoria por tentativa que exige conciliação. Atualize também o monitor externo. Não reconstrói motivos perdidos nem libera reservas anteriores.

## v8.9.6

Preserva indícios de negativa se a entrada for interrompida e exige conciliação em caso de falha de limpeza. Atualize o monitor externo.

## v8.9.5

Recusa respostas de tipo inválido ainda no envelope e preserva indícios de reprovação para conciliação. Atualize o monitor externo.

## v8.9.4

Leitura de pareceres técnicos com aviso estrito de isolamento, formato alinhado ao validador e diagnóstico sanitizado por tentativa. Atualize o monitor externo junto com o perfil.

## v8.9.3

O filtro para revisão técnica compara índices com os objetos do Git e distingue estruturas de código de contatos. O envio conserva a comparação integral. O limite e a autorização exata continuam obrigatórios. Atualize o monitor externo junto com o perfil.

## v8.9.2

O aceite técnico inicia a CLI para a reserva exata. A agenda recupera pendências. As cinco ferramentas podem solicitar revisão por Codex ou Claude. A opção explícita `--limite sem-teto` preserva a contagem sem bloquear o dia. Permanece o limite já configurado nos projetos existentes. Atualize também o monitor externo antes de adotar a opção.

## v8.9.1

Atualização recomendada para todos os monitores 8.9.0. Uma reprovação explícita com justificativa filtrada exige conciliação e nunca dispara a alternativa. A justificativa permanece privada. Atualize também a cópia externa do monitor.

## v8.9.0

Revisão técnica com reserva, SHA, requisitos e diff. Alternativa independente em caso de indisponibilidade ou espera sem início. As adesões 8.7 e 8.8 conservam três tentativas diárias e somente opiniões até configuração local explícita. Atualize também a cópia externa do monitor. Nenhuma migração de fila ou aprovação automática.

## v8.8.0

Perguntas com justificativa e recomendação, continuação entre tarefas, reconferência técnica aos 60 segundos e alertas de inatividade. Preserve os dados anteriores. Atualize os quatro módulos e os guias em conjunto. Uma cópia externa do monitor exige atualização verificada separada. Não há agendamento ou consumo adicional de modelos na instalação.

## v8.7.1

O monitor mantém recusas e pausas na tarefa correspondente e continua atendendo as demais opiniões autorizadas. A pausa global e a extração exclusiva continuam bloqueando a fila.

## v8.7.0

O monitor local é opcional por projeto e atende Codex e Claude Code. Com autorização explícita, gera pareceres apenas para pedidos de opinião sobre um artefato verificado. A instalação e a atualização entregam os módulos sem iniciar o monitor nem configurar um serviço. A fila existente e as permissões locais permanecem intactas. Use o diagnóstico e o assistente da mesma versão.

## v8.6.0

O assistente offline oferece criação privada, conexão a projeto existente e instalação local. O diagnóstico identifica remotos com outro nome para evitar duplicação. Cada pedido distingue confirmação do destino, envio revisado, primeira Central e reconexão. A página não grava no GitHub. Use o diagnóstico da mesma versão. Não há migração da fila ou da política de acesso.

## v8.5.1

Capacidade por conversa. Quatro vagas de desenvolvimento e três de auditoria de produto. As reservas, a detecção de conflito e a extração exclusiva continuam abrangendo a fila inteira. Sem migração dos registros. Sessões anteriores podem esperar por vagas de outras conversas até recarregar o pacote. Atualize os módulos juntos entre etapas e preserve as reservas.

## v8.5.0

Primeira edição pública. Inclui o assistente de primeiro acesso, as skills, o instalador, o diagnóstico e o motor da Central. A distribuição não inclui dados de projetos. O diagnóstico e a criação da Central recusam a origem do framework. A Central compartilhada exige um repositório privado próprio.

**Atualização.** Use `node bin/reversa-az.mjs update --target <pasta>` em uma cópia separada e revise a simulação antes de aplicar. Por compatibilidade, o nome `.reversa/reversa-pro.lock.json` e os delimitadores `REVERSA PRO` continuam válidos. Não renomeie esses arquivos ou edite os blocos gerenciados. Centrais vazias antigas continuam reconhecidas. Gere o relatório de diagnóstico com a mesma versão do assistente.

A política de impacto permanece em 8.3. Quem ainda utiliza sessões da 8.2 deve [coordenar a atualização](docs/instalacao.md#migrar-todas-as-sessões-para-a-830). Não há atualização automática dos projetos.
