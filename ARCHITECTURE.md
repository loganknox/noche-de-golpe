# Noche de Golpe: architecture

Browser multiplayer heist game, robbers against cops, third person, 8 players with bots filling empty seats. All names, art and sound are original and procedural (no downloaded assets).

- `shared/` types and wire protocol, constants, deterministic `MAP`, physics used by server and client prediction.
- `server/` authoritative simulation at 60 Hz, 20 Hz JSON snapshots over `/ws`, bots, static hosting of `dist/`, one port (8855). `solo.ts` runs the same simulation without sockets: the demo build puts it in a worker of the page (`client/src/core/solo.ts`).
- `client/src/contracts.ts` interfaces between client modules. `core/` owns the loop, network, prediction, input and camera. `world/` city, lighting, post. `actors/` characters, cars, effects. `ui/` HUD, menus, touch, audio.

Round: prep 8 s, live 420 s, end 12 s. Robbers place a drill on the vault (35 s, cops can sabotage it), grab cash (max 100k per person), carry it to the hideout, and win on 400k delivered. Shops give smaller, quick money. At 0 hp robbers go down, drop the bag, and can be revived by a teammate or arrested by a cop. Cops die and respawn. Cops win if time runs out. Everyone can drive any car; passengers can shoot.
