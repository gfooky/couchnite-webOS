/* What's new, shown in Settings > About. Newest first; one entry per version, in each UI language. */
(function () {
  'use strict';
  var PW = (window.PW = window.PW || {});

  PW.CHANGELOG = [
    {
      version: '0.7.1',
      en: [
        'Updates: a dot on the Settings button when a new version is out; Settings > About > Updates installs it (TVs with Homebrew Channel)',
        'Playnite shows a notification when a new extension is out; click it to install'
      ],
      pt: [
        'Atualizações: um ponto no botão de Ajustes quando sai uma versão nova; Ajustes > Sobre > Atualizações instala (TVs com Homebrew Channel)',
        'O Playnite mostra uma notificação quando sai uma extensão nova; clique para instalar'
      ]
    },
    {
      version: '0.7.0',
      en: [
        'Settings reorganized: options that depend on another one sit under it, and only show when it is on',
        'Card size and style show a preview; screensaver images use check boxes',
        'Volume for the home trailer preview and for game music',
        'Option to let the TV screensaver run while CouchNite is open',
        'About: what is new, links for feedback, GitHub and Ko-fi, and Restore defaults',
        'Fixed: the settings list could stay scrolled off screen after the Moonlight field',
        'Fixed: Up from a game page goes to Home, and Down comes back to where you were',
        'Fixed: the Moonlight app list in Settings opens right away, without waiting for the PC'
      ],
      pt: [
        'Configurações reorganizadas: opções que dependem de outra ficam embaixo dela e só aparecem quando ela está ligada',
        'Tamanho e estilo dos cartões mostram uma prévia; as imagens do protetor de tela usam caixas de seleção',
        'Volume da prévia de trailers e da música do jogo',
        'Opção para deixar o protetor de tela da TV funcionar com o CouchNite aberto',
        'Sobre: novidades, links para feedback, GitHub e Ko-fi, e Restaurar padrões',
        'Corrigido: a lista de configurações podia ficar rolada para fora da tela depois do campo do Moonlight',
        'Corrigido: subir na página do jogo vai para Início, e descer volta para onde você estava',
        'Corrigido: a lista de apps do Moonlight nos Ajustes abre na hora, sem esperar o PC'
      ]
    },
    {
      version: '0.6.15',
      en: ['Play answers right away, even when Playnite takes long to start the game (dialogs, pre-launch scripts)'],
      pt: ['Jogar responde na hora, mesmo quando o Playnite demora para abrir o jogo (diálogos, scripts antes de abrir)']
    },
    {
      version: '0.6.12 – 0.6.14',
      en: [
        'The PC shows the game artwork instead of the Windows desktop before and after the game',
        'Setting for how long the artwork stays after the TV is back'
      ],
      pt: [
        'O PC mostra a arte do jogo em vez da área de trabalho antes e depois do jogo',
        'Configuração de quanto tempo a arte fica depois que a TV volta'
      ]
    },
    {
      version: '0.6.10 – 0.6.11',
      en: ['Moonlight opens straight into the PC (Desktop or a chosen Sunshine app) instead of its host list'],
      pt: ['O Moonlight abre direto no PC (Desktop ou um app do Sunshine à sua escolha) em vez da lista de PCs']
    },
    {
      version: '0.6.9',
      en: ['Splash Plus support: the TV switches right away while its splash shows on the PC'],
      pt: ['Suporte ao Splash Plus: a TV troca na hora enquanto o splash aparece no PC']
    },
    {
      version: '0.6.7 – 0.6.8',
      en: ['One Play button with an arrow to pick the input or Moonlight', 'Favorite updates in place, with an animation'],
      pt: ['Um só botão Jogar, com uma seta para escolher a entrada ou o Moonlight', 'Favoritar atualiza sem piscar, com uma animação']
    },
    {
      version: '0.6.0 – 0.6.6',
      en: [
        'New game page; Steam trailers through the PC',
        'Library filters by platform and genre, with search',
        'Screensaver images from several groups'
      ],
      pt: [
        'Nova página do jogo; trailers da Steam pelo PC',
        'Filtros da biblioteca por plataforma e gênero, com busca',
        'Imagens do protetor de tela de vários grupos'
      ]
    }
  ];
})();
