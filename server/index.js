const fs = require('fs');
const path = require('path');
const express = require('express');
const http = require('http');
const https = require('https');
const { Server } = require('socket.io');

const PORT = process.env.PORT || 3000;
const HTTPS_PORT = process.env.HTTPS_PORT || 3443;

const app = express();
app.use(express.static(path.join(__dirname, '..', 'public')));

// --- Configuração do jogo ---
const ATTACK_MS = 10000; // janela em que o atacante tenta fazer o outro rir
const FREEZE_MS = 5000; // janela em que nenhum dos dois pode rir
const TURN_MS = ATTACK_MS + FREEZE_MS;
const DRAIN_PER_SEC = 5; // pontos perdidos por segundo a rir indevidamente
const TICK_MS = 100;
const GAME_DURATION_MS = 60000; // duração máxima da partida

/** @type {Map<string, Room>} */
const rooms = new Map();

function makeRoomCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code;
  do {
    code = Array.from({ length: 4 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join('');
  } while (rooms.has(code));
  return code;
}

function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const SUITCASE_DECIDE_DELAY_MS = 10000; // janela mínima de perguntas antes de se poder decidir

class Room {
  constructor(code, gameType) {
    this.code = code;
    this.gameType = gameType === 'suitcase' ? 'suitcase' : 'laugh';
    this.sockets = { p1: null, p2: null };
    this.ready = { p1: false, p2: false };
    this.laughing = { p1: false, p2: false };
    this.phase = 'lobby'; // lobby | countdown | playing | ended
    this.balance = 50; // 0..100, quota do jogador 1 na barra
    this.turn = 1; // quem está a atacar (1 ou 2)
    this.turnPhase = 'attack'; // attack | freeze
    this.turnStartedAt = 0;
    this.gameStartedAt = 0;
    this.winner = null;
    this.interval = null;
    this.score = { p1: 0, p2: 0 }; // vitórias acumuladas nesta sala (entre revanches)
    this.suit = null; // estado do Suitcase Game, só preenchido quando gameType === 'suitcase'
  }

  other(role) {
    return role === 'p1' ? 'p2' : 'p1';
  }

  broadcast(event, data) {
    for (const role of ['p1', 'p2']) {
      const s = this.sockets[role];
      if (s) s.emit(event, data);
    }
  }

  publicState() {
    const elapsed = this.phase === 'playing' ? Date.now() - this.turnStartedAt : 0;
    const phaseMs = this.turnPhase === 'attack' ? ATTACK_MS : FREEZE_MS;
    const phaseElapsed = this.turnPhase === 'attack' ? elapsed : elapsed - ATTACK_MS;
    return {
      phase: this.phase,
      balance: this.balance,
      turn: this.turn,
      turnPhase: this.turnPhase,
      msLeftInPhase: Math.max(0, phaseMs - phaseElapsed),
      msLeftInGame: this.phase === 'playing' ? Math.max(0, GAME_DURATION_MS - (Date.now() - this.gameStartedAt)) : GAME_DURATION_MS,
      winner: this.winner,
      bothConnected: !!(this.sockets.p1 && this.sockets.p2),
      laughing: this.laughing,
      score: this.score,
    };
  }

  startCountdown() {
    if (this.phase !== 'lobby') return;
    this.phase = 'countdown';
    this.broadcast('countdown', { seconds: 3 });
    setTimeout(() => this.startGame(), 3000);
  }

  startGame() {
    if (this.gameType === 'suitcase') return this.startSuitcaseGame();
    this.phase = 'playing';
    this.balance = 50;
    this.turn = 1;
    this.turnPhase = 'attack';
    this.turnStartedAt = Date.now();
    this.gameStartedAt = this.turnStartedAt;
    this.winner = null;
    if (this.interval) clearInterval(this.interval);
    this.interval = setInterval(() => this.tick(), TICK_MS);
  }

  tick() {
    if (this.phase !== 'playing') return;
    const now = Date.now();
    const elapsed = now - this.turnStartedAt;

    if (elapsed >= TURN_MS) {
      this.turn = this.turn === 1 ? 2 : 1;
      this.turnStartedAt = now;
      this.turnPhase = 'attack';
    } else {
      this.turnPhase = elapsed < ATTACK_MS ? 'attack' : 'freeze';
    }

    const dtSec = TICK_MS / 1000;
    const drain = DRAIN_PER_SEC * dtSec;

    // determina quem não pode rir neste instante
    const attackerRole = this.turn === 1 ? 'p1' : 'p2';
    const defenderRole = this.other(attackerRole);
    const forbidden = this.turnPhase === 'attack' ? [defenderRole] : ['p1', 'p2'];

    for (const role of forbidden) {
      if (this.laughing[role]) {
        this.balance += role === 'p1' ? -drain : drain;
      }
    }
    this.balance = Math.min(100, Math.max(0, this.balance));

    if (this.balance <= 0 || this.balance >= 100) {
      this.phase = 'ended';
      this.winner = this.balance <= 0 ? 2 : 1;
    } else if (now - this.gameStartedAt >= GAME_DURATION_MS) {
      this.phase = 'ended';
      this.winner = this.balance > 50 ? 1 : this.balance < 50 ? 2 : 'draw';
    }

    if (this.phase === 'ended') {
      if (this.winner === 1) this.score.p1 += 1;
      else if (this.winner === 2) this.score.p2 += 1;
      clearInterval(this.interval);
      this.interval = null;
    }

    this.broadcast('state', this.publicState());
  }

  // ---------- Suitcase Game ----------
  // 5 malas: 1 cheque de $1M, 1 veneno, 3 vazias. Quem escolhe vê o conteúdo
  // só para si (ver pickSuitcase); o outro só decide se troca de mala com
  // ele ou se o deixa ficar, sem saber o que está lá dentro.
  startSuitcaseGame() {
    this.phase = 'playing';
    this.winner = null;
    this.suit = {
      contents: shuffle(['jackpot', 'bomb', 'empty', 'empty', 'empty']),
      opened: [false, false, false, false, false],
      chooserRole: 'p1',
      round: 1,
      pickedIndex: null,
      decideReadyAt: 0,
      lastResult: null,
    };
    this.broadcastSuitcaseState();
  }

  pickSuitcase(role, index) {
    const s = this.suit;
    if (!s || this.gameType !== 'suitcase' || this.phase !== 'playing') return;
    if (role !== s.chooserRole) return;
    if (s.pickedIndex != null) return;
    if (!Number.isInteger(index) || index < 0 || index > 4 || s.opened[index]) return;

    s.pickedIndex = index;
    s.decideReadyAt = Date.now() + SUITCASE_DECIDE_DELAY_MS;
    const chooserSocket = this.sockets[s.chooserRole];
    if (chooserSocket) chooserSocket.emit('suitcase-reveal', { index, content: s.contents[index] });
    this.broadcastSuitcaseState();
  }

  decideSuitcase(role, trade) {
    const s = this.suit;
    if (!s || this.gameType !== 'suitcase' || this.phase !== 'playing') return;
    const askerRole = this.other(s.chooserRole);
    if (role !== askerRole) return;
    if (s.pickedIndex == null) return;
    if (Date.now() < s.decideReadyAt) return;

    const index = s.pickedIndex;
    const content = s.contents[index];
    const holder = trade ? askerRole : s.chooserRole;
    s.opened[index] = true;
    s.lastResult = { index, content, holder, traded: trade };
    s.pickedIndex = null;

    if (content === 'bomb') {
      // Quem fica com a bomba perde logo -- o outro ganha a ronda.
      this.phase = 'ended';
      this.winner = holder === 'p1' ? 2 : 1;
      this.score[holder === 'p1' ? 'p2' : 'p1'] += 1;
    } else if (content === 'jackpot') {
      // Quem fica com o milhão ganha logo -- não há mais rondas a jogar.
      this.phase = 'ended';
      this.winner = holder === 'p1' ? 1 : 2;
      this.score[holder] += 1;
    } else if (s.opened.every(Boolean)) {
      this.phase = 'ended';
      this.winner = 'draw';
    } else {
      s.chooserRole = askerRole;
      s.round += 1;
    }
    this.broadcastSuitcaseState();
  }

  broadcastSuitcaseState() {
    const s = this.suit;
    this.broadcast('suitcase-state', {
      phase: this.phase,
      round: s.round,
      chooserRole: s.chooserRole,
      pickedIndex: s.pickedIndex,
      opened: s.opened,
      decideReadyAt: s.decideReadyAt,
      lastResult: s.lastResult,
      winner: this.winner,
      bothConnected: !!(this.sockets.p1 && this.sockets.p2),
      score: this.score,
    });
  }

  destroy() {
    if (this.interval) clearInterval(this.interval);
  }
}

function attachSocketServer(server) {
  const s = new Server(server, { cors: { origin: '*' } });
  registerHandlers(s);
  return s;
}

function leaveCurrentRoom(socket) {
  const code = socket.data.room;
  const role = socket.data.role;
  if (!code || !role) return;
  const room = rooms.get(code);
  socket.data.room = null;
  socket.data.role = null;
  if (!room) return;
  if (room.sockets[role] === socket) {
    room.sockets[role] = null;
    room.broadcast('player-left', { role });
  }
  if (!room.sockets.p1 && !room.sockets.p2) {
    room.destroy();
    rooms.delete(code);
  }
}

function registerHandlers(io) {
  io.on('connection', (socket) => {
    socket.data.room = null;
    socket.data.role = null;

    socket.on('create-room', (payload, cb) => {
      leaveCurrentRoom(socket);
      const code = makeRoomCode();
      const room = new Room(code, payload && payload.gameType);
      room.sockets.p1 = socket;
      rooms.set(code, room);
      socket.data.room = code;
      socket.data.role = 'p1';
      cb && cb({ ok: true, code, role: 'p1', gameType: room.gameType });
    });

    socket.on('join-room', ({ code }, cb) => {
      code = (code || '').trim().toUpperCase();
      const room = rooms.get(code);
      if (!room) return cb && cb({ ok: false, error: 'Room not found.' });
      if (room.sockets.p2 === socket) {
        return cb && cb({ ok: true, code, role: 'p2', gameType: room.gameType }); // já estava nesta sala, clique repetido
      }
      if (room.sockets.p2 && room.sockets.p2.connected) {
        return cb && cb({ ok: false, error: 'Room is already full.' });
      }
      leaveCurrentRoom(socket);
      room.sockets.p2 = socket;
      socket.data.room = code;
      socket.data.role = 'p2';
      cb && cb({ ok: true, code, role: 'p2', gameType: room.gameType });
      room.sockets.p1 && room.sockets.p1.emit('player-joined');
      socket.emit('player-joined');
    });

    socket.on('suitcase-pick', ({ index }) => {
      const room = rooms.get(socket.data.room);
      if (!room) return;
      room.pickSuitcase(socket.data.role, index);
    });

    socket.on('suitcase-decide', ({ trade }) => {
      const room = rooms.get(socket.data.room);
      if (!room) return;
      room.decideSuitcase(socket.data.role, !!trade);
    });

    socket.on('signal', ({ data }) => {
      const room = rooms.get(socket.data.room);
      if (!room) return;
      const targetRole = room.other(socket.data.role);
      const target = room.sockets[targetRole];
      if (target) target.emit('signal', { data, from: socket.data.role });
    });

    socket.on('ready', () => {
      const room = rooms.get(socket.data.room);
      if (!room) return;
      room.ready[socket.data.role] = true;
      room.broadcast('ready-state', room.ready);
      if (room.ready.p1 && room.ready.p2) room.startCountdown();
    });

    socket.on('laugh-state', ({ laughing }) => {
      const room = rooms.get(socket.data.room);
      if (!room || room.phase !== 'playing') return;
      room.laughing[socket.data.role] = !!laughing;
    });

    socket.on('rematch', () => {
      const room = rooms.get(socket.data.room);
      if (!room) return;
      room.ready = { p1: false, p2: false };
      room.phase = 'lobby';
      room.broadcast('reset-lobby', {});
    });

    socket.on('disconnect', () => leaveCurrentRoom(socket));
  });
}

// --- Arranque dos servidores HTTP e HTTPS ---
const httpServer = http.createServer(app);
attachSocketServer(httpServer);
httpServer.listen(PORT, () => console.log(`HTTP  em  http://localhost:${PORT}`));

const certDir = path.join(__dirname, '..', 'certs');
const keyPath = path.join(certDir, 'key.pem');
const certPath = path.join(certDir, 'cert.pem');

if (fs.existsSync(keyPath) && fs.existsSync(certPath)) {
  const httpsServer = https.createServer(
    { key: fs.readFileSync(keyPath), cert: fs.readFileSync(certPath) },
    app
  );
  attachSocketServer(httpsServer);
  httpsServer.listen(HTTPS_PORT, () =>
    console.log(`HTTPS em  https://localhost:${HTTPS_PORT}  (usa o IP local para testar nos telemóveis)`)
  );
} else {
  console.log('Sem certificado HTTPS (corre "npm run cert" para gerar). Em telemóveis a câmara só funciona via HTTPS.');
}
