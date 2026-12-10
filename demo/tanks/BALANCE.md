# Tanks balance

Tanks' numbers live in `assets/config.asset.json`: `stages` (kills to win, bot kills to win, par time, bot lineup, bot
scaling), `difficulties` (bot scaling, a multiplier on the bots' kill target, score multiplier), `bot` (shared bot
tuning and the three styles) and `tank`/`shell`. They are tuned against headless player policies, not playtests: read
every number below as "what the policy does".

## Running the harness

`scripts/tanks/balance.ts` plays seeded single-player stages (or whole campaigns) with no presenter, in parallel worker
processes. It is a tool, not part of `bun run check`; `tests/integration/tanks/balance.integration.ts` pins one stage 1
result so the balance cannot regress silently.

```
bun scripts/tanks/balance.ts                                    # NORMAL, every stage, novice and skilled, 40 seeds
bun scripts/tanks/balance.ts --seeds 60 --difficulty all --policy all
bun scripts/tanks/balance.ts --stage 3-4 --campaign             # play on from stage 3 until the run ends
bun scripts/tanks/balance.ts --set "stages.0.killsToWin=24;difficulties.HARD.botKillsMultiplier=0.6"
bun scripts/tanks/balance.ts --reuse-workers                    # faster while iterating, see below
bun scripts/tanks/balance.ts --help
```

- `--set` overrides numeric config fields for that invocation only (list entries by index or by `name`).
- A run is deterministic per seed. Bots mix the tick and their entity handle into their noise and entity handles are
  allocated per process, so every run gets its own process and waits for each scene load before stepping.
  `--reuse-workers` keeps processes for many runs, which is several times faster but makes a seed's result depend on
  the runs before it; use it to iterate and the default for numbers you keep.
- 60 seeds of every stage, difficulty and policy (3240 runs) take about 13 minutes, 2-3 with `--reuse-workers`.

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

## The numbers

| Stage | Arena | Kills to win | Bot kills to win | Par | Bot scaling | Lineup |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | CROSSROADS | 22 (was 5) | 9 (was 6) | 45 s | 2.2 (was 1) | rusher, flanker, sniper |
| 2 | CORRIDORS | 26 (5) | 9 (6) | 50 s | 1.4 (1) | 2 rushers, flanker, sniper |
| 3 | FORTRESS | 28 (6) | 7 (6) | 55 s | 1.1 (0.9) | 2 snipers, flanker, rusher |
| 4 | PILLARS | 30 (6) | 8 (7) | 60 s | 0.9 (0.85) | 2 rushers, flanker, 2 snipers |
| 5 | CORRIDORS | 32 (7) | 9 (7) | 65 s | 0.8 (0.8) | 2 rushers, flanker, 3 snipers |
| 6 | FORTRESS | 36 (8) | 10 (8) | 75 s | 0.65 (0.75) | 2 snipers, 2 flankers, 2 rushers |

Difficulties: HARD scales bot reaction, aim hold and fire interval by 0.8 (was 0.7/0.7/0.75) and the bots' kill target by
0.5 (was 0.75); VETERAN by 0.6 (was 0.5/0.55/0.6) and 0.45 (was 0.5). Score multipliers are unchanged.

Fixes found while balancing, all in the bots and the stage lineups: bots follow a path field around walls, regroup at
their spawn while no target is open, only drive once they face within one direction of where they want to go, scale
their stuck check with their look interval, and aim at the direction they will fire along; no bot spawns in a clear
lane of the player's spawn or where crates collect.

## Results

60 seeds per cell; each cell is clear rate, median seconds to clear and mean deaths. The campaign column is the
product of the stage clear rates. Before is the game before this pass, measured with the same harness.

| Before | Stage 1 | Stage 2 | Stage 3 | Stage 4 | Stage 5 | Stage 6 | Campaign |
| --- | --- | --- | --- | --- | --- | --- | --- |
| NORMAL novice | 100% 14 s 1.3 | 100% 14 s 3.3 | 100% 20 s 1.2 | 98% 18 s 1.5 | 83% 23 s 3.8 | 73% 23 s 4.2 | 60% |
| NORMAL skilled | 100% 16 s 0.9 | 100% 14 s 1.1 | 100% 15 s 0.2 | 98% 16 s 0.4 | 100% 14 s 0.8 | 98% 16 s 1.2 | 97% |
| HARD skilled | 100% 16 s 1.2 | 98% 14 s 1.6 | 98% 15 s 0.4 | 100% 17 s 0.7 | 100% 16 s 1.1 | 98% 17 s 1.4 | 95% |
| VETERAN skilled | 93% 17 s 1.2 | 97% 14 s 0.9 | 100% 15 s 0.3 | 100% 17 s 0.6 | 98% 18 s 1.1 | 100% 17 s 0.8 | 89% |

| After | Stage 1 | Stage 2 | Stage 3 | Stage 4 | Stage 5 | Stage 6 | Campaign |
| --- | --- | --- | --- | --- | --- | --- | --- |
| NORMAL novice | 100% 49 s 4.8 | 82% 57 s 7.6 | 20% 69 s 6.8 | 17% 64 s 7.7 | 0% - 9.0 | 52% 68 s 8.8 | 0% |
| NORMAL skilled | 100% 45 s 1.6 | 100% 48 s 1.6 | 100% 49 s 1.4 | 100% 45 s 1.7 | 97% 54 s 2.5 | 100% 62 s 3.3 | 97% |
| HARD skilled | 97% 43 s 2.2 | 97% 46 s 1.9 | 95% 51 s 1.7 | 87% 47 s 2.3 | 68% 50 s 3.1 | 48% 58 s 4.2 | 25% |
| VETERAN skilled | 82% 44 s 2.5 | 75% 49 s 2.6 | 75% 57 s 1.7 | 53% 49 s 3.1 | 33% 51 s 3.5 | 17% 63 s 4.7 | 1.4% |

Idle loses every stage before and after. A novice no longer clears anything on HARD or VETERAN (31% and 8% campaigns
before). Spawn deaths fell from 18 to 3 per 100 deaths, bot stuck time from 19 to 14 bot-seconds per minute of play,
and timeouts from 10 to 5 in 3240 runs.

Known gaps:

- A novice clears stage 6 more often than stages 3-5: the fortress with six bots is gentler on it than the corridors.
  It almost never gets there (0% campaigns), so stage 6 is tuned for the skilled player.
- On HARD a skilled player finds stages 1-3 nearly free; the ramp starts at stage 4.
- An idle player tucked into the fortress corner sometimes outlasts the bots (5 timeouts, all idle).
