# Reversa AZ

**Multi-Agent Development Framework** · Codex, Claude Code, Gemini CLI, Google Antigravity e OpenCode

O Reversa AZ é uma distribuição pública e independente baseada no **[Reversa](https://github.com/sandeco/reversa)**, framework criado por **[Sandeco](https://github.com/sandeco)**. Agradecemos ao Sandeco pelo desenvolvimento do framework e pelas skills que servem de base a esta edição.

A [documentação original](https://sandeco.github.io/reversa/pt/) apresenta o método de engenharia reversa. Esta edição acrescenta uma Central privada por projeto para coordenar conversas, reservar tarefas e verificar o impacto de alterações antes da edição. A skill `reversa-tdd` é de [geovaneazevedo](https://github.com/geovaneazevedo).

Os arquivos em `payload/` são a fonte de manutenção. As 78 skills ficam em `.agents/skills/` e os módulos da Central em `.reversa/central/`. Cada projeto conserva a própria fila, as decisões, o estado e as permissões. Consulte o [guia da Central](payload/.reversa/central/README.md), a [instalação](docs/instalacao.md), o [histórico](VERSIONS.md) e as [atribuições MIT](THIRD_PARTY_NOTICES.md).

A [8.19](payload/.reversa/central/README.md#consulta-e-encerramento-819) lê a fila do Git em memória, destaca o retrabalho e mede o espaço das cópias sem remover arquivos.

## Revisão técnica entre ferramentas

**Substitua a 8.19.0 pela [8.20.0](VERSIONS.md#v8200)** também nos monitores externos. Se a leitura da Central falhar durante a entrega de um parecer, confira o registro remoto e preserve a reserva para conciliação, sem repetir a chamada à CLI.

A [8.14](payload/.reversa/central/README.md#revisões-técnicas-em-paralelo-811) permite processar em paralelo todos os pedidos técnicos distintos já autorizados no início de uma consulta. A opção `--modo paralelismo --vagas sem-teto` mantém o orçamento diário e a conferência de cada reserva. O padrão continua em dez vagas por CLI.

Na [8.10](payload/.reversa/central/README.md#modelos-de-revisão-técnica-810), escolha modelos por projeto ou para uma revisão específica. Peça “Mostre os revisores deste projeto e use estes IDs nas próximas revisões”. O registro distingue o modelo pedido do modelo informado pela ferramenta.

A [8.9](payload/.reversa/central/README.md#revisão-técnica-pela-cli-89) aciona a revisão técnica autorizada imediatamente por Codex CLI ou Claude Code. Uma sessão independente da origem pode assumir em caso de indisponibilidade. Requer configuração e consentimento por material. Orçamento compartilhado de 1 a 20 tentativas diárias, ou contagem sem teto diário por opção explícita.

## Continuidade da coordenação

A [versão 8.8](payload/.reversa/central/README.md#continuidade-88) orienta a próxima tarefa enquanto há decisões em aberto. O comando de parada sinaliza trabalho autorizado e prazos pendentes. Aceites obrigatórios continuam explícitos.

## O que fica no seu projeto

Esta distribuição contém as ferramentas de coordenação. Cada equipe mantém a própria Central em um repositório privado opcional. Nunca envie dados do seu projeto, chaves, registros de tarefas ou relatórios de diagnóstico para este repositório, inclusive em issues e pull requests. Use exemplos fictícios para relatar problemas.

Código sob [licença MIT](LICENSE). As [atribuições de terceiros](THIRD_PARTY_NOTICES.md) acompanham o pacote.

Um [monitor local opcional](payload/.reversa/central/README.md#monitor-de-opiniões-87) encaminha opiniões textuais autorizadas entre Codex e Claude com as conversas fechadas. A instalação não habilita tarefas de fundo.

## Primeiro acesso

Abra [primeiro-acesso.html](primeiro-acesso.html) diretamente no navegador, na raiz da distribuição. Se ainda não tiver Git ou Node.js, [baixe o HTML da versão 8.20.0](https://raw.githubusercontent.com/geovaneazevedo/reversa-az/v8.20.0/primeiro-acesso.html) e salve-o como arquivo HTML. Confirme a origem antes de abrir. Guarde-o fora do projeto. A página funciona offline, sem servidor, login ou instalação.

1. Escolha [como conectar o projeto](docs/instalacao.md#escolher-como-conectar-o-projeto). **Criar repositório privado** prepara um novo destino no GitHub. **Conectar repositório** preserva um projeto existente. **Somente local** dispensa GitHub. A recomendação depende do diagnóstico e não autoriza a criação.
2. Escolha o cliente de IA, use **Revisar pedido completo** e **Copiar pedido** e cole o texto na conversa que você abriu. A página não ativa IA, executa comandos nem envia dados.
3. Marque apenas o que conferiu ou use **Importar relatório** com o [JSON do diagnóstico](docs/instalacao.md#diagnóstico). Em **Revisão**, retome as pendências. Antes de autorizar mudanças, confira as evidências no projeto. Escolher um modo ou uma proposta de edição não concede acesso.

A [8.20.0](payload/.reversa/central/README.md#coordenação-813) separa coordenação e execução no Codex e no Claude Code. A titular confere retornos e delega o desenvolvimento a subagentes reais da sessão. A Central sugere frentes e modelos. Gemini CLI, Antigravity e OpenCode preservam a escolha de modo. Ela mantém a política de impacto da 8.3. Se ainda houver sessões da 8.2, [coordene a migração](docs/instalacao.md#migrar-todas-as-sessões-para-a-830) antes de criar tarefas.

## Pedir em linguagem natural

Abra esta distribuição com Codex, Claude Code, Google Antigravity, Gemini CLI ou OpenCode. Se o aplicativo não carregar as instruções da pasta automaticamente, indique [AGENTS.md](AGENTS.md). Troque a pasta, a tag e o SHA dos exemplos pelos valores aprovados.

**Instalar em um projeto**

> Prepare a instalação local do Reversa AZ v8.20.0 em C:/dev/MeuProjeto. Confira o commit aprovado `<SHA>` e o manifesto. Simule, preserve minhas instruções locais e mostre o plano para minha autorização. Depois da aplicação autorizada, confira o status final.

**Preparar também a Central**

> Instale o Reversa AZ v8.20.0 nesta pasta com uma Central privada. Confira a tag e o SHA aprovado. Verifique se já existe um repositório e preserve qualquer conexão existente. Sem conexão, confirme comigo se devo criar um repositório privado ou vincular um existente. Mostre o plano, confira os arquivos e peça as autorizações de cada operação. Verifique a Central com duas sessões.

**Atualizar um projeto**

> Atualize somente C:/dev/MeuProjeto para a tag `<tag>` no commit aprovado `<SHA>`. Confira a versão atual, simule e mostre o plano antes de pedir autorização para aplicar. Se houver conflito com uma edição local, preserve-a e mostre o caminho e as opções de conciliação.

**Propor uma melhoria**

> No repositório Reversa AZ, proponha como tornar mais clara a mensagem de conflito do instalador. Use um exemplo fictício, identifique os testes necessários e sugira uma versão compatível. Aguarde a aprovação da proposta antes de implementar.

## Baixar uma versão aprovada

Use Git e Node.js 22.14 ou posterior. Para a primeira instalação, obtenha o SHA completo da versão pelo canal de aprovação da equipe e confira-o antes de executar qualquer script. Exemplo em PowerShell para uma pasta nova.

```powershell
$tag = 'v8.20.0'
$sha = Read-Host 'SHA completo do commit aprovado'
git clone --branch $tag --single-branch https://github.com/geovaneazevedo/reversa-az.git C:/dev/Reversa-AZ
if ($LASTEXITCODE) { throw 'Confira o acesso e a tag' }
Set-Location C:/dev/Reversa-AZ
if ($sha -notmatch '^[0-9a-f]{40}$' -or (git rev-parse HEAD) -ne $sha) { throw 'SHA divergente' }
$estado = git status --porcelain
if ($LASTEXITCODE -or $estado) { throw 'Confira o checkout' }
node tools/manifest.mjs --check
if ($LASTEXITCODE) { throw 'Confira a distribuição' }
```

A partir da distribuição, indique a raiz de outro repositório Git. Substitua os caminhos de exemplo. Os comandos simulam por padrão. Confira o plano antes de aplicar.

```powershell
$projeto = 'C:/dev/MeuProjeto'
node bin/reversa-az.mjs install --target $projeto
node bin/reversa-az.mjs install --target $projeto --apply
node bin/reversa-az.mjs status --target $projeto
```

No projeto instalado, peça “leia .reversa/central/README.md e inicie o Reversa”. Em Codex, Claude Code, Google Antigravity, Gemini CLI ou OpenCode, indique esse caminho e a skill desejada se o cliente não descobrir as instruções automaticamente. A instalação é local, sem serviço em segundo plano.

A Central compartilhada exige GitHub CLI autenticado e um projeto privado com primeiro commit. Simule com `node bin/init-central.mjs --target $projeto --repo dono/projeto`. Apenas na primeira criação autorizada, repita com `--apply` para gravar o ramo remoto independente. A distribuição não deve receber dados de projetos.

## Adotar em um projeto com Reversa personalizado

Faça a comparação em uma **cópia isolada do projeto**, com o mesmo conteúdo da instalação atual. Preserve o original, incluindo alterações sem commit, arquivos ignorados e dados locais. Confira a existência de `.reversa/reversa-pro.lock.json`. Se já houver esse lock, siga o procedimento de atualização. Se ele estiver inválido, reconcilie-o com o histórico do próprio projeto.

Para uma instalação personalizada sem lock, rode da raiz da distribuição verificada. O trecho só lê o destino. A simulação pode parar na primeira colisão. A lista seguinte mostra todos os caminhos em comum.

```powershell
$copia = 'C:/dev/MeuProjeto-Ensaio'
node bin/reversa-az.mjs install --target $copia
foreach ($relativo in Get-Content -LiteralPath tools/files.txt) {
  $existente = Join-Path $copia $relativo
  if (Test-Path -LiteralPath $existente) { Write-Output $relativo }
}
```

1. Confira que os caminhos são arquivos regulares sem links nem junções. Para comparar um deles localmente, use `git diff --no-index --no-ext-diff --no-textconv -- "$copia/.reversa/version" "payload/.reversa/version"` e troque o caminho em ambos os lados. Saída 1 indica diferenças. Não envie o conteúdo da comparação para terceiros.
2. Nos três guias da raiz, preserve instruções locais fora do bloco gerenciado e concilie orientações contraditórias. Marcadores do Pro sem lock exigem investigar a instalação anterior. Nos demais caminhos gerenciados, até conteúdo idêntico sem lock gera conflito. Registre por arquivo quais personalizações manter e quais substituir.
3. Somente com a decisão aprovada e na cópia de ensaio, guarde as versões anteriores dos arquivos conflitantes em backup privado fora dos caminhos gerenciados. Transfira adaptações necessárias para instruções ou extensões locais fora do pacote. Se uma diferença indispensável ainda exige modificar um arquivo gerenciado, mantenha a versão anterior e proponha a mudança na distribuição. Não fabrique um lock, não apague pastas inteiras e não substitua a configuração, o estado, a fila, o histórico ou as permissões.
4. Simule `install` novamente. Se o plano estiver correto, aplique apenas na cópia, confira `status`, o diff e os testes do projeto. Antes de adotar a mudança, revise o resultado em branch própria. Uma Central antiga pode usar identidades, exceções e formatos de registro diferentes. Confira a compatibilidade com dados fictícios antes de conectar a versão nova. Não reescreva a fila para contornar divergências.

## Atualizar pela tag

No checkout limpo da distribuição, escolha uma nova tag aprovada. Não mova uma tag publicada. Confira o SHA por fonte independente. Se houver diferenças locais, preserve-as e reconcilie-as antes de trocar de versão.

```powershell
Set-Location C:/dev/Reversa-AZ
$tag = Read-Host 'Tag aprovada, no formato vX.Y.Z'
$sha = Read-Host 'SHA completo aprovado'
if ($tag -notmatch '^v\d+\.\d+\.\d+$' -or $sha -notmatch '^[0-9a-f]{40}$') { throw 'Confira tag e SHA' }
if (git status --porcelain) { throw 'Há alterações na distribuição' }
git fetch origin "refs/tags/${tag}:refs/tags/$tag"
if ($LASTEXITCODE -or (git rev-parse "refs/tags/$tag^{commit}") -ne $sha) { throw 'Tag não confirmada' }
git switch --detach $sha
if ($LASTEXITCODE -or (git rev-parse HEAD) -ne $sha) { throw 'Confira o checkout' }
node tools/manifest.mjs --check
if ($LASTEXITCODE -or "v$((Get-Content VERSION -Raw).Trim())" -ne $tag) { throw 'Distribuição divergente' }
$projeto = 'C:/dev/MeuProjeto'
node bin/reversa-az.mjs update --target $projeto
```

Depois de revisar a simulação, execute `node bin/reversa-az.mjs update --target $projeto --apply` e `node bin/reversa-az.mjs status --target $projeto`. Confira o diff no destino. Repita por projeto. Nenhum processo atualiza outros repositórios automaticamente.

## Manter e versionar a distribuição

Abra a distribuição em uma branch de trabalho a partir do commit verificado. Um pedido possível é “Proponha a próxima versão do Reversa AZ para resolver este caso, reproduza com dados fictícios, ajuste as fontes locais, teste a atualização e apresente o diff para revisão”.

1. Registre o comportamento esperado, a compatibilidade e a prova de falha. Edite diretamente `payload/` ou `bin/`. Preserve as licenças e as atribuições. Não importe projetos, histórico, credenciais, estado, decisões ou identificadores reais.
2. Para adicionar ou remover um caminho, revise `tools/files.txt` e a política do instalador. Confira dependências, licenças e dados privados manualmente. O verificador detecta alguns formatos de credenciais e não substitui essa revisão.
3. Atualize `VERSION`, `payload/.reversa/version` e `VERSIONS.md`. Use uma correção para ajustes compatíveis, uma versão menor para funcionalidades compatíveis e uma maior para incompatibilidades. Regere o manifesto localmente.
4. Execute os comandos abaixo e confira instalação e atualização em repositórios descartáveis. Os [testes de atualização](docs/instalacao.md#verificação-local) usam dados fictícios. Revise o diff, o histórico de migração e os testes. Após aprovação, o mantenedor pode publicar uma nova tag imutável no repositório da distribuição. Cada projeto escolhe quando adotá-la.

```powershell
node tools/manifest.mjs
node tools/manifest.mjs --check
node --test
git diff --check
```

O manifesto contém SHA-256 dos bytes UTF-8 com LF de cada arquivo do pacote. O SHA aprovado da tag ancora a conferência da distribuição inteira. A manutenção não depende de um projeto consumidor, do npm público ou de acesso a um serviço de CI.
