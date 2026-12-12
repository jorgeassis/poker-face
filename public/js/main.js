(() => {
  const socket = io();

  const el = (id) => document.getElementById(id);
  const lobby = el('lobby');
  const logo = el('logo');
  const wakeOverlay = el('wakeOverlay');
  const titleMask = el('titleMask');
  const tagline = el('tagline');
  const btn1v1 = el('btn1v1');
  const btnAbout = el('btnAbout');
  const startScreen = el('startScreen');
  const gamesScreen = el('gamesScreen');
  const suitDiamonds = el('suitDiamonds');
  const suitSpades = el('suitSpades');
  const menuScreen = el('menuScreen');
  const game = el('game');
  const suitcaseGame = el('suitcaseGame');
  const suitcaseScore = el('suitcaseScore');
  const suitcaseRoundInfo = el('suitcaseRoundInfo');
  const suitcaseStage = el('suitcaseStage');
  const suitcaseCamOther = el('suitcaseCamOther');
  const suitcaseVideoOther = el('suitcaseVideoOther');
  const suitcaseGrid = el('suitcaseGrid');
  const suitcaseButtons = Array.from(suitcaseGrid.querySelectorAll('.gift-btn'));
  const suitcaseHint = el('suitcaseHint');
  const suitcaseDecide = el('suitcaseDecide');
  const btnSuitcaseKeep = el('btnSuitcaseKeep');
  const btnSuitcaseTrade = el('btnSuitcaseTrade');
  const overlayGiftReveal = el('overlayGiftReveal');
  const revealFlash = el('revealFlash');
  const spotlightStage = el('spotlightStage');
  const revealGift = el('revealGift');
  const revealContent = el('revealContent');
  const revealLabel = el('revealLabel');
  const roomCard = el('roomCard');
  const roomCodeDisplay = el('roomCodeDisplay');
  const lobbyStatus = el('lobbyStatus');
  const lobbyError = el('lobbyError');
  const inputCode = el('inputCode');

  const paneTop = el('paneTop');
  const paneBottom = el('paneBottom');
  const videoTop = el('videoTop');
  const videoBottom = el('videoBottom');
  const labelTop = el('labelTop');
  const labelBottom = el('labelBottom');
  const dotTop = el('dotTop');
  const dotBottom = el('dotBottom');
  const barFillP1 = el('barFillP1');
  const barFillP2 = el('barFillP2');
  const turnInfo = el('turnInfo');
  const timerRing = el('timerRing');
  const gameTimer = el('gameTimer');
  const hint = el('hint');

  const overlayCountdown = el('overlayCountdown');
  const countdownNumber = el('countdownNumber');
  const overlayGameover = el('overlayGameover');
  const gameoverResult = el('gameoverResult');
  const gameoverScore = el('gameoverScore');
  const btnRematch = el('btnRematch');
  const btnBackHome = el('btnBackHome');

  let role = null; // 'p1' | 'p2'
  let gameMode = 'laugh'; // 'laugh' | 'suitcase' -- qual jogo escolhemos no ecrã de naipes
  let localDetector = null;
  let peer = null;

  const other = (r) => (r === 'p1' ? 'p2' : 'p1');
  const myPane = () => (role === 'p1' ? paneTop : paneBottom);
  const otherPane = () => (role === 'p1' ? paneBottom : paneTop);
  const myVideo = () => (role === 'p1' ? videoTop : videoBottom);
  const otherVideo = () => (role === 'p1' ? videoBottom : videoTop);

  function showError(msg) {
    lobbyError.textContent = msg;
  }

  // Técnica FLIP: mede a posição antes/depois de uma mudança de layout e anima
  // a diferença, para elementos vizinhos deslizarem suavemente em vez de saltar.
  // Com { fadeOut: true } o elemento sobe exatamente à mesma distância/
  // velocidade que o resto da coluna (mesmo deltaY, mesma transição de
  // transform), só que ao mesmo tempo vai desaparecendo e desfocando ao
  // longo de todo o movimento -- sem rodar/encolher, só um translateY puro,
  // para parecer que sobe "a par" do título em vez de passar de uma posição
  // para a outra.
  function slideToNewPosition(el, firstRect, opts = {}) {
    // Com deltaY explícito (ex: o logo, que já saiu do fluxo e por isso não
    // tem uma posição "natural" própria para medir), usa-se esse valor em
    // vez de o calcular a partir de firstRect/posição atual.
    const deltaY = opts.deltaY != null ? opts.deltaY : firstRect.top - el.getBoundingClientRect().top;
    if (!deltaY && !opts.fadeOut) return;

    // Preserva o filtro de repouso do próprio elemento (ex: o drop-shadow do
    // logo) ao lado do blur, para a lista de filtros ter sempre a mesma
    // estrutura nos dois lados da transição e conseguir interpolar o blur.
    const restFilter = getComputedStyle(el).filter;
    const baseFilter = restFilter === 'none' ? '' : restFilter;
    const duration = opts.duration || 1100;

    el.style.transition = 'none';
    el.style.transform = `translateY(${deltaY}px)`;
    if (!opts.noBlur) el.style.filter = `blur(6px)${baseFilter ? ' ' + baseFilter : ''}`;
    if (opts.fadeOut) el.style.opacity = '1';
    el.getBoundingClientRect(); // força reflow antes de ligar a transição

    requestAnimationFrame(() => {
      el.style.transition = `transform ${duration}ms cubic-bezier(0.22, 0.61, 0.36, 1)${opts.noBlur ? '' : `, filter ${duration}ms ease`}${opts.fadeOut ? `, opacity ${duration}ms ease` : ''}`;
      el.style.transform = '';
      if (!opts.noBlur) el.style.filter = `blur(0px)${baseFilter ? ' ' + baseFilter : ''}`;
      if (opts.fadeOut) el.style.opacity = '0';
    });

    el.addEventListener(
      'transitionend',
      () => {
        el.style.transition = '';
        el.style.filter = '';
        if (opts.fadeOut) {
          el.hidden = true;
          // Larga o "position: fixed" que o tirou do fluxo (ver btnCreate) e
          // o opacity:0 inline, para se reaparecer mais tarde
          // (revertRoomCard) voltar a ser um elemento normal da coluna, em
          // vez de ficar preso invisível quando a animação de entrada
          // seguinte acabar e a classe for removida.
          el.style.position = '';
          el.style.left = '';
          el.style.top = '';
          el.style.width = '';
          el.style.height = '';
          el.style.margin = '';
          el.style.opacity = '';
        }
      },
      { once: true }
    );
  }

  // Elementos diretos de um contentor, exceto os indicados.
  function childrenExcept(container, excludeEls) {
    const excluded = Array.isArray(excludeEls) ? excludeEls : excludeEls ? [excludeEls] : [];
    return Array.from(container.children).filter((c) => !excluded.includes(c));
  }

  // Anima uma lista de elementos para a sua nova posição depois de changeFn
  // alterar o layout. Cada entrada pode ser um elemento (animação normal) ou
  // um par [elemento, opts] para passar opções a slideToNewPosition.
  function animateReflow(entries, changeFn) {
    const normalized = entries.map((e) => (Array.isArray(e) ? e : [e, {}]));
    const firstRects = normalized.map(([e]) => e.getBoundingClientRect());
    changeFn();
    normalized.forEach(([e, opts], i) => slideToNewPosition(e, firstRects[i], opts));
  }

  // Dispara (ou reinicia) a animação de entrada "glass swoosh" de um balão.
  function playGlassSwoosh(card) {
    card.classList.remove('swoosh-in');
    void card.offsetWidth;
    card.classList.add('swoosh-in');
  }

  // Dispara a animação de saída do balão; só ao fim dela é que onDone esconde
  // o balão e repõe o resto da página (para não cortar a animação a meio).
  function playGlassSwooshOut(card, onDone) {
    card.classList.remove('swoosh-out');
    void card.offsetWidth;
    card.classList.add('swoosh-out');
    card.addEventListener(
      'animationend',
      () => {
        card.classList.remove('swoosh-out');
        onDone();
      },
      { once: true }
    );
  }

  // Esconde de novo "A tua sala" (ex: criámos uma sala e depois entrámos
  // noutra) e volta tudo ao estado normal: o logo reaparece e o título/
  // tagline/balões deslizam suavemente para a posição de 2 balões, tal como
  // tinham deslizado para cima quando a sala apareceu.
  function revertRoomCard() {
    if (roomCard.hidden) return;
    playGlassSwooshOut(roomCard, () => {
      animateReflow([
        titleMask,
        ...childrenExcept(menuScreen, roomCard),
      ], () => { roomCard.hidden = true; });

      logo.hidden = false;
      logo.classList.remove('logo-swoosh-in');
      void logo.offsetWidth;
      logo.classList.add('logo-swoosh-in');

      tagline.hidden = false;
      tagline.classList.remove('fade-up-in');
      void tagline.offsetWidth;
      tagline.classList.add('fade-up-in');
    });
  }

  // Remove sempre a classe no fim da animação, para que possa voltar a ser
  // despoletada do zero no próximo clique, mesmo a meio de uma animação anterior.
  // Para as animações de entrada (fade-up-in / logo-swoosh-in) isto também
  // larga o filter que a animação ficou a segurar (fill-mode: both), para
  // não deixar nenhum resíduo de blur depois de tudo assentar.
  lobby.addEventListener('animationend', (e) => {
    if (e.target.classList.contains('swoosh-in')) e.target.classList.remove('swoosh-in');
    if (e.target.classList.contains('fade-up-in')) e.target.classList.remove('fade-up-in');
    if (e.target.classList.contains('logo-swoosh-in')) e.target.classList.remove('logo-swoosh-in');
    if (e.target.classList.contains('fall-in')) e.target.classList.remove('fall-in');
  });

  // ---------- Arranque / "a acordar o servidor" ----------
  // Em hosting gratuito (ex: Render) o servidor adormece sem uso e demora
  // uns 30-50s a responder ao primeiro pedido depois disso. Só mostramos o
  // ecrã de "a acordar" se a ligação ao socket demorar mesmo — num servidor
  // já acordado (ou em localhost) isto nunca chega a aparecer.
  let entranceStarted = false;
  function playEntrance() {
    if (entranceStarted) return;
    entranceStarted = true;
    logo.classList.remove('entrance-hidden');
    logo.classList.add('logo-swoosh-in');
    [titleMask, tagline, btn1v1, btnAbout].forEach((e) => {
      e.classList.remove('entrance-hidden');
      e.classList.add('fade-up-in');
    });
  }

  const wakeTimer = setTimeout(() => {
    wakeOverlay.hidden = false;
    requestAnimationFrame(() => wakeOverlay.classList.add('show'));
  }, 700);

  socket.on('connect', () => {
    clearTimeout(wakeTimer);
    if (!wakeOverlay.hidden) {
      wakeOverlay.classList.remove('show');
      wakeOverlay.addEventListener('transitionend', () => { wakeOverlay.hidden = true; }, { once: true });
    }
    playEntrance();
  });

  // ---------- Sons ----------
  // Usa a Web Audio API em vez de <audio>, para tocar com o mínimo de
  // atraso possível em relação ao clique.
  const SOUND_VOLUME = 0.45;
  const soundUrls = {
    click1: 'sounds/glass-click-1.mp3',
    click2: 'sounds/glass-click-2.mp3',
    click3: 'sounds/glass-click-3.mp3',
    click4: 'sounds/glass-click-4.mp3',
  };

  // Os ficheiros em si podem ser descarregados já, sem precisar de nenhum
  // gesto do utilizador — só a descodificação e a reprodução é que
  // dependem do AudioContext.
  const soundData = {};
  Object.entries(soundUrls).forEach(([name, url]) => {
    fetch(url)
      .then((r) => r.arrayBuffer())
      .then((data) => { soundData[name] = data; })
      .catch(() => {});
  });

  // No Safari, criar o AudioContext ao carregar a página e só lhe dar
  // "resume()" no primeiro gesto não chega: fica com uma latência fixa e
  // constante em todos os cliques (ao contrário do Chrome, onde isto nunca
  // se nota). O que resolve é mesmo o "new AudioContext()" acontecer
  // dentro do próprio gesto do utilizador, por isso só se cria aqui.
  let audioCtx = null;
  const soundBuffers = {};

  function unlockAudio() {
    if (audioCtx) return;
    audioCtx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });

    // som silencioso para o motor de áudio arrancar de vez, já dentro do gesto
    const silence = audioCtx.createBuffer(1, 1, 22050);
    const source = audioCtx.createBufferSource();
    source.buffer = silence;
    source.connect(audioCtx.destination);
    source.start(0);

    Object.entries(soundData).forEach(([name, data]) => {
      audioCtx.decodeAudioData(data.slice(0))
        .then((buffer) => { soundBuffers[name] = buffer; })
        .catch(() => {});
    });
  }
  ['pointerdown', 'touchend', 'keydown'].forEach((evt) =>
    document.addEventListener(evt, unlockAudio, { once: true })
  );

  function playSound(name, volumeScale = 1) {
    const buffer = soundBuffers[name];
    if (!audioCtx || !buffer) return;
    // Depois de usar a câmara/WebRTC durante um jogo todo, telemóveis (sobretudo
    // iOS) por vezes suspendem o AudioContext sozinhos a meio da sessão -- sem
    // isto, os sons ficavam mudos dali em diante, já que só havia um
    // "desbloqueio" no primeiro gesto da página inteira. resume() não faz nada
    // se já estiver a correr, por isso é seguro chamar sempre.
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const source = audioCtx.createBufferSource();
    source.buffer = buffer;
    const gain = audioCtx.createGain();
    gain.gain.value = SOUND_VOLUME * volumeScale;
    source.connect(gain).connect(audioCtx.destination);
    source.start(0);
  }

  // ---------- Ecrã inicial ----------
  el('btn1v1').addEventListener('click', () => {
    playSound('click1');
    // O logo/título/tagline deslizam suavemente para a nova posição (mais
    // acima), em vez de saltarem, enquanto a grelha de naipes aparece com
    // o mesmo desfoque de vidro do balão "A tua sala".
    animateReflow(childrenExcept(lobby, [startScreen, gamesScreen, menuScreen]), () => {
      startScreen.hidden = true;
      gamesScreen.hidden = false;
    });

    titleMask.classList.add('menu-open');
    Array.from(gamesScreen.querySelectorAll('.suit-btn')).forEach(playGlassSwoosh);
  });

  // Ouros e espadas já têm jogo implementado (o de fazer o outro rir, e o
  // das malas) -- paus e copas mostram a mesma mecânica de seleção e
  // "Coming soon", mas um 2º clique neles não leva a lado nenhum, à espera
  // dos próximos jogos.
  const suitGameModes = {
    [suitDiamonds.id]: 'laugh',
    [suitSpades.id]: 'suitcase',
  };
  const SUIT_SWOOSH_OUT_MS = 320;
  const suitButtons = Array.from(gamesScreen.querySelectorAll('.suit-btn'));
  let selectedSuitBtn = null;

  // 1º clique num naipe: só o destaca (cresce um pouco, nome do jogo sobe
  // do fundo do balão) e esbate os outros 3 (encolhem e escurecem), para
  // confirmar antes de entrar mesmo no jogo -- fica à espera de um 2º
  // clique (ver .suit-btn.selected/.dimmed no CSS).
  function selectSuit(btn) {
    selectedSuitBtn = btn;
    btn.classList.add('selected');
    suitButtons.forEach((b) => { if (b !== btn) b.classList.add('dimmed'); });
  }

  // Clicar fora do balão enquanto está destacado desiste da escolha e
  // repõe os 4 naipes todos iguais, sem avançar para o Create/Join Room.
  function deselectSuit() {
    if (!selectedSuitBtn) return;
    selectedSuitBtn.classList.remove('selected');
    suitButtons.forEach((b) => b.classList.remove('dimmed'));
    selectedSuitBtn = null;
  }

  suitButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      if (selectedSuitBtn === btn) {
        // 2º clique (já selecionado): só ouros e espadas têm para onde ir --
        // confirma e segue para o Create/Join Room, com a mesma saída
        // rápida de sempre (ver .suit-btn.swoosh-out-fast no CSS): o balão
        // "A tua sala" usa 1.3s, mas aqui tem de ser bem mais curto para o
        // Create/Join Room entrar quase de imediato a seguir.
        const chosenMode = suitGameModes[btn.id];
        if (!chosenMode) return;
        gameMode = chosenMode;
        playSound('click3');
        deselectSuit();
        suitButtons.forEach((b) => {
          b.classList.remove('swoosh-out-fast');
          void b.offsetWidth;
          b.classList.add('swoosh-out-fast');
        });
        setTimeout(() => {
          animateReflow(childrenExcept(lobby, [startScreen, gamesScreen, menuScreen]), () => {
            gamesScreen.hidden = true;
            menuScreen.hidden = false;
          });
          suitButtons.forEach((b) => b.classList.remove('swoosh-out-fast'));
          playGlassSwoosh(createCard);
          playGlassSwoosh(joinCard);
        }, SUIT_SWOOSH_OUT_MS);
        return;
      }

      playSound('click2');
      if (selectedSuitBtn) deselectSuit();
      selectSuit(btn);
    });
  });

  document.addEventListener('click', (e) => {
    if (selectedSuitBtn && !selectedSuitBtn.contains(e.target)) {
      playSound('click2', 0.5);
      deselectSuit();
    }
  });

  // O título faz de botão "voltar ao início" enquanto o menu 1v1 está
  // aberto: ao pairar o rato mostra "HOME" na mesma máscara/posição do
  // "POKER FACE" (em vez de abrir espaço para um texto novo). Num
  // touchscreen não há hover, por isso o 1º toque só revela "HOME" (sem
  // navegar); um 2º toque no título é que navega. Tocar fora do título
  // enquanto "HOME" está visível faz voltar a mostrar "POKER FACE".
  // (hover: none)/(pointer: coarse) identifica ecrãs táteis de forma
  // explícita, em vez de depender da ordem natural de mouseenter/click (que
  // em ferramentas de automação por rato nunca reflete um toque real).
  const isTouchDevice = matchMedia('(hover: none), (pointer: coarse)').matches;

  if (!isTouchDevice) {
    titleMask.addEventListener('mouseenter', () => {
      if (titleMask.classList.contains('menu-open')) titleMask.classList.add('show-home');
    });
    titleMask.addEventListener('mouseleave', () => titleMask.classList.remove('show-home'));
  }
  titleMask.addEventListener('click', () => {
    if (!titleMask.classList.contains('menu-open')) return;
    if (isTouchDevice && !titleMask.classList.contains('show-home')) {
      titleMask.classList.add('show-home');
      return;
    }
    playSound('click4');
    goHome();
  });
  document.addEventListener('click', (e) => {
    if (titleMask.classList.contains('show-home') && !titleMask.contains(e.target)) {
      titleMask.classList.remove('show-home');
    }
  });

  // Volta do menu "criar sala / entrar numa sala" para o ecrã inicial, com
  // os balões a desaparecerem e o logo/título/tagline a descerem de volta
  // à posição inicial, em vez de um reload que corta tudo de repente.
  const HOME_TRANSITION_MS = 700;
  const HOME_BUTTONS_DELAY_MS = 170;

  function goHome() {
    // como se o rato tivesse saído: o título volta já a "POKER FACE" antes
    // de o resto da transição começar.
    titleMask.classList.remove('show-home');
    titleMask.classList.remove('menu-open');

    // Se o logo/tagline tinham desaparecido (fadeOut ao criar uma sala, ver
    // btnCreate) e ainda não tinham voltado a aparecer (ex: foi direto ao
    // Home sem passar por "Entrar numa sala"/revertRoomCard), ficavam
    // escondidos para sempre -- nunca mais voltavam a aparecer. Em vez de
    // entrarem no FLIP normal (não faz sentido medir a posição de um
    // elemento que não está visível), repõem-se aqui com a mesma entrada
    // (fade + desfoque a subir) usada em revertRoomCard().
    const logoWasHidden = logo.hidden;
    const taglineWasHidden = tagline.hidden;
    if (logoWasHidden) logo.hidden = false;
    if (taglineWasHidden) tagline.hidden = false;

    // Pode estar aberta a grelha de naipes ou já o menu "criar/entrar numa
    // sala" -- o Home tem de desfazer o que estiver mesmo visível.
    const activeScreen = gamesScreen.hidden ? menuScreen : gamesScreen;

    // O logo/título/tagline deslizam (sem desfoque, só a posição muda) da
    // posição atual para a de repouso do ecrã inicial -- mede-se antes de
    // qualquer mudança, tal como no resto do FLIP usado no site.
    const flipEls = childrenExcept(lobby, [startScreen, gamesScreen, menuScreen])
      .filter((e) => (e === logo ? !logoWasHidden : true))
      .filter((e) => (e === tagline ? !taglineWasHidden : true));
    const firstRects = flipEls.map((e) => e.getBoundingClientRect());

    // O ecrã ativo fica pinado exatamente onde estava no ecrã (fixed), para
    // os balões poderem continuar a cair/desfocar no mesmo sítio por cima,
    // enquanto o resto do layout já passa para o ecrã inicial por baixo.
    const activeRect = activeScreen.getBoundingClientRect();
    activeScreen.style.position = 'fixed';
    activeScreen.style.left = `${activeRect.left}px`;
    activeScreen.style.top = `${activeRect.top}px`;
    activeScreen.style.width = `${activeRect.width}px`;
    activeScreen.style.margin = '0';
    activeScreen.style.zIndex = '10';

    // 1v1/Sobre ficam escondidos (não a animação ainda) até ser a vez
    // deles, para não aparecerem já com o ecrã inicial, parados, antes de a
    // queda deles começar.
    [btn1v1, btnAbout].forEach((e) => e.classList.add('entrance-hidden'));
    startScreen.hidden = false;

    flipEls.forEach((e, i) => slideToNewPosition(e, firstRects[i], { duration: HOME_TRANSITION_MS, noBlur: true }));

    if (logoWasHidden) {
      logo.classList.remove('logo-swoosh-in');
      void logo.offsetWidth;
      logo.classList.add('logo-swoosh-in');
    }
    if (taglineWasHidden) {
      tagline.classList.remove('fade-up-in');
      void tagline.offsetWidth;
      tagline.classList.add('fade-up-in');
    }

    const visibleCards = activeScreen === menuScreen
      ? [createCard, joinCard, ...(roomCard.hidden ? [] : [roomCard])]
      : Array.from(gamesScreen.querySelectorAll('.suit-btn'));
    visibleCards.forEach((card) => {
      card.classList.remove('fall-out');
      void card.offsetWidth;
      card.classList.add('fall-out');
    });

    // Só a meio da queda dos balões antigos (já bem desfocados) é que o
    // 1v1/Sobre começam a descer de bem mais acima para o lugar deles.
    setTimeout(() => {
      [btn1v1, btnAbout].forEach((e) => {
        e.classList.remove('entrance-hidden');
        e.classList.remove('fall-in');
        void e.offsetWidth;
        e.classList.add('fall-in');
      });
    }, HOME_BUTTONS_DELAY_MS);

    setTimeout(() => {
      activeScreen.hidden = true;
      activeScreen.style.position = '';
      activeScreen.style.left = '';
      activeScreen.style.top = '';
      activeScreen.style.width = '';
      activeScreen.style.margin = '';
      activeScreen.style.zIndex = '';
      visibleCards.forEach((card) => card.classList.remove('fall-out'));
      if (activeScreen === menuScreen && !roomCard.hidden) roomCard.hidden = true;
    }, HOME_TRANSITION_MS + 50);
  }

  el('btnAbout').addEventListener('click', () => {
    // Por fazer.
  });

  // ---------- Lobby ----------
  el('btnCreate').addEventListener('click', () => {
    playSound('click3');
    showError('');
    socket.emit('create-room', { gameType: gameMode }, (res) => {
      if (!res.ok) return showError(res.error || 'Could not create the room.');
      role = res.role;
      gameMode = res.gameType;

      if (roomCard.hidden) {
        // Tanto o logo como a tagline ("You laugh, you lose.") deixam de
        // caber assim que a 3ª bolha aparece -- em vez de ficarem cortados,
        // desaparecem com desfoque, libertando o espaço deles para o título
        // (que fica completo) e os balões. O espaço só podia colapsar
        // quando o próprio fade acabasse (~1.1s depois), fazendo o resto da
        // tela "saltar" mais um bocado de repente nesse momento -- por isso
        // tiram-se já do fluxo (fixed na posição exata onde estavam) antes
        // de medir o resto: o espaço deles desaparece já na mesma reflow
        // que tudo o resto, e eles continuam a deslizar/desfocar por cima,
        // como overlays.
        const normalEls = [titleMask, ...childrenExcept(menuScreen, roomCard)];
        const firstRects = normalEls.map((e) => e.getBoundingClientRect());
        const logoRect = logo.hidden ? null : logo.getBoundingClientRect();
        const taglineRect = tagline.hidden ? null : tagline.getBoundingClientRect();

        function pinFixed(fadeEl, rect) {
          fadeEl.style.position = 'fixed';
          fadeEl.style.left = `${rect.left}px`;
          fadeEl.style.top = `${rect.top}px`;
          fadeEl.style.width = `${rect.width}px`;
          fadeEl.style.height = `${rect.height}px`;
          fadeEl.style.margin = '0';
        }
        if (logoRect) pinFixed(logo, logoRect);
        if (taglineRect) pinFixed(tagline, taglineRect);

        roomCard.hidden = false;

        // O título é o elemento seguinte na coluna: usa-se o deslocamento
        // dele para o logo/tagline (já fora do fluxo) continuarem a
        // acompanhar o mesmo movimento para cima enquanto desaparecem.
        const columnDeltaY = (logoRect || taglineRect)
          ? firstRects[0].top - normalEls[0].getBoundingClientRect().top
          : 0;

        normalEls.forEach((e, i) => slideToNewPosition(e, firstRects[i]));
        if (logoRect) slideToNewPosition(logo, null, { fadeOut: true, deltaY: columnDeltaY });
        if (taglineRect) slideToNewPosition(tagline, null, { fadeOut: true, deltaY: columnDeltaY });
      }

      roomCodeDisplay.textContent = res.code;
      lobbyStatus.textContent = 'Waiting for other players to join…';

      // reinicia sempre a animação de entrada, mesmo que já estivesse a meio
      playGlassSwoosh(roomCard);
    });
  });

  inputCode.addEventListener('input', () => {
    inputCode.value = inputCode.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
  });

  const createCard = el('createCard');
  const joinCard = el('joinCard');

  function setJoinFocusState(active) {
    joinCard.classList.toggle('card-focused', active);
    createCard.classList.toggle('card-dimmed', active);
    roomCard.classList.toggle('card-dimmed', active && !roomCard.hidden);
  }

  inputCode.addEventListener('focus', () => setJoinFocusState(true));

  inputCode.addEventListener('blur', () => setJoinFocusState(false));

  inputCode.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      inputCode.blur();
      el('btnJoin').click();
    }
  });

  el('btnJoin').addEventListener('click', () => {
    playSound('click2');
    showError('');
    const code = inputCode.value.trim();
    if (!code) return showError('Enter the room code.');
    socket.emit('join-room', { code }, (res) => {
      if (!res.ok) return showError(res.error || 'Could not join the room.');
      role = res.role;
      gameMode = res.gameType;
      revertRoomCard();
    });
  });

  socket.on('player-joined', () => setupMedia());

  // ---------- Configuração de câmara + WebRTC + deteção ----------
  async function setupMedia() {
    lobbyStatus.textContent = 'Accessing camera…';
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 720 }, height: { ideal: 1280 } },
        // O Suitcase Game precisa mesmo de ouvir o outro (perguntas/
        // respostas em voz alta), ao contrário do "Try not to laugh", que
        // só precisa da imagem.
        audio: gameMode === 'suitcase',
      });

      if (gameMode === 'suitcase') {
        lobby.hidden = true;
        suitcaseGame.hidden = false;
        suitcaseHint.textContent = 'Connecting to the other phone…';

        peer = new PeerLink(socket, {
          isCaller: role === 'p1',
          localStream: stream,
          onRemoteStream: (remoteStream) => {
            suitcaseVideoOther.srcObject = remoteStream;
            suitcaseHint.textContent = 'Connected! Getting the game ready…';
            socket.emit('ready');
          },
        });
        await peer.start();
        return;
      }

      const localVideo = myVideo();
      localVideo.srcObject = stream;
      localVideo.muted = true;
      myPane().classList.add('mirrored');
      (role === 'p1' ? labelTop : labelBottom).textContent = 'You';

      lobby.hidden = true;
      game.hidden = false;
      hint.textContent = 'Loading the laugh-detection model…';

      await LaughDetector.loadModels();

      localDetector = new LaughDetector.Detector(localVideo, {
        onChange: (laughing) => {
          socket.emit('laugh-state', { laughing });
          toggleDot(role, laughing);
        },
      });
      localDetector.start();

      hint.textContent = 'Connecting to the other phone…';

      peer = new PeerLink(socket, {
        isCaller: role === 'p1',
        localStream: stream,
        onRemoteStream: (remoteStream) => {
          otherVideo().srcObject = remoteStream;
          hint.textContent = 'Connected! Getting the game ready…';
          socket.emit('ready');
        },
      });
      await peer.start();
    } catch (err) {
      console.error(err);
      showError('Could not access the camera: ' + err.message);
    }
  }

  function toggleDot(forRole, active) {
    const dot = forRole === 'p1' ? dotTop : dotBottom;
    dot.classList.toggle('active', !!active);
  }

  // ---------- Countdown ----------
  socket.on('countdown', ({ seconds }) => {
    overlayCountdown.hidden = false;
    let n = seconds;
    countdownNumber.textContent = n;
    const timer = setInterval(() => {
      n -= 1;
      if (n <= 0) {
        clearInterval(timer);
        overlayCountdown.hidden = true;
        return;
      }
      countdownNumber.textContent = n;
    }, 1000);
  });

  // ---------- Estado do jogo ----------
  socket.on('state', (state) => {
    if (state.phase !== 'playing' && state.phase !== 'ended') return;

    barFillP1.style.width = state.balance + '%';
    barFillP2.style.width = 100 - state.balance + '%';

    const attackerRole = state.turn === 1 ? 'p1' : 'p2';
    const defenderRole = other(attackerRole);
    const amAttacker = role === attackerRole;

    if (state.turnPhase === 'attack') {
      turnInfo.textContent = amAttacker ? 'ATTACK! Make them laugh 😈' : "DON'T LAUGH! 🙅";
      turnInfo.className = 'turn-info attack';
    } else {
      turnInfo.textContent = 'FROZEN — NOBODY CAN LAUGH 🧊';
      turnInfo.className = 'turn-info freeze';
    }
    timerRing.textContent = Math.ceil(state.msLeftInPhase / 1000) + 's';

    const secsLeft = Math.max(0, Math.ceil(state.msLeftInGame / 1000));
    const mm = Math.floor(secsLeft / 60);
    const ss = String(secsLeft % 60).padStart(2, '0');
    gameTimer.textContent = `${mm}:${ss}`;
    gameTimer.classList.toggle('urgent', secsLeft <= 10);

    const attackingNow = state.turnPhase === 'attack';
    paneTop.classList.toggle('attacking', attackingNow && attackerRole === 'p1');
    paneBottom.classList.toggle('attacking', attackingNow && attackerRole === 'p2');

    if (state.laughing) {
      toggleDot('p1', state.laughing.p1);
      toggleDot('p2', state.laughing.p2);
    }

    if (state.phase === 'ended') showGameOver(state.winner, state.score);
  });

  // ---------- Suitcase Game ----------
  let suitcaseDecideTimer = null;
  // Quem escolhe vê o conteúdo logo ao abrir a mala (cinematic), mas quem
  // ganha/perde só se sabe depois de o outro decidir trocar ou não -- se
  // isso chegar enquanto o nosso holofote ainda está a decorrer, guarda-se
  // e só mostra o ecrã de fim de jogo quando a cinematic acabar.
  let giftCinematicRunning = false;
  let pendingGameOver = null;

  const GIFT_LABELS = {
    jackpot: 'You found the money!',
    empty: 'You found nothing.',
    bomb: 'You found the bomb.',
  };

  // Tempos (ms) da sequência de holofote: escurece -> o foco de luz cresce
  // -> o presente sobe devagarinho (fechado) -> treme um instante -> a
  // fita voa (abre) -> o conteúdo sobe de dentro, só até meio -> o texto
  // do resultado aparece -> fica visível uns segundos -> fecha e devolve
  // o ecrã ao jogo.
  const GIFT_FADE_MS = 450;
  const GIFT_CONE_MS = 1100;
  const GIFT_RISE_MS = 2400;
  const GIFT_TREMBLE_MS = 450 * 2;
  const GIFT_CONTENT_DELAY_MS = 450; // entre a fita voar e o conteúdo começar a subir
  const GIFT_LABEL_DELAY_MS = 700; // entre o conteúdo aparecer e o texto do resultado
  const GIFT_HOLD_MS = 3000; // quanto tempo fica tudo visível antes de fechar

  function fillRevealContent(content) {
    revealContent.innerHTML = '';
    if (content === 'jackpot') {
      for (let i = 0; i < 3; i++) {
        const bill = document.createElement('span');
        bill.className = 'reveal-content-bill';
        bill.textContent = '💵';
        bill.style.setProperty('--dx', `${(i - 1) * 7}px`);
        bill.style.setProperty('--rot', `${(i - 1) * 8}deg`);
        revealContent.appendChild(bill);
      }
    } else if (content === 'bomb') {
      const glass = document.createElement('div');
      glass.className = 'reveal-bomb-glass';
      const img = document.createElement('img');
      img.className = 'reveal-bomb-img';
      img.src = 'images/bomb.png';
      img.alt = '';
      glass.appendChild(img);
      revealContent.appendChild(glass);
    }
    // vazio: não entra nada -- o texto por baixo é que explica o resultado.
  }

  // O holofote de teatro: escurece o ecrã, o foco de luz cresce, o
  // presente escolhido sobe devagarinho de um "alçapão" (fechado), treme
  // um instante, a fita voa (abre), o conteúdo espreita lá de dentro e o
  // texto confirma o resultado -- só para quem escolheu (ver
  // suitcase-reveal mais abaixo, que só chega a este socket).
  function playGiftRevealCinematic(content) {
    giftCinematicRunning = true;
    revealGift.className = 'reveal-gift';
    revealContent.innerHTML = '';
    revealLabel.className = 'reveal-label';
    revealLabel.textContent = '';
    overlayGiftReveal.className = 'overlay';
    overlayGiftReveal.hidden = false;
    void overlayGiftReveal.offsetWidth;

    requestAnimationFrame(() => overlayGiftReveal.classList.add('show-black'));

    const tConeOn = GIFT_FADE_MS;
    const tRise = tConeOn + GIFT_CONE_MS;
    const tTremble = tRise + GIFT_RISE_MS;
    const tOpen = tTremble + GIFT_TREMBLE_MS;
    const tContent = tOpen + GIFT_CONTENT_DELAY_MS;
    const tLabel = tContent + GIFT_LABEL_DELAY_MS;
    const tClose = tLabel + GIFT_HOLD_MS;

    setTimeout(() => overlayGiftReveal.classList.add('cone-on'), tConeOn);
    setTimeout(() => overlayGiftReveal.classList.add('gift-rise'), tRise);
    setTimeout(() => revealGift.classList.add('trembling'), tTremble);

    setTimeout(() => {
      revealGift.classList.remove('trembling');
      revealGift.classList.add('opened', `content-${content}`);
      fillRevealContent(content);
      playSound('click2', 0.7);
    }, tOpen);

    setTimeout(() => {
      revealGift.classList.add('content-shown');
      if (content === 'jackpot') {
        playSound('click1');
      } else if (content === 'bomb') {
        playSound('click4');
        spotlightStage.classList.add('shake');
        revealFlash.classList.add('flash');
        setTimeout(() => spotlightStage.classList.remove('shake'), 500);
        setTimeout(() => revealFlash.classList.remove('flash'), 600);
      }
    }, tContent);

    setTimeout(() => {
      revealLabel.textContent = GIFT_LABELS[content] || '';
      revealLabel.classList.add('shown');
    }, tLabel);

    setTimeout(() => {
      overlayGiftReveal.hidden = true;
      overlayGiftReveal.className = 'overlay';
      revealGift.className = 'reveal-gift';
      revealContent.innerHTML = '';
      revealLabel.className = 'reveal-label';
      revealLabel.textContent = '';
      suitcaseGrid.classList.remove('return-in');
      void suitcaseGrid.offsetWidth;
      suitcaseGrid.classList.add('return-in');
      giftCinematicRunning = false;
      if (pendingGameOver) {
        const { winner, score } = pendingGameOver;
        pendingGameOver = null;
        showGameOver(winner, score);
      }
    }, tClose);
  }

  socket.on('suitcase-reveal', ({ index, content }) => {
    // Só chega a este socket quando é a nossa vez de escolher -- o outro
    // jogador nunca recebe este evento, por isso a mala dele nunca abre
    // com a cor do conteúdo (ver pickSuitcase no servidor).
    suitcaseButtons[index].classList.add('opened', `content-${content}`);
    playGiftRevealCinematic(content);
  });

  socket.on('suitcase-state', (state) => {
    if (state.phase !== 'playing' && state.phase !== 'ended') return;

    const amChooser = role === state.chooserRole;
    suitcaseStage.classList.toggle('am-chooser', amChooser);
    suitcaseStage.classList.toggle('am-asker', !amChooser);

    suitcaseScore.textContent = `${state.score.p1} - ${state.score.p2}`;
    suitcaseRoundInfo.textContent = `Round ${state.round}`;

    if (state.lastResult) {
      const { index, content, holder } = state.lastResult;
      suitcaseButtons[index].classList.add('opened', `content-${content}`);
    }

    suitcaseButtons.forEach((btn, i) => {
      btn.classList.toggle('picked', state.pickedIndex === i);
      btn.classList.toggle('locked', state.opened[i] || state.pickedIndex != null || !amChooser);
    });

    clearTimeout(suitcaseDecideTimer);
    if (amChooser || state.pickedIndex == null) {
      suitcaseDecide.hidden = true;
    } else {
      const msLeft = state.decideReadyAt - Date.now();
      if (msLeft <= 0) {
        suitcaseDecide.hidden = false;
      } else {
        suitcaseDecide.hidden = true;
        suitcaseDecideTimer = setTimeout(() => { suitcaseDecide.hidden = false; }, msLeft);
      }
    }

    if (state.pickedIndex == null) {
      suitcaseHint.textContent = amChooser
        ? 'Pick a suitcase.'
        : 'Waiting for them to pick a suitcase…';
    } else {
      suitcaseHint.textContent = amChooser
        ? 'Answer their questions…'
        : 'Ask your questions, then decide.';
    }

    if (state.phase === 'ended') {
      if (giftCinematicRunning) {
        pendingGameOver = { winner: state.winner, score: state.score };
      } else {
        showGameOver(state.winner, state.score);
      }
    }
  });

  suitcaseButtons.forEach((btn, i) => {
    btn.addEventListener('click', () => {
      if (btn.classList.contains('locked')) return;
      playSound('click2');
      socket.emit('suitcase-pick', { index: i });
    });
  });

  btnSuitcaseKeep.addEventListener('click', () => {
    playSound('click2');
    socket.emit('suitcase-decide', { trade: false });
  });

  btnSuitcaseTrade.addEventListener('click', () => {
    playSound('click3');
    socket.emit('suitcase-decide', { trade: true });
  });

  function showGameOver(winner, score) {
    const won = (role === 'p1' && winner === 1) || (role === 'p2' && winner === 2);
    gameoverResult.textContent = winner === 'draw' ? 'DRAW' : won ? 'YOU WON' : 'YOU LOST';

    // O botão de revanche muda de texto consoante quem ganhou -- "Rematch"
    // para quem ganhou (ou empate), "Revenge" para quem perdeu.
    btnRematch.textContent = winner !== 'draw' && !won ? 'Revenge' : 'Rematch';

    const yourScore = role === 'p2' ? score.p2 : score.p1;
    const otherScore = role === 'p2' ? score.p1 : score.p2;
    gameoverScore.textContent = `${yourScore} / ${otherScore}`;

    overlayGameover.hidden = false;

    // Resultado, pontuação e os dois botões entram em sequência (ver delays
    // em style.css), em vez de tudo ao mesmo tempo.
    [gameoverResult, gameoverScore, btnRematch, btnBackHome].forEach((e) => {
      e.classList.remove('fade-up-in');
      void e.offsetWidth;
      e.classList.add('fade-up-in');
    });
  }

  socket.on('reset-lobby', () => {
    overlayGameover.hidden = true;
    // Repõe o estado "por entrar" para a animação em sequência poder
    // repetir-se do zero no próximo fim de jogo.
    [gameoverResult, gameoverScore, btnRematch, btnBackHome].forEach((e) => {
      e.classList.remove('fade-up-in');
      e.classList.add('entrance-hidden');
    });
    if (gameMode === 'suitcase') {
      suitcaseButtons.forEach((b) => {
        b.classList.remove('opened', 'picked', 'locked', 'content-jackpot', 'content-bomb', 'content-empty');
      });
      suitcaseDecide.hidden = true;
      suitcaseHint.textContent = 'Waiting for the other player…';
    } else {
      barFillP1.style.width = '50%';
      barFillP2.style.width = '50%';
      gameTimer.textContent = '1:00';
      gameTimer.classList.remove('urgent');
      hint.textContent = 'A aguardar o outro jogador…';
    }
    socket.emit('ready');
  });

  btnRematch.addEventListener('click', () => {
    playSound('click1');
    socket.emit('rematch');
  });

  // Sai do jogo e volta ao ecrã inicial. Um reload simples garante que a
  // câmara/WebRTC/socket ficam todos bem largados, sem ter de desfazer à
  // mão cada estado (peer connection, streams, sala, pontuação, etc.).
  btnBackHome.addEventListener('click', () => {
    playSound('click4');
    // reload() de seguida cortava o som a meio antes de sequer começar a
    // tocar -- dá-se-lhe um instante para arrancar primeiro.
    setTimeout(() => location.reload(), 150);
  });

  socket.on('player-left', () => {
    const msg = 'The other player disconnected. Going back home…';
    if (gameMode === 'suitcase') suitcaseHint.textContent = msg;
    else hint.textContent = msg;
    // Não dá para continuar a jogar sozinho -- volta-se para a casa
    // automaticamente, tal como no botão "Back to Home" (reload simples,
    // para largar bem a câmara/WebRTC/socket).
    setTimeout(() => location.reload(), 1500);
  });

})();
