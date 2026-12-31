# Hammerdown · future branch

## Quick play and match controls

Use [Quick play](http://127.0.0.1:3047/practice#quick) for a single local T20 against an AI captain. Practice resets on reload. Continue playing reopens a recently visited shared competition in the same browser tab for up to a day. Permissions are rechecked on entry.

Reapply [match-controls.sql](supabase/staging/match-controls.sql) to the preview project after updating from the first Captain mode release. It adds toss, bowling, field and review data to the existing owner choice procedure. The host can require two confirmed XIs and the winning owner's toss call. Keep the host connected in the match centre. A 20-second decision clock applies to over changes, new batters and reviews. The host checks for recent owner choices before using defaults.

Bowling and batting plans affect future deliveries. Move fielders with touch, mouse or arrow keys. Two fielders can be outside the ring during the powerplay and five afterwards. Caught and LBW dismissals can be challenged by the batting side. Each innings permits two unsuccessful challenges. Review outcomes, player form, energy and highlights are simulation estimates. Cinema mode supports full screen or an in-page fallback. Display → Performance mode reduces animation on low-end devices.

## Captain mode

Try [/practice#tournament](http://127.0.0.1:3047/practice#tournament) locally. Confirm the playing XI for each team, then start a live match. Captain mode pauses for opening pairs, new batters and bowling changes. Auto-play rest finishes with the current plan. Instant result skips playback.

For shared tournaments, run [match-controls.sql](supabase/staging/match-controls.sql) **after** the preview setup below. Keep the host in the match centre to receive owner choices. Owners confirm their XI before the host starts. The host can fill missing choices with Continue play. Spectators follow the score without making selections.

## Preview setup

Use a separate Supabase development project with Hammerdown accounts, multi-room tables, room procedures, compact live updates, squad limits and fast live installed. Run [future-draft.sql](supabase/staging/future-draft.sql) once in its SQL Editor. Reapply this file for auction replay, multiplayer tactics, Clubhouse and Insights even if a previous preview was installed. It adds the draft, room directory, archive, profile, policy and owner ranking procedures and their private tables. Super Admin requires the existing platform role check in [platform.sql](supabase/platform.sql). Operations uses the [operations migration](supabase/migrations/20261228120000_platform_operations.sql) and its prerequisites. It does not convert existing rooms. It can be run again.

Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to that project's values in .env.local or the Vercel Preview environment. Set NEXT_PUBLIC_ISOLATED_ROOMS=true for a separate project. Restart the development server after changing these values. Run npm ci, then npm run dev. Open http://localhost:3000.

## Competition hub

On the landing page, choose Auction, Draft or Tournament to sign in and go straight to that area. Practice opens without signing in. Hosts can use Create competition in the dashboard to choose format, league, owners, settings and review. Draft is PSL-only. Multiplayer uses human owners, Mixed lets the host assign AI to selected seats, and Solo launches an in-memory game with the selected teams and catalogue. Solo games do not publish a room.

After a room is completed, open Tournaments in the dashboard or the Tournament tab in the room. Hosts can choose participating teams, require saved XIs or fill empty slots, pick the default pitch and live playback speed and review the bowling rotation. Owners can edit their XI before the host starts. The viewer sees a read-only setup. For a quick local preview use /practice#tournament.

## Solo practice

Open /practice or choose Solo practice in My auctions. Pick one of eight PSL franchises and a difficulty. The other seven use different strategies. The practice session runs in memory with the bundled PSL catalogue. Refreshing or leaving discards it. Passing in a practice auction settles the remaining AI bids at once. Fast mode speeds up AI turns.

## Running a room

1. Run the current supabase/staging/future-draft.sql on your multi-room database, including for upgrades. Open Admin → My drafts → Create PSL draft. Select the catalogue, schedule, timer and fixed or snake order. Under Team links select franchises, then Generate missing links. Share each private invitation with just its owner. Links expire after 72 hours and are consumed on claim. Revoke any unused link individually. Owners can sign in or register. Copy the separate viewer link or share the room code to watch without picking. The host can return to these controls via Setup & links.
2. Open the draft room. Assign AI to vacant seats as needed, then draw the order. The draft has 18 picks per team with no purse. The first 14 are three Platinum, three Diamond, three Gold and five Silver. The last four are two local Emerging and two open Supplementary picks. A depleted tier opens to other eligible players. The keeper is required by pick 17. The final squad needs 3–6 overseas and at least two local uncapped players.
3. Owners can pick on their turn or use the Players wishlist to prioritise timeout picks. The host can pick for unclaimed teams. Pause for a host-approved exchange of two unused slots in the same round. Undo returns the last live pick to the pool and pauses the draft. Results are final after completion.
4. In a regular auction, use AI owners in the lobby or while paused. Leave one vacant seat on Manual to bid for it yourself. AI runs in the host session. Human claims override automated control. The host should keep the room open for automatic play. If all participant tabs close, an expired draft turn is processed when a participant returns.
5. After completion, open Tournament. Owners can save a batting order, captain and vice-captain in Playing XI. The host chooses participating teams and bowling rotations. At least two eligible squads are required. The simulator fills gaps before freezing the XI. It uses a seeded T20 model based on roles and catalogue prices. The results are fictional. All clients use the same seed and fixtures. Use the same frontend version throughout a competition. The host can advance one match at a time or finish the season. Replays run locally. A win scores two points. Four or more teams play semi-finals before the final.

## Part 1 controls

- The host can defer one pick per round to the end of that round. A deferred pick still counts toward the 18 slots.
- Owners can offer a future pick to another owner in the same round. Each slot can appear in only one pending offer. Accept, decline and cancel preserve the current deadline. An exchange expires when a slot comes on the clock. AI teams can also offer a future slot. Host swaps, deferral and undo clear outstanding offers.
- In the draft, use hearts and the private shortlist arrows to set timeout order. Only currently eligible players can be picked. The host can see the resulting pick, never the list.
- Enable AI cover under AI owners. Each owner must opt in separately. The host drives automation and must keep the room open. The server checks the last heartbeat before allowing AI actions. After 35 seconds without a heartbeat the next host check can activate cover. Returning to the room restores manual play on heartbeat. A sleeping browser or background tab may also miss heartbeats.
- In Super Admin → Player catalogue, select OVR. Adjust each attribute and publish for new rooms. These numbers are simulation estimates. The practice catalogue stays local. Draft grades use average player strength and role balance.
- Install matching frontend and SQL versions in development. Live auction bid confirmation uses the existing compact path. Draft commands return a compact acknowledgement and fall back to a fresh read if a room revision was missed.

## Part 2 · T20 match centre

Open /practice and choose Tournament preview to auto-draft eight PSL squads on this device. A completed practice draft or auction also offers Open tournament. Practice is temporary and never writes tournament data to a hosted room.

For a shared room, open Tournament once the draft or auction finishes. The host sets the initial XI and bowling rotation, chooses a pitch, flips the coin, and sets the toss decision. Without a manual toss decision the winning side bats. Start live match uses the shared room clock. Simulate next settles a single match immediately. Finish all matches runs the remaining fixtures with default plans.

The host can change speed, take a timeout or finish the match instantly. During a timeout only unused batting places and legal swaps of future overs can change. The host should keep Tournament open to publish the result. If away, return to the tab to catch up. Participants use the saved seed, plan and timestamp to follow play without a database request per delivery. Match controls use the existing host-only settings save. All clients need the same frontend version.

The match centre shows the score, active pair, bowling figures, partnership and chase equation. Select a completed fixture for local replays. Boundaries and wickets are in Highlights. Awards include Player of the Match and a role-balanced tournament XI, ranked by runs plus 25 points per wicket. The simulation uses estimated abilities and a stylised field. It models legal deliveries and displays tied-match super overs as a result summary. Downloads are PNG cards.

## Part 3 · Careers and public rooms

Open /career from the landing page, My auctions or the owner dashboard. Rooms start unlisted. The host can open Room directory in setup to allow public viewing or open teams, then select Save visibility. The directory shows up to 100 recent listings. Anyone with a viewer link can still watch an unlisted room. Claiming a team requires a signed-in account in an open room before play starts. Active private invitations reserve those teams.

After a tournament final, the host can use Archive season in Match centre. Each participating owner gets a private record of the result, standings and player awards. Champion marks a title, Best Squad rewards the top squad rating with league wins and team ID breaking ties, and Auction Master marks a title earned through an auction. The leaderboard displays only owners who publish a nickname, ranked by titles, league wins and Best Squad awards. Owners can hide their scores again. The server validates room membership, completion and report consistency, but the simulation runs on the host device. Treat the standings as host-confirmed results for friendly competitions.

Use Continue to season to make one new unlisted room with the same owners, rules and teams. Tournament XI players gain 1–3 estimated overall points based on simulated impact, up to 99. In a PSL draft the host can keep one returning player per team instead of the first round. Auction rooms carry previous squads and prices into the existing retention settings. The new room has no previous trades, shortlists, chat or invitations. The original tournament remains accessible from Season history.

In solo practice, choose Tournament preview, start the tournament, finish the fixtures, and archive the result. Practice history stores the last 100 reports in this browser and is separate from public scores. Continue before leaving practice to start the next season. Refreshing the page discards the active game.

## Career and competition controls

Open **Career → My career** from either dashboard. The private profile stores a name and a small JPEG thumbnail. The public leaderboard uses a separate opt-in nickname. Competitions count shared room memberships. Win rate counts archived league matches played as an owner, excluding playoffs and host-only seasons. New reports include the three largest projected rating changes per team. Existing reports remain readable.

In **Super Admin → Competitions**, use Rooms or Tournaments to inspect shared rooms and block public listings. Releasing a block lets the host list the room again. Hiding a leaderboard entry keeps the owner's history. Under Feature access, set the default AI level and pick timer for the creation wizard. Switches govern new shared competitions. The public directory switch temporarily hides listings and blocks public seat claims. Private invitations remain available.

## Preview release checks

1. Run the SQL twice on a separate preview database and verify normal hosts cannot change platform settings.
2. Create a PSL draft and an auction. Test invites, reconnects, public listing restrictions, private picks and advancement to the next season.
3. Verify each mode in light and dark with motion on and off. Check phone widths of 320 and 390 pixels, a 768 pixel tablet and desktop. Test real iOS and Android devices before production.
4. Run a full tournament. From six completed matches onwards the browser calculates standings in a worker using only the selected teams, compact player data and completed match plans. Verify replay parity, the worker fallback and the shorter dashboard recap. Monitor bid latency and room load times on a preview deployment.
5. Keep the branch separate from production until the hosted checks pass. Reverting the preview frontend preserves archived data. Leave the policy switches enabled for compatibility with earlier builds.

## Matchday preview

- The owner dashboard links directly to the live room, squad planning, wishlist and trade offers. In My squad, allocate 100% of the current purse by role. Plans stay in the current browser. Strength, SIM ratings, draft predictions, player form and win chances are simulation estimates.
- In the live room, open Set a proxy bid to authorize one player. The browser submits the next legal increment through the usual bid checks. The maximum stays on this device. Leaving the room, hiding the tab, losing eligibility, a pause or an unconfirmed response stops automation. A submitted bid still needs server confirmation. A proxy cannot run on a sleeping device.
- Admins can pause and moderate owner messages from Host tools. The usual undo action remains available between players. Completed auctions show activity playback in Results. The database records new auction events from installation onwards. It does not restore activity missing from earlier rooms.
- New tournaments can simulate weather and fitness. Rain delays live play for six seconds. Injury cover uses an available substitute with the same role and overseas status. The starting XI is preserved for the next game. Use the optional Crowd control to enable local sound effects. Match results include Super Over scorecards for ties.
- During a strategic timeout, the two playing owners can privately suggest tactics to the host. The host chooses what to apply from the next ball. Calls are scoped to the current timeout. Practice uses direct controls.

## Game modes and careers

Open /arena from Practice or the competition dashboard. These are four-team solo games against three AI sides. They use the bundled roster and an independent credits economy. They never submit offers to shared rooms. Each mode stores one save per browser, including on a shared computer. Starting over prompts before replacing that save. Clearing site data clears solo progress.

- Mega builds an XI from scratch. Mini starts with eight signings. Legends has a separate classic roster with simulated ratings. In these formats a winning ceiling pays one above the best rival bid. A loss signs that player to the rival. Blind uses a sealed first-price offer. Each remaining slot reserves one credit.
- World Cup lets each country pick only its own players. Knockout starts with ready sides and runs two semi-finals and a final. Challenge uses a fixed weekly draw and budget, rolling over Monday UTC.
- Franchise career advances ages by one season and changes SIM ratings with age. Players retire at 38. Up to eight renewals cost six credits each. Ages, retirement and reputation are game mechanics. Open the career panel for trophies and opponent records. Results offer scorecards, replays and a PNG of the winning XI.
- Shared owner XP counts archived seasons, league wins and titles. Solo results stay separate. In Career → Leaderboard, publish a nickname to opt in. Clubhouse shows a public card with that nickname and shared results. Friends require mutual consent. Private leagues are standings for up to 50 owners, joined by code. Members can pass the code on. Hiding a nickname removes its public card.

## Operator setup

Insights is restricted to the platform admin. Run the preview SQL after platform.sql and the existing operations and recovery migrations for full coverage. Reports can be reviewed in Insights. Use Operations for account sanctions and incident history. The dashboard shows active signed-in room participants, active games, database size, room creation and new seat counts for rolling windows. The audit trail starts at installation. Catalogue tools flag normalized name and country matches, and can stage visibility or SIM rating changes across filtered players.

Snapshots require hd_ops.snapshot(). Review saved defaults loads the stored platform configuration into the editor. Check the catalogue and rules, then save to publish. This flow does not rewind a live room. Existing database snapshots do not include every career or social table. Keep independent database backups before deploying or changing production data.

## Offline verification

Run `node scripts/arena.test.cjs` for all eight solo formats and a twelve-season career. Run `node scripts/future.test.cjs` for the local PostgreSQL draft, AI, score and replay tests. Run `node scripts/future-ui.test.cjs` for UI controls, then `node scripts/auction-flow.test.cjs --compact` for shared bids. Repeat the last test with --ipl, --world and --rapid. Use `npm run build` to check the production bundle.

Run `node scripts/auction-flow.test.cjs --future --crowd` to exercise local fanout with the preview SQL installed. Substitute --ipl, --world or --rapid for league and reconnect coverage. This uses an embedded database and simulated clients. Measure real network latency separately on a preview deployment.

## Online game centre

On a **preview** database with the prerequisites above, install [future-draft.sql](supabase/staging/future-draft.sql) first and [arena.sql](supabase/staging/arena.sql) second. If the latest future-draft is already installed, run only arena.sql. Do not paste arena-source.sql into the editor. It is a template. To regenerate the SQL after a catalogue change, run `node scripts/build-arena.cjs`. The online deck samples up to ten players per role per country plus a separate legends pool. SIM values are gameplay estimates.

Go to /league or choose Play online in the dashboard. Private rooms have four teams including the host. A viewer link is public to anyone who has the link. Share each team link only with its intended owner. The host can reset a link, send a friend invitation or transfer control. To take a seat, sign in and claim the team. Each human owner must be ready. Unclaimed seats are AI. Each 35-second round takes one choice per owner. The highest offer claims the player at the offer price, with rotating tie priority. Losing bids get an available replacement. Blind offers stay hidden from rivals. World Cup picks use national pools. The mini format preselects eight slots. Knockout selects all eleven. Online career rematches bring back the first three players. Online scores use squad strength and random variation in two semi-finals and a final.

Online rooms use empty Supabase Realtime broadcasts to request fresh server state after a change. Invitations, player choices and amounts stay in the authorized database responses. Visible rooms check every five seconds with a healthy channel, every 1.8 seconds without it and every 8.5 seconds after the final. Failed reads back off. Writes are never automatically replayed. Returning to a tab triggers an immediate sync. Timers are based on database deadlines. An owner read advances expired rounds. If all owners leave, expiry settlement waits until an owner returns. With AI cover disabled, an offline owner can hold up the game and receives 15 seconds on return. No external scheduler is installed.

Ranked play requires public nicknames and four human owners. Knockout is private only. Weekly and monthly boards use UTC. AI-covered owners earn zero. A title gives 50 points, second place 20, and other finishes 10. Cosmetic unlocks use cumulative points and do not spend them. Coins have no monetary value.

## Solo careers and match replay

Open /arena and choose Franchise career. Solo saves, personal banners and display choices stay in this browser. Select a sponsor and coaching focus. Play the league, then make one optional equal-role swap within four SIM points before the semi-finals. The results screen also offers an international exhibition separate from league records. Renew up to eight contracts for one to three seasons, subject to retirement at age 38.

New detailed tournaments include phase tactics, like-for-like pre-match substitutions, extras, dismissals and a second stadium camera. Extras are grouped with the legal re-ball. For a rain-shortened chase, the simulation supports a single reduction from 20 to 15 overs before the second innings using the [ICC Standard D/L table](https://images.icc-cricket.com/image/upload/prd/orlbya4cqyhqaceje3b2.pdf#page=8). Other interruptions and professional DLS are outside this model.

## Additional local tests

Run `node scripts/league.test.cjs` to install the generated SQL twice in an embedded database and test eight online modes, invites, ranked scoring and reconnect. Run `node scripts/auction-flow.test.cjs --future --crowd --500` for 500 simulated auction clients. This does not measure internet or hosted database latency.

For browser tests, run a local production build with preview multi-room settings at http://127.0.0.1:3047. Provide Playwright and its Chromium binary, optionally setting PLAYWRIGHT_PATH to the Playwright module directory. Run `node scripts/arena-browser.cjs` and `node scripts/league-browser.cjs`. They intercept remote calls, using fixtures for the clubhouse and embedded PostgreSQL for league games. They do not create live accounts.

Run `node scripts/arena-benchmark.cjs` to time the same eight local formats nine times after warm-up. It checks that the choices and champions repeat. Compare runs in the same week because the weekly challenge changes. Browser tests use an in-process channel relay for ranked games and disable sockets to exercise private room fallback.

## Career rewards

Open Career → Solo rewards or /career#progress. Quick Play, local tournaments and solo seasons grant 20 XP per completed match for your franchise, 10 more for a win and 100 for a championship. Finishing a match, taking five wickets and winning twice grant daily bonuses of 10, 15 and 25 XP. The counters reset at local midnight. Replays and resumed results use the original fixture index. Weekly challenge retries share one record for the week.

This browser stores solo progress and frame preferences. Clearing site data clears them. Shared owner XP still comes from archived seasons, with 20 XP per owned season, 10 per league win and 100 per championship. Solo rewards never enter online rankings. No additional database migration is needed for rewards.

Run `node scripts/rewards.test.cjs` for scoring and daily rollover. With the local preview running, `node scripts/captain-browser.cjs` tests the captain controls, rewards, frame persistence and result downloads at four widths. `node scripts/arena-browser.cjs` checks saved games and replay protection in all eight solo formats.
