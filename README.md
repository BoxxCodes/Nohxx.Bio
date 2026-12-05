# Nohxx.Bio — WebBio 2.0

Bio pessoal em HTML, CSS e JavaScript puro (sem build), com visual de hacker de rua + chuva digital em preto, cinza e branco.

## Estrutura

```
index.html          perfil (tela de revelação, links, player)
configs.html        My Specs (hardware, periféricos, configs do CS2)
storage.html        My Storage (downloads)

css/theme.css       tema compartilhado (cores, HUD, painéis, glitch, modal)
css/icons.css       animações dos ícones
css/index.css       estilos do perfil
css/configs.css     estilos da página de specs
css/storage.css     estilos da página de downloads

scripts/common.js   título animado, relógio, About, menu, parallax, efeito "decode"
scripts/icons.js    ícones animados (lucide-animated portado para SVG + CSS)
scripts/firebase.js conexão com o Firebase (views e conteúdo)
scripts/live.js     liga as páginas ao Firebase
scripts/index.js    sincronização Steam, revelação com pulso ASCII, player, views
scripts/ascii/      peças ASCII próprias (pulso de círculos, chuva cinza) + ponte com a lib

vendor/ascii-magic-art/   biblioteca de animações ASCII (MIT) — só os arquivos usados
data/steam.json           nome, avatar e status do perfil Steam
data/specs.json           specs padrão (reserva do Firestore)
data/storage.json         arquivos padrão (reserva do Firestore)
tools/sync-steam.mjs      gera data/steam.json a partir do perfil público
.github/workflows/steam-sync.yml   roda o sync a cada 3 horas
```

## Firebase

Projeto `nohxx-webbio` (Firestore em `southamerica-east1`).

- `stats/views` — contador global de visitas (uma por sessão do navegador).
- `site/specs` e `site/storage` — conteúdo das páginas My Specs e My Storage. Se o Firestore não responder, as páginas usam `data/specs.json` e `data/storage.json`.
- Regras de segurança em `firestore.rules`. Para publicar: `npx firebase-tools deploy --only firestore:rules`.

## Rodando localmente

As animações usam módulos ES, que o navegador bloqueia em `file://`.
Abra com um servidor local, por exemplo a extensão **Live Server** do VS Code,
ou `npx serve .` na pasta do projeto.

## Sincronização com a Steam

O nome e a foto do perfil vêm de `data/steam.json`.

- **Automático:** a GitHub Action `Steam sync` atualiza o arquivo a cada 3 horas (precisa do repositório no GitHub com Actions ativas).
- **Manual:** `node tools/sync-steam.mjs nohxx`

O perfil Steam precisa estar público. Se o arquivo não carregar, o site usa `assets/avatar.gif`.

## Créditos

- Base do site: **BoxCodes**, por Hawk. Leia a [Licença](LICENSE.md).
- Animações ASCII: [ascii-magic-art](https://www.ascii-magic.com/ascii) (MIT).
- Ícones animados: [lucide-animated](https://lucide-animated.com/) (MIT).
