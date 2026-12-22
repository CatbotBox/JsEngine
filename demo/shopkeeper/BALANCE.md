# Shopkeeper balance

The numbers live in `assets/config.asset.json`: `items` (restock cost, list price), `customerKinds` (opening offer and
highest price as fractions of the list price, patience, wants), `upgrades`, `dailyEvents`, `demandPriceFraction` and
`difficulties` (starting gold, rent, deed, customers per day). They are tuned against scripted players, not playtests:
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
- **novice**: asks once, within 10% of the list price, then takes what is offered. It refills empty shelves only when
  tonight's rent is covered, and buys up to three upgrades at random.
- **skilled**: opens at 1.6 times the offer. A refusal raises the offer halfway to the customer's limit, so it asks for
  as much again. It restocks for the customer at the counter, buys the upgrade that pays back fastest and stops
  stocking up at 80% of the deed.
- **saver**: skilled, but it never buys an upgrade.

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
| Easy | accepter | 0% | - | 23/28/33 | - | 3.0 |
| Easy | novice | 92% | 14/17/22 | 47/50/52 | 23/29/37 | 3.0 |
| Easy | skilled | 100% | 9/10/12 | - | 15/18/21 | 4.5 |
| Easy | saver | 92% | 12/15/20 | 45/48/50 | 20/24/32 | 0 |
| Normal | accepter | 0% | - | 20/24/29 | - | 2.9 |
| Normal | novice | 57% | 16/21/27 | 48/51/55 | 27/37/46 | 3.0 |
| Normal | skilled | 100% | 10/12/14 | - | 18/22/26 | 6.7 |
| Normal | saver | 36% | 16/21/26 | 47/49/52 | 26/34/41 | 0 |
| Hard | accepter | 0% | - | 6/8/9 | - | 0.7 |
| Hard | novice | 0% | - | 12/14/17 | - | 2.6 |
| Hard | skilled | 69% | 15/19/26 | 18/22/26 | 28/36/49 | 7.5 |
| Hard | saver | 0% | - | 15/17/19 | - | 0 |

The first upgrade a skilled player buys on Normal is the Smithy contract in 64% of runs, the Herb supplier in 31% and
the Tea kettle in 5%. On Hard it is the Herb supplier in 76%, the Tea kettle in 15% and the Smithy contract in 8%.

Any single upgrade, with the ones it requires, wins more often on Normal than saving does: from 81% (Bigger shelves I)
to 100% (Smithy contract, Painted sign, Arcane supplier) against 36%.

## Known gaps

- Shelf space alone is worth nothing, because the shop can restock while a customer waits at the counter. That is why
  both Bigger shelves also bring a customer a day.
- With every other upgrade on offer, the late ones hardly matter on Normal: a skilled run without the Painted sign ends
  on the same day, and one without the Arcane supplier 0.4 days sooner. On Hard they add 1 and 3 points to the win
  rate.
- A novice who loses on Normal hangs on until about day 50. A steeper rent ends that sooner, but costs it wins.
- Skilled runs on Easy are over in 18 minutes.
