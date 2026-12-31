# Phataphat (फटाफट)

Order from Bandra's shops, or ride the scooter that delivers. A 3D delivery game and a live ordering app on one server.

    npm install
    npm start        # http://localhost:4310, needs Node 24+
    npm test

| Page | For |
|---|---|
| `/order` | Not linked from the home page for now. Customers: shops, bag, checkout, live tracking, rating |
| `/ride` | Riders: the 3D game, order slips, navigation, payouts |
| `/dashboard` | Riders: available, accepted, completed, earnings |

## Where things live
- `shared/pricing.js`: every rate, commission and bonus. Change pay here.
- `shared/garage.js`: scooter upgrades, paints, prices and house scores.
- `shared/catalog.js`: the 14 invented shops and their menus.
- `shared/nav.js`: street graph and routing.
- `server/service.js`: order rules, demo orders, demo riders. `server/index.js`: HTTP and live events.
- `web/js/ride.js`: the game loop. `life.js`: your scooter. `bike.js`: how it handles (springs, grip, falls). `surface.js`: what is under the wheels anywhere in the city.
- `web/js/city3d.js`: buildings, shops, sky. `roads.js`: road surfaces, kerbs, puddles, reflections. `street.js`: trees, stalls, parked vehicles, signs, roadworks. `flora.js`, `vehicles.js`, `shapes.js`: the models.
- `web/js/traffic.js`: other vehicles and signals. `people.js`: pedestrians, quarrels, animals. `weather.js`: cloud, showers, drying roads, spray and dust. `sound.js`: the city's sound, from the recordings in `web/audio/` (all CC0, listed in `CREDITS.txt`, cut by `tools/build_sounds.py`) plus wind, tyres and rain made in the browser.
- `shared/shift.js`: the 5-minute shift, its pauses, titles and house scores. The server times the shift and adds up the money (`shift*` in `server/service.js`); the game only shows it. `web/js/share.js`: the share card. `/ride?beat=<shift id>` opens the game with that score to beat.
- `web/js/divider.js`: where the road dividers stand, their openings and their looks. Main roads are two one-way halves with one divider between them.
- `web/js/signals.js`: traffic lights, stop lines, zebra crossings and who jumped a red. `police.js`: the traffic inspector. `guide.js`: the smooth route line and its turns. `mapview.js`: the big city map. `wild.js`: seven kinds of birds (sitting, hopping, taking off, landing), and when birds and dogs are heard.
- `web/js/events.js`: what happens in the streets: roadworks, weddings, rallies, festival gatherings, sellers, school crossings. `RULES` says which streets suit each one, `SUITS` which they prefer. At most two big things and three small ones at a time, spread out, and only one closed street. An event closes or narrows its street through `nav.blocks`, and traffic avoids it, but the rider's route does not: see `ahead.js`. `streetlife.js`: lane cricket with a real ball, markets, religious processions, street arguments, unsteady walkers at night, people who step out of a crowd into your lane, and how all of them answer your horn. `props.js`: the things they bring. `festive.js`: how the city is dressed for a festival.
- `web/js/day.js`: the city's clock and the light at every hour (`KEYS`). A visit starts around half past four in the afternoon, the sun sets at half past six (about 3 minutes into the first shift), and a whole day takes about 20 minutes. There is no switch for night; lamps, headlights, birds, shadows and night pay all follow this clock. `planes.js`: planes overhead, their routes, lights and sound.
- `shared/festival.js`: the festivals and their dates. Dates are listed year by year, so add new years here. Riders can also pick a festival, or none, on the start screen.
- `web/js/shops.js`: the restaurants and shops you collect from. `figure.js`: people with working hands. `handover.js`: collecting and delivering, step by step; the server is told only once the parcel has changed hands.
- `tools/build_city.py`: rebuilds `public/city.json` from the map extracts in `data/`. The street extract, `data/osm-bandra.json`, is not included because it lists contact details of local businesses; the game doesn't need it, only this script does (an OpenStreetMap extract of Bandra as Overpass JSON).

## Rules the server enforces
placed → accepted → picked_up → delivered (or cancelled before a rider accepts). One rider per order, one active order per rider. Pickup and drop-off only count within 32 m. Pay is worked out once, on delivery.
**Routes and street events.** The route is always the normal one, straight through crowds, markets and cricket. Only a closed road (roadworks or a rally with barricades) brings up a question: go round, or keep the route. Going round is a `dodge` passed to `nav.route`, never automatic; turning off before a closure counts as choosing it. The rider can also tap any event on the map and go round it. `web/js/ahead.js` works out which events and queues are on the way and what they add to the arrival time. Both maps show slow stretches in orange and closed ones in red.

A rider held up by a street event (about six seconds stuck beside one, or going round a closed road) or a real queue (12 s) gets 15 to 45 s more, once for each place, at most three times and 90 s for one order (`HELD` in `server/service.js`). The server can't see the event itself, so the extra time is small and capped.
With no rider online, a demo rider takes customer orders after 15 s (2 min if someone is riding).

## Fair play
The server checks every position report against the scooter's real top speed (upgrades included), with some slack for bad connections. Impossible jumps are put back, and a leg can't be finished faster than the scooter could ride it. Own orders and tips from other players don't count on the leaderboard. A determined cheater could still script a believable ride, or claim an undamaged bag or a night ride (the city's clock runs in the browser); `npm run admin` can take them off the board.

## Looking after it
    npm run admin -- list                 # riders, deliveries, payouts
    npm run admin -- rename <id> <name>
    npm run admin -- hide <id>            # off the leaderboard; "show" undoes it
    npm run load -- 40 55                 # 40 pretend riders for 55 s, on a throwaway server

## Putting it online (Fly.io, one small machine)
`fly.toml` and `Dockerfile` are ready. The database sits on the machine's disk, so run exactly one machine.

    fly auth login
    fly apps create <name>                # then put the same name in fly.toml
    fly deploy --ha=false                 # --ha=false keeps it to one machine
    fly ssh console -C "node tools/admin.js list"

The online game starts with an empty leaderboard; `data/` on this computer is never uploaded.

Settings (environment variables): `PORT`, `HOST`, `DB_PATH`, and `PROXY_IP_HEADER`, the header your host uses for the visitor's address. Leave the last one unset if nothing sits in front of the server, because visitors could fake it.

Accounts are guest cookies: no passwords or email. Clearing cookies or changing device starts a new rider. It is a game with play money only.

Map data © OpenStreetMap contributors, ODbL.
