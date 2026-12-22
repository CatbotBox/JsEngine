# Swarm balance

Swarm's numbers live in `assets/config.asset.json` (waves, bosses, augments, ships, difficulties) and the enemy prefabs.
They are tuned against a headless bot, not against playtests: read every number below as "what the bot does", and
expect real players to land somewhere near the bot of their skill.

## Running the harness

`scripts/swarm/balance.ts` plays many seeded single-player runs with no presenter and a bot player, in parallel worker
processes. It is a tool, not part of `bun run check`.

```
bun scripts/swarm/balance.ts --seeds 300                     # Normal, INTERCEPTOR, random augments, mid skill
bun scripts/swarm/balance.ts --seeds 300 --difficulty all --skill low,mid,high
bun scripts/swarm/balance.ts --seeds 300 --ship all
bun scripts/swarm/balance.ts --seeds 300 --max-wave 15 --augments skip,always:each
bun scripts/swarm/balance.ts --seeds 300 --set "bosses.juggernaut.stats.hitPoints=1200;waves.enemyCount.perWave=8"
bun scripts/swarm/balance.ts --help
```

- Every option takes a comma list; the harness plays the product of ships x difficulties x augment policies x skills.
- `--set` overrides numeric config fields for that invocation only (list entries by index or by `name`), so a change can
  be measured before it is written to the asset. Prefab values have no override: edit the prefab.
- A run is deterministic per seed: the same seed, config and harness give the same result.
- `--arena` is the screen in world units (default `160x90`, a 1280x720 page or window). A larger screen plays the same
  160x90 arena; a smaller one plays the arena it has with scaled pressure, see Arena size below.
- 300 seeds take 1-2 minutes on 11 workers (`always:each` is 15 configurations); the random-pick augment table needs
  about 600 seeds to tell a 1-wave difference from noise.

### The bot

The bot plays through the same input as a person: WASD (8 directions) and the mouse (aim plus held left button),
Space to bomb, 1/2/3, R and X on the augment screen.

- **Moving**: it scores standing still and the 8 directions by predicted collisions over the next 0.1-0.8 s (enemies
  pursue, shots and dash/charge lunges fly straight, telegraphed lunges start when their timer runs out), a comfort gap
  around the closest threat, and wall closeness, plus a pull away from the weighted centre of nearby threats, a slow
  circling of the arena centre, and a strafe around the nearest boss. It keeps its direction unless another one is
  clearly better, ignores collisions it would take while still invulnerable, and closes in on the last few stragglers.
- **Reaction delay**: every decision is applied one reaction delay after the frame it saw. It plans from where its
  already-queued moves will put the ship and predicts threats that far ahead, so steady threats are anticipated and only
  surprises (a new lunge, a fresh shot) hit the delay.
- **Aiming**: the nearest enemy, or the nearest boss body when no other enemy is within 14 units, led by its observed
  velocity, plus a slowly wandering aim error. It always holds fire.
- **Bombs**: when 7 or more threats are within 9 units of its hull, or when even its best move collides within 0.2 s,
  not while invulnerable, at most once per 1.2 s.
- **Skill** (`--skill`, 0..1) sets reaction delay and aim error (1 sigma): `low` 0.25 = 325 ms / 7.8 deg,
  `mid` 0.5 = 250 ms / 5.5 deg, `high` 0.8 = 160 ms / 2.8 deg. `--reaction-ms` and `--aim-error` override either.
- **Augment policies**: `random` (uniform pick, never rerolls or skips), `greedy` (a weighted score of each augment's
  fields, rerolls a weak offer, skips a negative one), `always:<NAME>` (takes NAME when offered, otherwise rerolls, then
  skips for the bomb), `always:each`, and `skip` (always takes the bomb).

### Reading the output

Per run: wave reached and how the run ended, the cause of the last hit, play time, score, kills, augments taken and
every boss fight (killed or died, seconds). Per configuration:

- **wave reached** p10/p50/p90 and a histogram;
- **hits per run reaching the wave**, the hazard curve: lives lost in wave N per run that got to wave N. Runs start with
  3 lives and get no more except from augments, so the median death sits where the summed hazard reaches about 3;
- **death causes** (the last hit) and **all hits**, by enemy name, `<BOSS>` for a boss body, `<BOSS> SHOT` for shots
  while a boss is alive and `SPITTER SHOT` otherwise, `DASHER LUNGE` for a dasher mid-lunge;
- **bosses**: per boss and wave, runs that reached it, kill rate, time to kill (real seconds, spawn to last body down),
  lives lost in the fight;
- **augments** (random policy only): for runs offered an augment at the same wave, waves survived after the pick when
  it was taken minus when another one was, and the same for surviving 3 more waves. This is relative to the average
  alternative; use `--augments skip,always:each` for the absolute value of each augment against taking the bomb.

## Run structure

- **Augment picks**: one after each wave in `augments.pickAfterWaves` (1, 2 and 3), then one every `augments.everyWaves`
  (2) waves after the last listed wave (5, 7, 9, ...). A boss wave adds `bosses.bonusAugmentPicks` (1) on top, so
  waves 5 and 15 give two picks and wave 10 one. With an empty list the cadence counts from the start of the run (every
  second wave, the old schedule). The Queen now meets three augments instead of two, and a run has had 8 picks by the end
  of wave 10 instead of 7.
- **Warm-up and ramp**: every wave curve (`waves.enemyCount`, `spawnDurationMs`, `enemySpeedMultiplier` and
  `bosses.escortsPerSecond`) is read at `s` steps, `s` = wave - max(`firstWave`, `waves.rampStartWave` - 1), at
  least 0. Waves before `rampStartWave` (4) all play the curves' base, wave 4 is the first step, so the ramp starts
  once the three front-loaded picks are in. A run started later from the settings menu climbs from its own first wave,
  as before. `rampStartWave` 2 is the old curve.
- **Warm-up waves** 1-3 send 16 swarmers and brutes each at base speed; from wave 4 one new enemy kind arrives per regular
  wave (dasher 4, weaver 6, splitter 7, spitter 8, armoured 9).

## Mid-run pacing

After the easier start, waves 6-9 on Normal cost almost nothing (0.00-0.11 hits per mid run) and the run was flat
between the Queen and the Juggernaut. `waves.enemyCount` 16 + 10s + 2.5s^2 -> 16 + 24s + 0.8s^2 moves enemies from the
late waves into the middle ones:

| Wave (`s`) | 4 (1) | 6 (3) | 7 (4) | 8 (5) | 9 (6) | 11 (8) | 12 (9) | 14 (11) | 17 (14) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Before | 29 | 69 | 96 | 129 | 166 | 256 | 309 | 429 | 646 |
| After | 41 | 95 | 125 | 156 | 189 | 259 | 297 | 377 | 509 |

Waves 1-3 (16 each), the spawn durations, the speed curve, the enemy mix and the bosses are unchanged. The curves cross at
wave 11, so waves 12 and later send fewer enemies than before and pay for the busier middle.

All numbers: INTERCEPTOR, random augments, 160x90 arena, seeds 1-100 unless the row says otherwise. Before and after use
the same harness and seeds.

| Configuration | Before p10/p50/p90 (mean) | After p10/p50/p90 (mean) |
| --- | --- | --- |
| Normal, mid | 5/13/19 (13.4) | 5/13/20 (13.5) |
| Normal, mid, seeds 1-300 | 5/13/19 (13.0) | 5/13/20 (13.5) |
| Normal, low skill | 5/10/18 (11.6) | 5/10/17 (11.2) |
| Hard, mid | 5/10/15 (9.9) | 5/9/15 (10.0) |
| Hard, mid, seeds 1-300 | 5/10/15 (10.4) | 5/10/15 (10.3) |
| Hard, low skill | 5/8/12 (8.0) | 5/9/14 (8.7) |

The Hard mid median on seeds 1-100 sits on the 9/10 boundary (50 runs reach wave 10); on 300 seeds it is 10 before and
after. Seeds 1-300 in blocks of 100 give Normal mid medians of 13, 14 and 13.

| Boss | Before: killed (runs that reached it), lives lost | After |
| --- | --- | --- |
| HIVE QUEEN, Normal mid | 90% (100), 0.93 | 90% (100), 1.01 |
| HIVE QUEEN, Normal mid, seeds 1-300 | 89% (300), 0.93 | 91% (300), 0.96 |
| HIVE QUEEN, Normal low | 84% (100), 1.10 | 82% (100), 1.15 |
| JUGGERNAUT, Normal mid | 78% (87), 0.76 | 80% (79), 0.58 |
| JUGGERNAUT, Normal mid, seeds 1-300 | 78% (247), 0.72 | 76% (246), 0.68 |
| JUGGERNAUT, Normal low | 62% (73), 0.95 | 59% (66), 1.09 |
| HIVE QUEEN, Hard mid | 78% (100), 1.47 | 82% (100), 1.29 |

Hits per run reaching the wave, w6/w7/w8/w9 (and w11-w14):

| Configuration | Before | After |
| --- | --- | --- |
| Normal, mid | 0.01/0.00/0.02/0.09 (0.16-0.23) | 0.01/0.02/0.07/0.19 (0.11-0.31) |
| Normal, mid, seeds 1-300 | 0.00/0.01/0.03/0.11 (0.14-0.27) | 0.00/0.02/0.07/0.16 (0.13-0.27) |
| Normal, low skill | 0.01/0.05/0.08/0.18 (0.17-0.48) | 0.04/0.05/0.17/0.18 (0.11-0.35) |
| Hard, mid, seeds 1-300 | 0.03/0.07/0.17/0.33 (0.24-0.45) | 0.07/0.22/0.40/0.38 (0.23-0.40) |

Waves 6 and 7 stay gentle: they introduce the weaver and the splitter, and 95-125 enemies is still well inside what
three augments handle. Waves 8 and 9 now cost a few lives per hundred runs on their own, rising into the Juggernaut.

Tried and not taken (Normal mid, seeds 1-300): bringing the weaver, splitter, spitter and armoured shares to their
maximum at their first wave, alone (w8/w9 0.07/0.16, median 12) or with the spitter and armoured a wave earlier (median
13, w8/w9 0.05/0.10): the shares mostly raise waves 10-13, where they are still climbing. `perWave` 20 / `perWaveSquared`
1.5 (w9 0.11, flat from w8), 24 / 0.9 (w8/w9 0.13/0.17 but median 12 on seeds 1-100), 26 / 0.8 (w9 0.22, median 12,
wave 10 reached by 220 runs instead of 247) and a matching mid-heavy speed curve (median 12).

## Results

All numbers: INTERCEPTOR, random augments, 160x90 arena, seeds 1-100. Before and after use the same harness and seeds.

| Configuration | Before p10/p50/p90 (mean) | After p10/p50/p90 (mean) |
| --- | --- | --- |
| Normal, mid | 5/10/15 (9.7) | 5/13/19 (13.4) |
| Normal, low skill | 5/8/11 (7.8) | 5/10/18 (11.6) |
| Hard, mid | 5/6/10 (7.3) | 5/10/15 (9.9) |
| Hard, low skill | 5/5/8 (5.8) | 5/8/12 (8.0) |

Hard now plays where Normal used to: mid 5/10/15 (9.9) against Normal's old 5/10/15 (9.7), the Queen killed 78%
against 77%, the Juggernaut 60% against 58%. Median mid run on Normal: 254 s -> 351 s.

| Boss | Before: killed (runs that reached it), time to kill p50, lives lost | After |
| --- | --- | --- |
| HIVE QUEEN, Normal mid | 77% (100), 33 s, 1.23 | 90% (100), 33 s, 0.93 |
| HIVE QUEEN, Normal low | 71% (100), 43 s, 1.73 | 84% (100), 37 s, 1.10 |
| JUGGERNAUT, Normal mid | 58% (53), 44 s, 1.02 | 78% (87), 33 s, 0.76 |
| JUGGERNAUT, Normal low | 35% (31), 52 s, 1.06 | 62% (73), 30 s, 0.95 |
| TWIN LANCERS, Normal mid | 67% (12), 23 s, 0.92 | 53% (40), 23 s, 0.97 |
| HIVE QUEEN, Hard mid | 58% (100), 36 s, 1.75 | 78% (100), 43 s, 1.47 |
| HIVE QUEEN, Hard low | 49% (98), 44 s, 2.01 | 62% (100), 41 s, 1.70 |
| JUGGERNAUT, Hard mid | 64% (14), 44 s, 0.57 | 60% (58), 40 s, 0.91 |

Hits per run reaching the wave (Normal, mid), before: w1-w4 0.00, w5 1.32, w6-w9 0.10-0.34, w10 1.02, w11-w14
0.15-0.50, w15 1.08. After: w1-w4 0.00, w5 1.06, w6-w9 0.00-0.09, w10 0.76, w11-w14 0.16-0.23, w15 1.00.

Death causes (last hit, Normal mid), before: HIVE QUEEN SHOT 22%, JUGGERNAUT 22%, SPITTER SHOT 20%, SWARMER 13%,
WEAVER 10%, the rest 5% or less. After: JUGGERNAUT 20%, SPITTER SHOT 20%, TWIN LANCERS SHOT 16%, SWARMER 14%, WEAVER 13%,
HIVE QUEEN SHOT 11%, the rest 3% or less.

Unlocks, share of Normal runs that meet them: reach wave 5 (BULWARK) 100% before and after; defeat the Juggernaut
(STRIKER) or clear wave 10 on Normal (HARD), mid 31% -> 68%, low 11% -> 45%. The thresholds stay: they are boss
milestones, the bosses did not move, and Hard is now the old Normal, so it opens when a run beats the Juggernaut.

## Easy

EASY is for players NORMAL is too hard for. It is last in `difficulties`, one step left of NORMAL in the picker, and
starts unlocked. NORMAL stays first and the default, and its numbers and HARD's did not move: low and mid runs on NORMAL,
seeds 1-100, are the same run for run before and after EASY was added.

| Field | EASY | NORMAL |
| --- | --- | --- |
| `enemyCountMultiplier` | 0.8 | 1 |
| `enemySpeedMultiplier` | 0.95 | 1 |
| `enemyHitPointsMultiplier` | 1 | 1 |
| `bossHitPointsMultiplier` | 0.5 | 1 |
| `startBombsAdded` | 1 (3 bombs, the maximum) | 0 (2 bombs) |
| `scoreMultiplier` | 1 | 1 |
| `earnsMedals` | false | true |

All numbers: INTERCEPTOR, random augments, 160x90 arena, seeds 1-100. They come from the bot, not from people: skill 0.1
(370 ms, 9.1 deg) stands in for a beginner, and nobody has checked that it plays like one. A run stops when it reaches
wave 31, so a p90 of 31 means at least 10% of the runs were still alive there. NORMAL was played again for this table; its
low p90 is 20 where Mid-run pacing, on an older build, has 17.

| Skill | EASY p10/p50/p90 (mean) | NORMAL p10/p50/p90 (mean) | Runs stopped at the limit, EASY / NORMAL |
| --- | --- | --- | --- |
| 0.1 | 9/15/26 (15.4) | 5/10/15 (10.3) | 6% / 2% |
| low | 10/15/31 (17.4) | 5/10/20 (11.4) | 14% / 3% |
| mid | 10/16/31 (18.3) | 5/13/20 (13.4) | 16% / 5% |

| Boss, skill | EASY: killed (runs that reached it), time to kill p50, lives lost | NORMAL |
| --- | --- | --- |
| HIVE QUEEN, 0.1 | 99% (100), 22 s, 0.48 | 82% (100), 42 s, 1.14 |
| HIVE QUEEN, low | 99% (100), 20 s, 0.49 | 82% (100), 36 s, 1.16 |
| HIVE QUEEN, mid | 98% (100), 20 s, 0.41 | 90% (100), 32 s, 1.01 |
| JUGGERNAUT, 0.1 | 82% (88), 22 s, 0.61 | 59% (58), 35 s, 0.90 |
| JUGGERNAUT, low | 89% (97), 26 s, 0.61 | 64% (66), 30 s, 1.05 |
| JUGGERNAUT, mid | 95% (95), 18 s, 0.34 | 80% (79), 38 s, 0.59 |
| TWIN LANCERS, 0.1 | 65% (52), 16 s, 0.90 | 50% (20), 26 s, 0.95 |
| TWIN LANCERS, low | 63% (68), 20 s, 0.99 | 67% (27), 22 s, 0.81 |
| TWIN LANCERS, mid | 77% (69), 18 s, 0.71 | 42% (43), 22 s, 1.02 |

Against the targets:

- Low skill, p50 at least 14, p10 at least 8, Queen killed in 95%: 15, 10 and 99%. The median is only just met, one wave
  over.
- Skill 0.1, p50 at least 10: 15.
- The same targets over seeds 1-300: 0.1 10/15/30 (15.6), low 10/15/31 (17.4), mid 11/16/31 (18.6), the Queen killed in
  99%, 98% and 99%, runs stopped at the limit 8%, 15% and 16%.
- Mid skill should not play to the harness's limit: only partly met. 84% of the mid runs die before it, but the p90 sits
  on it. Every setting that met the low target did the same. The low rows were given priority.
- Waves should still get harder: they do up to wave 20 or so. Hits per low run are 0.00-0.10 in waves 6-9 and 0.14-0.26 in
  waves 11-19 outside the bosses. A run that gets past wave 20 has a build that outgrows the waves and is seldom hit again;
  the few NORMAL runs that get there look the same.

Tried and not taken (`count` / `speed` / enemy hit points / boss hit points, all with the extra bomb; seeds 1-60 for the
first three, 1-100 for the others):

| Setting | 0.1 | low | mid | Runs at the limit, mid | Why not |
| --- | --- | --- | --- | --- | --- |
| 0.7 / 0.9 / 0.75 / 0.7 | 9/14/31 | 5/15/26 | - | - | the Queen still ends low runs: 87% killed |
| 0.9 / 0.95 / 1 / 0.45 | 9/13/31 | 9/14/31 | 10/15/31 | 15% | low median on the target with nothing to spare |
| 1 / 0.95 / 1 / 0.35 | 9/14/24 | 9/15/31 | 12/19/31 | 38% | as many enemies as NORMAL, and too long at mid |
| 1 / 0.95 / 1 / 0.45 | - | 9/15/31 | 10/15/31 | 23% | as many enemies as NORMAL |
| 0.9 / 0.95 / 1 / 0.4 | 10/15/31 | 11/15/31 | 12/19/31 | 22% | bosses too short: Queen 15 s, Juggernaut 13 s at low |
| 0.75 / 0.9 / 1 / 0.5 | 9/15/31 | 10/15/31 | 13/20/31 | 35% | mid waves 6-14 almost free (0.00-0.09 hits) |

Most of the gain comes from boss hit points: bosses take most of the lives on NORMAL, and their shots and charges do not
follow the enemy multipliers. The existing fields were enough, so there is no extra life.

What a run on EASY counts for:

- **Scores**: its own table, solo and co-op, as for every difficulty.
- **Unlocks**: the BULWARK and STRIKER unlock as on any difficulty. HARD still needs wave 10 cleared on NORMAL.
- **Medals**: none, except those of kind `DefeatEnemies` (EXTERMINATOR), which count every run. `earnsMedals` on the
  difficulty decides it, not its name.
- **Lifetime stats**: runs, kills, play time, best wave, best combo and bosses count EASY runs. The best wave of each ship
  does not, as only FULL HANGAR reads it: otherwise the medal would arrive on the next NORMAL run.

EASY in co-op, on smaller arenas and with the other ships is not measured.

## Changes and reasons

`s` = ramp steps (see Run structure), `w` = waves after the first.

- `augments.pickAfterWaves` (new) [1, 2, 3]: three picks before the Queen, so a new player has a build before the game
  gets hard.
- `waves.rampStartWave` (new) 4: every curve sits two steps lower from wave 4 on (wave 10 plays the old wave 8 speeds,
  wave 13 the old wave 11).
- `enemyCount` 20 + 10w + 2w^2 -> 16 + 10s + 2.5s^2: waves 1-3 send 16 (were 20, 32, 48), wave 4 29 (68), wave 9 166
  (228), wave 14 429 (488). The steeper square closes part of the two-wave shift late in the run. Since reshaped to
  16 + 24s + 0.8s^2, see Mid-run pacing.
- Enemy first waves: DASHER 2 -> 4, WEAVER 3 -> 6, SPLITTER 4 -> 7, SPITTER 5 -> 8, ARMOURED 7 -> 9. Waves 1-3 have no
  lunges, snakes or shots, the Queen's escorts are swarmers, brutes and dashers, and each kind gets its own regular wave.
- `bosses.escortsPerSecond` 0.4 + 0.18w -> 0.4 + 0.21s (cap 3): the Queen 1.12 -> 0.82 escorts/s, the Juggernaut
  2.02 -> 1.87, the Lancers 2.92 either way. At 0.18 the ramp shift took the Juggernaut to 80%+ kills.
- HIVE QUEEN hit points 1300 -> 1500, each later appearance +1500 (1300): with three picks and fewer escorts she died
  95% of the time in 29 s; 1500 brings her to 90% and her old 33 s.
- No extra life or bomb on Normal: the curve reaches the targets alone. Hard keeps its multipliers and its bomb less.
- Co-op plays the same schedule, ramp and enemy mix, scaled by players as before (`coop.playerScaling` unchanged), so
  it gets easier by the same levers; the harness does not measure it.

## First pass: results

All numbers: INTERCEPTOR, Normal, random augments, mid skill, 160x90 arena, unless the row says otherwise. Before and
after use the same harness and seeds (600 seeds for the first row, 400 for the others, 300 per augment).

| Configuration | Before p10/p50/p90 (mean) | After p10/p50/p90 (mean) |
| --- | --- | --- |
| Normal, mid | 4/4/6 (4.9) | 5/10/15 (9.9) |
| Normal, low skill | 4/4/6 (4.4) | 5/8/11 (8.0) |
| Normal, high skill | 4/6/6 (5.5) | 5/11/20 (12.7) |
| Hard, mid | 3/4/4 (3.8) | 5/6/10 (7.0) |
| BULWARK | 4/6/6 (5.5) | 5/10/15 (10.0) |
| STRIKER | 6/6/6 (6.0) | 5/10/15 (10.8) |
| greedy augments | 4/6/6 (5.3) | 5/11/15 (11.2) |

Median run length went from 59 s to 255 s; 6% of mid runs pass wave 15.

| Boss (mid) | Before: killed, time to kill p10/p50/p90 | After: killed, time to kill p10/p50/p90, lives lost |
| --- | --- | --- |
| HIVE QUEEN, wave 5 | 100%, 4/9/13 s | 83%, 22/38/66 s, 1.2 |
| JUGGERNAUT, wave 10 | never reached | 59%, 23/43/97 s, 0.9 |
| TWIN LANCERS, wave 15 | never reached | 55%, 16/26/52 s, 0.8 |
| HIVE QUEEN on Hard | not reached by the median run | 61%, 24/39/76 s, 1.8 |

Hits per run reaching the wave, before: w3 0.09, w4 2.25, w6 1.42 (every run died at wave 4 or 6). After: w4 0.01,
w5 1.28 (the Queen), w6-w9 0.11-0.39, w10 0.94 (the Juggernaut), w11-w14 0.25-0.43, w15 0.91 (the Lancers).

Death causes (last hit), before: SWARMER 54%, WEAVER 21%, BRUTE 8%, SPITTER SHOT 6%, the rest 5% or less. After:
JUGGERNAUT 21%, SWARMER 18%, HIVE QUEEN SHOT 17%, SPITTER SHOT 17%, WEAVER 9%, DASHER LUNGE 6%, TWIN LANCERS SHOT 5%,
the rest 3% or less. The Queen's rings are 38% of all hits: they are her intended threat.

Augments, mean wave reached when the bot takes the augment whenever offered (otherwise rerolls, then takes the bomb),
waves capped at 15, against taking the bomb every time:

| Augment | Before | After |
| --- | --- | --- |
| skip (bomb) | 5.1 | 6.9 |
| SCATTERSHOT | 5.5 | 8.4 |
| OVERCLOCK | 5.3 | 8.4 |
| HEAVY ROUNDS | 5.1 | 8.0 |
| HOMING | 5.3 | 8.0 |
| GLASS CANNON | 4.7 | 7.5 |
| EXPLOSIVE ROUNDS | 4.9 | 7.5 |
| REAR GUN | 5.4 | 7.4 |
| REINFORCED HULL | 5.4 | 7.4 |
| BIG BANG | 5.1 | 7.3 |
| PIERCING NEEDLES | 4.9 | 7.1 |
| LONG BARREL | 5.0 | 7.0 |
| RICOCHET | 5.0 | 7.0 |
| MAGAZINE | 4.7 | 6.8 |
| AFTERBURNER | 5.0 | 6.6 |

Before, every run died by wave 6, so no augment moved the outcome much (4.7-5.5); MAGAZINE and GLASS CANNON were already
below the bomb. After, the top four are within 0.4 waves of each other and nothing is more than 0.3 waves worse than
taking the bomb.

## Arena size

The arena used to be the screen, so the same tuning played very differently by window or terminal size. Now it is a
fixed 160x90 play area (`arena.widthUnits` x `arena.heightUnits`, the size everything above is tuned for):

- **Pixels and gpu** fit it to the window: `PixelRenderSettings.pixelsPerScreenUnitX` becomes the largest whole number
  of pixels per unit that shows all of it (8 at 1280x720, 12 at 1920x1080, 5 at 800x600; the HUD scales with it). Whole
  pixels keep the sprites crisp, so a window of another shape has a few units to spare on one axis.
- **Cells** cannot zoom: a cell is one glyph, and a 3x2 swarmer at half scale would be one or two half blocks. A
  terminal or canvas larger than the arena plays the same 160x90 arena.
- Whatever the screen shows around the arena is masked (enemies spawn a few units outside it) and the arena gets a
  single-line border, both UI nodes in `scenes/main.scene.json` placed by `SwarmArenaFrameSystem`.
- **Smaller screens** (an 80x24 terminal is 80x46) play the arena they have, with the pressure scaled by
  `arena.scaling`. With `a` the arena's area over 160x90 (at least `minAreaFraction`, 0.2) and `s` = sqrt(`a`):
  - wave enemy counts (so the spawn rate too) x `a`^0.5 (`enemyCountExponent`);
  - boss escorts per second and `maxEnemiesAlive` x `a` (`escortExponent`);
  - boss distances and speeds x `s` (`patternExponent`): the Queen's hold distance, ring and brood scatter speeds, every
    boss's move speed, the Juggernaut's charges, the Lancers' orbit radius and shot speed;
  - boss attack intervals x `s`^-0.6 (`patternTimeExponent`): the Queen's rings, the Juggernaut's advance, telegraphs
    and weak point, the Lancers' volleys;
  - boss hit points x `s`^`stats.arenaHitPointsExponent`: 1 for the Juggernaut, 0 for the others.
- **Co-op** plays the server's fixed arena (`coop.arenaWidthUnits` x `arenaHeightUnits`, 80x46, small enough for an 80x24
  terminal) on every player whatever their screen, framed the same way. It skips the small-arena scaling and scales by
  the players in the game when a wave starts instead (`coop.playerScaling`, `p` players): wave enemy counts
  x(1 + 0.5(p-1)), boss hit points x(1 + 0.6(p-1)) and the boss escort cap x(1 + 0.5(p-1)). A player who leaves
  mid-wave leaves that wave as it began. The harness plays single-player only, so these numbers are unmeasured.

Why these levers: regular waves hardly depend on arena size (hits per run in waves 6-9: 0.37 at 80x48, 0.30 at 120x68,
0.25 at 160x90, 0.14 at 240x135), the bosses do. The Queen's 24-shot rings can only be slipped between shots beyond
about 21 units from her, which a small arena never allows, so there every ring has to be met at its gap (her shots were
78% of all hits at 80x48). The Juggernaut's body (radius 4.5) sweeps a bigger share of a small arena; scaling its
distances and timings alone left it at 16-36% kills at 80x48, its hit points brought it to 59%. Wave counts by the full
area made waves 6-9 too easy (0.01-0.08 hits at 120x68); by `a`^0.25 the 80x48 median fell to 8.

Measured with the same harness and seeds (300 seeds; INTERCEPTOR, Normal, random augments, mid skill):

| Arena | Before: wave p10/p50/p90 (mean), Queen killed, Juggernaut killed | After |
| --- | --- | --- |
| 80x48 (80x24 terminal) | 5/5/7 (5.5), 21%, 5% | 5/10/15 (9.7), 75%, 59% |
| 120x68 | 5/7/10 (7.7), 63%, 31% | 5/10/16 (10.9), 89%, 54% |
| 160x90 (1280x720) | 5/10/15 (9.8), 81%, 60% | 5/10/15 (9.8), 81%, 60% |
| 240x135 (1920x1080) | 9/13/20 (13.7), 98%, 87% | 5/10/15 (9.8), 81%, 60% |

160x90 and anything larger play bit for bit the same runs as 160x90 did before. The smaller arenas stay a little kinder
after wave 10 (mean 10.9 at 120x68) because their counts scale down while late waves there were no harder to begin
with. These arena numbers predate the easier start above and were not measured again.

## First pass: changes and reasons

Waves (`w` = waves after the first):

- `enemyCount` 20 + 25w^2 -> 20 + 10w + 2w^2 (wave 4: 245 -> 68, wave 6: 645 -> 120, wave 9: 1620 -> 228,
  wave 15: 4920 -> 552). The old waves spawned 40-170 enemies a second while one weapon kills about 6-15, so the arena
  filled and wave 4 cost 2.25 lives per run whatever the skill.
- `spawnDurationMs` 4000 + 700w -> 6000 + 2500w: the same enemies arrive at a lower rate, and runs last minutes.
- `enemySpeedMultiplier` 1 + 0.07w -> 1 + 0.015w + 0.003w^2: speed growth was the strongest single hazard lever
  (in an early probe, flattening it alone cut wave-6 hits from 1.1 to 0.4 per run). The squared term keeps the late
  game escalating.
- `augments.everyWaves` 3 -> 2: more builds, and the first pick comes after wave 2.

Bosses:

- Hit points: Queen 260 -> 1300, Juggernaut 180 -> 1500, Lancers 120 -> 1000 each; they died in 9, 7 and 3 seconds. Each
  `extraHitPointsPerAppearance` now equals the base (was half): second appearances died in a few seconds to late builds.
- Escorts scale with the wave: `escortsPerSecond` 0.8 + 0.05w (cap 2) -> 0.4 + 0.18w (cap 3), `maxEnemiesAlive`
  24 -> 40. A flat trickle did not threaten the later bosses; the Queen's wave stays about the same.
- Queen: phase two from 80% hit points (50%), rings every 1.0 s (2.2), 3-shot gap (4) turning 70 degrees (50), shots
  20 units/s (16), brood of 7 (5) every 2.2 s in phase two (3.0). She cost 0.2 lives per fight; now about 1.2.
- Juggernaut: phase two from 70% (50%), advance 1.5 s (2.2), charge 2.0 s (1.1) so phase-two charges bounce for longer,
  phase-two telegraph 0.4 s (0.6), phase-two charge 100 units/s (90). Strafing beat single charges (90%+ kills even with
  more hit points); the wall is longer bouncing charges plus escorts. Its time to kill has a long tail (p90 about 95 s)
  for builds without damage against its armour 2, which is the intended reason to take HEAVY ROUNDS.

Augments:

- MAGAZINE: 12 -> 16 shots at x2 -> x2.5, refill 12 -> 20 shots/s, empty rate x0.5 -> x0.95. With x0.5 and a 12 shots/s
  refill, pausing to refill averaged 8 shots/s and holding fire 6, against 12 without it: a trap at every stack.
- PIERCING NEEDLES: -1 damage -> bullet speed x0.9. A base bullet already passes through three 1-HP swarmers, so needles
  minus a damage were worse than no augment.
- RICOCHET: -1 damage -> fire rate x0.95, 1 -> 2 bounces: the damage loss outweighed bounces that only matter at walls.
- EXPLOSIVE ROUNDS: fire rate x0.7 -> x0.85, burst damage (`weapon.explosionDamage`) 2 -> 3.
- AFTERBURNER: move x1.3 -> x1.35, enemy speed x1.1 -> x1.02. Faster enemies hurt every wave; the bot gains almost
  nothing from move speed (36 vs 48.6 units/s: mean wave 7.4 vs 7.5), so it stays at bomb level for the bot and is
  likely worth more to people.
- LONG BARREL: +1 bullet damage, move x0.9 -> x0.85: speed, range and fan tightness alone were worth less than a bomb.
- BIG BANG: bomb radius x1.4 -> x1.7; REINFORCED HULL: move x0.85 -> x0.9; HEAVY ROUNDS: bullet speed x0.75 -> x0.85.
- OVERCLOCK: fire rate x1.6 -> x1.35, SCATTERSHOT: x0.75 -> x0.6, GLASS CANNON: x1.25 -> x1.1. They led by 1-2 waves.

Ships and difficulty:

- STRIKER fire rate x1.15 -> x1.05: it starts with SCATTERSHOT and was 2 mean waves ahead of the others.
- HARD: enemy count x1.25 -> x1.2, enemy speed x1.15 -> x1.1, boss hit points x1.5 -> x1.1. With the new bosses the old
  multipliers ended half of all Hard runs at the Queen (median wave 5, 5 waves before Normal). Enemy hit points stay
  x1.5: hit points round, so x1.3 leaves 1-HP swarmers at 1 and Hard would not make the swarm tougher at all.

## Notes for the next pass

- The bot is a proxy. It dodges with 8 directions and a short prediction, does not hunt for ring gaps on purpose, and
  barely uses move speed; its absolute waves say more about relative changes than about a person's first run.
- Every bot reaches the Queen on Normal with three picks; the low-skill median death is wave 10, the mid one wave 13.
- Hard's median is 3 waves before Normal's (10 against 13, mid), and the Queen still ends 22-38% of Hard runs.
- Waves 8-9 on Normal cost 0.07-0.19 hits per mid run and waves 6-7 still almost nothing (Mid-run pacing). For more
  tension there, raise `enemyCount.perWave` and lower `perWaveSquared` together so the curves still cross near wave 11;
  earlier enemy kinds or bigger shares mostly land on waves 10-13 instead.
- 100 seeds put a boss kill rate within about 5 points and a median within one boss wave; the targets above were
  checked again on seeds 1-200 for Normal (Queen 90% / 85%, Juggernaut 77% / 64%, mid / low).
- The wave-10 perf sample (`tests/integration/swarm/play.integration.ts`) and `bench/networkSnapshot.bench.ts` pin their own
  count and spawn time (`tests/support/swarm/perfLoad.ts`: 2045 enemies over 10.3 s, the pre-tuning wave 10, at any arena
  size); enemy speeds and the enemy mix still follow the tuned curves, so a balance pass moves them a little.
- The arena scaling is tuned for 80x48 and 120x68 with the mid bot; at 80x48 the Queen is 6 points under the 160x90
  kill rate and at 120x68 8 points over, which is about the spread a single exponent can reach for both.
