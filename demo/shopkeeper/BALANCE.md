# Shopkeeper balance

The numbers live in two files. `assets/config.asset.json` has the items, customer kinds, upgrades, daily events, the rush
price and the difficulties. `assets/people.asset.json` has the people: their manners, the regulars, trust, and the
kinds of visit. They are tuned against scripted players, not playtests: read every number below as "what the policy
does".

## Running the simulator

`scripts/shopkeeper/balance.ts` plays whole seeded runs in a headless world, in parallel worker processes. It calls the
game's own rules (`shopRules`, `dealRules`, `visitRolling`, `shopEvents`, `shopUpgrades`) and holds no copy of a formula.

```
bun scripts/shopkeeper/balance.ts                                   # Normal, every policy, 200 seeds
bun scripts/shopkeeper/balance.ts --difficulty all --seeds 400 --workers 3
bun scripts/shopkeeper/balance.ts --policy reader --without each    # what each upgrade is worth in a full run
bun scripts/shopkeeper/balance.ts --set "difficulties.Normal.deedGold=800;people.trust.regularChance=0.3"
bun scripts/shopkeeper/balance.ts --help
```

### The policies

They see what the screen shows. None reads a customer's highest price.

- **accepter**: takes every first offer. Otherwise it plays like the novice.
- **novice**: asks once, within 10% of the list price, then takes what is offered. It refills empty shelves between
  customers when tonight's rent is covered, never pays a rush price, and buys up to three upgrades at random.
- **skilled**: the best player of the first version of the game. It opens at 1.6 times the offer, and asks for as much
  again after every refusal, whoever stands at the counter. It buys the upgrade that pays back fastest.
- **book**: skilled, but it knows every customer's manner for certain and gives that manner's one standard answer.
- **reader**: guesses the manner from the words and the stance, and is wrong now and then. It has a rough idea of what
  each manner, kind and item is worth, asks for the price that earns most on average, and learns from each reply. It
  keeps regulars happy, looks over goods that sound suspicious, and takes orders.
- **saver**: skilled, but it never buys an upgrade.
- **collector**: skilled, and it buys every upgrade as soon as it can pay for it and the rent (used for the goals only).

### Minutes

A customer costs the walk in and out at the configured speed (2.7 s) and 3 s of reading. An ask takes 2.5 s, a restock
1 s, an evening 12 s and an upgrade 4 s. The thinking times are guesses.

## Targets

- Normal: reader wins 90% or more in a median of 12-16 days, skilled at most about half, novice 40-60%, accepter never.
- Easy: novice wins 85% or more. Hard: reader wins 60-75%, skilled rarely.
- Book does clearly worse than reader: a table of answers is not enough.
- Asking once and then selling makes up less than half of a reader's visits.

## Results

60 to 150 seeds per row; days and minutes are p10/median/p90. "One ask" is the share of visits that end in a sale after
exactly one ask.

| Difficulty | Policy | Won | Day of the deed | Day of bankruptcy | Minutes to the deed | One ask |
| --- | --- | --- | --- | --- | --- | --- |
| Easy | accepter | 2% | 25 | 36/38/40 | 27 | 0% |
| Easy | novice | 100% | 14/17/21 | - | 19/24/29 | 85% |
| Easy | reader | 100% | 9/10/12 | - | 14/17/20 | 51% |
| Normal | accepter | 0% | - | 34/37/39 | - | 0% |
| Normal | novice | 59% | 22/27/34 | 43/44/44 | 31/38/49 | 83% |
| Normal | skilled | 71% | 24/28/35 | 4/43/47 | 42/49/61 | 20% |
| Normal | book | 100% | 15/18/21 | - | 21/25/30 | 31% |
| Normal | reader | 100% | 11/13/15 | - | 19/22/25 | 51% |
| Hard | novice | 0% | - | 7/9/14 | - | 81% |
| Hard | skilled | 0% | - | 5/8/11 | - | 21% |
| Hard | book | 0% | - | 11/14/18 | - | 33% |
| Hard | reader | 79% | 15/20/28 | 15/28/41 | 23/31/46 | 49% |

## People

A manner says how much a customer can pay (`limitFraction` of the list price), how low they open, how many tries they
allow and what a steep ask costs. Four rules keep manners from becoming a table to learn by heart:

- The kind of customer and the item move the price too, and a regular's trust moves it again.
- From `disguisesFromDay` a bluffer can use the words of somebody who is short of money or in a hurry.
- From `pairsFromDay` some customers show two manners at once: one decides the price, the other the temper.
- From `wincesFromDay` a customer may wince at a price they could pay. A wince costs a heart and raises the offer, but
  the same ask is accepted the next time. Without winces a reader sold after one ask in 66% of visits, with them in 51%.

The first customer with each manner is always clear.

## The late rent

From `rent.lateFromDay` (36) the rent rises by `lateRisePerDayGold` (25g) a day on top of its usual rise, and the
evenings of the `lateWarningDays` (3) days before it say so. A run without a deed by then is over within ten days.

## Goals

Fourteen goals are kept across runs, and nine of them unlock a look for the shop. A look never changes a number. The
table is the share of runs that reached each goal.

| Goal | Reached in one run |
| --- | --- |
| First rent, Great sale, Full house | reader 100% on every difficulty |
| Golden day (200g) | Normal: novice 99%, reader 100%; Hard: reader 99% |
| Busy till (100 items) | Normal: novice and reader 100% |
| Noble reader | reader 54% on Easy, 78% on Normal, 79% on Hard |
| Trusted friend | Normal: novice 100%, reader 95% |
| Kept promise | Normal: novice and reader 100% |
| Collector | collector 95% on Easy, 97% on Normal; reader 47% on Hard |
| The deed | see the results above |
| Quick deed (Normal, 12 days) | reader 39% |
| No frills (no upgrade) | a reader who never buys one: 100% on Easy |

## Known gaps

- Skilled still wins 71% on Normal, though it needs twice as many days as the reader.
- Shelf space is worth its extra customer a day and little more.
- The Smithy contract is the first upgrade in 70% of a reader's runs on Normal.
