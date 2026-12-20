# PC Monitor com PhoneBox

Existe uma segunda forma de usar o PC Monitor: o **[PhoneBox](https://github.com/ersinkoc/phonebox)**, de **Ersin Koç**
(licença MIT), com a aparência e o nome do PC Monitor. É uma **versão não oficial**, mantida pelo abfa no fork
**[buenofleury/phonebox](https://github.com/buenofleury/phonebox)**. Ela não substitui este repositório: o PC Monitor
de sempre (servidor Node, instalador MSI, avisos no celular) continua igual e pode rodar no mesmo PC.

Todas as funções dessa versão são do PhoneBox. O PC Monitor entra só com a "skin":

- cores, fonte Geist, ícone e nome;
- três páginas no estilo do painel atual;
- os créditos ao PhoneBox à vista nas configurações.

## Por que o PhoneBox

O PhoneBox faz muito do que o PC Monitor faz e bem mais, e lança versão nova quase todo dia. Reescrever essas funções
aqui daria muito trabalho e envelheceria rápido. Em vez disso, a skin fica numa pasta separada (`skin/`) do fork e é
aplicada na hora da compilação, sem editar nenhum arquivo do PhoneBox. Assim, cada versão nova dele chega ao PC Monitor
sozinha.

Algumas funções que o PhoneBox traz e o PC Monitor atual não tem:

- aprovar pedidos de permissão do Claude Code pelo celular (hoje só com o app Android, veja [Limites](#limites));
- sessões de vários agentes de IA (Claude Code, Codex, Cursor e outros) e as cotas de vários provedores;
- controle de música, volume e microfone;
- grade de atalhos e Control Deck;
- editor de páginas: grade de 12 × 6, com 167 widgets;
- regras, webhooks, MQTT, Home Assistant e complementos da comunidade.

## Os dois lado a lado

| | PC Monitor (este repositório) | PC Monitor com PhoneBox |
| --- | --- | --- |
| Programa | Servidor Node + coletor PowerShell | Agente PhoneBox (.NET 10) |
| Instalação | MSI ([Download](../README.md#download)) | Zip das [releases do fork](https://github.com/buenofleury/phonebox/releases) |
| Portas | 5050 (painel), 6050 (Tailscale) | 8765 (configurações, só no PC), 8766 (Wi-Fi e Tailscale, https) |
| Pareamento | QR code + código de 6 dígitos | **Adicionar um navegador**: QR code + código de uso único |
| Avisos com a tela apagada (Web Push) | Sim | Não |
| Aprovações do Claude Code no navegador | Sim | Só com o app Android conectado |
| Atualização | Do repositório `WattsBR/PC-Monitor` | Do fork `buenofleury/phonebox` |

Cada um tem o seu pareamento: um celular pareado num não está pareado no outro.

## Instalar

Só Windows por enquanto (x64 e ARM64).

1. Em [releases do fork](https://github.com/buenofleury/phonebox/releases/latest), baixe
   `PhoneBoxAgent-<versão>-win-x64.zip` (ou `-win-arm64.zip` num PC com Snapdragon). Para conferir o arquivo, compare
   o hash dele com o do `SHA256SUMS-<versão>.txt` da mesma página:

   ```powershell
   Get-FileHash .\PhoneBoxAgent-*.zip
   ```

2. Extraia o zip em `%LOCALAPPDATA%\PhoneBox\app`. Ele precisa ficar nessa pasta para se atualizar sozinho.
3. Abra `PhoneBoxAgent.exe`. As versões não têm assinatura digital, então o Windows SmartScreen pode avisar.
   O ícone verde do PC Monitor aparece na bandeja.
4. As configurações abrem em <http://127.0.0.1:8765>. Para o celular:
   - em **Geral › Wi-Fi e Tailscale**, ligue o Wi-Fi e o **painel no navegador**, salve e reinicie;
   - depois clique em **Adicionar um navegador** e leia o QR code.

Esta versão e o PhoneBox oficial **não rodam juntos no mesmo PC**, porque usam a mesma pasta e as mesmas portas.

## Tailscale com os dois

O PC Monitor atual usa a porta 443 do Tailscale, pelo **endereço seguro**. Para a versão com PhoneBox, use outra porta:

```powershell
tailscale serve --bg --https=8443 https+insecure://127.0.0.1:8766
```

Em **Configurações › Geral › Wi-Fi e Tailscale › Nomes adicionais**, acrescente o nome do PC no Tailscale (por exemplo,
`pc.sua-tailnet.ts.net`). O painel então abre em `https://pc.sua-tailnet.ts.net:8443/panel/`, com certificado de
verdade, e o PC Monitor atual continua em `https://pc.sua-tailnet.ts.net/`. O `https+insecure` é necessário porque o
agente usa um certificado próprio; o tráfego não sai do PC.

## Limites

Estes limites são do próprio PhoneBox no navegador, e foram conferidos no código dele:

- **Aprovações do Claude Code:** o pedido "Permitir / Negar" só vai para o painel se o app Android do PhoneBox estiver
  conectado (`ApprovalStore.cs`). Só pelo navegador, o Claude Code pergunta no terminal, como sempre.
- **Avisos com a tela apagada:** o painel do PhoneBox no navegador não tem Web Push. O PC Monitor atual tem, e por isso
  os dois convivem.
- **Coisas do próprio celular:** bateria do celular, terminal, trackpad, ditado e área de transferência só funcionam no
  app Android.

A ideia é propor ao PhoneBox original as duas primeiras funções no navegador. Se ele aceitar, elas chegam aqui sozinhas.

## Como a skin funciona

Tudo fica na pasta [`skin/`](https://github.com/buenofleury/phonebox/tree/main/skin) do fork:

| Arquivo | O que faz |
| --- | --- |
| `files/**` | Substitui ou acrescenta arquivos: ícones, manifesto do app, fontes Geist (OFL) e `skin-pcmonitor.css`, que muda só o tema padrão. |
| `edits.json` | 25 trocas de texto com âncora. Cada troca diz o trecho exato que procura e quantas vezes ele aparece: títulos, nome na bandeja, créditos, cor de destaque, repositório de atualização, páginas do PC Monitor e páginas da primeira execução. |
| `apply.ps1` | Aplica tudo antes da compilação. `-Check` só confere as âncoras; `-Reset` volta aos arquivos do PhoneBox. Rodar duas vezes não muda nada. |

Os nomes internos ficam como no PhoneBox: o executável `PhoneBoxAgent`, a pasta `%APPDATA%\PhoneBox`, as portas e a
API. Isso mantém funcionando a atualização automática e os complementos da comunidade. Os textos de ajuda das
configurações também continuam dizendo "PhoneBox", porque é ele que faz o trabalho.

## Versões novas

O robô do fork ([`.github/workflows/pcmonitor.yml`](https://github.com/buenofleury/phonebox/blob/main/.github/workflows/pcmonitor.yml))
roda a cada 3 horas:

1. Pergunta qual é a última versão lançada do PhoneBox.
2. Se o fork ainda não a publicou, compila o código **daquela versão**, não a `main` do PhoneBox, que pode ter commits
   ainda não lançados. Depois aplica a skin por cima.
3. Roda os testes do PhoneBox e o teste de fumaça dele. Compila para Windows x64 e ARM64.
4. Publica "PC Monitor X (PhoneBox X)" com os zips e o `SHA256SUMS`. São os nomes que o atualizador do PhoneBox procura,
   e os PCs com a skin se atualizam sozinhos a partir dela.

Não há merge, então não há conflito. Se uma versão nova do PhoneBox mudar um trecho usado por uma âncora, o robô abre
uma issue no fork e não publica nada até a skin ser corrigida.

Uma correção só da skin sai rodando o robô à mão, com **skin fix**. A versão fica `X.Y.Z.1`, `X.Y.Z.2` e assim por
diante, e o atualizador a trata como mais nova que `X.Y.Z`.

## Créditos e licenças

- **PhoneBox:** © Ersin Koç, [licença MIT](https://github.com/ersinkoc/phonebox/blob/main/LICENSE). O fork mantém o
  `LICENSE` original e mostra o crédito ao lado do nome, nas configurações.
- **Geist e Geist Mono:** The Geist Project Authors, SIL Open Font License 1.1.
- **PC Monitor:** Walter (`WattsBR`); skin, fork e robô: abfa.

O PhoneBox avisa contra cópias que se passam por ele. Esta versão diz em todo lugar visível que é baseada no PhoneBox
e não oficial, com link para o original. Problemas nas funções devem ser relatados ao
[PhoneBox](https://github.com/ersinkoc/phonebox/issues); problemas na aparência, ao
[fork](https://github.com/buenofleury/phonebox/issues).
