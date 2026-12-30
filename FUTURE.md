# Hammerdown · future branch

## Preview setup

Use a separate Supabase development project with Hammerdown accounts, multi-room tables, room procedures, compact live updates, squad limits and fast live installed. Run [future-draft.sql](supabase/staging/future-draft.sql) once in its SQL Editor. The script installs three functions and does not convert existing rooms. It can be run again.

Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to that project's values in .env.local or the Vercel Preview environment. Set NEXT_PUBLIC_ISOLATED_ROOMS=true for a separate project. Restart the development server after changing these values. Run npm ci, then npm run dev. Open http://localhost:3000.

## Running a room

1. In Create auction, choose HBL PSL 2027, then PSL draft. Pick a catalogue, start date and time, pick timer, and fixed or snake order. Invite team owners from the team setup.
2. Open the draft room. Assign AI to vacant seats as needed, then draw the order. The draft has 18 picks per team with no purse. The first 14 are three Platinum, three Diamond, three Gold and five Silver. The last four are two local Emerging and two open Supplementary picks. A depleted tier opens to other eligible players. The keeper is required by pick 17. The final squad needs 3–6 overseas and at least two local uncapped players.
3. Owners can pick on their turn or use the Players wishlist to prioritise timeout picks. The host can pick for unclaimed teams. Pause for a host-approved exchange of two unused slots in the same round. Undo returns the last live pick to the pool and pauses the draft. Results are final after completion.
4. In a regular auction, use AI owners in the lobby or while paused. Leave one vacant seat on Manual to bid for it yourself. AI runs in the host session. Human claims override automated control. The host should keep the room open for automatic play. If all participant tabs close, an expired draft turn is processed when a participant returns.
5. After completion, open Tournament. Owners can save a batting order, captain and vice-captain in Playing XI. The host chooses participating teams and bowling rotations. At least two eligible squads are required. The simulator fills gaps before freezing the XI. It uses a seeded T20 model based on roles and catalogue prices. The results are fictional. All clients use the same seed and fixtures. Use the same frontend version throughout a competition. The host can advance one match at a time or finish the season. Replays run locally. A win scores two points. Four or more teams play semi-finals before the final.

## Offline verification

Run `node scripts/future.test.cjs` for the local PostgreSQL draft, AI, score and replay tests. Run `node scripts/future-ui.test.cjs` for UI controls, then `node scripts/auction-flow.test.cjs --compact` for shared bids. Repeat the last test with --ipl, --world and --rapid. Use `npm run build` to check the production bundle.
