# Quem Rir Perde

Jogo multiplayer: dois telemóveis, cada um na sua sala Wi-Fi, a tentar fazer o
outro rir. Quem rir no momento errado perde pontos até a barra chegar a 0%.

## Como funciona

- Cada turno dura 15 segundos.
- 10 segundos: o jogador da vez ("atacante") tenta fazer o outro rir. O outro
  ("defensor") não pode rir.
- 5 segundos finais: nenhum dos dois pode rir.
- Depois troca-se o atacante, e repete.
- Quem ri fora de hora perde 5 pontos/seg (de uma barra de 50-50); esses
  pontos passam para o lado do adversário.
- Perde quem a barra do seu lado chegar a 0%.
- A deteção de riso é feita localmente em cada telemóvel, pela própria câmara
  frontal, usando um modelo de expressão facial (face-api.js) — nada de vídeo
  é enviado para nenhum servidor externo, só entre os dois telemóveis.

## Arrancar o servidor

```bash
npm install
npm run cert   # gera um certificado HTTPS autoassinado (só precisa 1x, ou quando o IP mudar)
npm start
```

O servidor fica disponível em:
- `http://localhost:3000` (sem HTTPS, só serve para testar no computador)
- `https://<IP-local>:3443` — **é este que os telemóveis têm de usar**, porque
  o acesso à câmara em browsers mobile só funciona em HTTPS (ou localhost).

O IP local é mostrado no terminal quando corres `npm run cert`. Atualmente é
algo como `https://192.168.1.67:3443` — pode mudar se a rede mudar.

## Jogar

1. Liga os dois telemóveis à **mesma rede Wi-Fi** que o computador.
2. Em cada telemóvel, abre `https://<IP-local>:3443` no browser.
3. Vai aparecer um aviso de "certificado não confiável" — é esperado (é
   autoassinado), aceita/avança em ambos.
4. Num telemóvel, toca em **"Criar sala nova"** — aparece um código de 4
   letras.
5. No outro telemóvel, escreve esse código em **"Entrar numa sala"** e toca
   em **"Entrar"**.
6. Autoriza o acesso à câmara em ambos quando o browser pedir.
7. Quando os dois telemóveis se ligarem um ao outro, o jogo arranca com uma
   contagem decrescente.

## Estrutura do projeto

```
server/index.js     servidor Express + Socket.IO: salas, sinalização WebRTC
                     e o estado de jogo (turnos, timer, pontos) — autoritativo
server/make-cert.sh  gera o certificado HTTPS local (certs/)
public/index.html    layout: câmara do jogador 1 em cima, barra ao centro,
                      câmara do jogador 2 em baixo
public/js/detect.js   deteção de riso local (face-api.js)
public/js/webrtc.js   ligação peer-to-peer de vídeo entre os dois telemóveis
public/js/main.js     lobby, sincronização de estado, renderização do jogo
public/models/        pesos do modelo de deteção facial (tiny face detector
                       + expressões)
```

## Afinar a sensibilidade da deteção de riso

Em `public/js/detect.js`, no construtor do `Detector`:
- `enterThreshold` (default `0.55`) — probabilidade de "happy" a partir da
  qual se considera que a pessoa está a rir.
- `exitThreshold` (default `0.35`) — abaixo deste valor volta a considerar-se
  que não está a rir (histerese, evita oscilar a cada frame).

Se o jogo estiver a disparar com sorrisos ligeiros, sobe o `enterThreshold`
(ex: `0.7`).
