# Ghost Relay Daily

Ghost Relay is a cooperative drawing game for a Reddit post. Three Reddit players can add one trace each, at different times. Every UTC edition has its own trail and spark arrangement. The coastal edition cycles seven distinct courses with date-seeded placements.

## How to play

1. Open the day’s interactive Reddit post and sign in to contribute.
2. Start drawing from the glowing dot. If another player has drawn, your glowing start is the previous player’s endpoint. Drag through sparks with your finger or mouse, or use the arrow keys while the board is focused. Lift and resume from your trace’s tip.
3. Reach either beacon to light it and enable **Pass the light**. The timer pauses when you reach a beacon. Before passing it, you can optionally leave a fixed signal for the next player. Reopen the same post to see later contributions. The station strip shows which traces are saved and where play can continue. The next player sees a two-second preview of the previous trace and can skip it or start immediately. Three traces light the coast in sequence. Replay them in the order each teammate lit them. All completed traces are visible to readers of the post. Replay them in order or try all three stations in solo practice.

Each station uses the same spark arrangement for its edition. Reddit account and post identities come from Devvit. Redis stores an immutable record per post and station. If several players draw simultaneously, the first valid save wins that station and the other players receive the updated board. A retry of an already saved request confirms the original result. The client does not receive contributor account IDs.

## Build and test

Use Node.js 24 and run:

- `npm ci`
- `npm run build`
- `npm test` checks conflicts, duplicate saves, post isolation, invalid routes and completed boards.
- `node browser.test.mjs` runs the built client in three isolated Edge sessions, including a 390px touch session. It verifies the previous trace remains visible, the next player can contribute and completed traces survive reloads. The browser test uses a local stand-in for Reddit identity and Redis.

## Devvit test installation

The app is independent of Signal Relay and of the Cloud9 browser build. Register the app as `ghost-relay-daily`, then upload via `npx devvit upload`. Install into the dedicated test subreddit assigned by Reddit. The server currently targets `r/ghost_relay_daily_dev` for automatic test editions at 00:05 UTC and initial creation after installation. If Reddit assigns another name, update the development subreddit and the automatic target before uploading. The moderator menu **Open today’s Ghost Relay** creates or opens the current edition.

Use a public test community if permitted, verify the post outside the moderator account, and then verify handoff between separate Reddit accounts. [Official Game of the Day rules](https://redditgameofday2026.devpost.com/rules)

## Competitive prototype update

On the first two stations, Steady hands off the standard course. Surge sends the next player a wider zigzag and earns a team link if that player collects at least five sparks. The final board displays the link count separately from the 18 standard sparks. Rewind removes the latest drag and recalculates the sparks it collected. Completed contributions are append-only.

Run `npm run build` and then `node browser.test.mjs --preview` for a loopback-only preview. Open the printed link and choose solo practice. For a shared handoff, open the link with `?player=alpha`, then `?player=bravo`, then `?player=charlie`. These are simulated accounts and the preview resets when stopped.

Echo is optional. The previous trace's first three sparks become numbered targets on the next station. Touch those targets for the first time in the shown order to match the echo. The trace can still be finished and saved if the order is missed. Inspiration is credited in COMPETITION-REVIEW.md.

## Cavern prototype

Outer Signal, Hollow Crossing, and the Black Gate have 50, 47, and 45 seconds and one, two, and three rifts. Red rings count only once each. Touching a rift costs that station its clean trace mark and the game still accepts the handoff. Rewind restores the clean mark if the retained trail has not touched a rift. Final results show clean traces alongside sparks, Echo, and Surge. The server computes rift hits from the saved path. Reduced motion freezes the ambient animation.

The visual progression draws on making each mechanic legible before escalating it, as discussed in the [Celeste level design session](https://www.gdcvault.com/play/1024307/Level-Design-Workshop-Designing-Celeste), and layering world, effects, and play, as discussed in [Creating Atmosphere in Games](https://www.gdcvault.com/play/1015335/Creating-Atmosphere-in).

## The Lantern experiment

The independent one-stage entry is available in the local preview at /lantern.html. Start a preview with npm run build followed by node browser.test.mjs --preview. The printed player URLs use local simulated accounts. The preview holds data in memory until it stops. The original relay stays at the root for comparison. The experimental Devvit entry and moderator menu are configured for a future test install.

Drag to the opposite gate within 42 seconds. Passing just outside a red rift can seal it for one fuel. Distance consumes fuel as well. Seals and remaining fuel pass to the next player if the current player chooses to share. A zero-fuel trace is still playable. The optional lenses change the revealed glyph. The animation stylizes the incoming and outgoing paths into a predesigned contour.

See LANTERN-PLAYTEST.md for the six-player protocol and recording sheet. Local automated verification includes a solo touch reveal, explicit save, cross-account choice, and inherited fuel and rifts. No Reddit deployment or audience test has been performed for this entry.

## The Watcher's Shadow room

Open watcher.html directly in a browser for the standalone room, or use the Watcher link printed by the local preview. Move the lantern with mouse drag, touch drag, or arrow keys once the scene has focus. Align both visible key components and keep the eye in shadow until the door opens. Exposure increases the eye's alert after a grace period. Covering it lowers alert. The stone projects from two depths, and the same projected polygons drive rendering, key alignment, and eye cover.

This is a solo design prototype. Reddit handoff and audience testing have not been implemented for this room.
