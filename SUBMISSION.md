# Ghost Relay Daily

## Tagline

Draw one part of a daily light trail. The next Reddit player picks up where you stopped, whenever they arrive.

## Project story

Ghost Relay is a daily cooperative drawing game for a Reddit interactive post. Three players turn a series of short routes into one shared light trail. Each player opens the same post on their own time, follows the sparks to a beacon, and lights it for the next person. The complete trail lights three beacons along the coast.

### How to play

Start at the glowing point. Draw through sparks and reach a gate. The place where you finish becomes the next player's starting point. Steady passes on the regular course. Surge gives the next player a tougher route and a chance to earn a team bonus. A short preview redraws the previous trace before the next player starts. The previous player can leave one of three preset signals. Once all three traces are saved, the beacons light in sequence and the group can replay the completed trail.

### Ported from a single-device game

Ghost Relay began as an offline browser game for an event booth. For Game of the Day, the new Devvit Web build replaces physical device handoff with asynchronous participation in the same Reddit post. Seven distinct coastal layouts rotate with date-seeded placements and a new post keyed to the UTC date. Saved traces stay attached to their own post, so people can return and see who continued the trail.

### How it works

The Devvit Web server validates paths and stores trace records in Redis by post and station. A conditional save prevents two players from claiming the same station. A retry of an accepted trace confirms the original result. On a phone, the board zooms into the active station; the completed result shows the entire relay.

### Testing and links

- [Phone preview](https://ghost-relay-playtest.vercel.app/) — solo version. Play all three stations in one browser.
- Local tests cover conflicting saves, retries, keyboard controls, simulated touch at 390 px, cross-session handoff and persistence after reload.
- The first demo was recorded from an earlier build with simulated accounts.
- Category: **Best Ported Daily Game**.
