# API da extensão (v1)

Servidor HTTP da extensão do Playnite, porta padrão **7380**, em todas as interfaces de rede.
Todas as respostas são JSON (exceto imagens e eventos) e têm CORS liberado (`*`), porque o app da TV roda a partir de `file://`.

## Autenticação

Toda rota, exceto `/api/info` e `/api/pair/*`, exige o token de um dispositivo pareado:

- cabeçalho `Authorization: Bearer <token>`, ou
- `?token=<token>` na URL (usado por `<img>` e `EventSource`, que não enviam cabeçalhos).

Sem token válido: `401 {"error":"unauthorized"}`.

Erros sempre seguem o formato `{"error": "<código>", "message": "<texto em inglês>"}`. O app da TV traduz pelo código; a mensagem é só um texto de reserva.

`/api/info` informa também `playniteLanguage` (ex.: `en_US`). As janelas que a extensão abre no PC seguem esse idioma (inglês, ou português se o Playnite estiver em português).

## Pareamento

1. A TV chama `POST /api/pair/request` com `{"deviceName": "LG OLED55C1"}` e recebe `{"requestId", "expiresInSeconds": 300}`.
2. O Playnite mostra um código de 4 dígitos (diálogo + notificação).
3. A TV chama `POST /api/pair/confirm` com `{"requestId", "code"}` e recebe `{"token", "deviceId", "name"}`.

Cinco códigos errados invalidam o pedido. Os tokens ficam salvos em
`%APPDATA%\Playnite\ExtensionsData\3f6a2c1e-8b4d-4e7a-9c51-2d7e0f9a6b13\config.json`.
No menu do Playnite: *Extensões → CouchNite → Desparear todas as TVs*.

## Rotas

| Método | Rota | Descrição |
|---|---|---|
| GET | `/api/info` | `{app:"playnite-webos", apiVersion, version, name, playniteVersion, playniteMode, authenticated, wake, features}`. Usado também para descoberta na rede. `wake` (só para TVs pareadas): placas de rede do PC para Wake-on-LAN, `[{mac, ip, broadcast, wifi}]`, a que a TV alcançou primeiro. |
| POST | `/api/pair/request` | Inicia o pareamento. |
| POST | `/api/pair/confirm` | Conclui o pareamento. |
| GET | `/api/games` | `{total, items:[Resumo]}`. Filtros: `installed=1`, `favorite=1`, `hidden=1` (inclui ocultos), `q=texto`. Ordem: `sort=name` (padrão), `lastActivity`, `added`, `playtime`. Paginação: `offset`, `limit` (0 = tudo). |
| GET | `/api/games/{id}` | Detalhes de um jogo. |
| GET | `/api/games/{id}/cover` <br> `/background` <br> `/icon` | Imagem. `?w=400` reduz para essa largura (JPEG, com cache em disco). Arquivos acima de 400 KB são recomprimidos mesmo sem redução. Sem `w`: arquivo original. |
| GET | `/api/games/{id}/logo` | Logo do jogo (da extensão Extra Metadata Loader). `?w=` reduz mantendo a transparência (PNG). |
| GET | `/api/games/{id}/trailer` <br> `/microtrailer` | Vídeo MP4 da Extra Metadata Loader. Aceita `Range` (resposta 206), para o player avançar e começar antes do download terminar. |
| POST | `/api/games/{id}/launch` | Abre o jogo no PC, ou começa a instalação se não estiver instalado. Resposta `{ok, action: "start" \| "install" \| "alreadyRunning"}`. |
| GET | `/api/sources` | `{items:[{name, icon}]}`: bibliotecas usadas pelos jogos (Steam, Epic…). `icon` é a versão do ícone ou `null`. |
| GET | `/api/sources/icon?name=Steam&w=96` | Ícone da biblioteca, tirado da extensão de biblioteca instalada no Playnite (PNG com transparência). |
| GET | `/api/status` | `{running:[{id, name, startedAt}]}` |
| GET | `/api/events` | Server-Sent Events (veja abaixo). |

### Resumo de jogo

```json
{
  "id": "guid", "name": "…", "sortName": "…",
  "cover": "a1b2c3d4e5f6", "background": null, "icon": "…",
  "platforms": ["PC (Windows)"], "genres": ["RPG"], "source": "Steam",
  "installed": true, "favorite": false, "hidden": false,
  "lastActivity": "2026-11-28T21:14:00", "added": "2025-01-02T10:00:00",
  "playtime": 123456, "playCount": 12,
  "completionStatus": "Jogando", "releaseYear": 2023
}
```

`cover`, `background`, `icon`, `logo`, `trailer` e `microtrailer` não são URLs: são uma versão curta do arquivo (muda quando o arquivo muda) ou `null` se o jogo não tem esse arquivo.
O cliente monta `/api/games/{id}/cover?w=…&v=<versão>&token=…`, então o cache do navegador fica correto.

`logo`, `trailer` e `microtrailer` vêm de `%APPDATA%\Playnite\ExtraMetadata\games\{id}\` (`Logo.png`, `VideoTrailer.mp4`, `VideoMicrotrailer.mp4`), a pasta onde a extensão **Extra Metadata Loader** salva os arquivos. Sem ela, esses campos são sempre `null`.

`playtime` em segundos.

### Detalhes de jogo

Resumo, mais: `description` (texto puro, convertido do HTML do Playnite), `developers`, `publishers`,
`features`, `tags`, `categories`, `series`, `releaseDate` (`AAAA`, `AAAA-MM` ou `AAAA-MM-DD`),
`criticScore`, `communityScore`, `userScore`, `isRunning`, `isLaunching`.

### Eventos

`GET /api/events?token=…` mantém a conexão aberta e envia:

| Evento | Dados |
|---|---|
| `gameStarting` | `{id, name}`: o pedido de abrir chegou ao Playnite |
| `gameStarted` | `{id, name}` |
| `gameStopped` | `{id, name, elapsedSeconds}` |
| `gameInstalling` / `gameInstalled` | `{id, name}` |
| `libraryUpdated` | `{}`: a biblioteca mudou (enviado 3 s depois da última mudança) |

Um comentário `: ping` é enviado a cada 20 s para manter a conexão viva.
