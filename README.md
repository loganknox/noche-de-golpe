<p align="center"><picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/one-prompt-still.webp">
  <img src="docs/one-prompt.webp" alt="1 PROMPT, in dots, turns into Noche de Golpe. Then the game: the crew walks in, drills the vault, holds the street, loses the police, blows up a car and splits the money." width="100%">
</picture></p>

<h3 align="center">One prompt made this multiplayer bank heist. It opens in a browser tab.<br>Every model, texture, sound and sign is made by code.</h3>

<h3 align="center"><a href="https://loganknox.github.io/noche-de-golpe/">Play it now in your browser</a></h3>

<br>

<img src="docs/teams.jpg" alt="Robbers drill, grab and get away. Cops sabotage, chase and arrest." width="100%">

**Robbers** set the drill on the vault, hold the hall until it opens, fill their bags and drive $400,000 to the hideout.

**Cops** switch off the drill, arrest the crew and keep the money from getting there before the seven minutes run out.

A match has 8 seats. Bots take the empty ones, on foot and at the wheel.

<br>

## One city, one way out

<img src="docs/map.svg" alt="Animated map: the crew drives from the bank to the hideout while the police follow from the station" width="100%">

This map is drawn from [`shared/map.ts`](shared/map.ts), the same file the server uses for collisions and the client uses to build the streets.

<br>

## Play it

[**Open the demo**](https://loganknox.github.io/noche-de-golpe/) and play against bots. There is nothing to install and no server: the match runs in your own browser tab. Phones get touch controls. The in-game text is in Spanish.

To play with other people, run the server. You need Node.js 22.12 or later.

```sh
npm install
npm run build
npm start
```

Open http://127.0.0.1:8855.

| Key | On foot | In a car |
|---|---|---|
| <kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd> | Move | Accelerate, brake, steer |
| Mouse | Look, shoot, aim with the right button | Look, shoot as a passenger |
| Hold <kbd>E</kbd> | Drill, sabotage, grab or deliver money, revive, arrest | Deliver money at the hideout |
| <kbd>F</kbd> | Get in | Get out |
| <kbd>Space</kbd> / <kbd>Shift</kbd> | Jump / run | Handbrake |
| <kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd> / <kbd>R</kbd> / <kbd>G</kbd> | Change weapon / reload / drop the bag | |
| <kbd>H</kbd> | | Horn and siren |
| <kbd>Tab</kbd> / <kbd>Esc</kbd> | Scoreboard / pause | Scoreboard / pause |

To play with other devices on your network, start it like this and open `http://<your computer's IP>:8855` on them:

```sh
HOST=0.0.0.0 npm start                # macOS, Linux
$env:HOST='0.0.0.0'; npm start        # Windows PowerShell
```

`PORT` changes the port.

<br>

## Under the hood

<picture><source media="(prefers-reduced-motion: reduce)" srcset="docs/flow-still.svg"><img src="docs/flow.svg" alt="Your input, bots and the other players go to one server that runs at 60 Hz and sends back positions, money and arrests." width="100%"></picture>

- **The server decides.** It runs the whole match and checks every message a client sends.
- **Your own moves feel instant.** The client predicts them with the same physics and map code as the server.
- **Dropping out is not the end.** Come back within 20 seconds and you get the same seat.

[ARCHITECTURE.md](ARCHITECTURE.md) goes through the modules.

```sh
npm test   # server rules, full matches and the WebSocket layer
```

To work on it, run these in two terminals and open http://127.0.0.1:5188:

```sh
npm run dev:server   # server with reload
npm run dev          # client with hot reload
```

`npm run build:demo` builds the serverless demo into `dist-demo/`. Every push to `main` publishes it.

The footage at the top comes from the real engine too: `scripts/film.py` records it.

Noche de Golpe is a playable prototype, open source under the [MIT licence](LICENSE).

<br>

<a href="https://github.com/loganknox"><picture><source media="(prefers-reduced-motion: reduce)" srcset="docs/sign-still.svg"><img src="docs/sign.svg" alt="Logan Knox" width="100%"></picture></a>
