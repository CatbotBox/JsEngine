# Swarm balance

Swarm's numbers live in `assets/config.asset.json` (waves, bosses, augments, ships, difficulties) and the enemy prefabs.
They are tuned against a headless bot, not against playtests: read every number below as "what the bot does", and
expect real players to land somewhere near the bot of their skill.

## Running the harness

`scripts/swarmBalance.ts` plays many seeded single-player runs with no presenter and a bot player, in parallel worker
processes. It is a tool, not part of `bun run check`.

```
bun scripts/swarmBalance.ts --seeds 300                     # Normal, INTERCEPTOR, random augments, mid skill
bun scripts/swarmBalance.ts --seeds 300 --difficulty all --skill low,mid,high
bun scripts/swarmBalance.ts --seeds 300 --ship all
bun scripts/swarmBalance.ts --seeds 300 --max-wave 15 --augments skip,always:each
bun scripts/swarmBalance.ts --seeds 300 --set "bosses.juggernaut.stats.hitPoints=1200;waves.enemyCount.perWave=8"
bun scripts/swarmBalance.ts --help
```

- Every option takes a comma list; the harness plays the product of ships x difficulties x augment policies x skills.
- `--set` overrides numeric config fields for that invocation only (list entries by index or by `name`), so a change can
  be measured before it is written to the asset. Prefab values have no override: edit the prefab.
- A run is deterministic per seed: the same seed, config and harness give the same result.
- `--arena` is in world units (default `160x90`, a 1280x720 page or window). Arena size changes difficulty a lot, see
  below.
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

## Results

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

Arena size, after tuning: 80x48 (the terminal at 80x24) gives 5/5/7 with the Queen killed in 21% of runs; 240x135 (a
full-HD window) gives 9/13/20. Spawning and boss patterns do not scale with the arena, so a small terminal is far harder
than a large window; the numbers here are tuned for a 1280x720 window.

## Changes and reasons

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
- The low-skill bot reaches wave 5 in 90% of runs, so new players see the first picks and the Queen; its median death
  is wave 8.
- Hard's median is 4 waves before Normal's, the edge of the 2-4 target: the Queen at wave 5 decides most Hard runs.
- The wave-10 perf sample (`tests/integration/swarm.integration.ts`) and `bench/networkSnapshot.bench.ts` pin their own
  load (`tests/support/swarmPerfLoad.ts`: 2045 enemies over 10.3 s, the pre-tuning wave 10), so balance changes no
  longer move the perf numbers.
