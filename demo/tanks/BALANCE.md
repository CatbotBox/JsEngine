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
bun scripts/tanks/balance.ts --help
```

- `--set` overrides numeric config fields for that invocation only (list entries by index or by `name`), survival's
  included: `--set "survival.fieldBots.base=3;survival.extraLifeEveryWaves=4"`.
- `--survival` reports one row per wave (the runs that reached it) and the waves reached (p10/p50/p90 and mean); a
  wave that runs past `--max-minutes` ends the run as a timeout.
- A run is deterministic per seed, whatever ran before it in the process: bots and crates draw their noise from their
  spawn key and the simulated tick, and runs wait for each scene load before stepping. Worker processes are reused.
- Hit-stop and pause hold the simulation without changing it, and the policies only look and act on simulated ticks,
  so the juice changes no result: the balance test replays a stage and a survival run with every effect off and
  expects the same numbers.
- 60 seeds of all eight stages on three difficulties (1440 skilled runs) take about 4 minutes on 10 workers.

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

- EASY: a novice clears stages 1-4 most of the time and every later stage at least 40% of the time.
- NORMAL: a novice clears stages 1-2 most of the time and stalls mid-campaign; a skilled player clears the campaign.
- HARD: hard for a skilled player (about a quarter of campaigns cleared).
- VETERAN: very hard (a few percent).
- Each stage harder than the last; a stage clear takes roughly 45-120 s.
- SURVIVAL on NORMAL: a skilled player reaches about wave 8-12, a novice about wave 3-5, idle dies on wave 1. EASY is
  gentler.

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

The second pass came after BUNKERS and TRENCHES joined as stages 7 and 8 with heavy tanks and power-up drops, and was
redone once the effects and hand-drawn sprites landed, which moved stages 5 and 8. Its 99 sweep (60 seeds of every
stage, skilled on all three difficulties and novice on NORMAL) fed a search over each stage's bot kill target and the
VETERAN multiplier, scored against a HARD ramp of about 98% falling to about 60% per stage and a VETERAN ramp of about
90% to 35%, with no stage clearing more often than the one before it on HARD, NORMAL skilled campaigns above 88% and a
novice still clearing stages 1-2. Playing the chosen numbers for real matched the derived rates cell for cell (checked
on every difficulty before the effects work and on HARD after it).

## The numbers

| Stage | Arena | Kills to win | Bot kills to win | Par | Bot scaling | Lineup |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | CROSSROADS | 22 | 11 (was 9) | 45 s | 2.2 | rusher, flanker, sniper |
| 2 | CORRIDORS | 26 | 10 (9) | 50 s | 1.4 | 2 rushers, flanker, sniper |
| 3 | FORTRESS | 28 | 8 (7) | 55 s | 1.1 | 2 snipers, flanker, rusher |
| 4 | PILLARS | 30 | 10 (8) | 60 s | 0.9 | 2 rushers, flanker, 2 snipers |
| 5 | CORRIDORS | 32 | 14 (9) | 65 s | 0.8 | 2 rushers, flanker, 3 snipers |
| 6 | FORTRESS | 36 | 13 (10) | 75 s | 0.65 | 2 snipers, 2 flankers, 2 rushers |
| 7 | BUNKERS | 38 | 16 (10) | 80 s | 0.6 | 2 rushers, flanker, sniper, heavy |
| 8 | TRENCHES | 36 | 11 (9) | 110 s | 0.5 | 2 heavies, rusher, flanker, sniper |

Difficulties: EASY scales bot reaction, aim hold and fire interval by 2 and the bots' kill target by 1.2, which allows
13/12/10/12/17/16/19/13 deaths per stage, and halves the score. HARD scales bot reaction, aim hold and fire interval by
0.8 and the bots' kill target by 0.5; VETERAN by 0.6 and 0.48 (was 0.45). Score multipliers are unchanged. The kill
target rounds half up, so HARD allows 6/5/4/5/7/7/8/6 deaths per stage and VETERAN 5/5/4/5/7/6/8/5.

Fixes found in the first pass, all in the bots and the stage lineups: bots follow a path field around walls, regroup at
their spawn while no target is open, only drive once they face within one direction of where they want to go, scale
their stuck check with their look interval, and aim at the direction they will fire along; no bot spawns in a clear
lane of the player's spawn or where crates collect.

## Results

60 seeds per cell; each cell is clear rate, median seconds to clear and mean deaths. The campaign column is the
product of the stage clear rates. Before has the bot kill targets stages 7 and 8 arrived with, After this pass's; both
come from the same 99 sweep. Now is the After targets played again once bot noise moved from entity handles to spawn
keys and hit-stop stopped reaching the bots, the stage clock and the policies, so the same seeds roll differently.
(The first pass's six-stage tables are in this file's history.)

| Before | Stage 1 | Stage 2 | Stage 3 | Stage 4 | Stage 5 | Stage 6 | Stage 7 | Stage 8 | Campaign |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| NORMAL novice | 100% 49 s 4.8 | 90% 55 s 7.3 | 13% 73 s 6.8 | 17% 60 s 7.7 | 0% - 9.0 | 60% 73 s 8.8 | 0% - 10.0 | 0% - 8.8 | 0% |
| NORMAL skilled | 100% 45 s 1.9 | 100% 47 s 1.5 | 100% 50 s 1.4 | 100% 48 s 1.9 | 95% 54 s 2.7 | 100% 60 s 3.3 | 97% 78 s 4.3 | 98% 114 s 5.2 | 90% |
| HARD skilled | 95% 43 s 2.2 | 100% 45 s 1.7 | 98% 50 s 1.7 | 85% 47 s 2.5 | 63% 54 s 3.5 | 48% 57 s 4.1 | 25% 74 s 4.6 | 32% 107 s 4.4 | 1.9% |
| VETERAN skilled | 78% 46 s 2.6 | 63% 49 s 2.8 | 63% 59 s 2.0 | 62% 50 s 3.0 | 32% 50 s 3.4 | 25% 59 s 4.6 | 8% 67 s 4.9 | 12% 103 s 3.9 | 0.0% |

| After | Stage 1 | Stage 2 | Stage 3 | Stage 4 | Stage 5 | Stage 6 | Stage 7 | Stage 8 | Campaign |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| NORMAL novice | 100% 49 s 4.8 | 100% 55 s 7.3 | 32% 75 s 7.5 | 33% 64 s 9.2 | 0% - 14.0 | 95% 75 s 9.1 | 22% 106 s 15.4 | 3% 120 s 10.6 | 0% |
| NORMAL skilled | 100% 45 s 1.9 | 100% 47 s 1.5 | 100% 50 s 1.4 | 100% 48 s 1.9 | 95% 54 s 2.9 | 100% 60 s 3.3 | 98% 79 s 4.3 | 98% 114 s 5.2 | 92% |
| HARD skilled | 100% 44 s 2.2 | 100% 45 s 1.7 | 98% 50 s 1.7 | 97% 48 s 2.5 | 82% 56 s 3.9 | 80% 62 s 4.7 | 78% 77 s 5.9 | 63% 107 s 4.8 | 31% |
| VETERAN skilled | 95% 46 s 2.6 | 90% 51 s 2.9 | 83% 59 s 2.1 | 83% 52 s 3.1 | 65% 56 s 4.8 | 50% 62 s 5.1 | 35% 76 s 7.2 | 30% 102 s 4.5 | 2.0% |

| Now | Stage 1 | Stage 2 | Stage 3 | Stage 4 | Stage 5 | Stage 6 | Stage 7 | Stage 8 | Campaign |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| NORMAL novice | 100% 48 s 4.7 | 98% 58 s 7.6 | 35% 73 s 7.5 | 43% 68 s 9.0 | 0% - 14.0 | 98% 74 s 9.4 | 27% 107 s 15.6 | 2% 203 s 11.0 | 0% |
| NORMAL skilled | 100% 45 s 1.8 | 100% 45 s 1.4 | 100% 48 s 1.5 | 100% 46 s 1.8 | 98% 53 s 2.4 | 100% 59 s 3.0 | 100% 78 s 4.8 | 98% 106 s 4.4 | 97% |
| HARD skilled | 98% 44 s 2.0 | 100% 45 s 1.5 | 93% 51 s 1.9 | 92% 49 s 2.7 | 83% 52 s 3.5 | 75% 62 s 5.0 | 70% 77 s 6.3 | 63% 101 s 4.7 | 23% |
| VETERAN skilled | 93% 45 s 2.6 | 85% 51 s 2.9 | 87% 57 s 2.1 | 77% 51 s 3.5 | 58% 57 s 5.2 | 33% 60 s 5.4 | 43% 75 s 7.1 | 27% 93 s 4.3 | 1.2% |

The two closing stages had pulled the HARD campaign from a quarter to about 2%, with stage 7 (25%) harder than stage 8
(32%) on HARD and VETERAN alike. After the refit each stage on HARD and VETERAN cleared no more often than the one
before it, stage 8 was the hardest, HARD campaigns cleared about a third of the time and VETERAN 2%. Played again (Now),
the ramp holds within a few points of a 60-seed sample except VETERAN stage 6 (33%), which now clears less often than
stage 7 (43%); HARD campaigns clear about a quarter of the time, VETERAN about 1% and NORMAL skilled 97%. The targets
were not refit for it. Idle loses every stage it finishes: 7 of 60 idle runs on stage 7 and 3 on stage 3 time out
instead.

Known gaps:

- A novice clears stage 6 almost always (98%): the fortress with six bots is gentler on it than the corridors, and
  stage 6 allows 13 deaths for HARD's sake. It never gets there (stage 5 is 0%), so stage 6 is tuned for the skilled
  player.
- On HARD a skilled player finds stages 1-4 nearly free; the ramp starts at stage 5.
- With the bot kill target at 99, CORRIDORS (stage 5) caps at 98% for a skilled player on NORMAL, 90% on HARD and 80% on
  VETERAN, where it dies 5 and 10 times per run within 4 s of respawning.
- Bots get stuck most on TRENCHES (about 55, 65 and 65 bot-seconds per run on NORMAL, HARD and VETERAN over 240 seeds
  with the target at 99, as before the effects work; 60 seeds swing this by 10 or more), which also has the longest
  clears (about 95-110 s).
- An idle player tucked away on BUNKERS or FORTRESS sometimes outlasts the bots (10 timeouts in 480 idle runs).

### EASY

EASY came last and changed no other difficulty's numbers. Its sweep ran the novice through every stage with an unlimited
bot kill target at four bot scalings (40 seeds per cell). Clear rates at the bot kill target multiplier in the second
column:

| Bot scaling | Multiplier | Stage 1 | Stage 2 | Stage 3 | Stage 4 | Stage 5 | Stage 6 | Stage 7 | Stage 8 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | 2 | 100% | 100% | 100% | 100% | 8% | 100% | 100% | 100% |
| 1.5 | 1.5 | 100% | 100% | 100% | 100% | 25% | 100% | 100% | 90% |
| 1.5 | 1.75 | 100% | 100% | 100% | 100% | 53% | 100% | 100% | 95% |
| 2 | 1 | 100% | 100% | 100% | 98% | 45% | 95% | 98% | 30% |
| 2 (chosen) | 1.2 | 100% | 100% | 100% | 100% | 70% | 95% | 100% | 58% |
| 2.5 | 1 | 100% | 100% | 100% | 100% | 93% | 100% | 100% | 85% |

Twice the lives alone do not carry a novice through CORRIDORS (stage 5), and at a scaling of 2.5 a novice hardly loses a
stage. The chosen numbers played for real, 60 seeds per cell as above:

| EASY | Stage 1 | Stage 2 | Stage 3 | Stage 4 | Stage 5 | Stage 6 | Stage 7 | Stage 8 | Campaign |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| novice | 100% 43 s 1.9 | 100% 47 s 3.3 | 100% 60 s 3.1 | 100% 62 s 5.7 | 68% 89 s 13.7 | 97% 71 s 7.6 | 100% 97 s 10.5 | 57% 124 s 10.7 | 37% |
| skilled | 100% 39 s 0.3 | 100% 42 s 0.4 | 100% 47 s 0.8 | 100% 41 s 0.7 | 100% 47 s 1.1 | 100% 44 s 1.0 | 100% 68 s 2.9 | 98% 97 s 2.0 | 98% |

Stages 6 and 7 stay gentler than stage 5 for a novice, as on NORMAL.

### Spawn protection

A player tank is protected for 2 s after a spawn and keeps that while it fires. A bot is protected for 1.5 s
(`botSpawnProtectionMs`) and loses it with its first shot. The tables above were played with 1.5 s for everyone, lost on
firing. The same 20 seeds per cell under each rule, clear rates of the novice on NORMAL:

| Rule | Stage 1 | Stage 2 | Stage 3 | Stage 4 |
| --- | --- | --- | --- | --- |
| 1.5 s for all, lost on firing | 100% | 100% | 35% | 25% |
| 2 s for all, players keep it while firing | 100% | 50% | 10% | 15% |
| players 2 s and keep it, bots 1.5 s (chosen) | 100% | 80% | 10% | 15% |

The chosen rule on the stages played, 20 seeds per cell (clear rate, median seconds to clear, mean deaths):

| Chosen rule | Stage 1 | Stage 2 | Stage 3 | Stage 4 | Stage 5 | Stage 6 | Stage 7 | Stage 8 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| EASY novice | - | - | - | - | 85% 111 s 12.4 | 95% 85 s 7.8 | 100% 109 s 10.4 | 60% 143 s 11.3 |
| NORMAL novice | 100% 51 s 5.2 | 80% 71 s 8.4 | 10% 85 s 7.9 | 15% 80 s 9.8 | 0% - 14.0 | 75% 93 s 10.4 | 35% 113 s 15.2 | 10% 133 s 10.8 |
| NORMAL skilled | 100% 44 s 1.9 | 100% 44 s 1.4 | 100% 48 s 1.6 | 100% 45 s 2.0 | 100% 54 s 2.3 | 100% 59 s 3.0 | 100% 78 s 4.1 | 100% 113 s 5.0 |

Longer player protection does not help the novice: NORMAL stages 2 to 4 are harder for it than before, while the skilled
player still clears every stage and its mean deaths stay near the star limits. Bots do not target a protected tank and
regroup at their spawn while they have no target, which may be why. Twenty seeds swing a clear rate by 10 points or more.
HARD, VETERAN and survival have not been played again under this rule.

## Stars

Clearing a stage alone earns a star for the clear, one for a time under par (`parSeconds`) and one for losing at most
`starDeaths` lives. `starDeaths` is the skilled policy's mean deaths on NORMAL, rounded down, so about half its clears
stay within it. The limits are the same on every difficulty. Share of the skilled policy's NORMAL clears that earn each
star, 60 seeds:

| | Stage 1 | Stage 2 | Stage 3 | Stage 4 | Stage 5 | Stage 6 | Stage 7 | Stage 8 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Mean deaths | 1.8 | 1.4 | 1.5 | 1.8 | 2.2 | 3.0 | 4.8 | 4.5 |
| `starDeaths` | 1 | 1 | 1 | 1 | 2 | 3 | 4 | 4 |
| Lives star | 38% | 63% | 57% | 48% | 64% | 67% | 40% | 54% |
| Time star | 47% | 88% | 83% | 95% | 97% | 93% | 55% | 66% |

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
in reused worker processes, when that still changed what a seed rolled (waves reached p10/p50/p90, mean):

| Variant | novice | skilled |
| --- | --- | --- |
| fieldBots 2 + 0.4 per wave | 3/5/5, 4.5 | 7/9/13, 10.1 |
| fieldBots 3 + 0.34 per wave (chosen) | 3/3/6, 4.1 | 7/11/13, 10.5 |
| the same, a life every 4 waves | 2/3/6, 3.8 | 7/11/12, 9.8 |
| the same, sharpness 0.6 + 0.06 per wave | 2/3/5, 3.1 | 7/11/13, 10.2 |

The 60-seed runs then showed bots deploying into crates that shells had pushed onto spawn points (88 in 120 NORMAL
runs) and 13 waves running past five minutes; spawn points now skip crates, which took both down (0 and 5).

Results on the current game, 60 seeds:

| SURVIVAL | Waves reached p10/p50/p90 | Mean | Reached wave 10 | Median score | Median play time |
| --- | --- | --- | --- | --- | --- |
| EASY novice | 4/8/9 | 7.3 | 8% | 15300 | 129 s |
| EASY skilled | 7/14/20 | 14.2 | 77% | 70950 | 433 s |
| NORMAL idle | 1/1/1 | 1.0 | 0% | 0 | 22 s |
| NORMAL novice | 3/3/5 | 3.9 | 0% | 2700 | 40 s |
| NORMAL skilled | 8/11/13 | 10.6 | 67% | 73500 | 228 s |
| HARD skilled | 5/8/13 | 9.0 | 35% | 50700 | 159 s |
| VETERAN skilled | 5/8/11 | 8.1 | 22% | 64400 | 146 s |

EASY keeps the 3 lives and takes only the bot scaling from its difficulty. On NORMAL a novice's run usually ends on wave
3, FORTRESS, where snipers join; a skilled run on waves 11-12, the second BUNKERS and TRENCHES. Reaching wave 10 unlocks
the next difficulty, so the survival route to HARD (67% of skilled NORMAL runs) is harder than clearing the NORMAL
campaign (97%) and the route to VETERAN (35% of skilled HARD runs) a little easier than clearing the HARD campaign
(23%).

Known gaps:

- HARD and VETERAN differ less in survival than in the campaign (mean waves 9.0 and 8.1): every difficulty starts with
  the same 3 lives, so only the bot scaling separates them.
- 26 of 60 skilled EASY runs end in a wave that runs past five minutes, so its waves reached are an underestimate.
- 9 of 60 skilled NORMAL runs and 6 of 60 on HARD and on VETERAN end in a wave that runs past five minutes (125 of 600
  NORMAL runs, 21%): the last bot sits where the skilled policy finds no shot (in the runs looked at, a bot holding at
  its engage range with its 16-direction lane beside the player), and neither moves. A person hunts it down, but the
  policy's numbers for those runs stop early. The 4 of 60 measured before the effects work was a lucky draw: that
  build gave 25 timeouts in the next 120 seeds. Hit-stop had added about 8 points on top (25% of 600 runs against 17%
  without it), until the policy stopped acting on held frames.
