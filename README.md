# River Club

A working, six-seat No-Limit Texas Hold’em foundation for Fantasy Draft Poker. Includes multiplayer rooms, five bot opponents, server-authoritative game rules, and dollar-denominated **play money**. Fantasy tournaments add snake drafts, chip auctions, four single-use avatar powers, and a persistent monthly fantasy leaderboard.

## Run

Requires Node.js 20 or newer. No dependency installation or build is needed.

```sh
npm run dev
```

Open http://localhost:3000. Click **Play with bots** to immediately play against five bots, or **Create table** to host a private game. The host adds bots and deals each hand. **Hand guide** explains the poker hands. **Wallet** shows your saved balance and next automatic daily bonus.

```sh
npm test
```

Tests cover all hand categories, best-of-seven evaluation, heads-up order, short blinds, full and incomplete raises, cumulative action reopening, all-in runouts, side pots, odd-chip splits, chip conservation across 500 simulated hands, and an actual two-client server flow with live event delivery, private cards, unlisted rooms, and persistent balances.

## Play with other people

1. Create a table and click **Invite friends**. Private tables are unlisted in the lobby; their links are the invitation.
2. On the same computer, use another browser or an incognito window for a different player. Tabs in the same browser share a player identity.
3. On another device on your network, open `http://<host-computer-LAN-IP>:3000/?room=<room-code>`. Replace `localhost` in the copied link with the host computer’s LAN IP. Devices must be able to reach port 3000; Windows may ask to allow Node on your private network.
4. Everyone has their own private hole cards and wallet. The host can fill remaining seats with bots and deal.

The server binds to `0.0.0.0`. For an internet game, deploy this Node process to a host with persistent storage and HTTPS. This project is currently a local play-money prototype, with browser guest identities rather than verified accounts. It has not been hardened for public production operation.

## Poker behavior

- Six-max cash tables; fixed 100-big-blind buy-in. Stakes: $0.25/$0.50, $0.50/$1, $1/$2, and $5/$10.
- Random deck shuffled with Node’s cryptographic random generator; burn cards before flop, turn, and river.
- Rotating button, heads-up blind/action order, preflop big-blind option, legal no-limit raises, incomplete all-in raises, and cumulative action reopening.
- Automatic runout when further betting cannot occur. Main/side pots, split pots, uncalled excess refunds, clockwise odd-chip allocation, and full showdown evaluation.
- Thirty-second action clock. A timeout checks if legal, otherwise folds. Reconnects recover the saved player/table through the browser token.
- The host deals the next hand manually so testers can inspect results. Add/remove bots, top up your stack, and cash out between hands. Players joining mid-hand wait until the next deal.
- Bots use their own hole cards and the public board; they do not inspect opponents’ hidden cards. Their simple stochastic strategy is for functional testing, not poker training or solver-level play.
- All amounts are integer cents internally. New guests start with $10,000 in free chips. Each following noon in Asia/Kolkata (12 p.m. IST), $1,000 is automatically added to the wallet. Missed days are credited on restart, and refreshing/reconnecting never duplicates a bonus. Existing players keep their balance and begin the bonus schedule when upgraded. Unlimited manual refills have been removed. There are no deposits, cash prizes, real-money transactions, rake, or withdrawals.

## Architecture

- `wallet.js`: starting balance and persisted daily noon-IST bonus accounting.
- `fantasy.js`: draft state machines, power validation, private intelligence, tournament elimination, counterfactual fantasy scoring, and season/prize settlement.
- `public/fantasy-catalog.js`: shared avatar and rule definitions.
- `public/fantasy-ui.js`: draft rooms, power controls, tournament status, and leaderboard.
- `engine.js`: deck, hand evaluator, state transitions, validated actions, settlement, and bot decisions. Includes explicit river-interrupt and power-animation phases for fantasy mode.
- `server.js`: built-in Node HTTP server, authenticated action endpoints, personalized Server-Sent Events, action clocks, and atomic local JSON snapshots. Real-time delivery uses SSE plus HTTP commands; there are no external packages.
- `public/`: responsive browser UI, room flow, betting controls, wallet and illustrated hand guide. Plain JavaScript and CSS keep the first version easy to run.
- `test/`: Node’s built-in test runner.
- `data/state.json`: persisted guest credentials, balances, rooms, decks, and hand state; server-only and ignored by Git. Do not share this file. Clearing browser storage loses access to that guest identity.

Set `PORT` to change the default 3000 port and `DATA_DIR` to move the persistence directory. Run one server process per data directory. Persistence is designed for a single local process, not concurrent replicas. Before production or cash wagering, replace guest identity and JSON storage with production authentication, transactional storage, and the necessary jurisdiction-specific payments and compliance implementation.

## API

- `POST /api/session`: `{ token? , name? }`, returns a guest token and personalized state.
- `GET /api/state`: personalized snapshot.
- `GET /api/events`: authenticated SSE stream; the browser uses streaming fetch to keep the bearer token out of URLs.
- `POST /api/action`: `{ action, ...args }` for `create`, `join`, `bot`, `removeBot`, `start`, `autoDeal`, `bet`, `rebuy`, `chat`, `leave`, `profile`.

All endpoints except session creation require `Authorization: Bearer <token>`. The server never sends the deck or an opponent’s private cards before showdown.

## At-table interface

- **Fullscreen** enters a table-only view with betting controls and a quick exit. If native fullscreen is unavailable, table focus mode still hides the app navigation. The hand guide remains available.
- Player seats display color-coded checks, calls, raises, folds, all-ins, and a countdown while thinking. The last action stays visible in a compact strip, and **Log & chat** toggles a collapsible public hand log with quick table reactions.
- Hosts can toggle **Auto-deal** for a 4-second countdown between hands, and desktop players can use `F` (Fold), `C` (Check/Call), and `R` (Raise) keyboard shortcuts.
- **Hand guide** shows ten ranked five-card examples with explanations. Royal flush is listed separately as the highest straight flush. The current hand category is highlighted. The action clock continues while the guide is open.
- Your best made hand is shown directly above your hole cards and updated on the flop, turn, and river. Selected cards are outlined. This describes the current cards, not win probability; preflop labels describe only your starting cards.
- The result banner names the winners, their awarded pots, and their best five at showdown. Uncalled bet refunds are tracked separately from winnings. Fold wins do not reveal the winner’s cards.

## Fantasy tournaments

Open **Fantasy** in the navigation. Try **Snake draft** or **Chip auction** with five bots, or choose **Host with friends**. In the table-creation dialog select Fantasy tournament, a draft method, blind speed (Turbo every 3 hands, Standard every 5, or Deep every 8), and Private or Public lobby visibility. Entry fees ($50, $100, $200, or $1,000 in free play dollars) are separate from the 10,000 tournament chips. Tournament blinds start at 50/100, doubling at the chosen interval. Rebuys and mid-tournament cash-outs are disabled. The last player with chips wins the whole entry pool, credited once to their free wallet. Bots' entry fees are virtual play credits.

- Snake: two rounds, forward then reverse seat order. Three licenses per archetype provide twelve contracts. Choose one active persona after drafting two contracts; the other is a reserve choice, not another power.
- Auction: two licenses per archetype, auctioned one at a time. Unassigned players bid in turn, in 100-chip increments, retaining at least 100 chips. Winning bids are removed from the tournament chip supply. A pass exits that lot. If all pass without bids, the first unassigned seat gets the contract free; the last unassigned player gets the next contract free. Each player receives one active persona.
- Every player has exactly one ultimate per tournament. Draft choices, spent powers, clocks, private observations, logs, FP events, and tournament payouts survive server restart. There is no avatar switching after the tournament begins.
- Oracle: on your preflop or flop betting turn, choose an active opponent. The server picks one of their cards randomly and sends it only to you. The observation is historical; a later swap may change it.
- Illusionist: on your preflop turn, replace either hole card with the top deck card. The discarded card cannot reenter that hand.
- Gambler: before river betting, each eligible Gambler receives an eight-second use/pass window clockwise from the button, including during all-in runouts. Replacements can occur sequentially if more than one Gambler activates. The replaced river stays out of play.
- Thief: on your turn, face an all-in call of at least 20 BB. Activating folds your hand and reserves 10% (rounded down) of the real final main pot. Each qualifying Thief receives their share before the main pot is paid. Side pots and uncalled refunds are excluded. A Thief is not a showdown winner, and their cards remain hidden.
- Ordinary powers pause the betting clock for 1.6 seconds, then restore the time remaining. River windows pause betting entirely. Invalid, late, wrong-turn, and repeat uses are rejected server-side. Drafts time out after 25 seconds with an automatic pick/pass.
- Players may surrender between hands, keeping earned FP but forfeiting their remaining chips and entry. Eliminated players can leave; bots finish automatically when no active human remains.

## Fantasy points and seasons

Monthly seasons follow Asia/Kolkata. Human players appear in the persistent season leaderboard; bots compete for local tournament FP but are excluded from the global board. Completed seasons remain selectable. Scoring events have stable tournament/hand/player/kind IDs and are consumed once, so reconnects and restarts cannot duplicate points.

- **+5 FP** for winning a pot without showdown, excluding refunds and Thief transfers.
- **+20 FP** for beating pocket Aces outright at showdown in a pot both hands were eligible to win, with a non-AA hand. Folded Aces and ties do not count.
- **+10 FP** once per player per hand for a power win in a real pot strictly larger than 50 BB. For Illusionist and Gambler, the actual winning hand is compared with the same final situation before the card change; it must have changed a loss or tie into an outright win. Only the final river replacement can qualify. Thief qualifies when receiving a transfer from a main pot above 50 BB. Oracle uses an explicit assisted-win proxy: scan during that hand, then win a qualifying pot outright. Information's psychological effect cannot be proven from cards, so the app does not claim counterfactual proof for Oracle.

The source contracts for fantasy actions are `beginDraft`, `draft` (`avatar` or auction `type`/`amount`), `power` (`targetId` for Oracle, `cardIndex` for Illusionist), `passPower`, and `surrender`. All share the authenticated action endpoint. No test-only mutation endpoints are exposed.

The test suite includes both draft types, all powers and interrupt windows, invalid/replayed/expired actions, card privacy, actual main/side pots, multiple Thieves and tied winners, strict FP thresholds and counterfactuals, ten complete bot tournaments, and two-client HTTP/restart verification of private X-Ray, river replacement, season stats, and one-time prize accounting.
