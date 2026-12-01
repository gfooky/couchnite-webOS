/* Translations. The app follows the TV's language (navigator.language) unless the user
   picks one in Settings. To add a language: copy the "en" block and translate the values. */
(function () {
  'use strict';
  var PW = (window.PW = window.PW || {});

  var STRINGS = {
    en: {
      'lang.name': 'English',
      'lang.auto': 'TV language',

      'connect.title': 'Connect to your PC',
      'connect.lead': 'Open Playnite on your PC with the <b>Playnite webOS</b> extension installed. The TV and the PC must be on the same network.',
      'connect.search': 'Search network',
      'connect.manualLabel': 'Or type the PC address',
      'connect.connect': 'Connect',
      'connect.lastUsed': 'last used',
      'connect.searching': 'Looking for Playnite on the network…',
      'connect.searchingPrefix': 'Looking for Playnite on {prefix}.x … {percent}%',
      'connect.pick': 'Choose your PC:',
      'connect.none': 'No PC found. Make sure Playnite is open, or type the address.',
      'connect.connecting': 'Connecting…',
      'connect.typeIp': 'Type the PC IP, for example 192.168.0.10',
      'connect.notPlaynite': 'This address is not a Playnite with the extension.',
      'connect.failed': 'Could not connect to {name}: {error}',

      'pair.title': 'Pair with {name}',
      'pair.thePc': 'the PC',
      'pair.lead': 'A 4-digit code just appeared on the PC screen. Type it with the remote’s number keys.',
      'pair.confirm': 'Pair',
      'pair.newCode': 'New code',
      'pair.cancel': 'Cancel',
      'pair.requesting': 'Asking the PC for a code…',
      'pair.sent': 'Code sent to the PC. It expires in 5 minutes.',
      'pair.pairing': 'Pairing…',
      'pair.fourDigits': 'The code has 4 digits.',
      'pair.noCode': 'No code yet. Use “New code”.',

      'home.home': 'Home',
      'home.library': 'Library',
      'home.refresh': 'Refresh',
      'home.search': 'Search',
      'search.placeholder': 'Search games',
      'search.recent': 'Recently played',
      'search.results': '{n} results',
      'search.more': '{n} results, showing the first {max}. Keep typing to narrow down.',
      'search.none': 'Nothing found for “{q}”.',
      'home.settings': 'Settings',
      'home.empty': 'No games in the Playnite library yet. Import your games on the PC and choose “Refresh”.',
      'home.seeAll': 'See all',
      'row.continue': 'Continue playing',
      'row.favorites': 'Favorites',
      'row.installed': 'Installed',
      'row.added': 'Recently added',
      'row.mostPlayed': 'Most played',

      'game.installed': 'Installed',
      'game.notInstalled': 'Not installed',
      'game.favorite': 'Favorite',
      'game.playedWhen': 'Played {when}',
      'game.played': '{time} played',

      'library.title': 'Library',
      'library.all': 'All',
      'library.installed': 'Installed',
      'library.favorites': 'Favorites',
      'library.notInstalled': 'Not installed',
      'library.count.one': '{n} game',
      'library.count.other': '{n} games',
      'library.empty': 'Nothing here.',

      'detail.play': 'Play',
      'detail.install': 'Install on PC',
      'detail.installHint': 'Installation starts on the PC',
      'detail.viaMoonlight': 'Via Moonlight',
      'detail.viaHdmi': 'Via HDMI',
      'detail.trailer': 'Trailer',
      'detail.back': 'Back',
      'detail.playtime': 'Time played',
      'detail.neverPlayed': 'Never played',
      'detail.lastPlayed': 'Last played',
      'detail.status': 'Status',
      'detail.critics': 'Critics',
      'detail.community': 'Community',
      'detail.developer': 'Developer',
      'detail.publisher': 'Publisher',
      'detail.loading': 'Loading…',
      'detail.noDescription': 'No description.',

      'trailer.hint': 'OK pause · Left/Right 10 s · Back to exit',
      'trailer.error': 'Could not play this trailer.',
      'trailer.resumeTitle': 'The trailer is already playing',
      'trailer.resume': 'Continue from {time}',
      'trailer.restart': 'Start over',
      'source.local': 'Local',
      'library.allSources': 'All libraries',

      'mode.hdmi': 'Switch to {input}',
      'mode.hdmiUnset': 'Switch to the PC input',
      'hdmi.pickTitle': 'Which input is your PC on?',
      'hdmi.notConnected': 'not connected',
      'hdmi.detected': 'PC found on {input}',
      'settings.hdmiAuto': 'Ask when playing',
      'mode.moonlight': 'Moonlight',
      'mode.none': 'Just open on PC',

      'settings.title': 'Settings',
      'settings.mode': 'When playing',
      'settings.modeHint': 'What the TV does after the game opens on the PC',
      'settings.hdmi': 'PC HDMI input',
      'settings.hdmiHint': 'The input your PC is plugged into',
      'settings.moonlight': 'Moonlight app',
      'settings.moonlightHint': 'ID of the app installed on the TV',
      'settings.moonlightSaved': 'Moonlight app saved.',
      'settings.homeTrailers': 'Trailers on the home screen',
      'settings.homeTrailersHint': 'Plays a muted trailer behind the selected game',
      'settings.performance': 'Performance mode',
      'settings.wait': 'Wait for the game to open',
      'settings.waitHint': 'Switch when the game starts, or after this time (e.g. a launcher asking to update)',
      'settings.waitOff': 'Do not wait',
      'settings.seconds': '{n} s',
      'settings.section.play': 'Playing',
      'settings.section.look': 'Look',
      'settings.section.home': 'Home screen',
      'settings.section.library': 'Library',
      'settings.section.pc': 'PC',
      'settings.accent': 'Accent color',
      'settings.accentHint': 'Buttons, highlights and progress bars',
      'settings.cardSize': 'Card size',
      'settings.cardStyle': 'Card style',
      'settings.cardStyleHint': 'Covers, or the game artwork with its logo',
      'settings.homeRows': 'Home rows',
      'settings.homeRowsHint': 'Which rows show and in what order',
      'settings.rowsOn': '{n} shown',
      'settings.previewSound': 'Trailer preview with sound',
      'settings.previewDelay': 'Wait before the preview',
      'settings.librarySort': 'Sort library by',
      'settings.showHidden': 'Show hidden games',
      'settings.showHiddenHint': 'Games hidden in Playnite',
      'accent.violet': 'Violet',
      'accent.blue': 'Blue',
      'accent.teal': 'Teal',
      'accent.green': 'Green',
      'accent.yellow': 'Yellow',
      'accent.orange': 'Orange',
      'accent.red': 'Red',
      'accent.pink': 'Pink',
      'cardSize.small': 'Small',
      'cardSize.medium': 'Medium',
      'cardSize.large': 'Large',
      'cardStyle.cover': 'Covers',
      'cardStyle.banner': 'Artwork',
      'sort.name': 'Name',
      'sort.lastActivity': 'Recently played',
      'sort.added': 'Recently added',
      'sort.playtime': 'Time played',
      'homeRows.help': 'OK shows or hides a row. Left and Right move it up or down.',
      'rowName.continue': 'Continue playing',
      'rowName.favorites': 'Favorites',
      'rowName.installed': 'Installed',
      'rowName.added': 'Recently added',
      'rowName.sources': 'One row per store (Steam, Epic…)',
      'rowName.mostPlayed': 'Most played',
      'detail.timeToBeat': 'To beat',
      'detail.about': 'About',
      'detail.released': 'Released',
      'detail.achievements': 'Achievements',
      'detail.rarity': '{n}% of players',
      'detail.hltbMain': 'Main story',
      'detail.hltbExtra': 'Main + extras',
      'detail.hltbAll': 'Completionist',
      'detail.sessions': 'Recent sessions',
      'detail.sessionsCount': '{n} sessions',
      'detail.lastTwoWeeks': '{time} in the last 2 weeks',
      'detail.screenshots': 'Screenshots',
      'settings.detailMusic': 'Game music on its page',
      'settings.detailMusicHint': 'From the UniPlaySong extension, when it has music for the game',
      'settings.section.parental': 'Parental control',
      'parental.title': 'Parental control',
      'parental.toggleHint': 'Hide games by age rating or tag, protected by a PIN',
      'parental.list': 'Hidden ratings and tags',
      'parental.listHint': 'Choose what to hide (needs the PIN)',
      'parental.blockedCount': '{n} hidden',
      'parental.help': 'OK hides or shows the games with that rating or tag, everywhere in the app.',
      'parental.rating': 'Age rating',
      'parental.tag': 'Tag',
      'parental.hidden': 'Hidden',
      'parental.shown': 'Shown',
      'parental.nothing': 'The library has no age ratings or tags yet.',
      'parental.enterPin': 'Enter the PIN',
      'parental.newPin': 'Choose a 4-digit PIN',
      'parental.confirmPin': 'Type the PIN again',
      'parental.wrongPin': 'Wrong PIN.',
      'parental.pinMismatch': 'The PINs do not match. Try again.',
      'parental.ok': 'OK',
      'settings.clock': 'Clock',
      'settings.screensaver': 'Screensaver',
      'settings.screensaverHint': 'Artwork slideshow after this idle time',
      'settings.minutes': '{n} min',
      'settings.clockHint': 'Time in the top bar',
      'play.waiting': 'Waiting for the game to open on the PC',
      'play.waitingHint': 'Switching in {s} s · OK: switch now · Back: stay here',
      'nowPlaying.label': 'Playing: {name}',
      'settings.performanceHint': 'No animations or trailer previews, for a snappier TV',
      'settings.language': 'Language',
      'settings.languageHint': 'Restarts the app',
      'settings.test': 'Test switching',
      'settings.testHint': 'Does the configured switch now, without opening a game',
      'settings.pc': 'Connected PC',
      'settings.pcHint': 'Choose to switch PC or pair again',
      'settings.back': 'Back',
      'settings.on': 'On',
      'settings.off': 'Off',

      'play.opening': 'Opening on PC',
      'play.installing': 'Installing on PC',
      'play.installStarted': 'Installation started on the PC.',
      'play.alreadyRunning': 'The game is already open on the PC.',
      'play.testing': 'Testing switch',
      'play.opened': 'Game opened on the PC.',
      'play.nothing': 'Nothing to do in this mode.',
      'play.openingMoonlight': 'Opening Moonlight…',
      'play.switchingHdmi': 'Switching to {input}…',
      'play.browser': '(Outside the TV) the TV would open {app} here',
      'play.moonlightFailed': 'Could not open Moonlight ({app}). Check the ID in Settings.',
      'play.hdmiFailed': 'Could not switch automatically. Change to {input} with the remote.',

      'app.connecting': 'Connecting',
      'app.searching': 'Looking for your PC on the network',
      'toast.libraryUpdated': 'Library updated: {n} games.',
      'toast.started': '{name} opened on the PC',
      'toast.stopped': '{name} closed',
      'toast.installed': '{name} installed',
      'toast.game': 'Game',
      'toast.unpaired': 'This TV is no longer paired. Pair again.',
      'toast.error': 'Something went wrong.',

      'time.minutes': '{m} min',
      'time.hours': '{h} h',
      'time.hoursMinutes': '{h} h {m} min',
      'time.today': 'today',
      'time.yesterday': 'yesterday',
      'time.days': '{n} days ago',
      'time.month': '1 month ago',
      'time.months': '{n} months ago',
      'time.year': '1 year ago',
      'time.years': '{n} years ago',

      'err.unauthorized': 'This TV is not paired with the PC.',
      'err.pairing_expired': 'The pairing request expired. Start again.',
      'err.pairing_locked': 'Wrong code too many times. Start again.',
      'err.invalid_code': 'Wrong code.',
      'err.too_many_requests': 'Too many pairing requests. Wait a few minutes.',
      'err.game_not_found': 'Game not found on the PC.',
      'err.timeout': 'The PC did not answer in time.',
      'err.network': 'Could not reach the PC.',
      'err.no_video': 'This game has no trailer.'
    },

    pt: {
      'lang.name': 'Português',
      'lang.auto': 'Idioma da TV',

      'connect.title': 'Conectar ao PC',
      'connect.lead': 'Abra o Playnite no PC com a extensão <b>Playnite webOS</b> instalada. A TV e o PC precisam estar na mesma rede.',
      'connect.search': 'Procurar na rede',
      'connect.manualLabel': 'Ou digite o endereço do PC',
      'connect.connect': 'Conectar',
      'connect.lastUsed': 'último usado',
      'connect.searching': 'Procurando o Playnite na rede…',
      'connect.searchingPrefix': 'Procurando o Playnite em {prefix}.x … {percent}%',
      'connect.pick': 'Escolha o PC:',
      'connect.none': 'Nenhum PC encontrado. Confira se o Playnite está aberto ou digite o endereço.',
      'connect.connecting': 'Conectando…',
      'connect.typeIp': 'Digite o IP do PC, por exemplo 192.168.0.10',
      'connect.notPlaynite': 'Esse endereço não é um Playnite com a extensão.',
      'connect.failed': 'Não foi possível conectar a {name}: {error}',

      'pair.title': 'Parear com {name}',
      'pair.thePc': 'o PC',
      'pair.lead': 'Um código de 4 dígitos apareceu na tela do PC. Digite-o com os números do controle.',
      'pair.confirm': 'Parear',
      'pair.newCode': 'Novo código',
      'pair.cancel': 'Cancelar',
      'pair.requesting': 'Pedindo código ao PC…',
      'pair.sent': 'Código enviado para o PC. Ele expira em 5 minutos.',
      'pair.pairing': 'Pareando…',
      'pair.fourDigits': 'O código tem 4 dígitos.',
      'pair.noCode': 'Ainda sem código. Use “Novo código”.',

      'home.home': 'Início',
      'home.library': 'Biblioteca',
      'home.refresh': 'Atualizar',
      'home.search': 'Buscar',
      'search.placeholder': 'Buscar jogos',
      'search.recent': 'Jogados recentemente',
      'search.results': '{n} resultados',
      'search.more': '{n} resultados, mostrando os {max} primeiros. Continue digitando para filtrar.',
      'search.none': 'Nada encontrado para “{q}”.',
      'home.settings': 'Ajustes',
      'home.empty': 'Nenhum jogo na biblioteca do Playnite ainda. Importe seus jogos no PC e escolha “Atualizar”.',
      'home.seeAll': 'Ver todos',
      'row.continue': 'Continuar jogando',
      'row.favorites': 'Favoritos',
      'row.installed': 'Instalados',
      'row.added': 'Adicionados recentemente',
      'row.mostPlayed': 'Mais jogados',

      'game.installed': 'Instalado',
      'game.notInstalled': 'Não instalado',
      'game.favorite': 'Favorito',
      'game.playedWhen': 'Jogado {when}',
      'game.played': '{time} jogadas',

      'library.title': 'Biblioteca',
      'library.all': 'Todos',
      'library.installed': 'Instalados',
      'library.favorites': 'Favoritos',
      'library.notInstalled': 'Não instalados',
      'library.count.one': '{n} jogo',
      'library.count.other': '{n} jogos',
      'library.empty': 'Nada por aqui.',

      'detail.play': 'Jogar',
      'detail.install': 'Instalar no PC',
      'detail.installHint': 'A instalação começa no PC',
      'detail.viaMoonlight': 'Via Moonlight',
      'detail.viaHdmi': 'Via HDMI',
      'detail.trailer': 'Trailer',
      'detail.back': 'Voltar',
      'detail.playtime': 'Tempo jogado',
      'detail.neverPlayed': 'Nunca jogado',
      'detail.lastPlayed': 'Última vez',
      'detail.status': 'Status',
      'detail.critics': 'Crítica',
      'detail.community': 'Comunidade',
      'detail.developer': 'Desenvolvedora',
      'detail.publisher': 'Distribuidora',
      'detail.loading': 'Carregando…',
      'detail.noDescription': 'Sem descrição.',

      'trailer.hint': 'OK pausa · Esquerda/Direita 10 s · Voltar sai',
      'trailer.error': 'Não foi possível tocar este trailer.',
      'trailer.resumeTitle': 'O trailer já está tocando',
      'trailer.resume': 'Continuar de {time}',
      'trailer.restart': 'Começar do início',
      'source.local': 'Local',
      'library.allSources': 'Todas as bibliotecas',

      'mode.hdmi': 'Trocar para {input}',
      'mode.hdmiUnset': 'Trocar para a entrada do PC',
      'hdmi.pickTitle': 'Em qual entrada está o PC?',
      'hdmi.notConnected': 'desconectada',
      'hdmi.detected': 'PC encontrado em {input}',
      'settings.hdmiAuto': 'Perguntar ao jogar',
      'mode.moonlight': 'Moonlight',
      'mode.none': 'Só abrir no PC',

      'settings.title': 'Ajustes',
      'settings.mode': 'Ao jogar',
      'settings.modeHint': 'O que a TV faz depois de abrir o jogo no PC',
      'settings.hdmi': 'Entrada HDMI do PC',
      'settings.hdmiHint': 'Em qual entrada o PC está ligado',
      'settings.moonlight': 'App do Moonlight',
      'settings.moonlightHint': 'ID do app instalado na TV',
      'settings.moonlightSaved': 'App do Moonlight salvo.',
      'settings.homeTrailers': 'Trailers na tela inicial',
      'settings.homeTrailersHint': 'Toca o trailer sem som atrás do jogo selecionado',
      'settings.performance': 'Modo desempenho',
      'settings.wait': 'Esperar o jogo abrir',
      'settings.waitHint': 'Troca quando o jogo abrir, ou depois desse tempo (ex.: launcher pedindo atualização)',
      'settings.waitOff': 'Não esperar',
      'settings.seconds': '{n} s',
      'settings.section.play': 'Jogar',
      'settings.section.look': 'Aparência',
      'settings.section.home': 'Tela inicial',
      'settings.section.library': 'Biblioteca',
      'settings.section.pc': 'PC',
      'settings.accent': 'Cor de destaque',
      'settings.accentHint': 'Botões, destaques e barras de progresso',
      'settings.cardSize': 'Tamanho dos cartões',
      'settings.cardStyle': 'Estilo dos cartões',
      'settings.cardStyleHint': 'Capas, ou a arte do jogo com o logo',
      'settings.homeRows': 'Fileiras da tela inicial',
      'settings.homeRowsHint': 'Quais fileiras aparecem e em que ordem',
      'settings.rowsOn': '{n} visíveis',
      'settings.previewSound': 'Prévia do trailer com som',
      'settings.previewDelay': 'Espera antes da prévia',
      'settings.librarySort': 'Ordenar biblioteca por',
      'settings.showHidden': 'Mostrar jogos ocultos',
      'settings.showHiddenHint': 'Jogos ocultos no Playnite',
      'accent.violet': 'Violeta',
      'accent.blue': 'Azul',
      'accent.teal': 'Turquesa',
      'accent.green': 'Verde',
      'accent.yellow': 'Amarelo',
      'accent.orange': 'Laranja',
      'accent.red': 'Vermelho',
      'accent.pink': 'Rosa',
      'cardSize.small': 'Pequeno',
      'cardSize.medium': 'Médio',
      'cardSize.large': 'Grande',
      'cardStyle.cover': 'Capas',
      'cardStyle.banner': 'Arte do jogo',
      'sort.name': 'Nome',
      'sort.lastActivity': 'Jogados recentemente',
      'sort.added': 'Adicionados recentemente',
      'sort.playtime': 'Tempo jogado',
      'homeRows.help': 'OK mostra ou esconde uma fileira. Esquerda e Direita mudam a posição.',
      'rowName.continue': 'Continuar jogando',
      'rowName.favorites': 'Favoritos',
      'rowName.installed': 'Instalados',
      'rowName.added': 'Adicionados recentemente',
      'rowName.sources': 'Uma fileira por loja (Steam, Epic…)',
      'rowName.mostPlayed': 'Mais jogados',
      'detail.timeToBeat': 'Para zerar',
      'detail.about': 'Sobre',
      'detail.released': 'Lançamento',
      'detail.achievements': 'Conquistas',
      'detail.rarity': '{n}% dos jogadores',
      'detail.hltbMain': 'História',
      'detail.hltbExtra': 'História + extras',
      'detail.hltbAll': '100%',
      'detail.sessions': 'Sessões recentes',
      'detail.sessionsCount': '{n} sessões',
      'detail.lastTwoWeeks': '{time} nas últimas 2 semanas',
      'detail.screenshots': 'Screenshots',
      'settings.detailMusic': 'Música do jogo na página dele',
      'settings.detailMusicHint': 'Da extensão UniPlaySong, quando ela tem música para o jogo',
      'settings.section.parental': 'Controle parental',
      'parental.title': 'Controle parental',
      'parental.toggleHint': 'Esconde jogos por classificação etária ou tag, protegido por PIN',
      'parental.list': 'Classificações e tags escondidas',
      'parental.listHint': 'Escolha o que esconder (pede o PIN)',
      'parental.blockedCount': '{n} escondidas',
      'parental.help': 'OK esconde ou mostra os jogos com aquela classificação ou tag, no app inteiro.',
      'parental.rating': 'Classificação etária',
      'parental.tag': 'Tag',
      'parental.hidden': 'Escondido',
      'parental.shown': 'Visível',
      'parental.nothing': 'A biblioteca ainda não tem classificações etárias nem tags.',
      'parental.enterPin': 'Digite o PIN',
      'parental.newPin': 'Escolha um PIN de 4 dígitos',
      'parental.confirmPin': 'Digite o PIN de novo',
      'parental.wrongPin': 'PIN incorreto.',
      'parental.pinMismatch': 'Os PINs não batem. Tente de novo.',
      'parental.ok': 'OK',
      'settings.clock': 'Relógio',
      'settings.screensaver': 'Protetor de tela',
      'settings.screensaverHint': 'Mostra as artes dos jogos depois desse tempo parado',
      'settings.minutes': '{n} min',
      'settings.clockHint': 'Hora na barra superior',
      'play.waiting': 'Esperando o jogo abrir no PC',
      'play.waitingHint': 'Trocando em {s} s · OK: trocar agora · Voltar: ficar aqui',
      'nowPlaying.label': 'Jogando: {name}',
      'settings.performanceHint': 'Sem animações nem prévias de trailer, para a TV responder mais rápido',
      'settings.language': 'Idioma',
      'settings.languageHint': 'Reinicia o app',
      'settings.test': 'Testar troca',
      'settings.testHint': 'Faz a troca configurada agora, sem abrir jogo',
      'settings.pc': 'PC conectado',
      'settings.pcHint': 'Escolha para trocar de PC ou parear de novo',
      'settings.back': 'Voltar',
      'settings.on': 'Ligado',
      'settings.off': 'Desligado',

      'play.opening': 'Abrindo no PC',
      'play.installing': 'Instalando no PC',
      'play.installStarted': 'A instalação começou no PC.',
      'play.alreadyRunning': 'O jogo já está aberto no PC.',
      'play.testing': 'Testando troca',
      'play.opened': 'Jogo aberto no PC.',
      'play.nothing': 'Nada a fazer neste modo.',
      'play.openingMoonlight': 'Abrindo o Moonlight…',
      'play.switchingHdmi': 'Trocando para {input}…',
      'play.browser': '(Fora da TV) aqui a TV abriria {app}',
      'play.moonlightFailed': 'Não foi possível abrir o Moonlight ({app}). Confira o ID em Ajustes.',
      'play.hdmiFailed': 'Não foi possível trocar sozinho. Mude para {input} pelo controle.',

      'app.connecting': 'Conectando',
      'app.searching': 'Procurando o PC na rede',
      'toast.libraryUpdated': 'Biblioteca atualizada: {n} jogos.',
      'toast.started': '{name} aberto no PC',
      'toast.stopped': '{name} encerrado',
      'toast.installed': '{name} instalado',
      'toast.game': 'Jogo',
      'toast.unpaired': 'Esta TV não está mais pareada. Pareie de novo.',
      'toast.error': 'Algo deu errado.',

      'time.minutes': '{m} min',
      'time.hours': '{h} h',
      'time.hoursMinutes': '{h} h {m} min',
      'time.today': 'hoje',
      'time.yesterday': 'ontem',
      'time.days': 'há {n} dias',
      'time.month': 'há 1 mês',
      'time.months': 'há {n} meses',
      'time.year': 'há 1 ano',
      'time.years': 'há {n} anos',

      'err.unauthorized': 'Esta TV não está pareada com o PC.',
      'err.pairing_expired': 'O pedido de pareamento expirou. Comece de novo.',
      'err.pairing_locked': 'Código incorreto várias vezes. Comece de novo.',
      'err.invalid_code': 'Código incorreto.',
      'err.too_many_requests': 'Muitos pedidos de pareamento. Aguarde alguns minutos.',
      'err.game_not_found': 'Jogo não encontrado no PC.',
      'err.timeout': 'O PC não respondeu a tempo.',
      'err.network': 'Não foi possível falar com o PC.',
      'err.no_video': 'Este jogo não tem trailer.'
    }
  };

  var LANGUAGES = ['en', 'pt'];

  function detect() {
    var tv = String(navigator.language || 'en').toLowerCase();
    for (var i = 0; i < LANGUAGES.length; i++) {
      if (tv.indexOf(LANGUAGES[i]) === 0) return LANGUAGES[i];
    }
    return 'en';
  }

  var current = 'en';

  /** choice: "auto" or a language code. */
  function setLanguage(choice) {
    current = choice && STRINGS[choice] ? choice : detect();
    document.documentElement.lang = current === 'pt' ? 'pt-BR' : current;
  }

  function t(key, vars) {
    var table = STRINGS[current] || STRINGS.en;
    var text = table[key];
    if (text === undefined) text = STRINGS.en[key];
    if (text === undefined) return key;
    if (vars) {
      text = text.replace(/\{(\w+)\}/g, function (match, name) {
        return vars[name] !== undefined && vars[name] !== null ? vars[name] : match;
      });
    }
    return text;
  }

  /** Error text for the user: translated by error code when we know it. */
  function errorText(error) {
    if (!error) return t('toast.error');
    var key = 'err.' + error.code;
    var translated = t(key);
    if (translated !== key) return translated;
    return error.message || t('toast.error');
  }

  function formatPlaytime(seconds) {
    seconds = Number(seconds) || 0;
    if (seconds < 60) return null;
    var h = Math.floor(seconds / 3600);
    var m = Math.floor((seconds % 3600) / 60);
    if (h === 0) return t('time.minutes', { m: m });
    return m ? t('time.hoursMinutes', { h: h, m: m }) : t('time.hours', { h: h });
  }

  function formatRelative(dateText) {
    if (!dateText) return null;
    var date = new Date(dateText);
    if (isNaN(date.getTime())) return null;
    var days = Math.floor((Date.now() - date.getTime()) / 86400000);
    if (days <= 0) return t('time.today');
    if (days === 1) return t('time.yesterday');
    if (days < 30) return t('time.days', { n: days });
    if (days < 365) {
      var months = Math.floor(days / 30);
      return months === 1 ? t('time.month') : t('time.months', { n: months });
    }
    var years = Math.floor(days / 365);
    return years === 1 ? t('time.year') : t('time.years', { n: years });
  }

  PW.i18n = {
    languages: LANGUAGES,
    setLanguage: setLanguage,
    current: function () {
      return current;
    },
    nameOf: function (code) {
      return (STRINGS[code] || STRINGS.en)['lang.name'];
    }
  };
  PW.t = t;
  PW.errorText = errorText;
  PW.formatPlaytime = formatPlaytime;
  PW.formatRelative = formatRelative;
  setLanguage('auto');
})();
