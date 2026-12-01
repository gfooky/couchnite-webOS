# CouchNite

<p align="center"><img src="branding/couchnite-original.jpg" alt="CouchNite" width="280"></p>

Sua biblioteca do [Playnite](https://playnite.link) na TV LG (webOS): navegue pelos jogos no sofá e, ao escolher um, ele abre no PC e a TV troca para ele (entrada HDMI ou Moonlight).

> Projeto independente, sem relação com o Playnite ou com a LG.

## Como funciona

```
 TV LG (webOS)                         PC (Windows)
┌──────────────────┐   HTTP + SSE    ┌───────────────────────────┐
│ app tv/          │ ───────────────▶│ Playnite                  │
│ capas, detalhes, │   porta 7380    │  └ extensão extension/    │
│ "Jogar"          │ ◀───────────────│     API, imagens, eventos │
└──────────────────┘                 └───────────────────────────┘
        │  depois de abrir o jogo
        └─▶ troca para a entrada HDMI do PC, ou abre o Moonlight
```

- **`extension/`**: extensão do Playnite (C#, .NET Framework 4.6.2). Sobe um servidor HTTP próprio (não precisa de admin), expõe a biblioteca, serve as capas já redimensionadas, abre/instala jogos e avisa a TV quando um jogo abre ou fecha. API em [docs/API.md](docs/API.md).
- **`tv/`**: app webOS em JavaScript puro, sem framework nem build. Feito para rodar no webOS 5+ (Chromium 68).
- **`tools/`**: servidor simulado, instalação da extensão, ícones.

## Rodar sem TV e sem Playnite

```powershell
node tools/mock-server.mjs
```

Abra <http://localhost:7380/> no navegador. Use as setas, Enter e Esc (= Voltar). O código de pareamento aparece no terminal.

## Extensão do Playnite

Requer o .NET SDK 8+ (`winget install Microsoft.DotNet.SDK.8`). Feche o Playnite e rode:

```powershell
powershell -ExecutionPolicy Bypass -File tools/install-extension.ps1
```

Abra o Playnite. Na primeira vez o Windows pode perguntar se o Playnite pode aceitar conexões da rede: permita em **redes privadas**.
Se a TV não encontrar o PC, libere a porta manualmente (PowerShell como administrador):

```powershell
New-NetFirewallRule -DisplayName "CouchNite" -Direction Inbound -Protocol TCP -LocalPort 7380 -Action Allow -Profile Private
```

No Playnite, *Menu → Extensões → CouchNite* mostra o endereço do servidor e as TVs pareadas.

## App da TV

1. Na TV, instale o app **Developer Mode** da LG Content Store e ative o modo desenvolvedor (precisa de uma conta LG developer, gratuita). Alternativa: TV com Homebrew Channel.
2. No PC:

   ```powershell
   npm install
   npx ares-setup-device   # adicione a TV com o nome "tv" (IP e passphrase vêm do app Developer Mode)
   npm run package:tv
   npm run install:tv
   ```

3. Abra o app, escolha o PC na lista e digite o código que o Playnite mostrar.

O Developer Mode expira a cada ~50 horas se não for renovado pelo app da LG.

**TV com Homebrew Channel** (root): ligue *SSH Server* no Homebrew Channel e, uma vez, autorize sua chave SSH (pede a senha SSH da TV):

```powershell
powershell -ExecutionPolicy Bypass -File tools/authorize-tv-key.ps1 -Tv IP_DA_TV
```

Depois, para instalar ou atualizar (empacota, copia, instala e abre):

```powershell
powershell -ExecutionPolicy Bypass -File tools/install-tv.ps1 -Tv IP_DA_TV
```

Se o PC mudar de IP, o app o reencontra pelo nome sem parear de novo. Para não depender disso, reserve um IP fixo para o PC e a TV no roteador.

## Modos de jogar

Em **Ajustes** no app:

| Modo | O que acontece |
|---|---|
| Trocar para HDMI *n* | Abre o jogo no PC e muda a TV para a entrada HDMI do PC (`com.webos.app.hdmiN`). |
| Moonlight | Abre o jogo no PC e abre o app Moonlight da TV (ID configurável; padrão `com.limelight.webos`). O PC precisa estar com Sunshine ou Apollo. |
| Só abrir no PC | Só abre o jogo. |

A entrada HDMI do PC é detectada pela TV (uma entrada chamada "PC", ou a única conectada) ou perguntada na primeira vez. Antes de trocar, o app espera o Playnite avisar que o jogo abriu, com um tempo limite (padrão 45 s): se o launcher ficar esperando uma confirmação (ex.: atualização), a TV troca mesmo assim para você confirmar no PC.

## Trailers e logos

Se a extensão **Extra Metadata Loader** estiver instalada no Playnite e já tiver baixado os arquivos, o app usa:

- **Logos** no lugar do título em texto (tela inicial, detalhes, player).
- **Trailers**: prévia sem som atrás do jogo selecionado na tela inicial (pode ser desligada em Ajustes). É um único vídeo que acompanha você: continua tocando no fundo da página do jogo, e o botão "Trailer" leva o mesmo vídeo para tela cheia com som, perguntando se continua de onde estava ou começa do início (OK pausa, ◀ ▶ 10 s, Voltar volta ao fundo da página).

## Bibliotecas

A tela inicial tem uma fileira por biblioteca do Playnite (Steam, Epic, GOG…; jogos sem biblioteca aparecem como "Local"). Cada uma aparece com um ícone monocromático da loja, do [Simple Icons](https://simpleicons.org) (CC0; ver [tv/img/sources/CREDITS.md](tv/img/sources/CREDITS.md)). Na Biblioteca, uma segunda linha de filtros escolhe a biblioteca e combina com Todos/Instalados/Favoritos.

## Página do jogo e outras extensões

Quando as extensões estão instaladas no Playnite, a página do jogo mostra também (só leitura, nada é alterado nelas):

- **HowLongToBeat**: tempo para zerar (história, história + extras, 100%).
- **PlayniteAchievements**: conquistas desbloqueadas, as mais recentes com ícone e raridade.
- **GameActivity**: sessões recentes.
- **UniPlaySong**: a música do jogo toca na página dele (pode ser desligado).
- **Screenshots** de jogos da Steam (a extensão consulta a loja da Steam só com o número do jogo, e guarda por uma semana).

## Busca

A lupa na barra superior abre a busca: digite com o controle (o teclado da TV aparece no campo) e os resultados mudam enquanto você digita. Procura no nome, gênero, loja, plataforma e tags, sem diferenciar maiúsculas nem acentos.

## Ajustes

Categorias à esquerda (Jogar, Aparência, Tela inicial, Biblioteca, Controle parental, PC) e opções à direita. Opções com vários valores (cor, idioma, tamanho dos cartões…) abrem uma lista com o valor atual marcado e só mudam quando você escolhe outro; Voltar cancela. O **controle parental** usa um PIN de 4 dígitos para proteger a lista de classificações etárias e tags cujos jogos ficam escondidos no app.

## Voltar ao app e ligar o PC

O pacote da TV traz um pequeno serviço em segundo plano ([tv-service/](tv-service/)), porque o app web fica congelado enquanto a TV mostra a entrada HDMI.

- **Voltar quando o jogo fechar** (*Ajustes → Jogar*): ao trocar para o PC, o app pede ao serviço que acompanhe aquele jogo. Quando o Playnite avisa que ele fechou, a TV volta para o CouchNite, mas só se ainda estiver na entrada do PC ou no Moonlight (se você foi ver outra coisa, nada acontece).
- **Ligar o PC** (*Ajustes → PC*): se o PC não responde nem pelo nome, o serviço manda o "pacote mágico" do Wake-on-LAN para a placa de rede que a extensão informou e o app espera até 2 minutos o Playnite responder (Voltar cancela). Para funcionar: Wake-on-LAN ligado na BIOS e nas propriedades da placa de rede no Windows ("Wake on Magic Packet"), o Playnite abrindo com o Windows e, de preferência, cabo de rede. Poucos PCs acordam pelo Wi-Fi.

## Idioma

O app segue o idioma da TV (inglês ou português). Dá para escolher outro em *Settings → Language*. As janelas da extensão no PC seguem o idioma do Playnite.
Para traduzir para outro idioma: copie o bloco `en` em [tv/js/i18n.js](tv/js/i18n.js).

## Situação

Versão 0.5: em uso numa TV LG com Homebrew Channel. Ainda falta:

- [ ] Abrir o Moonlight já conectado no PC/jogo certo.
- [ ] Filtros por plataforma/gênero na Biblioteca.
- [ ] Testar em TVs reais de várias versões do webOS.
