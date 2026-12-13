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
scripts/index.js    status Steam, revelação com pulso ASCII, player, specs/storage em camada (a música não para)
scripts/ascii/      peças ASCII próprias (pulso de círculos, chuva cinza) + ponte com a lib

vendor/ascii-magic-art/   biblioteca de animações ASCII (MIT) — só os arquivos usados
data/steam.json           nome, avatar e status do perfil Steam
data/specs.json           specs padrão (reserva do Firestore)
data/storage.json         arquivos padrão (reserva do Firestore)
data/hw-db.json           banco de CPUs/GPUs (índice relativo) usado no score de My Specs
scripts/bench.js          acha a peça escrita nas specs, identifica a marca e calcula o score
tools/sync-steam.mjs      gera data/steam.json a partir do perfil público
.github/workflows/steam-sync.yml   confere a Steam a cada minuto (rodadas em corrente)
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

## Score do PC

O bloco **Score** em My Specs (botão no topo, abre e fecha) é calculado sozinho a partir dos itens **CPU** e **GPU** das specs: o modelo é procurado em `data/hw-db.json`, a marca (NVIDIA, AMD ou Intel) é identificada e aparece com o logo, e o site mostra notas de 0 a 1000 (GPU, CPU e geral) e o FPS médio estimado em Full HD, QHD e 4K. O banco usa um índice relativo aproximado, compilado dos gráficos da TechPowerUp; para incluir uma peça nova, adicione uma linha `[marca, nome, índice, apelidos, link]` no arquivo (o link da página da peça é opcional e aparece nas fontes do bloco; sem ele, a fonte aponta para a base da TechPowerUp).

## Sincronização com a Steam

O nome, a foto e o status (online, ausente, ocupado, jogando, offline) vêm de `data/steam.json`. A página relê o arquivo a cada minuto.

- **Automático:** a GitHub Action `Steam sync` fica de vigia: confere a Steam a cada minuto por ~5h40, só faz commit quando algo muda e, ao terminar, dispara a próxima rodada (o agendamento do GitHub atrasa muito, por isso não dá para depender só dele).
- **Manual:** `node tools/sync-steam.mjs nohxx`

O perfil Steam precisa estar público. Se o arquivo não carregar, o site usa `assets/avatar.gif`.

## Créditos

- Base do site: **BoxCodes**, por Felipe Schmitz. Leia a [Licença](LICENSE.md).
- Animações ASCII: [ascii-magic-art](https://www.ascii-magic.com/ascii) (MIT).
- Ícones animados: [lucide-animated](https://lucide-animated.com/) (MIT).
