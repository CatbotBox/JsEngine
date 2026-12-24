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

200 seeds per row; days and minutes are p10/median/p90. "Sold" is the share of customers served. "One ask" is the share
of visits that end in a sale after exactly one ask.

| Difficulty | Policy | Won | Day of the deed | Day of bankruptcy | Minutes to the deed | Sold | Upgrades | One ask |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Easy | accepter | 0.5% | 30/30/30 | 29/38/41 | 36/36/36 | 63% | 3.0 | 0% |
| Easy | novice | 98% | 14/17/21 | 5/6/7 | 19/23/29 | 89% | 3.0 | 84% |
| Easy | reader | 100% | 9/10/12 | - | 14/16/18 | 94% | 7.2 | 50% |
| Easy | book | 100% | 10/12/16 | - | 15/17/21 | 82% | 7.6 | 46% |
| Easy | skilled | 84.5% | 13/18/23 | 4/5/10 | 20/26/32 | 65% | 7.4 | 25% |
| Normal | accepter | 0% | - | 10/31/32 | - | 63% | 3.0 | 0% |
| Normal | novice | 55% | 21/25/28 | 36/37/38 | 29/34/39 | 87% | 3.0 | 82% |
| Normal | reader | 99.5% | 10/12/13 | 6/6/6 | 17/19/20 | 93% | 7.6 | 49% |
| Normal | book | 100% | 13/16/19 | - | 18/22/26 | 81% | 7.8 | 45% |
| Normal | skilled | 79.5% | 17/22/28 | 4/8/41 | 25/32/40 | 64% | 7.5 | 24% |
| Hard | accepter | 0% | - | 4/5/7 | - | 58% | 0.9 | 0% |
| Hard | novice | 0% | - | 5/7/10 | - | 80% | 1.9 | 78% |
| Hard | reader | 67% | 12/18/25 | 7/12/19 | 18/26/38 | 93% | 7.1 | 46% |
| Hard | book | 0% | - | 8/11/14 | - | 80% | 3.4 | 45% |
| Hard | skilled | 0% | - | 4/7/11 | - | 74% | 2.9 | 30% |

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

The first is on day 5, then one every four or five days (`specials`). All five come once before any comes again. One that
would fall on a day of the fair comes the day after it. Only an inspector who promised to come back keeps that day.

| Day | Rule | The choice |
| --- | --- | --- |
| Inspection day | The fourth customer looks at the shelves: a prize of 40g, or a fine of 30g | Fill every shelf in the morning, or pay. Or say no: the inspector is back in two days, wants two of each and fines 60g |
| A shop opposite | Everyone compares prices with the rival | Agree on high prices with two customers fewer, or a price war with two more |
| Feast ahead | The mayor orders 7 to 10 goods for two days later | Room and gold tied up for a price well above the list |
| Merchant in town | A crate of three to six of one of the dearest goods, below the market price | A lot of gold and room at once, and the crate may be flawed |
| Temple day | The temple asks for goods as a gift | Three goods for free, and every regular trusts you more; or keep them to sell |

## The town fair

On days 11 to 13 (`fair` in `assets/people.asset.json`) the town holds a fair with an auction. A letter on the evening of day 10
says which crowd comes on which day. The order is rolled, and the wizards never come last. Two customers fewer come on these
days. Each morning the shop may send one lot, up to 300g of one kind of goods at list price, with a lowest price. It leaves the
shelves for the day.

| Crowd | Looks for |
| --- | --- |
| Farmers | Herbs, Bread, Rope |
| Soldiers | Swords, Lanterns |
| Wizards | Spellbooks |

A bidder's limit lies between 1.1 and 2.3 times the list price for goods the crowd looks for, and between 0.5 and 1.1 times for
others. The page shows what the crowd paid last year, which is up to 8% off at either end. Half the time only one bidder wants
the lot, and it goes for the lowest price. Otherwise two bid against each other, and the higher limit pays the lower one or the
lowest price, whichever is more. If nobody goes as high as the lowest price, the goods come back in the evening. The gold counts
before the rent and the deed.

The lone bidder is what makes the lowest price a decision: with two bidders every time, asking 1g did as well as a careful price.
`--fair` plays one habit instead of the policy's own choice. A reader on Normal, 200 seeds:

| At the fair | Won | Days to the deed, mean |
| --- | --- | --- |
| own choice | 99.5% | 11.7 |
| always the same kind of goods | 99.5% | 12.0 |
| always the lowest price, 1g | 99.5% | 12.4 |
| always nothing | 99.5% | 13.0 |

A lot of Spellbooks brought the reader 454g on the wizards' day and Swords 384g on the soldiers' day, and about one in eight of
them came back. Before the fair a reader needed 12.6 days, or 11.7 without ever buying the Arcane supplier.

## What an upgrade is worth

A reader on Normal, 200 seeds, playing without one upgrade. "All" is the run to compare with: more days without an
upgrade means it is worth its price. Differences below 0.3 days are chance.

| Without | Won | Days to the deed, mean |
| --- | --- | --- |
| (all allowed) | 99.5% | 11.7 |
| Bigger shelves I and II | 100% | 12.4 |
| Herb supplier | 100% | 11.8 |
| Shop sign, and with it Painted sign and Arcane supplier | 99.5% | 12.3 |
| Painted sign | 99.5% | 11.8 |
| Display rug | 99.5% | 11.4 |
| Tea kettle | 99.5% | 11.7 |
| Smithy contract | 100% | 11.4 |
| Arcane supplier | 99.5% | 11.5 |

The first upgrade a reader buys: Bigger shelves I 64%, Herb supplier 5%, Smithy contract 32%.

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
| Golden day (200g) | reader: Easy 100%, Normal 100%, Hard 84% |
| Busy till (100 items) | reader: Easy 90%, Normal 99%, Hard 79% |
| Noble reader | reader: Easy 58%, Normal 59%, Hard 52% |
| Trusted friend | reader: Easy 95%, Normal 98%, Hard 93% |
| Kept promise | reader: Easy 58%, Normal 92%, Hard 86% |
| Spotless | reader: Easy 34%, Normal 37%, Hard 55% |
| Collector | collector 87% on Easy, 97% on Normal; reader 47% on Hard |
| The deed | see the results above |
| Quick deed (Normal, 12 days) | reader 77% |
| No frills (no upgrade) | a reader who never buys one: 100% on Easy |

## Known gaps

- Skilled still wins about four runs in five on Normal, though it needs almost twice as many days as the reader. What
  separates the two is how the visits are played, and stock prices hit both of them the same.
- A reader still buys the Arcane supplier early, around day 6, and that costs about a fifth of a day. Before the fair and at 130g
  it cost almost a day. The wizards' day of the fair earns most of it back.
- The Display rug and the Smithy contract each cost a reader about a third of a day: the deed is bought before they pay back.
- The Tea kettle is never worth it to a reader. It helps players who ask often.
