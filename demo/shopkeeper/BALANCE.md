# Shopkeeper balance

The numbers live in two files. `assets/config.asset.json` has the items, customer kinds, upgrades, daily events, the
morning market, deliveries, rumours, gossip and the difficulties. `assets/people.asset.json` has the people: their
manners, the regulars, trust, the kinds of visit and the special days. They are tuned against scripted players, not
playtests: read every number below as "what the policy does".

## Running the simulator

`scripts/shopkeeper/balance.ts` plays whole seeded runs in a headless world, in parallel worker processes. It calls the
game's own rules (`shopRules`, `dealRules`, `market`, `rumours`, `specialDays`, `visitRolling`, `shopEvents`,
`shopUpgrades`) and holds no copy of a formula.

```
bun scripts/shopkeeper/balance.ts --difficulty Normal --policy reader --seeds 100 --workers 2
bun scripts/shopkeeper/balance.ts --policy reader --without each    # what each upgrade is worth in a full run
bun scripts/shopkeeper/balance.ts --set "difficulties.Normal.deedGold=800;people.trust.regularChance=0.3"
bun scripts/shopkeeper/balance.ts --help
```

A worker keeps about 20 MB for every run it has finished. Play one policy and difficulty at a time, with 200 seeds or
fewer.

### The policies

They see what the screen shows. None reads a customer's highest price.

- **accepter**: takes every first offer. Otherwise it plays like the novice.
- **novice**: asks once, within 10% of the list price, then takes what is offered. In the morning it buys up to two of
  each item, whatever the price. It has missing goods delivered when tonight's rent is covered, and buys up to three
  upgrades at random.
- **skilled**: the best player of the first version of the game. It opens at 1.6 times the offer, and asks for as much
  again after every refusal, whoever stands at the counter. It stocks three of a cheap item, two at the usual price and
  one of a dear one. It buys the upgrade that pays back fastest.
- **book**: skilled, but it knows every customer's manner for certain and gives that manner's one standard answer.
- **reader**: guesses the manner from the words and the stance, and is wrong now and then. It has a rough idea of what
  each manner, kind and item is worth, asks for the price that earns most on average, and learns from each reply. It
  keeps regulars happy and looks over goods that sound suspicious. In the morning it stocks three days' worth of cheap
  goods and half a day's worth of dear ones, two more of what the rumour says is wanted, and what its orders need. It
  only promises goods it has room and gold for.
- **saver**: skilled, but it never buys an upgrade.
- **collector**: skilled, and it buys every upgrade as soon as it can pay for it and the rent (used for the goals only).

### Minutes

A customer costs the walk in and out at the configured speed (2.7 s) and 3 s of reading. An ask takes 2.5 s, a restock
1 s, an evening 12 s, a morning 8 s and an upgrade 4 s. The thinking times are guesses.

## Targets

- Normal: reader wins 90% or more in a median of 12-16 days, skilled at most about half, novice 40-60%, accepter never.
- Easy: novice wins 85% or more. Hard: reader wins 60-75%, skilled rarely.
- Book does clearly worse than reader: a table of answers is not enough.
- Asking once and then selling makes up less than half of a reader's visits.
- Shelf space is worth buying, and no upgrade is always bought first.

## Results

100 seeds per row; days and minutes are p10/median/p90. "Sold" is the share of customers served. "One ask" is the share
of visits that end in a sale after exactly one ask.

| Difficulty | Policy | Won | Day of the deed | Day of bankruptcy | Minutes to the deed | Sold | Upgrades | One ask |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Easy | accepter | 0% | - | 13/38/40 | - | 62% | 3.0 | 0% |
| Easy | novice | 98% | 14/17/22 | 6/6/7 | 20/24/31 | 89% | 3.0 | 84% |
| Easy | reader | 100% | 9/10/12 | - | 13/16/20 | 93% | 7.0 | 50% |
| Easy | book | 100% | 11/13/16 | - | 15/19/23 | 81% | 7.6 | 45% |
| Easy | skilled | 85% | 14/19/25 | 4/5/16 | 21/28/38 | 64% | 7.4 | 24% |
| Normal | accepter | 0% | - | 11/31/32 | - | 62% | 3.0 | 0% |
| Normal | novice | 57% | 20/24/27 | 37/37/38 | 28/35/40 | 87% | 3.0 | 82% |
| Normal | reader | 99% | 10/13/15 | 6/6/6 | 18/21/24 | 94% | 7.6 | 49% |
| Normal | book | 100% | 14/16/20 | - | 20/23/28 | 80% | 7.8 | 45% |
| Normal | skilled | 73% | 19/22/29 | 5/11/42 | 30/34/44 | 64% | 7.5 | 23% |
| Hard | accepter | 0% | - | 5/6/8 | - | 60% | 1.1 | 0% |
| Hard | novice | 0% | - | 6/8/11 | - | 80% | 2.2 | 78% |
| Hard | reader | 75% | 15/19/24 | 6/12/25 | 23/29/36 | 94% | 7.5 | 45% |
| Hard | book | 2% | 22/22/23 | 9/12/26 | 31/31/33 | 79% | 4.5 | 44% |
| Hard | skilled | 0% | - | 5/7/12 | - | 73% | 3.1 | 30% |

## People

A manner says how much a customer can pay (`limitFraction` of the list price), how low they open, how many tries they
allow and what a steep ask costs. Four rules keep manners from becoming a table to learn by heart:

- The kind of customer and the item move the price too, and a regular's trust moves it again.
- From `disguisesFromDay` a bluffer can use the words of somebody who is short of money or in a hurry.
- From `pairsFromDay` some customers show two manners at once: one decides the price, the other the temper.
- From `wincesFromDay` a customer may wince at a price they could pay. A wince costs a heart and raises the offer, but
  the same ask is accepted the next time.

The first customer with each manner is always clear, never winces, and can pay at least the manner's lowest price. A
manner is not used earlier on the day it is introduced. `mostOffered` caps the opening offer, so that "I only have 8g"
is never followed by a lot of money.

## Stock

- **The morning market** (`market`) gives every item a price for the day: cheap (60-80% of the usual cost), usual or
  dear (125-160%). It opens on day 2.
- **Deliveries** (`delivery.costFraction`) cost half as much again as that morning's price. On muddy roads they cost
  double.
- **Lots** (`lot`) are what shelf space is for. A lot is never larger than the shelf, so a shop with bigger shelves gets
  larger ones, up to `mostListGold`. Who buys a lot rather asks for what the shop has plenty of (`stockWeight`), so full
  shelves pay twice. Bigger shelves bring no extra customers.
- **Rumours** (`rumours`) name tomorrow's event, the wanted item, or both. Three in four are true, and what a trusted
  regular tells always is. Special days are announced the evening before and are always true.
- **Gossip** (`gossip`): every customer who storms out costs one customer the next day, three at most.

## Special days

The first is on day 5, then one every four or five days (`specials`). All five come once before any comes again.

| Day | Rule | The choice |
| --- | --- | --- |
| Inspection day | The fourth customer looks at the shelves: a prize of 40g, or a fine of 30g | Fill every shelf in the morning, or pay. Or say no: the inspector is back in two days, wants two of each and fines 60g |
| A shop opposite | Everyone compares prices with the rival | Agree on high prices with two customers fewer, or a price war with two more |
| Feast ahead | The mayor orders 7 to 10 goods for two days later | Room and gold tied up for a price well above the list |
| Merchant in town | A crate of three to six of one of the dearest goods, below the market price | A lot of gold and room at once, and the crate may be flawed |
| Temple day | The temple asks for goods as a gift | Three goods for free, and every regular trusts you more; or keep them to sell |

## What an upgrade is worth

A reader on Normal, 100 seeds, playing without one upgrade. "All" is the run to compare with: more days without an
upgrade means it is worth its price. Differences below 0.3 days are chance.

| Without | Won | Days to the deed, mean |
| --- | --- | --- |
| (all allowed) | 99% | 12.8 |
| Bigger shelves I and II | 100% | 13.4 |
| Herb supplier | 100% | 13.3 |
| Shop sign, and with it Painted sign and Arcane supplier | 99% | 13.5 |
| Painted sign | 99% | 13.0 |
| Display rug | 99% | 12.6 |
| Tea kettle | 99% | 12.8 |
| Smithy contract | 100% | 12.4 |
| Arcane supplier | 99% | 11.7 |

The first upgrade a reader buys: Bigger shelves I 54%, Herb supplier 6%, Smithy contract 40%.

## The late rent

From `rent.lateFromDay` (28 on Normal, 36 on Easy and Hard) the rent rises by `lateRisePerDayGold` (25g) a day on top of
its usual rise, and the evenings of the `lateWarningDays` (3) days before it say so. A run without a deed by then is over
within about ten days.

## Goals

Fifteen goals are kept across runs, and nine of them unlock a look for the shop. A look never changes a number. The
table is the share of runs that reached each goal.

| Goal | Reached in one run |
| --- | --- |
| First rent, Great sale, Full house | reader 100% on every difficulty |
| Golden day (200g) | reader: Easy 100%, Normal 99%, Hard 90% |
| Busy till (100 items) | reader: Easy 90%, Normal 99%, Hard 87% |
| Noble reader | reader: Easy 60%, Normal 74%, Hard 68% |
| Trusted friend | reader: Easy 96%, Normal 99%, Hard 95% |
| Kept promise | reader: Easy 61%, Normal 95%, Hard 92% |
| Spotless | reader: Easy 33%, Normal 43%, Hard 71% |
| Collector | collector 88% on Easy, 92% on Normal; reader 42% on Hard |
| The deed | see the results above |
| Quick deed (Normal, 12 days) | reader 45% |
| No frills (no upgrade) | a reader who never buys one: 100% on Easy |

## Known gaps

- Skilled still wins about three runs in four on Normal, though it needs almost twice as many days as the reader. What
  separates the two is how the visits are played, and stock prices hit both of them the same.
- The Arcane supplier slows a fast reader down by about a day, and the Smithy contract by less than half a day. The gold
  goes into the supplier and the stock, and the deed is bought before it has all come back. The Spellbook is there for
  its goal and for the biggest single sales.
- The Tea kettle is never worth it to a reader. It helps players who ask often.
