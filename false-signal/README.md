# False Signal

An original 3D social deduction shooter for private browser games. This build runs a Node server with authoritative Rapier physics and a Three.js WebGL 2 client. Players share a five-character room code. All three maps, the GLBs, the material maps and the interface art ship with the game.

## Start a game

Use a desktop with a keyboard and mouse, WebGL 2 and Node.js 22 or 24 with npm. Extract the whole project. Open a terminal in the directory containing `package.json` and `server.js`.

```sh
npm install && node server.js
```

On Windows you can also double-click `Start-Windows.cmd`. In Windows PowerShell 5, run the two commands on separate lines.

1. Open [http://localhost:3000](http://localhost:3000). Keep the server terminal open. Press Ctrl+C in that terminal to stop.
2. Pick a nickname and choose **Create custom game**. The host can set the map, round and preparation times, roster size, traitor proportion, minimum detective roster, special roles, mutators, karma scaling and voice range.
3. For solo play, leave **Add smart AI bots** enabled. **Fill room to** sets the desired total. The default is six. Select a **Solo practice role** to try specific equipment or stay on Random. A second human clears that choice. New players replace bots as seats fill.
4. Click a roster portrait to inspect the outfit. Enable the mic if you want to talk. Click **Start game**, then click inside the 3D view for mouse control. Press Esc for the match menu. If a browser declines to recapture the cursor after Esc, click the view again.
5. During preparation, collect a weapon with E. Your role appears at the start of the live round. After the result, the host can start another match from the same lobby.

The game uses a server. Opening the HTML file directly will bypass room hosting. If npm reports ENOENT for package.json, move into the extracted project folder before running the commands.

## Invite friends over the internet

Keep the local server on its default HTTP port. With [cloudflared installed](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/), open another terminal and run this single command.

```sh
cloudflared tunnel --url http://localhost:3000
```

Open the printed HTTPS address yourself first. Create the room there, then click **Copy invite link**. Your friends can also enter the code from the same server's Play screen. A link copied from localhost points each friend at their own computer. Close the tunnel to stop sharing. Quick Tunnels give anyone who has the URL access to the service, so share privately. They are intended for testing.

The HTTPS tunnel carries the web page, game and signaling traffic. Voice uses separate peer connections. Some NAT and firewall combinations require a TURN relay. A tunnel alone cannot guarantee voice connectivity.

## Controls

| Input | Action |
| --- | --- |
| W A S D, mouse | Walk and look |
| Shift, Ctrl, Space | Sprint, crouch, jump |
| Q, E | Lean left or right. E interacts when an action is available |
| E | Take a weapon, inspect a body, open a door, operate a tester, use a lever or defuse a charge |
| F | Flashlight |
| 0, 1, 2 | Magneto-stick, crowbar, pistol |
| 3–9 or mouse wheel | Other equipment. The wheel also reaches the remaining slots |
| Left mouse | Fire or use selected equipment. Hold for the SMG |
| Right mouse | Zoom with a sniper or binoculars, mark a teleport point, or release a carried prop |
| R | Reload, or hold to rotate a carried prop |
| C | Role shop. Each purchase costs one credit |
| T, V | Hold to talk, hold for traitor radio |
| Z | Hold, point at a radio call and release. Aim at someone first for a contextual name |
| Enter | Type a message. Enter sends it and Esc cancels |
| Tab | Toggle the roster, individual volumes and mutes |
| G | Play a taunt during the five seconds after a kill |
| Esc | Match menu. The server keeps running |

**Magneto-stick.** Aim at a nearby crate, barrel, chair or corpse. Left-click to grab, hold R to rotate, left-click to throw or right-click to release. Props collide with players and map geometry.

**Spectating.** Use 1 for free flight, 2 to follow a living player's view or 3 to follow the traitor team. Click to cycle targets. In flight, use Space to rise and Ctrl to descend. Look at a movable prop and press E to possess it. WASD nudges it, Space spends ectoplasm on a hop and E releases it. Corpses can be carried by living players.

## Roles, evidence and gear

The normal game is tuned for 4–16 players. With bots off, two humans can start a small testing round. The clock defaults to 30 seconds of preparation, five minutes of live play and 15 seconds of results. Everyone starts with a pistol, crowbar and magneto-stick. Gun magazines refill with R. Reserves are unlimited.

| Role | Objective or ability |
| --- | --- |
| Innocent | Eliminate the traitor team or survive the timer |
| Detective | Public badge, DNA scanner and two credits. Protect the innocent team |
| Traitor | Remove the innocent team. Two credits, private radio, secret controls and apparent allies visible through walls |
| Hypnotist | A traitor with a single-use brainwash defibrillator. Aim at a dead Innocent and left-click to convert them |
| Jester | Deals no direct damage. Wins immediately when killed by an Innocent or Detective |
| Glitch | Fights for the innocent team while appearing as a traitor ally |

With special roles enabled and at least five participants, the distribution can include the three special roles. Both the Jester and the Glitch can look like allies to the traitor team. Only true traitors receive traitor radio. The solo practice setting can force a role. The server keeps at least one player on each main side.

Aim at a corpse and press E to confirm it. The report records time, weapon, role, last transmitted words, visible witnesses and embedded knife evidence. An unconfirmed death is MIA. Confirmation updates the scoreboard. Friendly kills cost karma. With scaling on, reduced karma lowers ordinary damage. At the end, drag the timeline slider for an overhead replay of individual events. It diagrams the recorded positions of the participants.

**Traitor equipment**

- A silenced pistol suppresses tracers. A tactical knife can kill from behind and leave evidence. The Newton launcher applies knockback. The poltergeist repeatedly launches a targeted object.
- Choose the C4 fuse in the shop before purchase. Select the charge, stand on the floor and left-click to plant it. A player near it can press E to inspect the wires and cut the unpowered one. A wrong cut accelerates detonation.
- The wearable bomb gives a two-second warning. The teleporter stores a grounded waypoint with right-click and charges a return with left-click.
- The disguiser hides in-world aim identification. Radar pulses every 30 seconds. Use the sabotage kit near a tester or healing station.

**Detective equipment**

- Aim the scanner at a body or approach a charge and left-click to trace a living suspect. Use the binoculars for distant identification.
- The Golden Deagle kills a traitor instantly. Shooting a member of the innocent team instead kills the detective.
- Left-click on solid ground with a health station to deploy healing. A defuser disarms a nearby charge immediately. Body armor cuts normal damage by 35%. Radar is passive.

## Maps

| Location | Routes | Tester and trap |
| --- | --- | --- |
| Blackwood Manor | Courtyard, foyer, library, twin stairs, gallery, watchtower and dungeon | Lower-level tester under the estate. Opening the central floor drops players into a pit |
| Outpost Frostbite | Elevated catwalks, cargo lanes, reactor building, service route and concealed armory | Bio-scanner inside the central building. Lockdown closes the blast doors and floods the core with gas |
| Sunken Temple | Stone galleries, bridge, altar, side stairs and catacombs | Rune tester north of the crossing. A lever drops the bridge |

Side stairs connect the lower passages. Crouch through the vents. Operate the tester on yourself and watch for green or red. Sabotage reverses the result. Traitors can open the concealed panel along the north chamber, activate trap switches and use the camera console. Click to change among three CCTV viewpoints and press E to leave the feed.

Random mutators select Low Gravity, Sudden Death, Fog of War, Pistols & Knives Only or Double Credits. The weapon restriction removes heavy pickups and disables the Newton launcher. Standard tools and role utility items remain available.

## Voice and hosting

- Enable a microphone explicitly in the lobby. Select an input, check the meter and choose push-to-talk or open mic with a threshold. For mic access, use localhost or an HTTPS origin accepted by the browser.
- The host can switch proximity voice to global. Proximity uses a head-relative HRTF panner, distance attenuation, a 38-metre cutoff and a low-pass filter through opaque map geometry. Lobby, results, dead-only and traitor-radio speech are global within the permitted group.
- WebRTC supplies encrypted peer transport. The standard client gates each outgoing track before sending, then applies receiver volume and radio effects. Room members may learn peer network addresses. Channel permissions rely partly on cooperative clients. Use trusted groups.
- The default ICE configuration includes a public STUN endpoint. Set `ICE_SERVERS` to a JSON array of RTCIceServer objects to use your own STUN or TURN service. For a local test with no external STUN, set it to `[]`. Values reach participants. Use short-lived TURN credentials.
- For local TLS, run `node server.js --https`. With no other settings this creates a temporary self-signed localhost certificate in memory. Browsers can reject it. For trusted TLS provide paths with `TLS_KEY` and `TLS_CERT`, or terminate TLS at your reverse proxy.
- `PORT` defaults to 3000 and `HOST` to 0.0.0.0. A proxy should preserve Host and the WebSocket upgrade on `/ws`. If it rewrites Host, set `PUBLIC_ORIGIN` to the exact external browser origin. The health endpoint is `/health`.
- Optional container build and run commands are `docker build -t false-signal .` and `docker run --rm -p 3000:3000 false-signal`.

## Source and assets

| Path | Purpose |
| --- | --- |
| server.js | HTTP, optional TLS, room lifecycle, socket validation, WebRTC signaling and the 50 ms simulation loop |
| src/round.js | Role assignment, bots, interactions, inventory, damage, private snapshots and results |
| src/world.js | Rapier capsule movement, triangle colliders, rigid bodies, joints and rays |
| public/maps.js and public/rules.js | Shared map descriptions, costs, role names and settings |
| public/view.js and public/models.js | WebGL 2 graphics, interpolation, GLB loading, procedural geometry and effects |
| public/audio.js | Microphone, per-peer routing, occlusion, synthesized effects and ambience |
| public/main.js, index.html and ui.css | Menu, locker, lobby, input and HUD |
| public/assets | 19 GLBs including the additional fedora, six material sets, two panoramas and interface art |
| scripts | Asset rebuild tools, Meshy input layers and generation task IDs |
| test | Physics, rules, voice routing, room and network tests, plus optional browser voice verification |

Meshy generated the transparent menu operative, five role icons, six material source layers and two sky source layers. A separately generated manor illustration complements the menu foreground. Meshy's operative preview and textured task did not expose a downloadable GLB. The included GLBs use the authored multipart fallback. The generator gives characters a feet pivot, cosmetics a head socket and equipment a grip. The loader adjusts replacement assets against reference bounds. Check the forward axis and grip by hand for arbitrary replacements. Named limb groups drive walk and emote poses. This is a stylized joint-based animation system.

The source layers contain transparency. The material builder fills them with procedural surface detail, blends boundaries and derives wrapped normal and roughness maps. Albedos are 1024 square. The two skies are 2048 by 1024. The temple also has a procedural daylight sky. No Meshy login or runtime asset API is required.

```sh
npm run assets
npm run materials
```

The first command recreates missing GLBs. The second rebuilds all PBR maps and skies. Keep custom textures backed up before rebuilding. The prebuilt assets are included, so both commands are optional.

## Verification and release boundaries

Run `npm test` for the Node tests. Run `npm run test:voice` with Chrome installed, or set `CHROME_PATH` to a compatible Chromium executable. The browser test uses a synthesized tone, two browser pages and a local room. It checks receipt and silence after push-to-talk is released.

Use Performance for slower GPUs. Balanced enables shadows. Ultra adds SSAO and bloom. The browser client targets desktop WebGL 2. The first game loads several high-resolution material maps.

This release is intended for private playtesting. Rooms and karma live in memory. A server restart clears them. Leaving a running round forfeits that player slot until the next lobby. The host migrates to the next human when necessary. One process owns a room for its lifetime. Player movement, shot damage, purchases, traps and win conditions run on the server, while rendering snapshots include world transforms. A modified client could inspect these or ignore local audio rules. Public competitive hosting still needs stronger information filtering, abuse controls, access management, capacity testing and operational monitoring.

Bots use line-of-sight checks, event reactions, steering and local cover choices. They can stall on complex routes. A local 16-socket test does not establish 16-user internet voice capacity. Microphone hardware, NAT traversal, cross-browser behavior, the Windows launcher, the Docker image and sustained WAN load need deployment-specific testing.
