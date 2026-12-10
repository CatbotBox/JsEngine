# Tanks balance

Tanks' numbers live in `assets/config.asset.json`: `stages` (kills to win, bot kills to win, par time, bot lineup, bot
scaling), `difficulties` (bot scaling, a multiplier on the bots' kill target, score multiplier), `bot` (shared bot
tuning and the bot styles), `tankKinds` (the heavy tank), `powerUps` and `tank`/`shell`. They are tuned against
headless player policies, not playtests: read every number below as "what the policy does".

## Running the harness

`scripts/tanks/balance.ts` plays seeded single-player stages (or whole campaigns) with no presenter, in parallel worker
processes. It is a tool, not part of `bun run check`; `tests/integration/tanks/balance.integration.ts` pins one stage 1
result so the balance cannot regress silently.

```
bun scripts/tanks/balance.ts                                    # NORMAL, every stage, novice and skilled, 40 seeds
bun scripts/tanks/balance.ts --seeds 60 --difficulty all --policy all
bun scripts/tanks/balance.ts --stage 3-4 --campaign             # play on from stage 3 until the run ends
bun scripts/tanks/balance.ts --survival --seeds 60 --policy all # survival from wave 1 until the lives run out
bun scripts/tanks/balance.ts --set "stages.0.killsToWin=24;difficulties.HARD.botKillsMultiplier=0.6"
bun scripts/tanks/balance.ts --reuse-workers                    # faster while iterating, see below
bun scripts/tanks/balance.ts --help
```

- `--set` overrides numeric config fields for that invocation only (list entries by index or by `name`), survival's
  included: `--set "survival.fieldBots.base=3;survival.extraLifeEveryWaves=4"`.
- `--survival` reports one row per wave (the runs that reached it) and the waves reached (p10/p50/p90 and mean); a
  wave that runs past `--max-minutes` ends the run as a timeout.
- A run is deterministic per seed. Bots mix the tick and their entity handle into their noise and entity handles are
  allocated per process, so every run gets its own process and waits for each scene load before stepping.
  `--reuse-workers` keeps processes for many runs, which is several times faster but makes a seed's result depend on
  the runs before it; use it to iterate and the default for numbers you keep.
- 60 seeds of all eight stages on the three difficulties (1440 skilled runs) take about 9 minutes on 11 workers.

### The policies

All three play through the keyboard (W/S drive, A/D turn, Space fire), like a person.

- **idle**: presses nothing. The baseline: it must lose every stage.
- **novice** (450 ms reaction): sees the bots as they were a reaction delay ago, turns toward the nearest one in pulses
  (slow aim), drives at it while roughly facing it and holds fire within one direction of it. It backs out and turns
  when it gets stuck. No lead, no cover, no dodging.
- **skilled** (200 ms reaction): sees the same delayed picture but extrapolates bots and shells by their velocity. Every
  3 frames it simulates 12 drive and turn plans for 0.3 s and scores them on: predicted shell hits, distance to the
  nearest of the 16 firing lanes to its target (led by the shell flight time), the turn still needed, a clear line of
  fire, range, exposure to other bots and standing in a bot's lane. Out of sight it follows a path-distance field to
  the target. It fires only when a simulated shell, bounces included, would hit, so bank shots happen when they line
  up.
- Both jitter their reaction delay by up to 30% per decision.

### Reading the output

Per stage: runs played, clear and loss rates, timeouts (5 minutes), seconds to clear (p10/p50/p90), mean deaths,
spawn deaths (killed within 4 s of respawning and within 10 units of the spawn point: camping), kills, the bots' kill
count, accuracy, points, bot stuck seconds (bot-seconds seeking a target without moving 2 units in 2 s) and blocked
spawns (a tank appearing more than 1 unit deep inside a crate). The campaign estimate is the product of the stage clear
rates, which `--campaign` runs confirm, since every stage starts fresh.

## Targets

- NORMAL: a novice clears stages 1-2 most of the time and stalls mid-campaign; a skilled player clears the campaign.
- HARD: hard for a skilled player (about a quarter of campaigns cleared).
- VETERAN: very hard (a few percent).
- Each stage harder than the last; a stage clear takes roughly 45-120 s.
- SURVIVAL on NORMAL: a skilled player reaches about wave 8-12, a novice about wave 3-5, idle dies on wave 1.

## Method

The bots' kill target is the player's lives for the stage. With the kill target set to 99, one run per stage, policy and
difficulty gives the number of deaths a player needs to reach the kill target, so a single sweep shows the clear rate
for every possible bot kill target. Kills to win were set first, for the stage length; then the bot scaling and
lineup per stage, then the bot kill targets and the difficulty multipliers were fitted to the targets above.

What the sweeps showed:

- A skilled player's death rate hardly moves with bot speed, because bots aim along the 16 directions without a lead
  and the skilled policy steps off their lanes. Difficulty for it comes from fewer lives (`botKillsMultiplier`) and
  from snipers, which hold long lanes.
- Arenas differ more than any bot setting. CROSSROADS is open and costs a skilled player the most deaths; CORRIDORS
  funnels a novice into the bots and costs it the most. So stage 1 runs sluggish bots (scaling 2.2), and the corridor
  stages give a novice more lives than their skilled numbers need.
- Kills come every 1.5-2.5 s for a skilled player and 2-3 s for a novice, so 22-36 kills per stage give 40-75 s.

The second pass came after BUNKERS and TRENCHES joined as stages 7 and 8 with heavy tanks and power-up drops. Its 99
sweep (60 seeds of every stage, skilled on all three difficulties and novice on NORMAL) fed a search over each stage's
bot kill target and the two difficulty multipliers, scored against a HARD ramp of about 98% falling to about 60% per
stage and a VETERAN ramp of about 90% to 35%, with no stage clearing more often than the one before it on HARD, NORMAL
skilled campaigns staying above 90% and a novice still clearing stages 1-2. The chosen numbers were then played for
real; every cell matched the derived rate.

## The numbers

| Stage | Arena | Kills to win | Bot kills to win | Par | Bot scaling | Lineup |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | CROSSROADS | 22 | 10 (was 9) | 45 s | 2.2 | rusher, flanker, sniper |
| 2 | CORRIDORS | 26 | 10 (9) | 50 s | 1.4 | 2 rushers, flanker, sniper |
| 3 | FORTRESS | 28 | 8 (7) | 55 s | 1.1 | 2 snipers, flanker, rusher |
| 4 | PILLARS | 30 | 10 (8) | 60 s | 0.9 | 2 rushers, flanker, 2 snipers |
| 5 | CORRIDORS | 32 | 10 (9) | 65 s | 0.8 | 2 rushers, flanker, 3 snipers |
| 6 | FORTRESS | 36 | 14 (10) | 75 s | 0.65 | 2 snipers, 2 flankers, 2 rushers |
| 7 | BUNKERS | 38 | 16 (10) | 80 s | 0.6 | 2 rushers, flanker, sniper, heavy |
| 8 | TRENCHES | 36 | 9 (9) | 110 s | 0.5 | 2 heavies, rusher, flanker, sniper |

Difficulties: HARD scales bot reaction, aim hold and fire interval by 0.8 and the bots' kill target by 0.5; VETERAN by
0.6 and 0.48 (was 0.45). Score multipliers are unchanged. The kill target rounds half up, so HARD allows
5/5/4/5/5/7/8/5 deaths per stage and VETERAN 5/5/4/5/5/7/8/4.

Fixes found in the first pass, all in the bots and the stage lineups: bots follow a path field around walls, regroup at
their spawn while no target is open, only drive once they face within one direction of where they want to go, scale
their stuck check with their look interval, and aim at the direction they will fire along; no bot spawns in a clear
lane of the player's spawn or where crates collect.

## Results

60 seeds per cell; each cell is clear rate, median seconds to clear and mean deaths. The campaign column is the
product of the stage clear rates. Before is the eight-stage game as stages 7 and 8 arrived, measured with the same
harness; its novice row is derived from the 99 sweep. (The first pass's six-stage tables are in this file's history.)

| Before | Stage 1 | Stage 2 | Stage 3 | Stage 4 | Stage 5 | Stage 6 | Stage 7 | Stage 8 | Campaign |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| NORMAL novice | 100% 48 s 4.5 | 87% 56 s 7.3 | 18% 73 s 6.8 | 23% 61 s 7.6 | 0% - 9.0 | 52% 71 s 8.9 | 0% - 10.0 | 0% - 9.0 | 0% |
| NORMAL skilled | 100% 47 s 1.9 | 100% 45 s 1.5 | 100% 49 s 1.6 | 100% 46 s 1.7 | 98% 53 s 2.5 | 100% 63 s 3.8 | 100% 76 s 4.9 | 100% 109 s 4.7 | 98% |
| HARD skilled | 98% 43 s 2.0 | 98% 46 s 1.8 | 95% 50 s 1.7 | 78% 48 s 2.6 | 85% 52 s 2.9 | 48% 58 s 4.0 | 15% 69 s 4.8 | 57% 94 s 3.9 | 2.5% |
| VETERAN skilled | 77% 44 s 2.5 | 65% 50 s 2.9 | 72% 57 s 1.8 | 45% 48 s 3.3 | 42% 50 s 3.2 | 15% 58 s 4.7 | 5% 59 s 4.9 | 20% 99 s 3.7 | 0.0% |

| After | Stage 1 | Stage 2 | Stage 3 | Stage 4 | Stage 5 | Stage 6 | Stage 7 | Stage 8 | Campaign |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| NORMAL novice | 100% 48 s 4.5 | 100% 56 s 7.3 | 35% 72 s 7.4 | 47% 66 s 8.8 | 0% - 10.0 | 97% 76 s 9.3 | 20% 105 s 15.6 | 0% - 9.0 | 0% |
| NORMAL skilled | 100% 47 s 1.9 | 100% 45 s 1.5 | 100% 49 s 1.6 | 100% 46 s 1.7 | 98% 53 s 2.5 | 100% 63 s 3.8 | 100% 76 s 4.9 | 100% 109 s 4.7 | 98% |
| HARD skilled | 98% 43 s 2.0 | 98% 46 s 1.8 | 95% 50 s 1.7 | 95% 49 s 2.6 | 85% 52 s 2.9 | 82% 60 s 4.5 | 72% 75 s 6.2 | 57% 94 s 3.9 | 25% |
| VETERAN skilled | 92% 45 s 2.6 | 88% 51 s 3.0 | 93% 58 s 1.8 | 83% 51 s 3.5 | 53% 51 s 3.7 | 55% 65 s 5.8 | 35% 74 s 7.3 | 20% 99 s 3.7 | 1.3% |

The two closing stages had pulled the HARD campaign from 25% to 2.5%, with stage 7 (15%) far harder than stage 8 (57%)
on HARD and VETERAN alike. Now every HARD stage clears no more often than the one before it, stage 8 is the hardest, and
HARD campaigns are back at a quarter. Idle loses every stage it finishes: 8 of 60 idle runs on stage 7 and 1 on stage
6 time out instead.

Known gaps:

- A novice clears stage 6 almost always (97%): the fortress with six bots is gentler on it than the corridors, and
  stage 6 now allows 14 deaths for HARD's sake. It never gets there (stage 5 is 0%), so stage 6 is tuned for the
  skilled player.
- On HARD a skilled player finds stages 1-3 nearly free; the ramp starts at stage 4.
- VETERAN is not monotone where FORTRESS sits: stage 3 clears more often than stage 2 (93% against 88%), and stages 5
  and 6 are level.
- Bots get stuck most on TRENCHES (about 50 bot-seconds per run), which also has the longest clears (about 95-110 s).
- An idle player tucked away on BUNKERS or FORTRESS sometimes outlasts the bots (9 timeouts in 480 idle runs).

## Survival

`survival` in the config: an arena rotation (one wave each: CROSSROADS, CORRIDORS, FORTRESS, PILLARS, BUNKERS,
TRENCHES, then round again) with six bot spawn points per arena, all clear of walls and crates for a heavy tank; a
lives pool; and curves in the base/perWave/max style of swarm's waves, where wave n uses `base + perWave * (n - 1)`
capped at `max`. A wave is over when all its bots are destroyed; a destroyed bot's wreck stays for the respawn delay
and then makes room for the next bot of the wave at a free spawn point (10 units from any tank, off any crate).

| Setting | Value | Wave 1 | Wave 5 | Wave 10 |
| --- | --- | --- | --- | --- |
| botCount | 4 + 1 per wave, max 16 | 4 | 8 | 13 |
| fieldBots (at once) | 3 + 0.34 per wave, max 6 | 3 | 4 | 6 |
| botSharpness | 0.5 + 0.08 per wave, max 1.6 | 0.5 | 0.82 | 1.22 |
| killMultiplier | 1 + 1 per wave, max 20 | 1 | 5 | 10 |
| waveClearPoints | 300 + 100 per wave, max 3000 | 300 | 700 | 1200 |

Bot reaction, aim hold and fire interval are the difficulty's scaling divided by the sharpness: twice as slow as the
stage bots on wave 1, about unscaled by wave 7 and 0.625 from wave 15. Styles join by wave with a share curve each:
rushers from wave 1, flankers from 2, snipers from 3 and heavies from 5 (0.2 + 0.05 per wave, max 0.6); a wave's
lineup splits its bot count by the shares and interleaves the styles. The player starts with 3 lives and gains one on
clearing every third wave; the intermission is 3 s. Co-op scales the bot count like the campaign's kill targets and
adds a field bot per extra player.

Method: the curves were first set by hand so a wave takes 10-35 s for the skilled policy, then compared on 40 seeds
with `--reuse-workers` (waves reached p10/p50/p90, mean):

| Variant | novice | skilled |
| --- | --- | --- |
| fieldBots 2 + 0.4 per wave | 3/5/5, 4.5 | 7/9/13, 10.1 |
| fieldBots 3 + 0.34 per wave (chosen) | 3/3/6, 4.1 | 7/11/13, 10.5 |
| the same, a life every 4 waves | 2/3/6, 3.8 | 7/11/12, 9.8 |
| the same, sharpness 0.6 + 0.06 per wave | 2/3/5, 3.1 | 7/11/13, 10.2 |

The 60-seed runs then showed bots deploying into crates that shells had pushed onto spawn points (88 in 120 NORMAL
runs) and 13 waves running past five minutes; spawn points now skip crates, which took both down (0 and 5).

Results, 60 seeds with a process per run:

| SURVIVAL | Waves reached p10/p50/p90 | Mean | Reached wave 10 | Median score | Median play time |
| --- | --- | --- | --- | --- | --- |
| NORMAL idle | 1/1/1 | 1.0 | 0% | 0 | - |
| NORMAL novice | 3/3/5 | 3.7 | 0% | 2700 | 41 s |
| NORMAL skilled | 7/11/13 | 10.6 | 63% | 72400 | 213 s |
| HARD skilled | 6/9/12 | 9.0 | 37% | 61350 | 172 s |
| VETERAN skilled | 5/8/10 | 7.7 | 13% | 56400 | 141 s |

A novice's run usually ends on wave 3, FORTRESS, where snipers join; a skilled run on waves 11-12, the second BUNKERS
and TRENCHES. Reaching wave 10 unlocks the next difficulty, so the survival route to HARD (63% of skilled NORMAL runs)
is harder than clearing the NORMAL campaign (98%) and the route to VETERAN (37% of skilled HARD runs) a little easier
than clearing the HARD campaign (25%).

Known gaps:

- HARD and VETERAN differ less in survival than in the campaign (mean waves 9.0 and 7.7): every difficulty starts with
  the same 3 lives, so only the bot scaling separates them.
- 4 of 60 skilled NORMAL runs and 8 of 60 on HARD and VETERAN end in a wave that runs past five minutes: the last bot
  sits where the skilled policy finds no shot. A person hunts it down, but the policy's numbers for those runs stop
  early.
