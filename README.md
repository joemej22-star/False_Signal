# False Signal 0.12.0

An original 3D social deduction shooter for private browser games. This build runs a Node server with authoritative Rapier physics and a Three.js WebGL 2 client. Players share a five-character room code. All 20 selectable maps, the GLBs, the material maps and the interface art ship with the game.

## Handling and performance

The mouse turns the camera immediately. WASD starts moving the view before the next server snapshot, with short acceleration, quicker braking and limited air steering. Quick Space taps survive a key release between simulation ticks. Press again to jump after landing. You can still jump for two simulation ticks after leaving a ledge.

Hold the right mouse button with a firearm to narrow your field of view and tighten the spread. Aiming cancels sprint. The reticle expands with movement and firing. A sniper or binoculars brings up the scope. The magneto-stick and teleporter keep their alternate actions. Shot sound, weapon kick and shell ejection play locally on trigger pull. Impacts, hit markers, ammo, damage and collisions come from the server. An amber hit marker indicates a headshot. A click up to 75 ms early can wait for the current weapon’s cooldown.

Open **Settings** from the main screen or press **Esc** in a match and choose **Settings & voice**. Mouse speed, aim speed, raw input, field of view, weapon motion and graphics options persist in this browser. Raw input is on by default and requests unaccelerated movement where supported. Start with **Balanced** and **Adaptive resolution** enabled. For lower-powered laptops, try **Performance**. Press **F3** to see frame rate, ping and the 3D buffer scale relative to the browser viewport. The interface stays sharp when the scene scales down. Turn off adaptive resolution for a fixed scale within the selected preset.

| Preset | Rendering |
| --- | --- |
| Performance | 75% base scale, albedo textures, no shadow maps |
| Balanced | Up to 100% base scale, PBR materials and 1024-pixel sunlight shadows |
| Ultra | Up to 150% base scale on high-density screens, 2048-pixel sunlight shadows, ambient occlusion and bloom |

For the best results after updating an existing service, refresh the page before joining a new room. The server also accepts clients using the older full-snapshot protocol.

## Deploy on Render (recommended for playing with friends)

The repository includes a native Node Render Blueprint and your supplied GitHub Actions keep-alive workflow. No database, build-time asset API, local tunnel, or separate frontend service is required.

1. Extract the ZIP into an empty directory named `False-Signal`. Files such as `package.json` are now at the archive root, not inside an extra folder. Upload those extracted files and directories (including the hidden `.github` directory) into a new or existing GitHub repository. Make sure the repository root contains `package.json`, `server.js`, `render.yaml` and `public/`. Do not upload `node_modules`. Only share these imported assets if you have the necessary rights.
2. In the [Render Dashboard](https://dashboard.render.com/), select **New → Blueprint**, connect the repository and deploy. The Blueprint creates a Free Node web service called `false-signal`; rename it if that name is unavailable. Alternatively use **New → Web Service**, connect the repository, and use the settings below.

| Render setting | Value |
| --- | --- |
| Runtime | Node |
| Root Directory | Blank (when these files are at the repo root) |
| Build Command | `npm run install` |
| Start Command | `npm run start` |
| Health Check Path | `/healthz` |
| Instance Type | Free, or a paid instance for higher capacity |
| Environment Variables | `NODE_VERSION=22.16.0`, `NODE_ENV=production`, `HOST=0.0.0.0`, `MAX_ROOMS=4`, `MAX_CONNECTIONS=64` |

3. Wait for the first successful deployment. Open the public HTTPS link Render displays, e.g. `https://false-signal-example.onrender.com`. Test `https://YOUR-SERVICE.onrender.com/healthz`: it should return `{"ok":true,"rooms":0}` when no rooms exist.
4. Open that HTTPS link in a desktop browser, create a custom room, and share the copied invite link or its five-character code. Friends enter the **same public Render URL** and their room code. Render terminates HTTPS and proxies WebSockets, so do **not** use `--https`, hardcode a port, or run a separate WebSocket service there. Render supplies `PORT`; the server binds to `0.0.0.0` and the browser automatically selects WSS. The server accepts Render's external origin if the proxy rewrites Host.
5. Grant microphone access when prompted if you want voice chat. Game connectivity and voice are different: the game uses Render's WebSocket endpoint; voice uses WebRTC peer connections. If some friends cannot hear one another across networks, configure an external TURN relay through `ICE_SERVERS` in Render. See **Voice and hosting** below.

### Keep the free service responsive

The supplied file is already installed at `.github/workflows/keep-alive.yml`. It pings the health endpoint every ten minutes, offset from the hour, with retries and a manual fallback.

1. In the GitHub repository, open **Settings → Secrets and variables → Actions → Variables → New repository variable**.
2. Name it `KEEPALIVE_URL` and set the value to the actual deployed URL plus `/healthz`, e.g. `https://YOUR-SERVICE.onrender.com/healthz`. Do not enter localhost.
3. Open **Actions → Keep Render awake → Run workflow**. If necessary, enable Actions on that repository first. The workflow must exist on the default branch for scheduling.
4. Verify the run's success. The workflow uses no repository secret or write permissions.

Scheduled GitHub Actions can be delayed or disabled, so this is best-effort rather than a guarantee of uninterrupted hosting. Render may suspend or restart Free services; requests also count toward applicable platform quotas. The free instance is configured conservatively for four rooms and 64 simultaneous WebSocket connections, not as a validated capacity guarantee. All room state is in memory. Keep exactly one instance; changing instances or redeploying interrupts current games. On a restart, players reconnect to the menu and create a fresh room. For reliable long-lived rooms, upgrade the instance and plan for persistence/operational monitoring.

Official references: [Render Web Services](https://render.com/docs/web-services) · [Render Blueprints](https://render.com/docs/infrastructure-as-code) · [Render Free instances](https://render.com/docs/free) · [Render WebSockets](https://render.com/docs/websocket).

## Start a game

Use a desktop with a keyboard and mouse, WebGL 2 and Node.js 22 or 24 with npm. Extract the whole project. Open a terminal in the directory containing `package.json` and `server.js`.

```sh
npm run install
npm run start
```

The install command uses the committed lockfile to install dependencies with npm ci. It is safe to use normal npm install or npm ci instead. On Render, NODE_ENV=production omits development dependencies. On Windows you can also double-click `Start-Windows.cmd`.

1. Open [http://localhost:3000](http://localhost:3000). Keep the server terminal open. Press Ctrl+C in that terminal to stop.
2. Pick a nickname and choose **Create custom game**. The host can set the map, round and preparation times, roster size, traitor proportion, minimum detective roster, special roles, mutators, karma scaling and voice range.
3. For solo play, leave **Add smart AI bots** enabled. **Fill room to** sets the desired total. The default is six. Select a **Solo practice role** to try specific equipment or stay on Random. A second human clears that choice. New players replace bots as seats fill.
4. Click a roster portrait to inspect the outfit. Enable the mic if you want to talk. Click **Start game**, then click inside the 3D view for mouse control. Press Esc for the match menu. If a browser declines to recapture the cursor after Esc, click the view again.
5. During preparation, collect a weapon with E. Your role appears at the start of the live round. After the result, the host can start another match from the same lobby.

The game uses a server. Opening the HTML file directly will bypass room hosting.

### Troubleshooting: `ENOENT ... package.json`

This means npm is running in a directory without the project manifest, not that npm or the dependencies are broken. In PowerShell, run `Test-Path .\package.json`. If it returns `False`, use `Get-ChildItem -Directory` to find the project subfolder and move into it (older archives had an extra `false-signal` folder). For the current archive, extract the files into an empty folder and the check should return `True`. On Render, leave Root Directory blank if package.json is at the repository root, or set Root Directory to the exact relative path to the folder containing package.json if you deliberately use a nested project. The path is case-sensitive on Render. Upload the extracted source files rather than the ZIP itself.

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
| Right mouse | Aim with a firearm, use the sniper or binocular scope, mark a teleport point or release a carried prop |
| R | Reload, or hold to rotate a carried prop |
| C | Role shop. Each purchase costs one credit |
| T, V | Hold to talk, hold for traitor radio |
| Z | Hold, point at a radio call and release. Aim at someone first for a contextual name |
| Enter | Type a message. Enter sends it and Esc cancels |
| Tab | Toggle the roster, individual volumes and mutes |
| G | Play a taunt during the five seconds after a kill |
| F3 | Show or hide FPS, ping and rendering scale |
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

### Imported map collection (0.12.0)

The host now has **20 map choices**: the three False Signal originals plus all 17 BSP entries from the supplied `maps.zip`:

| Imported location | Source |
| --- | --- |
| Forest | cs_forest |
| Italy | cs_italy |
| Militia | cs_militia |
| Office | cs_office |
| Aztec | de_aztec |
| Cobblestone | de_cbble |
| Dust | de_dust |
| Dust II | de_dust2 |
| Dust II · 2×2 | de_dust2_2x2 |
| Dust II · 2×2 (alternate filename) | de_dust2x2 |
| Dust II · Long | de_dust2_long |
| Inferno | de_inferno |
| Nuke | de_nuke |
| Train | de_train |
| Tuscan | de_tuscan |
| Westwood | de_westwood |
| Snow | fy_snow |

The two 2×2 files have identical bytes, so both menu entries share one asset set. The other maps use their own supplied geometry. Original baked RGB lightmaps and embedded textures are converted into browser-readable geometry and PNGs. External WAD textures not included in the archive are represented by False Signal materials instead. The server uses the same triangles for collisions, shooting and line of sight. Map-specific spawn positions, supported brush doors, breakable brush surfaces and ladder brush volumes are imported. On a ladder, use the forward/back keys and look up or down to climb.

Each imported map receives original False Signal weapon pickups, movable props, a traitor tester, a secured operations room with a CCTV console and a traitor-operated gas trap. Locations are selected from the walkable areas of the supplied geometry. Supplied NAV paths are used to guide bots through connected areas; maps without NAV files use sampled floor locations. As on the original maps, bot navigation is approximate.

The imported maps preserve the supplied architecture, but are not complete GoldSrc engine emulations. Original game modes, scripted entity logic (including moving trains/elevators), external models, sprites, skyboxes and WAD libraries are not bundled. Recognizable missing assets are not recreated. Only redistribute the supplied maps and related assets if you have the necessary rights.

Map data is downloaded only when selected in the lobby. The browser keeps the most recently loaded map, while the server keeps a bounded three-map metadata cache. JSON map data is compressed in transit, and rendering uses grouped material geometry and original baked lighting. A change of map returns to the same private lobby workflow.

The converted assets are already included. To regenerate them locally from the same source archive (optional, requires Python, NumPy and Pillow):

```sh
npm run maps:import -- path/to/maps.zip
```

Random mutators select Low Gravity, Sudden Death, Fog of War, Pistols & Knives Only or Double Credits. The weapon restriction removes heavy pickups and disables the Newton launcher. Standard tools and role utility items remain available.

## Voice and hosting

- Enable a microphone explicitly in the lobby. Select an input, check the meter and choose push-to-talk or open mic with a threshold. For mic access, use localhost or an HTTPS origin accepted by the browser.
- The host can switch proximity voice to global. Proximity uses a head-relative HRTF panner, distance attenuation, a 38-metre cutoff and a low-pass filter through opaque map geometry. Lobby, results, dead-only and traitor-radio speech are global within the permitted group.
- WebRTC supplies encrypted peer transport. The standard client gates each outgoing track before sending, then applies receiver volume and radio effects. Room members may learn peer network addresses. Channel permissions rely partly on cooperative clients. Use trusted groups.
- The default ICE configuration includes a public STUN endpoint. Set `ICE_SERVERS` to a JSON array of RTCIceServer objects to use your own STUN or TURN service. For a local test with no external STUN, set it to `[]`. Values reach participants. Use short-lived TURN credentials.
- For local TLS, run `node server.js --https`. With no other settings this creates a temporary self-signed localhost certificate in memory. Browsers can reject it. For trusted TLS provide paths with `TLS_KEY` and `TLS_CERT`, or terminate TLS at your reverse proxy.
- `PORT` defaults to 3000 and `HOST` to 0.0.0.0. A proxy should preserve Host and the WebSocket upgrade on `/ws`. If it rewrites Host, set `PUBLIC_ORIGIN` to the exact external browser origin. Both `/healthz` and the original `/health` return the health status. `MAX_ROOMS` (default 48) and `MAX_CONNECTIONS` (default 256) limit capacity; the Render Blueprint uses safer starting limits.
- Optional container build and run commands are `docker build -t false-signal .` and `docker run --rm -p 3000:3000 false-signal`.

## Source and assets

| Path | Purpose |
| --- | --- |
| server.js | HTTP, optional TLS, room lifecycle, socket validation, WebRTC signaling and the 50 ms simulation loop |
| src/round.js | Role assignment, bots, interactions, inventory, damage, private snapshots and results |
| src/world.js | Rapier capsule movement, triangle colliders, rigid bodies, joints and rays |
| public/maps.js and public/rules.js | Shared map descriptions, costs, role names and settings |
| public/handling.js | Shared acceleration and spread, camera prediction, remote pose interpolation and resolution scaling |
| public/frames.js | Per-player state differences and full-frame recovery |
| public/effects.js | Reusable tracer, impact, casing and decal buffers |
| public/view.js and public/models.js | WebGL 2 graphics, interpolation, GLB loading, procedural geometry and effects |
| public/audio.js | Microphone, per-peer routing, occlusion, supplied WAV shots and reloads, synthesized fallback effects and ambience |
| public/classic-assets.js | Textured and skinned GLB loading, independent animation mixers and fallback handling |
| public/main.js, index.html and ui.css | Menu, locker, lobby, input and HUD |
| public/assets | Original procedural GLBs and art, six PBR material sets, two panoramas, 26 converted classic GLBs and 37 supplied WAV effects |
| render.yaml and .github/workflows/keep-alive.yml | Render Blueprint and GitHub Actions health ping |
| scripts | Asset rebuild tools, Meshy input layers and generation task IDs |
| test | Physics, rules, voice routing, room and network tests, plus optional browser voice verification |

Meshy generated the transparent menu operative, five role icons, six material source layers and two sky source layers. A separately generated manor illustration complements the menu foreground. Meshy's operative preview and textured task did not expose a downloadable GLB. The original included GLBs use the authored multipart fallback, and remain available for fictional equipment, cosmetics and failed imported-asset loads. The generator gives characters a feet pivot, cosmetics a head socket and equipment a grip. The loader adjusts replacement assets against reference bounds. Check the forward axis and grip by hand for arbitrary replacements. Named limb groups drive walk and emote poses. The fallback uses a stylized joint-based animation system.

### Supplied CS 1.6 model and audio integration (v0.10)

The provided GoldSrc studio v10 models were converted locally from the attached archive. No outside models or sound packs are downloaded at runtime. The custom maps, UI, gameplay rules, credits, roles and gadgets remain original.

| False Signal asset | Model(s) from the uploaded archive |
| --- | --- |
| Default operative, detective | SAS, GIGN |
| Pistol | Glock 18 |
| Silenced pistol | USP |
| Golden Deagle | Deagle with a gold material tint |
| Shotgun, SMG, sniper | M3, MP5, AWP |
| Tactical knife, C4 charge | Knife, C4 |
| Original head cosmetics and custom gadgets | Existing False Signal models |

Each of the eight converted equipment sets includes a first-person model with original animated hands, a third-person held model and a world pickup model. The soldiers have a native skeleton, walking/running/crouching pose clips, hand sockets, headgear attachment and outfit tint. Corpse limbs follow the original physics bodies with a simplified skinned visual rather than exact native skeletal simulation. Some pose variations are blended/retargeted; not every original animation in the uploaded archive is used. The game keeps its own mechanics and timings rather than recreating the original game. 

37 supplied WAV effects are included and mapped to the corresponding weapons. Gunfire uses local Web Audio spatial panning for remote shots and low-pass wall occlusion; reload effects follow the game's own reload duration. Missing or undecodable samples fall back to synthesized effects. Original ambience and fictional gadget sound effects remain in place.

The conversion is reproducible using the two original archives; Python is **not** needed to run or deploy the prebuilt game:

```sh
python -m pip install numpy Pillow
python scripts/import_mdl.py /path/to/models.zip /path/to/audio.zip
```

This importer is tuned for the supplied studio v10 files, not arbitrary models, external sequence groups, or alternate bodygroups. The source MDLs and input ZIPs are not included in the deployment archive.

The source layers contain transparency. The material builder fills them with procedural surface detail, blends boundaries and derives wrapped normal and roughness maps. Albedos are 1024 square. The two skies are 2048 by 1024. The temple also has a procedural daylight sky. No Meshy login or runtime asset API is required.

```sh
npm run assets
npm run materials
```

The first command recreates missing GLBs. The second rebuilds all PBR maps and skies. Keep custom textures backed up before rebuilding. The prebuilt assets are included, so both commands are optional.

Optional WebP versions of large PNGs are included. The server selects them for compatible browsers. After replacing PNGs, run `npm run optimize` from the project root to refresh the alternate files. This offline step uses ImageMagick 7 with WebP support. The shipped game needs no image conversion tool at runtime.

## Verification and release boundaries

Run `npm test` for the Node tests. Run `npm run test:voice` with Chrome installed, or set `CHROME_PATH` to a compatible Chromium executable. The browser test uses a synthesized tone, two browser pages and a local room. It checks receipt and silence after push-to-talk is released.

Run `npm run test:play` with the same Chrome setup to exercise the desktop WebGL 2 client on all three original maps. It checks the settings screen, movement, scoped aiming, one recoil event for one shot, reload, spectating, preset changes and round cleanup. Run `npm run test:maps` with the same browser setup to load all 17 imported map selections and check the renderer. The Node suite also tests 16-player starts, ground support, gated traitor rooms, testers, traps and panels on every imported selection. The browser tests use development dependencies.

Run `npm run benchmark` to replay six seconds of deterministic preparation movement with 16 players on Blackwood Manor. It compares each recipient’s reconstructed state with the full JSON snapshot for all 1,920 deliveries. It reports uncompressed JSON payload sizes. WebSocket framing, voice, transport overhead and gameplay events are excluded. During play the server simulates and syncs at 20 Hz, sends recipients only changed state between full refreshes and falls back to a fresh snapshot after a missing baseline. Lobby and results updates run at 5 Hz.

This release is intended for private playtesting. Rooms and karma live in memory. A server restart clears them. Leaving a running round forfeits that player slot until the next lobby. The host migrates to the next human when necessary. One process owns a room for its lifetime. Player movement, shot damage, purchases, traps and win conditions run on the server, while rendering snapshots include world transforms. A modified client could inspect these or ignore local audio rules. Public competitive hosting still needs stronger information filtering, abuse controls, access management, capacity testing and operational monitoring.

Bots use line-of-sight checks, event reactions, steering and local cover choices. They can stall on complex routes. A local 16-socket test does not establish 16-user internet voice capacity. Microphone hardware, NAT traversal, cross-browser behavior, the Windows launcher, the Docker image and sustained WAN load need deployment-specific testing.
