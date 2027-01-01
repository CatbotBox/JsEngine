import type {DebugWorld} from "../../../src/engine/core";
import {Key} from "../../../src/engine/input";
import {augmentCardTexts} from "./hudNodes";
import {particleSpots} from "../particleSpots";
import {expect} from "./report";
import {SwarmConfig, SwarmPhase} from "../../../demo/swarm/generated/resources";
import type {AugmentConfig} from "../../../demo/swarm/generated/resources";
import {isBossWave} from "../../../demo/swarm/scripts/bosses/bossWaves";
import {picksOf} from "../../../demo/swarm/scripts/augments/augmentPicks";
import {ShipLoadout} from "../../../demo/swarm/scripts/augments/shipLoadout";
import {shipLoadoutOf} from "../../../demo/swarm/scripts/augments/shipLoadouts";
import {scheduledPickAfter} from "../../../demo/swarm/scripts/augments/augmentSchedule";
import {shockwaveFor} from "../../../demo/swarm/scripts/fx/effects";
import {BULLET_CLEAR_FRAMES, CHOICE_KEYS, FIRST_CHOICE, FIRST_CHOICE_NUMBER, HELD_INTERMISSION_MS, LAST_LIFE, MS_DECIMALS, NO_KEYS, OCTANTS, ONE_BOMB, ONE_PICK, ONE_SHOCKWAVE, POSITION_TOLERANCE_UNITS, SAFE_LIVES, SETTLE_FRAMES, UNSCALED} from "./testConstants";
import {SwarmDriver} from "./driver";

const FOLLOW_FRAMES = 5;
const RELATIVE_TOLERANCE = 1e-9;
const MAGAZINE_FIRE_FRAMES = 20;
const PICK_SEARCH_WAVES = 100;

export function closeTo(actual: number, expected: number): boolean {
    return Math.abs(actual - expected) <= RELATIVE_TOLERANCE * Math.max(UNSCALED, Math.abs(expected));
}

export function loadoutSnapshot(loadout: ShipLoadout): ShipLoadout {
    return Object.assign(new ShipLoadout(), loadout);
}

function appliesAugment(before: ShipLoadout, after: ShipLoadout, augment: AugmentConfig, minBulletDamage: number): boolean {
    return closeTo(after.fireRateShotsPerSecond, before.fireRateShotsPerSecond * augment.fireRateMultiplier)
        && after.bulletsPerShot === before.bulletsPerShot + augment.bulletsPerShotAdded
        && after.bulletDamage === Math.max(minBulletDamage, before.bulletDamage + augment.bulletDamageAdded)
        && closeTo(after.bulletSpeedUnitsPerSecond, before.bulletSpeedUnitsPerSecond * augment.bulletSpeedMultiplier)
        && closeTo(after.bulletLifetimeMs, before.bulletLifetimeMs * augment.bulletLifetimeMultiplier)
        && after.rearShots === before.rearShots + augment.rearShotsAdded
        && after.magazineCapacity === before.magazineCapacity + augment.magazineCapacityAdded
        && closeTo(after.moveSpeedUnitsPerSecond, before.moveSpeedUnitsPerSecond * augment.moveSpeedMultiplier)
        && closeTo(after.enemySpeedMultiplier, before.enemySpeedMultiplier * augment.enemySpeedMultiplier)
        && closeTo(after.bombRadiusUnits, before.bombRadiusUnits * augment.bombRadiusMultiplier)
        && after.bombEarnedEveryWaves === before.bombEarnedEveryWaves + augment.bombEarnedEveryWavesAdded
        && after.maxLives === Math.max(LAST_LIFE, before.maxLives + augment.maxLivesAdded);
}

function firstRegularPickWave(config: SwarmConfig): number {
    for (let wave = config.waves.firstWave; wave < config.waves.firstWave + PICK_SEARCH_WAVES; wave++) {
        if (scheduledPickAfter(config.augments, wave) && !isBossWave(config.bosses, wave)) return wave;
    }
    throw new Error(`SwarmConfig.augments schedules no pick off a boss wave within ${PICK_SEARCH_WAVES} waves`);
}

export function checkAugments(world: DebugWorld, driver: SwarmDriver, config: SwarmConfig, screenText: () => string): void {
    const state = driver.state;
    const augments = config.augments;
    driver.runUntil(() => state.waveEnemyTarget > 0, () => driver.hold(NO_KEYS));
    const pickWave = firstRegularPickWave(config);
    state.wave = pickWave;
    state.lives = SAFE_LIVES;
    const offered = driver.runUntil(() => state.phase === SwarmPhase.Choosing, () => driver.aimAtNearest());
    driver.hold(NO_KEYS);
    driver.step();
    const choices = [...state.augmentChoices];
    expect(offered && choices.length === augments.choices && new Set(choices).size === choices.length,
        `clearing wave ${pickWave} offers ${augments.choices} distinct augments (${choices.map(index => augments.list[index].name).join(", ")})`);
    const cards = augmentCardTexts(world);
    expect(choices.every((index, choice) => {
        const {name, upside, downside} = augments.list[index];
        return screenText().includes(name) && [name, upside, downside].every(text => cards[choice]?.includes(text) === true);
    }),
        "the banner lists each offered augment with its upside and downside");
    const heldIntermissionMs = state.intermissionRemainingMs;
    driver.step(SETTLE_FRAMES);
    expect(state.phase === SwarmPhase.Choosing && state.intermissionRemainingMs === heldIntermissionMs && driver.enemyCount() === 0,
        "choosing an augment holds the intermission and spawns no enemies");

    const pickedChoice = Math.max(FIRST_CHOICE, choices.findIndex(index => augments.list[index].fireRateMultiplier !== UNSCALED));
    const picked = augments.list[choices[pickedChoice]];
    const before = loadoutSnapshot(shipLoadoutOf(world, driver.ship().model));
    driver.tap(CHOICE_KEYS[pickedChoice]);
    driver.step();
    const after = shipLoadoutOf(world, driver.ship().model);
    expect(state.phase === SwarmPhase.Playing && picksOf(state.augmentPicks, choices[pickedChoice]) === ONE_PICK,
        `pressing ${pickedChoice + FIRST_CHOICE_NUMBER} picks ${picked.name} and resumes the intermission`);
    expect(appliesAugment(before, loadoutSnapshot(after), picked, config.weapon.minBulletDamage),
        `${picked.name} changes the loadout (fire rate ${before.fireRateShotsPerSecond} -> ${after.fireRateShotsPerSecond})`);
    expect(particleSpots(world, config.effects.augmentPicked).length > 0, "picking an augment plays the pick burst on the ship");
    driver.step();
    expect(screenText().includes(`${picked.tag} x${ONE_PICK}`), `the HUD lists the owned augment (${picked.tag} x${ONE_PICK})`);
    const shipXBeforeMoving = driver.shipPosition().x;
    driver.hold([Key.D]);
    driver.step(FOLLOW_FRAMES);
    driver.hold(NO_KEYS);
    const burst = particleSpots(world, config.effects.augmentPicked)[FIRST_CHOICE];
    const ship = driver.shipPosition();
    expect(burst !== undefined && ship.x !== shipXBeforeMoving && Math.abs(burst.x - ship.x) < POSITION_TOLERANCE_UNITS && Math.abs(burst.y - ship.y) < POSITION_TOLERANCE_UNITS,
        `the pick burst follows the moving ship (burst x ${burst?.x.toFixed(MS_DECIMALS)}, ship x ${ship.x.toFixed(MS_DECIMALS)})`);

    const bigBangIndex = augments.list.findIndex(augment => augment.bombRadiusMultiplier !== UNSCALED);
    const baseShockwave = shockwaveFor(config.bomb.shockwaves, config.bomb.radiusUnits);
    state.phase = SwarmPhase.Choosing;
    state.augmentChoices = [bigBangIndex];
    driver.tap(CHOICE_KEYS[FIRST_CHOICE]);
    driver.step();
    const radiusUnits = shipLoadoutOf(world, driver.ship().model).bombRadiusUnits;
    const bigShockwave = shockwaveFor(config.bomb.shockwaves, radiusUnits);
    state.bombs = ONE_BOMB;
    driver.tap(Key.Space);
    driver.step();
    expect(bigBangIndex >= FIRST_CHOICE && bigShockwave !== baseShockwave && particleSpots(world, bigShockwave.effect).length === ONE_SHOCKWAVE
        && particleSpots(world, baseShockwave.effect).length === 0,
        `after ${augments.list[bigBangIndex]?.name} the bomb plays the ${bigShockwave.radiusUnits}-unit shockwave instead of the ${baseShockwave.radiusUnits}-unit one (radius ${radiusUnits.toFixed(MS_DECIMALS)})`);
    driver.step(SETTLE_FRAMES);
}

export function pickAugment(driver: SwarmDriver, augment: number): void {
    driver.state.phase = SwarmPhase.Choosing;
    driver.state.augmentChoices = [augment];
    driver.tap(CHOICE_KEYS[FIRST_CHOICE]);
    driver.step();
}

export function checkWeaponAugments(world: DebugWorld, driver: SwarmDriver, config: SwarmConfig, screenText: () => string): void {
    const state = driver.state, list = config.augments.list;
    state.intermissionRemainingMs = HELD_INTERMISSION_MS;
    driver.hold(NO_KEYS);
    driver.step(BULLET_CLEAR_FRAMES);
    const scattershot = list.findIndex(augment => augment.bulletsPerShotAdded > 0);
    const rearGun = list.findIndex(augment => augment.rearShotsAdded > 0);
    pickAugment(driver, scattershot);
    pickAugment(driver, rearGun);
    const loadout = shipLoadoutOf(world, driver.ship().model);
    driver.hold([Key.Right]);
    driver.step();
    driver.hold(NO_KEYS);
    const headings = driver.bulletHeadings();
    const forward = headings.filter(heading => Math.abs(heading) < Math.PI / OCTANTS).length;
    const backward = headings.filter(heading => Math.abs(heading) > Math.PI - Math.PI / OCTANTS).length;
    expect(forward === loadout.bulletsPerShot && backward === loadout.rearShots && new Set(headings.map(heading => heading.toFixed(MS_DECIMALS))).size === headings.length,
        `${list[scattershot].name} and ${list[rearGun].name} fire a ${loadout.bulletsPerShot}-bullet fan forward and ${loadout.rearShots} back (${forward} forward, ${backward} back)`);
    expect(particleSpots(world, config.effects.rearMuzzle).length > 0, "the rear gun shows its muzzle flash");

    const magazine = list.findIndex(augment => augment.magazineCapacityAdded > 0);
    pickAugment(driver, magazine);
    const capacity = shipLoadoutOf(world, driver.ship().model).magazineCapacity;
    expect(capacity > 0 && driver.ship().magazineShots === capacity && screenText().includes(`MAG ${capacity}/${capacity}`),
        `${list[magazine].name} loads a ${capacity}-shot magazine shown on the HUD`);
    driver.hold([Key.Right]);
    driver.step(MAGAZINE_FIRE_FRAMES);
    driver.hold(NO_KEYS);
    const spent = driver.ship().magazineShots;
    const refilled = driver.runUntil(() => driver.ship().magazineShots === capacity, () => driver.hold(NO_KEYS));
    expect(spent < capacity && refilled && particleSpots(world, config.effects.magazineFull).length > 0,
        `firing spends the magazine (${spent.toFixed(MS_DECIMALS)} left) and a full refill pings on the ship`);
    driver.step(BULLET_CLEAR_FRAMES);
    state.intermissionRemainingMs = config.waves.intermissionMs;
}
