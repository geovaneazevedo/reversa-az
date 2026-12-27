# Instalar e atualizar o Reversa AZ

Este guia explica como instalar a distribuição independente Reversa AZ. O framework original é o **[Reversa, criado por Sandeco](https://github.com/sandeco/reversa)**. Consulte a [documentação original](https://sandeco.github.io/reversa/pt/) e os [créditos e avisos de licença](../THIRD_PARTY_NOTICES.md).

Use Node.js 22.14 ou superior e Git. Execute os comandos na raiz de uma cópia confiável da distribuição, separada do projeto. O instalador usa apenas módulos nativos do Node e Git local. Dispensa npm, rede e credenciais.

## Antes de ter as ferramentas

Baixe o arquivo `primeiro-acesso.html` da versão aprovada do Reversa AZ. Se já tiver a distribuição verificada, abra [o arquivo da raiz](../primeiro-acesso.html) diretamente no navegador. A página e `bin/diagnostico.mjs` ficam na distribuição, fora de `payload/`. Nunca copie esses arquivos por cima do produto.

Escolha **Criar repositório privado**, **Conectar repositório** ou **Somente local**. Os dois primeiros caminhos incluem a configuração da Central e a conferência em duas conversas. Você pode começar localmente e voltar à Central depois. Em cada etapa, revise o pedido e cole-o no cliente escolhido. Se o navegador bloquear a cópia, use o menu do dispositivo no texto selecionado. A página não inicia agentes, recebe respostas automaticamente nem guarda o progresso ao recarregar.

Confira `git --version` e `node --version`. Se faltarem, aprove a instalação das ferramentas pelos canais oficiais do sistema, reabra o terminal e confira novamente. A distribuição é pública. A Central de cada projeto continua privada. Antes de executar scripts, confira a origem, a tag, o checkout limpo e o SHA completo por canal independente. Só então rode `node tools/manifest.mjs --check`. O manifesto cobre o conteúdo instalado. O HTML e os comandos dependem da procedência da distribuição. Veja [como obter a versão](../README.md#baixar-uma-versão-aprovada).

## Escolher como conectar o projeto

A página prepara os pedidos. O agente local executa somente as etapas que você autorizar. Use o relatório da **pasta escolhida** e confira novamente o destino antes de cada operação. Se só houver um remoto com outro nome, o diagnóstico aponta conflito. Não apague nem renomeie conexões para contornar o aviso.

### Criar repositório privado

1. Confira Git, conta do GitHub, permissão de criação e pasta. Em pasta nova, confira se ela pertence a algum repositório pai antes de propor `git init`. Instale o pacote conforme o plano revisado e defina a política de edição do projeto.
2. Sem `origin`, a ausência de vínculo local não prova que o projeto não existe no GitHub. Confirme o proprietário, o nome disponível e a intenção de iniciar um repositório novo. Após autorização para esse destino, use `gh repo create "dono/projeto" --private` sem enviar arquivos. Nunca use a distribuição como destino. Se o resultado ficar incerto, confira o GitHub antes de repetir.
3. Verifique nome, privacidade e acesso de escrita no GitHub. Siga a etapa de conexão abaixo. Peça autorização para adicionar a origem separadamente da autorização de criação.

### Conectar repositório

Confirme o repositório e a conta com o operador. Se a pasta ainda não tiver um remoto, compare os históricos local e remoto e apresente a proposta `git remote add origin "https://github.com/dono/projeto.git"`. Só execute com a URL revisada e aprovada. Se houver projeto remoto com conteúdo e a pasta local estiver vazia, prefira cloná-lo em pasta separada antes da instalação. Com histórico divergente, pare para conciliar. Com `origin` existente, confira as URLs de busca e envio e preserve o vínculo. Nunca force o envio.

Para um repositório privado vazio, confirme a branch padrão, examine o `.gitignore`, os arquivos preparados e todos os commits que seriam enviados. Evite inclusão em massa. Não envie segredos, arquivos de ambiente com chaves, credenciais, caches ou builds. Se houver segredo no histórico, interrompa a publicação e trate a exposição antes de prosseguir. Mostre a lista sanitizada de arquivos. Peça autorização separada para o commit se necessário e para o envio do histórico revisado. Confira o commit na branch padrão remota antes de inicializar a Central.

Nos dois modos com GitHub, [confira a Central](#conferir-uma-central-privada) e obtenha um relatório atualizado. Se a referência já existe, preserve-a e confira duas sessões. Só na primeira criação, com ausência esperada e confirmada, simule, confirme o destino e solicite autorização para [iniciar a Central](#iniciar-uma-central-privada-opcional). Verifique a referência após a criação, reimporte o diagnóstico e confira as duas sessões.

### Somente local

Use o Git e o Node.js com a distribuição já conferida. Dispensa GitHub, login e primeiro commit. Para ativar a coordenação entre conversas depois, volte ao assistente, escolha um dos dois caminhos com GitHub e faça novo diagnóstico. A troca de modo limpa as marcações manuais.

## Diagnóstico

Na distribuição verificada, substitua o caminho pela raiz Git real do projeto. O comando só lê o ambiente local, inclusive a versão de `gh` se disponível e a configuração de `origin`. Não consulta o GitHub por padrão, não instala nem grava um arquivo.

```sh
node bin/diagnostico.mjs --target "../meu-projeto"
```

O comando escreve um objeto JSON na saída padrão. Para importá-lo, salve somente o JSON como um arquivo novo `.json` em UTF-8 fora do projeto e da distribuição. Use **Importar relatório**. Não inclua a linha de comando, caminhos, nomes, URLs, logs, códigos ou credenciais. A página aceita até 4 KiB com `schema` igual a `reversa-az/1`, `versao` igual a `8.20.1` e os doze campos abaixo, sem extras ou duplicatas.

| Campos | O que conferir |
|---|---|
| `git`, `node`, `gh` | Ferramentas locais. A falta de `gh` não impede o uso local. |
| `projeto`, `pacote`, `instalacao`, `politica` | Raiz Git, manifesto, plano do instalador e formato da configuração. Uma política válida pode bloquear toda edição. |
| `remoto` | Compatibilidade local de `origin`. |
| `login`, `privado`, `commit`, `central` | Conferência opcional no GitHub. Ficam pendentes no diagnóstico local. |

Leia cada estado mesmo com saída zero. `ok` indica a verificação daquele item, `ausente` indica falta, `pendente` exige nova conferência e `conflito` exige investigar a divergência antes de alterar algo. Uma instalação pendente pode ter atualização disponível. Se faltar Node, confira os itens manualmente e deixe em aberto o que não verificou. Nunca preencha resultados por suposição.

A importação válida substitui as marcações. A página permite completar pendências manualmente e distingue essas declarações das respostas importadas. Após corrigir uma ausência ou conflito, gere e importe novo JSON. Um arquivo recusado mantém os resultados anteriores. O relatório não identifica o projeto, a data nem a autoria. Reconfira o destino, o SHA e as evidências antes de qualquer decisão.

## Instalação por projeto

Escolha a raiz real do repositório Git de destino. Se a pasta for nova, inicialize o repositório com `git init "../meu-projeto"`. O primeiro commit pode ficar para depois da instalação local.

```sh
node bin/reversa-az.mjs install --target "../meu-projeto"
node bin/reversa-az.mjs install --target "../meu-projeto" --apply
node bin/reversa-az.mjs status --target "../meu-projeto"
git -C "../meu-projeto" status --short
```

O primeiro comando simula. Revise o plano antes de executar o segundo. Os sinais `+`, `~` e `-` indicam criação, edição e remoção. O status compara a instalação com esta distribuição e sempre opera em leitura. A saída 0 indica um plano válido ou aplicação concluída. A saída 1 indica conflito ou erro.

Revise as alterações e versione no projeto o lock `.reversa/reversa-pro.lock.json` junto com os arquivos instalados. Confira se o Git do projeto ignora algum deles. A instalação não cria commit, não envia código e não inicia a Central remota.

As permissões são próprias de cada projeto. Se faltar `.reversa/reversa-config.json`, defina a política local antes de permitir edições do legado. Este exemplo mantém as edições do legado bloqueadas.

```json
{ "version": 1, "allowLegacyEdits": false }
```

As opções **Bloqueada** e **Caminhos limitados** em **Projeto** mudam apenas o pedido. Preserve a política existente. Sem política válida, mantenha a edição bloqueada. Para propor acesso limitado, use apenas caminhos relativos aprovados em `allowedPaths` não vazio. Com `allowLegacyEdits` verdadeiro, omitir a lista ou deixá-la vazia libera todo o projeto.

O instalador não altera essa configuração nem transfere estado, fila, credenciais ou permissões de outro projeto. Cada destino mantém seu próprio lock.

## Atualização e conflitos

Na [8.20](../payload/.reversa/central/README.md#revisões-grandes-820), pause o agendamento antes da troca e preserve as tentativas em andamento. Atualize os leitores, publicadores e monitores externos em todas as máquinas antes de autorizar séries. Uma versão antiga contabiliza apenas uma chamada e pode repetir uma tentativa bloqueada. Confirme a integridade e o estado de cada cópia antes de retomar.

Na [8.19](../payload/.reversa/central/README.md#consulta-e-encerramento-819), os consumidores da saída completa do ciclo devem pedir `"resumo":false`. Atualize o leitor, os guias e os adaptadores em conjunto. A atualização não apaga cópias ou temporários existentes.

Substitua a 8.20.0 pela 8.20.1. Atualize os guias e scripts da Central juntos, inclusive o monitor externo de cada máquina. Se uma entrega ficou sem confirmação, confira o registro remoto e preserve qualquer retorno local. A atualização não autoriza reenviar o pedido. As adesões conservam o limite numérico. Use o monitor atualizado para novas revisões e para escolher o [paralelismo sem teto](../payload/.reversa/central/README.md#revisões-técnicas-em-paralelo-811). Na próxima transição segura de cada sessão aberta, releia as instruções instaladas e confira a [coordenação](../payload/.reversa/central/README.md#coordenação-813). Preserve reservas em andamento. No Codex e no Claude Code, delegue as novas etapas a subagentes reais. Se a ferramenta não puder delegar, informe o impedimento. Não assuma a tarefa de outro executor.

A partir da nova distribuição, simule e revise antes de aplicar.

```sh
node bin/reversa-az.mjs update --target "../meu-projeto"
node bin/reversa-az.mjs update --target "../meu-projeto" --apply
node bin/reversa-az.mjs status --target "../meu-projeto"
```

A repetição com o mesmo pacote íntegro resulta em zero alterações. O instalador compara `VERSION`, `manifest.json` e `.reversa/version`, verifica SHA-256 de texto UTF-8 normalizado para LF e aceita checkouts CRLF. O manifesto detecta divergências de conteúdo. A confiança na origem da distribuição continua necessária.

- Os arquivos gerenciados incluem skills Reversa em `.agents/skills/`, cinco modelos do Forward em `.reversa/templates/`, arquivos Markdown e MJS em `.reversa/central/` e a versão instalada.
- Em `AGENTS.md`, `CLAUDE.md` e `GEMINI.md`, o lock cobre o bloco entre `<!-- BEGIN REVERSA PRO -->` e `<!-- END REVERSA PRO -->`, inclusive. Mantenha instruções locais fora dele. Se o pacote retirar um bloco, o arquivo de instruções permanece.
- O plano recusa downgrade, links, colisões, alterações ou ausências de arquivos gerenciados, marcadores inválidos e lock inconsistente. Ele só remove arquivos obsoletos cujo hash ainda coincide com o registro anterior.

Em caso de conflito, confira o caminho indicado e compare com o último commit do projeto. Preserve personalizações fora dos trechos gerenciados e restaure a versão conhecida do lock e dos arquivos correspondentes. Rode a simulação outra vez. Um arquivo preexistente sem lock exige conciliação manual.

Evite gravações concorrentes. Uma falha de E/S recuperável aciona a reversão dos conteúdos em ordem inversa. Se o processo for encerrado abruptamente ou a reversão ficar incompleta, confira o diff e recupere os arquivos afetados a partir da cópia anterior. O instalador não mantém cópias persistentes.

## Migrar todas as sessões para a 8.3.0

A transição de entrada atribui a política 8.3 às novas implementações. Clientes da 8.2.0 recusam registros com essa marca. Atualizar um projeto em um computador deixa as demais cópias e os processos já abertos na versão anterior.

1. Combine a troca com as titulares antes de criar novas tarefas. Suspenda as escritas na fila durante a troca e encerre os vigias ativos. Confira a identidade do repositório, o SHA do pai da fila e o histórico naquele ponto. Registre tarefas e reservas em curso. Um JSON isolado não comprova que a tarefa já existia.
2. Ensaie a atualização em cópia isolada. Confira a simulação, o diff, o lock, as instruções locais, as permissões e o histórico. Repita a atualização e confira que o plano contém zero alterações. Valide a leitura da fila em uma pasta temporária com módulos confiáveis.
3. Aplique a versão aprovada a todas as cópias de trabalho autorizadas. Atualize juntos `check.mjs`, `transition.mjs`, `rito.mjs` e `colaboracao.mjs` nas cópias temporárias de leitura e escrita. Reabra as sessões com os guias atualizados, inclusive nos clientes que só consultam a caixa. Confira `.reversa/version` e `status` em cada instalação. Reinicie apenas os vigias autorizados.
4. Releia a caixa completa e confira o pai da fila, a titularidade e as reservas antes de retomar. Se a posição mudou, concilie o histórico. Confirme a atualização de todos os leitores e escritores antes de permitir entradas novas. Mantenha as regras originais de tarefas anteriores. Só substitua recursos após encerrar a reserva vigente.

Se precisar recuar, suspenda novas entradas e mantenha os leitores compatíveis. Preserve o histórico, as marcas de versão e as reservas. O instalador recusa downgrade. Consulte o [guia de análise de impacto](../payload/.reversa/central/README.md#análise-de-impacto) para conferir os limites da declaração.

## Conferir uma Central privada

Confirme a conta, o dono e o projeto exatos antes de autorizar a consulta. Confira `gh --version` e, com permissão de rede, `gh auth status`. Se faltar login, faça você mesmo `gh auth login --web` no terminal e conclua no navegador. Nunca envie senhas, códigos ou tokens ao agente. Repita a conferência.

Só com autorização específica para consultar esse projeto, acrescente `--github`. O diagnóstico usa a API do GitHub.com em leitura para conferir a conta, o destino privado, o commit na branch padrão e a referência da Central. Não cria recursos.

```sh
node bin/diagnostico.mjs --target "../meu-projeto" --github
```

Com leitura remota autorizada, reconfirme na raiz do projeto com `git ls-remote --exit-code --refs origin refs/heads/codex/reversa-central`. Se encontrar a referência, consulte a Central existente sem reinicializar. Código 2 indica ausência. Ao trocar de computador ou reconectar, investigue uma ausência inesperada. Falha de rede ou acesso não confirma ausência. Só avalie a primeira criação com ausência esperada e confirmada, conta com escrita e pré-requisitos conferidos. Criar o repositório, fazer commit, enviar código e criar a Central exigem decisões separadas.

Em **Sessões**, escolha o cliente para **Sessão A** e **Sessão B** e cole cada pedido em uma conversa distinta. Confirme identificadores livres e diferentes, mesmo no mesmo cliente. Com autorização, leia a caixa completa nas duas sem enviar avisos nem assumir tarefas. Confira o SHA da referência antes e depois de cada leitura. Marque a comparação somente se projeto e SHA estável coincidirem. Se mudar, repita ambas as leituras. O JSON não comprova essas consultas.

## Iniciar uma Central privada opcional

Use somente com autorização para criar a branch remota do projeto. É preciso ter um remoto `origin` único no GitHub.com, URLs de busca e envio idênticas, repositório privado com pelo menos um commit na branch padrão e GitHub CLI (`gh`) autenticado com acesso de escrita. O remoto do próprio framework é recusado.

```sh
node bin/init-central.mjs --target "../meu-projeto"
node bin/init-central.mjs --target "../meu-projeto" --apply --repo organizacao/meu-projeto
```

Substitua o exemplo pelo proprietário e nome exatos. A simulação consulta apenas o Git local. Com `--apply` e `--repo`, o comando confirma o destino e a privacidade via GitHub antes da criação. Ele cria `refs/heads/codex/reversa-central` com um commit sem pais contendo apenas o marcador estático `.reversa/central/README.md`. Não copia arquivos locais nem o histórico do projeto.

Se a referência já existe, o comando para sem atualizá-la. Se a conexão falhar durante a criação, confira a referência no GitHub antes de repetir. Uma falha após criar objetos pode deixá-los sem referência. O comando não usa atualização forçada.

## Verificação local

```sh
node --test
```

Os testes usam repositórios Git temporários e respostas simuladas para a API do GitHub.

Os testes simulam instalações 8.2.0, 8.3.0, 8.4.0, 8.5.1 e 8.6.0 com dados fictícios, sem depender de tags anteriores. Conferem preservação dos blocos locais, da configuração, do histórico e da fila.
