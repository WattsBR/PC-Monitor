# Assinatura digital do PC Monitor (SignPath Foundation)

Sem assinatura, o Windows com o **Controle Inteligente de Aplicativos** (Smart App Control) ligado bloqueia o
`PCMonitor.exe` e roda o `agent.ps1` em modo restrito, e o SmartScreen avisa "editor desconhecido" no download. A
SignPath Foundation assina de graça projetos de código aberto. Na assinatura, o editor aparece como
**SignPath Foundation**.

O que já está no repositório:

| Arquivo | Para quê |
|---|---|
| [.github/workflows/release.yml](../.github/workflows/release.yml) | gera o MSI no GitHub, pede a assinatura, confere e cria a release como rascunho |
| [.signpath/artifact-configuration.xml](../.signpath/artifact-configuration.xml) | diz à SignPath o que assinar (PCMonitor.exe e agent.ps1 dentro do MSI, e o MSI) |
| README: [Code signing policy](../README.md#code-signing-policy) e [Privacy Policy](privacy.html) (https://wattsbr.github.io/PC-Monitor/privacy.html) | exigidos pela SignPath na página do projeto |

## 1. Antes de pedir

- [ ] **Licença de código aberto** aprovada pela OSI no arquivo `LICENSE` (por exemplo, MIT). Todos que contribuíram
      com código (Walter e abfa) precisam concordar, porque a licença vale para o código de todos.
- [ ] **Verificação em duas etapas** ligada no GitHub para todos com acesso ao repositório (Settings → Password and
      authentication). A SignPath exige isso também na conta dela.
- [ ] Este branch (`assinatura-digital`) incorporado na `main`, para as seções do README estarem no ar.
- [ ] Já existe versão publicada (sim: 1.8.2). A SignPath só aceita projetos já lançados.

## 2. Pedir a entrada

1. Abra <https://signpath.org/apply> e preencha o pedido com:
   - repositório: `https://github.com/WattsBR/PC-Monitor`
   - página do projeto: `https://wattsbr.github.io/PC-Monitor/`
   - política de privacidade: `https://wattsbr.github.io/PC-Monitor/privacy.html`
   - licença: a do arquivo `LICENSE`
   - sistema de build: GitHub Actions (runners do GitHub)
   - o que assinar: instalador MSI com `PCMonitor.exe` (C#) e `agent.ps1` (PowerShell)
2. Espere a resposta por e-mail. A SignPath não promete prazo e pode recusar.

## 3. Depois de aceito, no site da SignPath

1. Entre em <https://app.signpath.io> e ligue a verificação em duas etapas.
2. No projeto **PC-Monitor** (anote o *slug* se for diferente de `PC-Monitor`):
   - em **Trusted Build Systems**, ligue o **GitHub.com**;
   - em **Artifact Configurations**, cole o conteúdo de `.signpath/artifact-configuration.xml` e salve como padrão.
     Se o editor apontar erro nos caminhos `**/PCMonitor.exe` ou `**/server/agent.ps1`, ajuste para o caminho que ele
     mostrar dentro do MSI;
   - confira os *slugs* das políticas: normalmente `test-signing` e `release-signing`.
3. Crie um usuário de CI com permissão de **Submitter** nas duas políticas e gere um **API token** para ele.
4. Anote o **Organization ID** (aparece em Settings da organização).

## 4. No GitHub (Settings → Secrets and variables → Actions)

| Tipo | Nome | Valor |
|---|---|---|
| Variable | `SIGNPATH_ATIVO` | `true` (sem ela, ou com outro valor, o workflow gera o MSI **sem assinatura**) |
| Secret | `SIGNPATH_API_TOKEN` | o API token do passo 3.3 |
| Variable | `SIGNPATH_ORGANIZATION_ID` | o Organization ID |
| Variable | `SIGNPATH_PROJECT_SLUG` | só se o slug não for `PC-Monitor` |
| Variable | `SIGNPATH_POLICY_SLUG` | `test-signing` no primeiro teste; depois apague (o padrão é `release-signing`) |

## 5. Primeiro teste (sem publicar nada)

1. Deixe `SIGNPATH_POLICY_SLUG` = `test-signing`.
2. Em **Actions → Release → Run workflow**, rode na `main`.
3. Aprove o pedido no site da SignPath, se ela pedir.
4. A execução deve terminar verde, mostrando as assinaturas de `PCMonitor-*.msi`, `PCMonitor.exe`, `agent.ps1` e
   `node.exe`. O MSI de teste fica em *Artifacts* da execução e **não** passa no Controle Inteligente (certificado de teste).

## 6. Publicar uma versão

1. Apague a variável `SIGNPATH_POLICY_SLUG` (volta ao padrão `release-signing`).
2. Aumente `version` no `package.json`, faça o commit na `main` e envie a tag:
   `git tag vX.Y.Z` e depois `git push origin vX.Y.Z`.
3. Aprove o pedido de assinatura no site da SignPath (a execução espera até 1 hora).
4. Quando terminar, abra **Releases**: há um **rascunho** com o MSI assinado. Confira e clique em *Publish release*.

Para conferir num PC: botão direito no `.msi` → Propriedades → **Assinaturas Digitais** deve mostrar SignPath Foundation.
