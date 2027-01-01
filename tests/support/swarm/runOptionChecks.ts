import {EntityQuery} from "../../../src/engine/core";
import type {DebugWorld} from "../../../src/engine/core";
import {GamepadButton, Key} from "../../../src/engine/input";
import {particleSpots} from "../particleSpots";
import {expect} from "./report";
import {Enemy} from "../../../demo/swarm/scripts/enemies/enemyComponents";
import {SwarmConfig, SwarmPhase, SwarmRunOptions} from "../../../demo/swarm/generated/resources";
import type {AugmentConfig, ShipModel} from "../../../demo/swarm/generated/resources";
import {bossHitPointsAt} from "../../../demo/swarm/scripts/bosses/bossWaves";
import {augmentsOwned} from "../../../demo/swarm/scripts/augments/augmentPicks";
import {offerAugments} from "../../../demo/swarm/scripts/augments/augmentOffers";
import {shipLoadoutOf, teamLoadoutOf} from "../../../demo/swarm/scripts/augments/shipLoadouts";
import {shockwaveFor} from "../../../demo/swarm/scripts/fx/effects";
import {scaledHitPoints} from "../../../demo/swarm/scripts/flow/runOptions";
import {PrefabSpawner} from "../../../src/engine/scene";
import {rampStepsAt, waveCurveValueAt} from "../../../demo/swarm/scripts/waves/waveCurves";
import {scaledEnemyCount, SwarmArena} from "../../../demo/swarm/scripts/arena/arena";
import {SwarmDriver} from "./driver";
import {SwarmHostCommandLog} from "./hostCommandLog";
import {BEHAVIOUR_OFFSET_UNITS, FIRST_CYCLE, FRAME_MS, HARD_DIFFICULTY, HELD_INTERMISSION_MS, INCLUDING_BOSSES, LINE_BREAK, MIN_PAUSE_ENEMIES, MS_DECIMALS, MS_PER_SECOND, NO_COMBO, NO_HIT_POINTS, NO_KEYS, NO_OFFSET, NO_PLAYS, ONE_BOMB, ONE_BOSS, ONE_PLAY, ONE_SHOCKWAVE, SAFE_LIVES, STICK_MEASURED_FRAMES, SWARMER_PREFAB_SUFFIX, UNIT_DECIMALS, UNSCALED} from "./testConstants";
import {closeTo, loadoutSnapshot} from "./augmentChecks";
import {chooseTitleDifficulty, quitToTitle, shipSpriteImage, startRunFromTitle} from "./titleChecks";
import {destroyEnemies, enemyPrefabEndingWith} from "./entities";
import {killSwarmerBesideShip} from "./feelChecks";
import {awaitBossWave} from "./bossChecks";

const NO_REROLLS_TEXT = "no rerolls left";
const HUD_STATUS_MARK = "SCORE ";
const ONE_REROLL = 1;
const NO_REROLLS = 0;

function sameChoices(a: readonly number[], b: readonly number[]): boolean {
    return a.length === b.length && a.every((value, index) => value === b[index]);
}

export function checkRerollAndSkip(world: DebugWorld, driver: SwarmDriver, config: SwarmConfig, screenText: () => string, audio: SwarmHostCommandLog): void {
    const state = driver.state, augments = config.augments;
    expect(state.rerolls === augments.rerollsPerRun, `a run starts with ${augments.rerollsPerRun} reroll (${state.rerolls})`);
    state.intermissionRemainingMs = HELD_INTERMISSION_MS;
    const offeredBefore = audio.playsOf("augmentOffered.wav").length, rerollsBefore = audio.playsOf("reroll.wav").length, skipsBefore = audio.playsOf("skip.wav").length;
    offerAugments(world, state);
    driver.step();
    expect(audio.playsOf("augmentOffered.wav").length === offeredBefore + ONE_PLAY, "an augment offer plays its cue once");
    const offered = [...state.augmentChoices];
    expect(screenText().includes(`reroll (${state.rerolls} left)`) && screenText().includes(`skip for +${augments.skipBombs} bomb`),
        "the augment banner shows the reroll with the rerolls left and the skip");
    driver.tap(Key.R);
    driver.step();
    const rerolled = [...state.augmentChoices];
    expect(state.phase === SwarmPhase.Choosing && rerolled.length === offered.length && new Set(rerolled).size === rerolled.length
        && rerolled.every(index => !offered.includes(index)) && state.rerolls === augments.rerollsPerRun - ONE_REROLL,
        `R rerolls to new distinct augments and spends the reroll (${offered.join(",")} -> ${rerolled.join(",")}, ${state.rerolls} left)`);
    expect(rerolled.every(index => screenText().includes(augments.list[index].name)) && screenText().includes(NO_REROLLS_TEXT),
        "the banner lists the rerolled augments and says no rerolls are left");
    driver.tap(Key.R);
    driver.step();
    expect(sameChoices(state.augmentChoices, rerolled) && state.rerolls === NO_REROLLS, "R with no rerolls left changes nothing");
    expect(audio.playsOf("reroll.wav").length === rerollsBefore + ONE_PLAY && audio.playsOf("augmentOffered.wav").length === offeredBefore + ONE_PLAY,
        "the reroll plays its cue once, and no second offer cue, and R with none left plays nothing");
    const cap = teamLoadoutOf(world).maxBombs, owned = augmentsOwned(state.augmentPicks);
    state.bombs = cap;
    driver.tap(Key.X);
    driver.step();
    expect(state.phase === SwarmPhase.Playing && state.bombs === cap + augments.skipBombs && augmentsOwned(state.augmentPicks) === owned,
        `X skips the pick for +${augments.skipBombs} bomb, past the cap of ${cap} (${state.bombs} bombs)`);
    expect(audio.playsOf("skip.wav").length === skipsBefore + ONE_PLAY && audio.playsOf("augmentPicked.wav").length === NO_PLAYS, "the skip plays its cue, not the pick cue");
    state.rerolls = ONE_REROLL;
    offerAugments(world, state);
    driver.step();
    const beforeKey = [...state.augmentChoices];
    driver.tap(Key.Num4);
    driver.step();
    const afterKey = [...state.augmentChoices];
    driver.tapPad(GamepadButton.RightBumper);
    driver.step();
    expect(!sameChoices(beforeKey, afterKey) && state.phase === SwarmPhase.Playing && state.bombs === cap + augments.skipBombs + augments.skipBombs,
        "4 rerolls and the pad's right bumper skips");
    offerAugments(world, state);
    driver.step();
    driver.tap(Key.Num1);
    driver.step();
    expect(state.phase === SwarmPhase.Playing && audio.playsOf("augmentPicked.wav").length === ONE_PLAY, "picking an augment plays the pick cue");
    state.intermissionRemainingMs = config.waves.intermissionMs;
}

function productOfStartingAugments(config: SwarmConfig, model: ShipModel, multiplier: (augment: AugmentConfig) => number): number {
    let product = UNSCALED;
    for (const starting of model.startingAugments) {
        const augment = config.augments.list.find(candidate => candidate.name === starting.augment);
        if (augment !== undefined) product *= multiplier(augment) ** starting.picks;
    }
    return product;
}

function sumOfStartingAugments(config: SwarmConfig, model: ShipModel, added: (augment: AugmentConfig) => number): number {
    let sum = 0;
    for (const starting of model.startingAugments) {
        const augment = config.augments.list.find(candidate => candidate.name === starting.augment);
        if (augment !== undefined) sum += added(augment) * starting.picks;
    }
    return sum;
}

function checkShipLoadout(world: DebugWorld, driver: SwarmDriver, config: SwarmConfig, model: number, screenText: () => string): void {
    const state = driver.state, shipModel = config.shipModels[model], loadout = loadoutSnapshot(shipLoadoutOf(world, model));
    const fireRate = config.weapon.fireRateShotsPerSecond * shipModel.fireRateMultiplier * productOfStartingAugments(config, shipModel, augment => augment.fireRateMultiplier);
    const moveSpeed = config.ship.speedUnitsPerSecond * shipModel.moveSpeedMultiplier * productOfStartingAugments(config, shipModel, augment => augment.moveSpeedMultiplier);
    const bombRadius = config.bomb.radiusUnits * shipModel.bombRadiusMultiplier * productOfStartingAugments(config, shipModel, augment => augment.bombRadiusMultiplier);
    const bulletsPerShot = config.weapon.bulletsPerShot + sumOfStartingAugments(config, shipModel, augment => augment.bulletsPerShotAdded);
    const lives = config.ship.startLives + shipModel.maxLivesAdded;
    expect(driver.ship().model === model && state.lives === lives && closeTo(loadout.fireRateShotsPerSecond, fireRate) && closeTo(loadout.moveSpeedUnitsPerSecond, moveSpeed)
        && closeTo(loadout.bombRadiusUnits, bombRadius) && loadout.bulletsPerShot === bulletsPerShot && shipSpriteImage(world) === shipModel.sprite,
        `the ${shipModel.name} starts with ${state.lives} lives, fire rate ${loadout.fireRateShotsPerSecond.toFixed(MS_DECIMALS)}/s, ${loadout.bulletsPerShot} bullet(s) per shot, `
        + `speed ${loadout.moveSpeedUnitsPerSecond.toFixed(MS_DECIMALS)}, bomb radius ${loadout.bombRadiusUnits.toFixed(MS_DECIMALS)} and its own sprite`);
    const startX = driver.ship().xUnits;
    driver.hold([Key.D]);
    driver.step(STICK_MEASURED_FRAMES);
    driver.hold(NO_KEYS);
    driver.step();
    const travel = driver.ship().xUnits - startX;
    driver.hold([Key.Right]);
    driver.step();
    driver.hold(NO_KEYS);
    const bullets = driver.bulletHeadings().length;
    state.bombs = ONE_BOMB;
    driver.tap(Key.Space);
    driver.step();
    const shockwave = shockwaveFor(config.bomb.shockwaves, loadout.bombRadiusUnits);
    expect(closeTo(travel, moveSpeed * STICK_MEASURED_FRAMES * FRAME_MS / MS_PER_SECOND) && bullets === bulletsPerShot && particleSpots(world, shockwave.effect).length === ONE_SHOCKWAVE,
        `the ${shipModel.name} moves ${travel.toFixed(MS_DECIMALS)} units in ${STICK_MEASURED_FRAMES} frames, fires ${bullets} bullet(s) and bombs with the ${shockwave.radiusUnits}-unit shockwave`);
    const tags = shipModel.startingAugments.map(starting => config.augments.list.find(augment => augment.name === starting.augment)?.tag ?? starting.augment);
    expect(tags.every(tag => screenText().includes(`${tag} x`)), `the HUD lists the ${shipModel.name}'s starting augments (${tags.join(", ") || "none"})`);
}

export async function checkShipLoadouts(world: DebugWorld, driver: SwarmDriver, config: SwarmConfig, screenText: () => string): Promise<void> {
    const options = world.resources.get(SwarmRunOptions);
    for (let model = 0; model < config.shipModels.length; model++) {
        for (let press = 0; press < config.shipModels.length && options.ship !== model; press++) {
            driver.tap(Key.D);
            driver.step();
        }
        await startRunFromTitle(driver);
        checkShipLoadout(world, driver, config, model, screenText);
        expect(await quitToTitle(world, driver), `QUIT TO TITLE leaves the ${config.shipModels[model].name} run for the title screen`);
    }
}

export async function checkHard(world: DebugWorld, driver: SwarmDriver, config: SwarmConfig, screenText: () => string): Promise<void> {
    const state = driver.state, options = world.resources.get(SwarmRunOptions), waves = config.waves, hard = config.difficulties[HARD_DIFFICULTY];
    const spawner = world.resources.get(PrefabSpawner);
    const jitter = waves.enemySpeedJitterFraction;
    waves.enemySpeedJitterFraction = NO_OFFSET;
    chooseTitleDifficulty(world, driver, HARD_DIFFICULTY);
    expect(options.difficulty === HARD_DIFFICULTY, `the title's difficulty row selects ${hard.name}`);
    await startRunFromTitle(driver);
    expect(state.difficulty === HARD_DIFFICULTY && state.bombs === config.bomb.startBombs + hard.startBombsAdded && (screenText().split(LINE_BREAK).find(line => line.includes(HUD_STATUS_MARK))?.includes(hard.name) ?? false),
        `${hard.name} starts with ${state.bombs} bomb(s) and shows on the HUD status line`);
    state.lives = SAFE_LIVES;
    state.combo = NO_COMBO;
    const swarmerPoints = spawner.templateOf(enemyPrefabEndingWith(config, SWARMER_PREFAB_SUFFIX)).rootComponentDefaults(Enemy)?.points ?? NO_HIT_POINTS;
    const gain = killSwarmerBesideShip(world, driver, config, driver.shipPosition().x + BEHAVIOUR_OFFSET_UNITS);
    expect(gain === Math.round(swarmerPoints * hard.scoreMultiplier), `a ${swarmerPoints}-point kill scores ${gain} on ${hard.name} (x${hard.scoreMultiplier})`);
    driver.runUntil(() => state.waveEnemyTarget > 0 && driver.enemyCount() >= MIN_PAUSE_ENEMIES, () => driver.hold(NO_KEYS));
    const normalCount = waveCurveValueAt(waves.enemyCount, rampStepsAt(waves, state.wave));
    const speedCurve = waveCurveValueAt(waves.enemySpeedMultiplier, rampStepsAt(waves, state.wave));
    const kinds = waves.enemies.map(kind => kind.prefab === undefined ? undefined : spawner.templateOf(kind.prefab).rootComponentDefaults(Enemy)).filter(kind => kind !== undefined);
    let scaled = 0, unmatched = 0;
    const enemies = new EntityQuery(world, [Enemy]);
    enemies.stream({read: {enemy: Enemy}}).forEach(({enemy}) => {
        const kind = kinds.find(candidate => enemy.hitPoints === scaledHitPoints(candidate.hitPoints, hard.enemyHitPointsMultiplier)
            && closeTo(enemy.speedUnitsPerSecond, candidate.speedUnitsPerSecond * speedCurve * hard.enemySpeedMultiplier));
        if (kind === undefined) unmatched++;
        else if (enemy.hitPoints > kind.hitPoints) scaled++;
    });
    enemies.dispose();
    const countScale = world.resources.get(SwarmArena).enemyCountScale;
    const normalTarget = scaledEnemyCount(normalCount, countScale), hardTarget = scaledEnemyCount(normalCount * hard.enemyCountMultiplier, countScale);
    expect(state.waveEnemyTarget === hardTarget && hardTarget > normalTarget,
        `wave ${state.wave} on ${hard.name} sends ${state.waveEnemyTarget} enemies instead of ${normalTarget} (x${countScale.toFixed(UNIT_DECIMALS)} for the arena)`);
    expect(unmatched === 0 && scaled > 0, `every ${hard.name} enemy has x${hard.enemyHitPointsMultiplier} hit points and x${hard.enemySpeedMultiplier} speed (${scaled} tougher, ${unmatched} off)`);
    const bosses = config.bosses, stats = bosses.hiveQueen.stats;
    destroyEnemies(world, INCLUDING_BOSSES);
    state.wave = bosses.everyWaves;
    state.intermissionRemainingMs = FRAME_MS;
    const queen = awaitBossWave(world, driver, bosses.everyWaves, ONE_BOSS)[0];
    const hitPoints = scaledHitPoints(bossHitPointsAt(stats, FIRST_CYCLE), hard.bossHitPointsMultiplier);
    expect(queen !== undefined && queen.enemy.hitPoints === hitPoints && hitPoints > stats.hitPoints,
        `the ${stats.name} has ${queen?.enemy.hitPoints} hit points on ${hard.name} (${stats.hitPoints} on normal)`);
    waves.enemySpeedJitterFraction = jitter;
}
