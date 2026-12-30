# False Signal 0.20.0

An original 3D social deduction shooter for private browser games. This build runs a Node server with authoritative Rapier physics and a Three.js WebGL 2 client. Players share a five-character room code. All 20 selectable maps, the GLBs, the material maps and the interface art ship with the game.

## Deduction update (v0.20.0) — recommended default

This ruleset prioritizes communication, cooperation, suspicion, evidence, and
bluffing rather than sustained shooting. It is original game design inspired
by the general principles of resource scarcity and structured deduction in the
supplied design brief. All 20 maps, 24 ordinary firearms, skins and previous
modes remain. The host can turn Deduction off to restore the v0.19 Balanced
profile, or enable Experimental Sandbox to use the larger role/equipment pool.

### Match rules

- **Only three roles**: Innocent, Detective, Traitor. Mandatory karma and
  objective rules (relay objectives require at least four participants).
  Normal starting inventory is magnet and crowbar, not a gun.
- **Briefing**: after the role reveal, 30 seconds of no player damage,
  weapon fire, combat gadgets or relay completion. Explore, find equipment,
  and establish accounts. During ceasefires out-of-bounds players return to
  safe spawns. Prep remains separate. Voice routing remains unchanged.
- **Scarcity**: roughly 65% as many ordinary firearm pickups as players
  (subject to integer minimum two and rotating arsenal limits). Every player
  can carry only one firearm, including purchased silenced sidearms. Pickup
  magazines begin approximately 65% full and reserves approximately 35%;
  weapon swaps and deaths preserve their real ammunition. No infinite
  replenishment. Utility grenades are smoke, flashbang and decoy only.
- **Reduced lethality**: player-attributed damage is multiplied by 0.76 and
  capped at 70 per hit before armor/karma adjustments. Existing recoil, spread,
  cadence, movement and server raycasts remain. Standard guns still matter,
  but a healthy player cannot be killed by one raw hit. Every player who kills
  another gets a private 4.5-second weapon recovery; this also limits
  multikill snowballs, regardless of faction.
- **Equipment restrictions**: red shop: silenced pistol (2 credits),
  disguiser, prop disguise, decoy. Blue shop: binoculars, armor,
  limited health station; Detective has a scanner. C4, knives, lethal utility,
  lethal map traps, explosive barrels (converted to ordinary props), vehicles,
  instant testers and larger special roles are unavailable in Deduction.
  They remain in the appropriate older rulesets.
- **Relay tasks**: aim at a terminal and press E. A solo repair takes 11.5 s;
  a second player starting at the same terminal makes a 4-second paired
  repair. Moving, damage, combat, interruption, or a review cancels the
  channel. Losing a partner resets to the slower solo repair, avoiding
  a permanent bottleneck when few players remain. Synchronize two of three
  relays (three of four for 8+ participants), then survive the final 45 s or
  remaining round time. Eliminating the other side is still a win condition.
- **Interference**: a living Traitor can aim at a nearby relay and hold
  position after pressing K (2.6 s channel). Completed or incomplete relays
  may be disrupted for 12 s; a completed relay loses its synchronization.
  Maximum one successful interference per Traitor and two per team, with a
  35 s team cooldown. Cannot undo a final sealed transmission or sabotage
  near the round deadline. The case log records interruption, not its author.
- **Case file** (L): a bounded shared log of confirmed bodies, legitimate
  gunfire reports, repairs, sabotage and review outcomes. Individual
  observations require actual proximity, viewing direction, unobstructed
  line of sight, and no obscuring smoke. Masked shooters aren't magically
  identified. A living witness can publish their own observation once, with
  a cooldown. Witnesses are not necessarily perpetrators. DNA indicates a
  coarse search area, not an exact identity or precise wallhack.
- **Security review**: living participants may nominate another living
  participant after an incident is recorded, with at least four living,
  30 s remaining, and no sealed transmission. An 18-second ceasefire
  preserves the match timer by extending the deadline once. Vote J to
  restrict weapons / N to reject. The initial quorum is fixed at
  two-thirds of living participants, rounded up; abstentions do not lower
  it. Ballots are private and immutable. A successful vote restricts weapons
  for 22 s, never kills or verifies a role. Taking 12 incoming damage releases
  that review restriction (not other recovery/probation locks), so a majority
  cannot simply execute a restrained player. Two reviews per round, at most
  one call per player, one nomination per target, 65 s cooldown.
- **Anti-RDM**: stronger delayed friendly-damage and kill karma penalties,
  with a self-defense exception. One unjustified friendly kill or 65+
  unjustified friendly damage triggers 25 s weapon probation after the next
  briefing. Karma is not updated publicly mid-round. Browser-generated
  random room-memory key preserves sanctions across rejoining the same
  room even if the nickname changes. This is best-effort, not an account
  system or persistent ban: clearing local storage or a server restart can
  reset it. No key is included in game snapshots.
- **AI**: bots prefer available weapons and objectives, can cooperate at
  relays, avoid rushing in front of witnesses, and vote based on known
  conduct rather than hidden roles. Bots still use the existing navigation
  and are not substitutes for actual social playtests.

Controls: **L** case file, **J/N** vote, **K** Traitor interference, **E** use
relay or inspect body, **C** equipment shop, T/V voice as before.

The original WebSocket server and audio/voice implementation files are
unchanged. Shared snapshots append Deduction data after existing frame fields.
All prior Render configuration and npm scripts are included. Use the root
of the extracted folder as Render's service root. No additional paid services
or asset generators are required.

## Balanced rules and tactical costume update (v0.19.0)

Recommended for normal multiplayer games: **Balanced** is the default. The host
can opt into **Experimental sandbox** to restore the larger custom role and
equipment pool. Older sections below describe historical features, not current
default rules.

- Three core roles (Innocent, Detective, Traitor); optionally one Deputy or
  Informant at eight or more participants. Traitor ratios are clamped to
  20–30%, subject to integer lobby size. Detective minimum defaults to five.
- All 24 standard firearms remain available in a rotating pickup pool. One
  regular primary and one regular sidearm per player; finite magazines and
  reserves. No starting grenades in balanced mode; carry one tactical grenade.
- Reworked firearm damage, cadence, recoil climb and deterministic spray.
  Body-shot rifle TTK generally falls near 0.5–0.8 s at close range before
  reaction, movement, armor, karma, latency or cover. Damage falls off at range.
  Standard pistols and SMGs remain viable; shotguns cannot one-shot a healthy
  player from raw pellet damage. High-powered sniper headshots remain lethal.
- Two credits per eligible player; costly purchases consume both. Balanced
  Traitor shop: silenced pistol, tactical knife, C4, disguiser, prop disguise
  and decoy. Detective shop: health station, armor, defuser and binoculars.
  Sandbox-only items include golden deagle, Newton launcher, Jihad, turret,
  revives, and high-impact experimental gadgets. Purchased items cannot be
  bought repeatedly in a balanced round.
- HE and ordinary explosive barrel damage is capped below a full-health kill;
  walls reduce explosive damage. C4 is still a dangerous timed device.
  Smoke lasts 15 s with a 7-unit radius, Molotov lasts 6.5 s with a 4.8-unit
  radius, and flash exposure is shorter. These revised grenade sizes and
  firearm tuning apply to both modes. Armor blocks 15% in balanced mode.
- Health station has a finite healing budget. Tester charges, trap use and
  DNA scans are limited. Karma penalizes friendly damage and kills at round
  end, with a short self-defense exception, so the public scoreboard cannot
  reveal a role based on mid-round karma changes.
- **Signal relays**: in a lobby of four or more, players use E near a terminal
  and remain stationary for 3.8 s; movement, firing or damage cancels repair.
  Synchronize two of three relays (three of four for eight or more players);
  then the remaining timer is capped at 45 s. Innocents win by surviving that
  window or eliminating Traitors. If transmission is unfinished at timeout,
  Traitors win. Relays are marked in the game/minimap. Hosts can disable the
  objective for classic elimination/timeout rules. Bots can pursue relays.
- Balanced mutators use a smaller set: low gravity, fog, pistols/knives only,
  steady hands and rapid reloads. Experimental sandbox retains broader rules.
- 30 costume GLBs use textured, weathered fabric and equipment surfaces,
  smoother human-scale proportions, muted colors, fitted garments and
  original tactical/mascot designs influenced by late-2000s FPS aesthetics.
  They are not exact replicas of existing characters. Embedded PBR diffuse
  and normal maps are generated locally with Blender; thumbnails are rendered
  from the actual exported GLBs, not concept art.

No changes to the WebSocket server file or voice/audio implementation.

## Original costume collection (v0.18.0, updated in v0.19.0)

The Locker includes 30 new original character costumes plus the classic operative.
All 30 are real, self-contained GLB meshes created with the free Blender 4.3
procedural generator in `scripts/generate_skins.py`. Models are 1.88 m tall,
have foot-level origins, PBR vertex colors, named articulated limb pivots
and weapon grip sockets. They share the existing player collision capsule;
no costume changes weapons, speed, health, roles or damage. This is an original
collection, not licensed replicas of existing entertainment characters.
Costumes use fixed authored colors and headgear; classic tint/hat options remain
available for the default operative. Models load only when selected or used in a
match; if a model is unavailable, the procedural costume remains visible.
Static thumbnails avoid creating extra WebGL renderers. The voice chat code
and server are unchanged by this update.

The updated GLB files and thumbnails are already included, so Blender is not required
to run or deploy the game. To regenerate them, install free Blender 4.3 and run
`npm run assets:skins` (set `BLENDER_PATH` to its executable if not on PATH).
To regenerate static thumbnails too, install Python with Pillow and NumPy,
then run `npm run assets:skins -- --previews`. `npm run test:skins` validates
all GLB files without a browser.

## Arsenal and sandbox update (v0.17.0)

- **X** crouches (Ctrl is still supported); **Y** holsters; **U** cycles tactical grenades. **M** continues to expand the minimap.
- All roles spawn with enabled HE, smoke, flashbang, Molotov and decoy grenades. Smoke spans about 21 world units for 22 seconds; fire spreads over a 19-unit diameter for 12 seconds and damage respects walls and elevations. Flashbangs cover the entire screen in solid white, then fade; exposure depends on distance and direction. Pacifists cannot deal HE or fire damage.
- Automatic guns have deterministic weapon-specific spray with a recovery window, next-shot crosshair drift and less random spread. Gadgets have individual effects/activation animation and revised procedural models.
- Prop disguiser copies an aimed crate, chair or barrel (defaults to crate); the camera follows behind the prop and clips against map walls. Select another item or holster to cancel the disguise and restore FPS.
- Arcade buggy/cart vehicles spawn at clear map locations when available. Press E to enter or exit; W/S throttle and A/D steer. Driving disables weapon fire and uses the authoritative player capsule, not a full rigid-body wheel/chassis simulation.
- Red/yellow hazard barrels can be detonated and chain-react with nearby barrels. Existing ordinary barrels remain carryable.
- Five more random events (grenade resupply, quick reloads, heavy gravity, vampiric hits, full magazines) and four new round mutators (steady hands, rapid reloads, heavy gravity, vampiric hits).
- The Locker includes 24 original procedural costume skins, including mascot suits, exosuits, racers and low-poly avatars. Cosmetic only, no third-party character likeness assets. Classic outfits retain existing tint/headgear.
- Existing voice streaming, WebRTC relay and channel handling are untouched.

## Handling, performance & audio (v0.15.0)

- Shared time-integrated acceleration/braking on authoritative and predicted movement; ADS now trades movement speed for precision (3.25 m/s instead of 4.25 m/s). Camera reacts before the next server snapshot, with improved vertical following and wall clipping. Remote players interpolate over a jitter-adaptive 65–155 ms timeline.
- The server runs fixed 50 ms simulation ticks with at most three recovery ticks after a delay, delivering a single fresh snapshot after catch-up. Automatic shot scheduling carries short delays instead of building up timing drift; the server still validates damage, ammo, cadence and roles.
- New weapons stream independently: loading a GLB no longer rebuilds every character, held gun and pickup. Deployed utility meshes are batched, shared model geometry survives round changes, distant character animations update less frequently, and snapshot assembly caches radio-interference checks.
- Settings include a frame-rate limit (display refresh, 30, 60, 90, 120 or 144 FPS) and adaptive resolution. Adaptive Ultra reduces expensive ambient occlusion/bloom under sustained load. F3 shows FPS, ping and render scale. These options affect rendering only, not server game speed.
- Three independent sound sliders (game effects, voice, map ambience), master mute, dynamic compression, bounded concurrent one-shot sounds, pitch variation on existing user-provided samples, directional footsteps/impacts and C4 countdown tones. Reload cues begin on input and cancel on switching/death. Landing and empty-magazine sounds complement the existing hit and gunfire cues.
- Spatial effects and proximity voice are positioned in world coordinates relative to the current camera, with wall occlusion; nearby sources use HRTF and distant effects use inexpensive equal-power panning. Traitor radio, dead/lobby channels and outgoing recipient gating are preserved. The supplied gun audio is unchanged; new movement/device cues are synthesized in code rather than requiring asset downloads.
- Test locally: `npm test`, `npm run benchmark`, `npm run test:play`, `npm run test:audio` and `npm run test:voice` (optional Chromium tests use `CHROME_PATH` if needed). Actual FPS and end-to-end voice quality depend on device, browser, network and TURN configuration.

## Expanded social-deduction ruleset (v0.14.0)

This release adds 69 role variants (75 total roles), 49 original equipment entries, 12 random events, additional factions, role transitions and individual objectives. All 24 regular firearms and all 20 maps from 0.13.0 remain. This is an original adaptation of the submitted feature list, not a port of the original game/mod code, exact assets, or a recreation of its balance.

In the room lobby, turn on **Special roles pack**, **Expanded roles & factions**, and **Expanded gadgets & grenades**. The two expansion toggles are opt-in so existing lightweight classic matches are unchanged. Open **Configure roles and utilities** to set each new role’s selection weight (0 removes that role from random assignment, 100 means higher relative chance inside its faction) and enable/disable each new item in the shop or floor loot (innate role kits stay available so roles remain playable). Mandatory base factions cannot be disabled. The original special-role toggle still controls the core special roles. Forced solo-practice role selection ignores random assignment weight.

- H: active role ability (aim first for target-specific abilities). The Guesser opens a role chooser. A dead Phantom can also use H.
- C: role-specific credit shop. B: transfer the equipped purchased item to a targeted nearby player, including Beggar recruitment. E: interact with devices, search evidence, or collect floor equipment.
- J / N: accept/reject an active majority vote. Y: holster the current item. Mouse wheel reaches all inventory slots.
- New HUD displays personal objective, ability cooldown, status effects, votes and active event. The Field Manual groups roles by faction and includes a Utilities catalog.
- New devices are original procedural multi-part 3D meshes. Grenades are server-simulated moving projectiles; smoke obscures visibility, energy fields cause damage, and pulse grenades push players. Gate placement uses safe floor positions. Drones and sentries use lightweight server-side steering and line-of-sight checks. Deployment is capped at 64 devices per room and three same-type devices per owner.

### Role catalog
**Innocent:** Deputy, Doctor, Good Twin, Mercenary, Paramedic, Phantom, Revenger, Spy, Veteran, Vindicator, Astronaut, Bodyguard, Clairvoyant, Guardian, Occultist, Wrath, Sniffer, Banker, Priest.
**Public investigators:** Marshal, Medium, Paladin, Quartermaster, Randoman, Tracker.
**Traitor:** Assassin, Evil Twin, Impersonator, Informant, Loot Goblin, Parasite, Quack, Summoner, Taxidermist, Venom, Blocker, Hitman, Janitor.
**Neutral objectives:** Beggar, Bodysnatcher, Clown, Cupid, Detectoclown, Faker, Guesser, Sponge, Swapper, Drunk, Old Man, Taskmaster, Amnesiac, Blight, Defector, Marker, Pharaoh.
**Independent threats:** Independent Goblin, Arsonist, Cannibal, Killer, Heretic, Lycanthrope, Restless, Serial Killer, Hidden.
**Monster:** Mad Scientist, Zombie, Vampire, Necromancer.
**Hive:** Hive Mind.

Classic roles: Innocent, Detective, Traitor, Jester, Hypnotist and Glitch.

### Utility catalog
- **Incendiary grenade** — Throw a temporary damaging energy field.
- **Smoke grenade** — Throw a cloud that obscures visibility.
- **Discombobulator** — Throw a harmless high-force pulse.
- **Flare tool** — Erase a body’s physical evidence at close range.
- **Signal decoy** — Deploy a false radar contact.
- **Noise emitter** — Deploy a repeating false gunfire signal.
- **Scene visualizer** — Privately reconstruct the death position and suspect trace.
- **Disruption carbine** — Disorient a visible player briefly.
- **Gravity well** — Deploy a temporary field that attracts operatives and props.
- **Cluster charge** — Throw a charge that generates smaller energy bursts.
- **Radiant grenade** — Throw a strong delayed energy burst.
- **Ceiling snare** — Deploy an immobilizing proximity trap.
- **Proximity mine** — Deploy a short-range armed trap.
- **Beam mine** — Deploy a directional proximity trap.
- **Pulse mine** — Deploy a short-range shock trap.
- **Seeker drone** — Deploy a moving autonomous pulse drone.
- **Harpoon** — Launch a short-range high-impact game projectile.
- **Covert marksman device** — One powerful silent precision shot.
- **Death station** — Place an imitation of a healing station.
- **Sentry turret** — Deploy a temporary automatic enemy scanner and shooter.
- **Disruption dart** — Temporarily disrupt the target’s controls.
- **Burst drone** — Deploy a drone that detonates near an enemy.
- **Skitter drone** — Deploy a fast short-range hostile drone.
- **Swarm beacon** — Deploy two autonomous drones.
- **Door locker** — Temporarily lock a targeted door shut.
- **Poison dart** — Apply a timed virtual damage status.
- **Sentinel statue** — Deploy a slow autonomous guardian that moves when unobserved.
- **Prop disguise** — Hide your name and render a crate shell around you.
- **Cloaking device** — Temporarily conceal your character.
- **Decoy watch** — Feign elimination with a false body and brief cloak.
- **Medical defibrillator** — Resuscitate a fallen friendly operative.
- **Impact baton** — Launch a nearby operative away with a heavy pulse.
- **Grapple launcher** — Pull yourself toward a visible solid surface.
- **Boost pack** — Gain a short upward impulse. Recharge between uses.
- **Air assist** — Gain an additional boost while airborne.
- **Sprint injector** — Temporarily increase running speed.
- **Reinforced suit** — Gain extra health and temporary resistance.
- **Linked phase gates** — Place two nearby ground gates. Walk between them.
- **Random event trigger** — Start a temporary random rule event.
- **Cryo projector** — Briefly immobilize a visible operative.
- **Stun tool** — Briefly disrupt aiming and movement.
- **Restraint tool** — Prevent an adjacent operative from firing for a short time.
- **Recovery unit** — Deploy a medical field that restores nearby health.
- **Reversal field** — Briefly reflect part of incoming damage.
- **Prop launcher** — Launch an original physics prop in the aimed direction.
- **Signal shrine** — Place a protected objective beacon.
- **Supply cache** — Deploy a cache another player can claim.
- **Antidote** — Cleanse harmful status effects on a nearby operative.
- **Protective ward** — Place a temporary resistance field.

### Temporary match events
Moon gravity · Sudden death · Dense fog · Sidearms only · Credit windfall · Public badges · Silent radios · Glass cannon · Healing pulse · Speed surge · Democracy · Everyone investigated.

### Scope and differences from the brief

- Role mechanics use original, browser-feasible interpretations: the portal gadget uses linked floor gates, grappling uses a directional movement impulse instead of a simulated rope, infection and banishment use role transitions/spectating, the hive shares a portion of damage, and the drone families are original procedural devices rather than imported characters. The Arsonist/Marker use abstract marks, not a real-world material system. Role cooldowns and shop balance are original.
- The base firearms cover the conventional weapon categories; the service-rifle and LMG functions are represented by the existing M4A1/other rifles and M249 rather than duplicating proprietary models. New equipment uses procedural meshes and the existing synthesized effect bank, not new Meshy-generated meshes. The tactical knife has a limited right-click virtual throw.
- Team victory and special role wins are handled on the server; bonus survival/bond/shrine objectives are shown in the final roster. Bodyguard/Cupid/Old Man/Pharaoh outcomes are secondary objectives. Bots pursue factions, use shared role abilities and selected gadgets, with lightweight rather than exhaustive human-like tactical planning.
- The complete new role selection catalog, valid server-side utility actions, all maps, representative role interactions, and representative UI workflows are covered by tests. Extensive playtesting with human groups is still needed for tuning. Direct live Render service deployment has not been verified.

Run **npm test** for the Node suite. Run **npm run test:expansion** with a supported Chromium executable (set CHROME_PATH if necessary) for the real WebGL role-configuration, ability and deployment flow.

## Complete supplied firearm arsenal (v0.13.0)

All 24 regular firearms are available in every normal round across the 20 selectable maps. The starting sidearm is the Glock 18. During preparation, press E near a weapon to pick it up. You can carry one ordinary pistol and one ordinary primary weapon, in addition to original role equipment. Picking up another gun in the same category swaps it and leaves the old magazine with the dropped weapon. Pickups of a duplicate gun can replenish a partially loaded magazine. A dead player drops their regular primary weapon. Reloading remains unlimited, as in earlier False Signal releases.

| Category | Firearms |
| --- | --- |
| Pistols (6) | Glock 18, USP, P228, Desert Eagle, Five-SeveN, Dual Elites |
| Shotguns (2) | M3 Super 90, XM1014 |
| Submachine guns (5) | MAC-10, TMP, MP5, UMP45, P90 |
| Assault rifles (6) | Galil, FAMAS, AK-47, M4A1, AUG, SG 552 |
| Sniper rifles (4) | Scout, AWP, G3SG1, SG 550 |
| Machine gun (1) | M249 |

Every firearm has its own False Signal damage, magazine, fire interval, spread, range, recoil and reload duration. Automatic weapons fire while the left mouse button is held; all four sniper rifles support the scope. The default USP and M4A1 use their supplied unsuppressed first-person clips, and Dual Elites alternate supplied left/right firing clips. The Silenced Pistol and Golden Deagle remain distinct credit-shop equipment with their existing role rules; the ordinary USP and Desert Eagle are not those special weapons. AUG and SG 552 use standard aimed zoom, not the sniper overlay.

Look in **Field manual → Arsenal** for the gun roster, magazine sizes, fire modes and reload timings. Shotgun reloads use a single gameplay reload timer with the supplied shell animation; this is not a complete shell-by-shell or original weapon-mode simulation. Model bodygroups and named clips come from the supplied pack; no external assets or game code are downloaded. This update adds firearms, not additional shields or grenade gameplay.

The core assets load first. New weapon pickup, held and view assets are streamed as needed by a bounded request queue. An original False Signal generic model appears briefly if an imported model is not yet ready. When the actual model arrives, only that pickup or equipped weapon is updated. The game streams sound samples in a bounded queue and synthesizes an effect if a sample is not ready.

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
| Shift, X (or Ctrl), Space | Sprint, crouch, jump |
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

**Spectating.** Use 1 for free flight, 2 to follow a living player's view or 3 to follow the traitor team. Click to cycle targets. In flight, use Space to rise and X (or Ctrl) to descend. Look at a movable prop and press E to possess it. WASD nudges it, Space spends ectoplasm on a hop and E releases it. Corpses can be carried by living players.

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
| public/assets | Original procedural GLBs and art, six PBR material sets, two panoramas, 86 converted classic GLBs and 143 supplied WAV effects |
| render.yaml and .github/workflows/keep-alive.yml | Render Blueprint and GitHub Actions health ping |
| scripts | Asset rebuild tools, Meshy input layers and generation task IDs |
| test | Physics, rules, voice routing, room and network tests, plus optional browser voice verification |

Meshy generated the transparent menu operative, five role icons, six material source layers and two sky source layers. A separately generated manor illustration complements the menu foreground. Meshy's operative preview and textured task did not expose a downloadable GLB. The original included GLBs use the authored multipart fallback, and remain available for fictional equipment, cosmetics and failed imported-asset loads. The generator gives characters a feet pivot, cosmetics a head socket and equipment a grip. The loader adjusts replacement assets against reference bounds. Check the forward axis and grip by hand for arbitrary replacements. Named limb groups drive walk and emote poses. The fallback uses a stylized joint-based animation system.

### Supplied model and audio integration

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

Each of the 28 converted equipment sets (24 regular guns, two credit-shop firearm variants, the tactical knife and C4) includes a first-person model with original animated hands, a third-person held model and a world pickup model. The soldiers have a native skeleton, walking/running/crouching pose clips, hand sockets, headgear attachment and outfit tint. Corpse limbs follow the original physics bodies with a simplified skinned visual rather than exact native skeletal simulation. Some pose variations are blended/retargeted; not every original animation in the uploaded archive is used. The game keeps its own mechanics and timings rather than recreating the original game. 

All 143 supplied WAV files are included. The gameplay firing and reload samples are mapped to the corresponding weapons; some additional supplied sounds are retained but not used by the current game mechanics. Gunfire uses local Web Audio spatial panning for remote shots and low-pass wall occlusion; reload effects follow the game's own reload duration. Missing or undecodable samples fall back to synthesized effects. Original ambience and fictional gadget sound effects remain in place.

The conversion is reproducible using the two original archives; Python is **not** needed to run or deploy the prebuilt game:

```sh
python -m pip install numpy Pillow
python scripts/import_mdl.py /path/to/models.zip /path/to/audio.zip
```

This importer is tuned for the supplied studio v10 files, not arbitrary models, external sequence groups, or alternate bodygroups. The standard firearms use original supplied view, held and pickup geometry; the GoldSrc game itself is not being recreated. The source MDLs and input ZIPs are not included in the deployment archive.

The source layers contain transparency. The material builder fills them with procedural surface detail, blends boundaries and derives wrapped normal and roughness maps. Albedos are 1024 square. The two skies are 2048 by 1024. The temple also has a procedural daylight sky. No Meshy login or runtime asset API is required.

```sh
npm run assets
npm run materials
```

The first command recreates missing GLBs. The second rebuilds all PBR maps and skies. Keep custom textures backed up before rebuilding. The prebuilt assets are included, so both commands are optional.

Optional WebP versions of large PNGs are included. The server selects them for compatible browsers. After replacing PNGs, run `npm run optimize` from the project root to refresh the alternate files. This offline step uses ImageMagick 7 with WebP support. The shipped game needs no image conversion tool at runtime.

## Verification and release boundaries

Run `npm test` for the Node tests. Run `npm run test:voice` with Chrome installed, or set `CHROME_PATH` to a compatible Chromium executable. The browser test uses a synthesized tone, two browser pages and a local room. It checks receipt and silence after push-to-talk is released.

Run `npm run test:play` with the same Chrome setup to exercise the desktop WebGL 2 client on all three original maps. It checks the settings screen, movement, scoped aiming, one recoil event for one shot, reload, spectating, preset changes and round cleanup. Run `npm run test:maps` with the same browser setup to load all 17 imported map selections and check the renderer. The Node suite also tests 16-player starts, ground support, gated traitor rooms, testers, traps and panels on every imported selection. Run `npm run test:arsenal` to exercise all 24 converted guns, including pickup and held models, animation clips, selected weapon firing, reloading and scope controls. The browser tests use development dependencies.

Run `npm run benchmark` to replay six seconds of deterministic preparation movement with 16 players on Blackwood Manor. It compares each recipient’s reconstructed state with the full JSON snapshot for all 1,920 deliveries. It reports uncompressed JSON payload sizes. WebSocket framing, voice, transport overhead and gameplay events are excluded. During play the server simulates and syncs at 20 Hz, sends recipients only changed state between full refreshes and falls back to a fresh snapshot after a missing baseline. Lobby and results updates run at 5 Hz.

This release is intended for private playtesting. Rooms and karma live in memory. A server restart clears them. Leaving a running round forfeits that player slot until the next lobby. The host migrates to the next human when necessary. One process owns a room for its lifetime. Player movement, shot damage, purchases, traps and win conditions run on the server, while rendering snapshots include world transforms. A modified client could inspect these or ignore local audio rules. Public competitive hosting still needs stronger information filtering, abuse controls, access management, capacity testing and operational monitoring.

Bots use line-of-sight checks, event reactions, steering and local cover choices. They can stall on complex routes. A local 16-socket test does not establish 16-user internet voice capacity. Microphone hardware, NAT traversal, cross-browser behavior, the Windows launcher, the Docker image and sustained WAN load need deployment-specific testing.
