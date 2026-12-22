# Shopkeeper balance

The numbers live in `assets/config.asset.json`: `items` (restock cost, list price), `customerKinds` (opening offer and
highest price as fractions of the list price, patience, wants), `upgrades`, `dailyEvents`, `demandPriceFraction`,
`rush.costFraction` and `difficulties` (starting gold, rent, deed, customers per day). They are tuned against scripted players, not playtests:
read every number below as "what the policy does".

## Running the simulator

`scripts/shopkeeper/balance.ts` plays whole seeded runs in a headless world, in parallel worker processes. It calls the
game's own rules (`shopRules`, `shopEvents`, `shopUpgrades`) and holds no copy of a formula.

```
bun scripts/shopkeeper/balance.ts                                   # Normal, every policy, 200 seeds
bun scripts/shopkeeper/balance.ts --difficulty all --seeds 400
bun scripts/shopkeeper/balance.ts --policy skilled --without each   # what each upgrade is worth in a full run
bun scripts/shopkeeper/balance.ts --policy skilled --only each      # what each upgrade is worth alone
bun scripts/shopkeeper/balance.ts --set "difficulties.Normal.deedGold=800;upgrades.Tea kettle.cost=60"
bun scripts/shopkeeper/balance.ts --help
```

### The policies

They see what the screen shows: gold, stock, prices, the event, the item in demand, the offer and the patience. None
reads a customer's highest price.

- **accepter**: takes every first offer. Otherwise it plays like the novice.
- **novice**: asks once, within 10% of the list price, then takes what is offered. It refills empty shelves between
  customers when tonight's rent is covered, never pays a rush price, and buys up to three upgrades at random.
- **skilled**: opens at 1.6 times the offer. A refusal raises the offer halfway to the customer's limit, so it asks for
  as much again. It keeps one of each item on the shelf (two of the item in demand) and restocks between customers.
  With 80% of the deed in hand, or for an item in short supply, it does so only while at least as many customers are
  due today as the shop has items. It pays a rush price when the price it usually ends up at, for such an offer,
  covers it. It buys the upgrade that pays back fastest.
- **saver**: skilled, but it never buys an upgrade.
- **collector**: skilled, and it buys every upgrade as soon as it can pay for it and the rent (used for the goals only).

### Minutes

A customer costs the walk in and out at the configured speed (2.7 s) and 3 s of reading. An ask takes 2.5 s, a restock
1 s, an evening 12 s and an upgrade 4 s. The thinking times are guesses.

## Targets

- Normal: skilled wins 90% or more in a median of 12-16 days, novice 50-70% in 15-22 days. Accepter goes bankrupt, but
  not in the first 4 days. A run lasts 20-35 minutes.
- Easy: novice wins 85% or more. Hard: skilled wins 60-75%, novice rarely.
- Skilled clearly beats saver, every upgrade can be worth buying and none is always bought first.

## Results

400 seeds per row; days and minutes are p10/median/p90.

| Difficulty | Policy | Won | Day of the deed | Day of bankruptcy | Minutes to the deed | Upgrades |
| --- | --- | --- | --- | --- | --- | --- |
| Easy | accepter | 0% | - | 23/28/31 | - | 3.0 |
| Easy | novice | 92% | 14/17/22 | 35/35/36 | 23/29/37 | 3.0 |
| Easy | skilled | 100% | 9/11/13 | - | 15/19/23 | 4.6 |
| Easy | saver | 83% | 13/17/21 | 34/35/35 | 21/26/33 | 0 |
| Normal | accepter | 0% | - | 20/24/29 | - | 2.9 |
| Normal | novice | 56% | 16/21/26 | 35/35/36 | 27/36/45 | 3.0 |
| Normal | skilled | 100% | 10/12/14 | - | 19/22/27 | 6.8 |
| Normal | saver | 21% | 17/21/26 | 35/35/36 | 27/35/42 | 0 |
| Hard | accepter | 0% | - | 6/8/9 | - | 0.7 |
| Hard | novice | 0% | - | 12/14/17 | - | 2.6 |
| Hard | skilled | 62% | 16/20/26 | 17/22/32 | 29/38/50 | 7.3 |
| Hard | saver | 0% | - | 15/17/19 | - | 0 |

The first upgrade a skilled player buys on Normal is the Smithy contract in 64% of runs, the Herb supplier in 31% and
the Tea kettle in 5%. On Hard it is the Herb supplier in 76%, the Tea kettle in 15% and the Smithy contract in 8%.

Any single upgrade, with the ones it requires, wins more often on Normal than saving does: from 63% (Bigger shelves I)
to 100% (Smithy contract, Painted sign, Arcane supplier) against 21%. On Hard, going without any one of them costs a
skilled player 2 points (Painted sign) to 49 points (Shop sign).

## The rush price

Restocking an item costs `rush.costFraction` (50%) more while the customer at the counter wants it and the shelf has none
of it. The fraction adds to a supply shortage's own, so a short item costs twice its usual price in a rush, and a rush
order is always at least 1g dearer than the same item would be otherwise. The walk to the counter does not count:
the customer has not said yet what they want. `restockCostOf` in `shopEvents` is the only place that knows the rule.

The table compares 400 seeds without the rule and with it, at the same prices and rents. The skilled and saver players
restocked for the waiting customer before and stock ahead now. Accepter and novice never did, and do not change.

| Difficulty | Policy | Won | Day of the deed | Minutes to the deed | Rush orders a day | Paid extra a day |
| --- | --- | --- | --- | --- | --- | --- |
| Easy | skilled | 100% / 100% | 10 / 11 | 18 / 19 | 0.3 | 1.1g |
| Easy | saver | 92% / 83% | 15 / 17 | 24 / 26 | 0.5 | 1.1g |
| Normal | skilled | 100% / 100% | 12 / 12 | 22 / 22 | 0.3 | 1.2g |
| Normal | saver | 35% / 21% | 21 / 21 | 34 / 35 | 0.5 | 1.2g |
| Hard | skilled | 66% / 62% | 19 / 20 | 36 / 38 | 0.5 | 1.8g |

Every target still holds, so no price, rent or deed changed.

### Shelf space

The rush price does not make shelf space worth buying. A customer takes one item, and the shop can restock at the usual
price as soon as they have paid, so one or two of each are enough. Shelves for 2, 4, 6 or 8 of each end a skilled run on
Normal on the same day, 12, with the same gold paid for rush orders. Even a player who restocks only in the morning, and
fills every shelf, saves less on rush orders than the stock ties up:

| Shelves hold | Rush orders a day | Paid extra a day | Day of the deed |
| --- | --- | --- | --- |
| 2 | 3.1 | 12.7g | 12/14/16 |
| 4 | 1.4 | 6.8g | 12/14/16 |
| 6 | 0.9 | 5.1g | 13/15/18 |
| 8 | 0.8 | 4.5g | 14/17/19 |

So both Bigger shelves keep their extra customer a day. With it, going without them costs a skilled player on Hard 9
points (I and II) or 3 points (II).

## The late rent

From `rent.lateFromDay` (30 on every difficulty) the rent rises by `lateRisePerDayGold` (25g) a day on top of its usual
rise, and the evenings of the `lateWarningDays` (3) days before it say so. A run that has not reached the deed by then
is over within a week. Most wins come well before: the table compares 400 seeds without and with the rule.

| Difficulty | Policy | Won | Day of bankruptcy |
| --- | --- | --- | --- |
| Easy | accepter | 0% / 0% | 23/28/33, now 23/28/31 |
| Easy | novice | 92% / 92% | 47/50/52, now 35/35/36 |
| Easy | saver | 92% / 92% | 45/48/50, now 34/35/35 |
| Normal | novice | 57% / 56% | 48/51/55, now 35/35/36 |
| Normal | saver | 36% / 35% | 47/49/52, now 35/35/36 |
| Hard | skilled | 69% / 66% | 18/22/26, now 18/23/31 |

Skilled runs on Easy and Normal still always win, and the runs that were lost before day 30 do not change. The table was measured before the rush price. Starting on
day 28 costs the Normal novice 3 points instead of 1 and ends its runs only 1 or 2 days sooner.

## Goals

Twelve goals are kept across runs (`ShopConfig.goals`), and nine of them unlock a look for the shop. A look never changes
a number. The simulator runs the game's own goal rules, and `collector` is a skilled player who also buys every upgrade
as soon as the gold is there. The table is the share of 100 seeds that reached each goal in one run.

| Goal | Easy | Normal | Hard |
| --- | --- | --- | --- |
| First rent, Full house | 100% for every player | 100% | 100% |
| Great sale | novice 94%, skilled 100% | novice 96%, skilled 100% | novice 83%, skilled 100% |
| Golden day (200g) | novice 20%, skilled 99% | novice 20%, skilled 100% | novice 2%, skilled 70% |
| Busy till (100 items) | novice 99% | novice 100% | novice 68% |
| Noble reader | collector 80% | skilled 62%, collector 87% | skilled 60%, collector 64% |
| Collector | collector 100% | skilled 26%, collector 100% | skilled 61%, collector 64% |
| The deed | novice 90%, skilled 100% | novice 52%, skilled 100% | skilled 58%, collector 63% |
| Quick deed (Normal, 12 days) | | skilled 62%, collector 82% | |
| No frills (no upgrade) | saver 84% | saver 21% | 0% |

12 days is the skilled player's median day of the deed on Normal. No frills counts on any difficulty, so Easy is the way
to it.

## Known gaps

- Shelf space alone is worth nothing, as shown above. Only a rule that makes restocking during the day dearer or slower
  for every item would change that.
- With every other upgrade on offer, the late ones hardly matter on Normal: a skilled run without the Painted sign ends
  on the same day, and one without the Arcane supplier a day sooner. On Hard they add 2 and 4 points to the win rate.
- A losing novice run on Normal still lasts about 35 days.
- Skilled runs on Easy are over in 18 minutes.
