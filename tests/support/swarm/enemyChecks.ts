import {commandBufferOf, EntityQuery} from "../../../src/engine/core";
import type {DebugWorld} from "../../../src/engine/core";
import {Key} from "../../../src/engine/input";
import {Velocity} from "../../../src/engine/motion";
import {particleSpots} from "../particleSpots";
import {expect} from "./report";
import {LocalPosition} from "../../../src/engine/translation";
import {Bullet, Explosive, Homing, Needle, Ricochet} from "../../../demo/swarm/scripts/combat/combatComponents";
import {Dasher, DasherPhase, Spitter, Splitter} from "../../../demo/swarm/scripts/enemies/enemyKindComponents";
import {Enemy, EnemyShot} from "../../../demo/swarm/scripts/enemies/enemyComponents";
import {SwarmConfig} from "../../../demo/swarm/generated/resources";
import {PrefabSpawner} from "../../../src/engine/scene";
import {Sprite} from "../../../src/engine/rendering/2d";
import {SwarmArena} from "../../../demo/swarm/scripts/arena/arena";
import {SwarmDriver} from "./driver";
import {ENEMY_SOUND_FILES, SwarmHostCommandLog, UNMATCHED_CLIP} from "./hostCommandLog";
import {bombAndStep, clearField, enemyMatching, enemyPrefabEndingWith, liveHitPoints, spawnAt} from "./entities";
import {BEHAVIOUR_OFFSET_UNITS, BRUTE_PREFAB_SUFFIX, BULLET_CLEAR_FRAMES, FIRE_FRAMES, FIRST_CHOICE, FRAME_MS, HELD_INTERMISSION_MS, MIN_HIT_DAMAGE, MS_DECIMALS, NEEDLE_LINGER_FRAMES, NEEDLE_TEST_DAMAGE, NEEDLE_TEST_LOSS_PER_HIT, NO_HIT_POINTS, NO_KEYS, ONE_DAMAGE_THROUGH_ARMOUR, ONE_LIFE, SAFE_LIVES, SPAWN_AND_ACT_FRAMES, SPITTER_PREFAB_SUFFIX, SWARMER_KILL_DAMAGE, SWARMER_PREFAB_SUFFIX, TEST_LIVES} from "./testConstants";
import {pickAugment} from "./augmentChecks";
import {checkDasherHitTints, DASHER_PREFAB_SUFFIX} from "./dasherChecks";

const ONE_ENEMY = 1;
const ONE_ENEMY_SHOT = 1;
const ONE_BULLET = 1;
const NO_SPLIT = 0;
const NO_BOUNCES_LEFT = 0;
const ONE_BOUNCE = 1;
const EDGE_INSET_UNITS = 0.5;
const TEST_BULLET_SPEED_UNITS_PER_SECOND = 90;
const HOMING_TEST_TURN_RAD_PER_SECOND = Math.PI;
const HOMING_TEST_SEARCH_UNITS = 30;
const HOMING_TARGET_OFFSET_UNITS = 12;
const HOMING_FRAMES = 4;
const EXPLOSIVE_TEST_RADIUS_UNITS = 4;
const EXPLOSIVE_TEST_DAMAGE = 2;
const EXPLOSIVE_NEIGHBOUR_OFFSET_UNITS = 2;
const TWO_KILLS = 2;
const SPLITTER_PREFAB_SUFFIX = "splitter.prefab.json";
const ARMOURED_PREFAB_SUFFIX = "armoured.prefab.json";

function checkSplitterAndSpitter(world: DebugWorld, driver: SwarmDriver, config: SwarmConfig, audio: SwarmHostCommandLog, sideX: number, shipY: number): void {
    const state = driver.state;
    const spawner = world.resources.get(PrefabSpawner);
    const enemyShots = new EntityQuery(world, [EnemyShot]);
    const splitterPrefab = enemyPrefabEndingWith(config, SPLITTER_PREFAB_SUFFIX);
    const splitCount = spawner.templateOf(splitterPrefab).rootComponentDefaults(Splitter)?.spawnCount ?? NO_SPLIT;
    spawnAt(world, splitterPrefab, sideX, shipY);
    driver.step();
    const splitterAlone = driver.enemyCount() === ONE_ENEMY;
    bombAndStep(driver);
    driver.step();
    expect(splitterAlone && splitCount > 0 && driver.enemyCount() === splitCount, `a splitter death spawns ${splitCount} swarmers (${driver.enemyCount()} enemies after the bomb)`);
    clearField(driver);

    const spitterPrefab = enemyPrefabEndingWith(config, SPITTER_PREFAB_SUFFIX);
    const shotPrefab = spawner.templateOf(spitterPrefab).rootComponentDefaults(Spitter)?.projectile;
    const livesBeforeShot = state.lives;
    const ship = driver.shipPosition();
    spawnAt(world, shotPrefab, ship.x, ship.y);
    driver.step(SPAWN_AND_ACT_FRAMES);
    expect(state.lives === livesBeforeShot - ONE_LIFE && driver.ship().invulnerableRemainingMs > 0 && enemyShots.enabledEntityCount() === 0,
        `a spitter projectile costs a life and is spent (${livesBeforeShot} -> ${state.lives})`);
    spawnAt(world, shotPrefab, ship.x, ship.y);
    driver.step(SPAWN_AND_ACT_FRAMES);
    expect(state.lives === livesBeforeShot - ONE_LIFE && enemyShots.enabledEntityCount() === ONE_ENEMY_SHOT, "an invulnerable ship ignores spitter projectiles");
    bombAndStep(driver);
    driver.step();
    expect(enemyShots.enabledEntityCount() === 0, "a bomb clears spitter projectiles");

    const shotSoundsBefore = audio.playsOf("enemyShot.wav").length;
    spawnAt(world, spitterPrefab, sideX, shipY);
    const fired = driver.runUntil(() => enemyShots.enabledEntityCount() > 0, () => driver.hold(NO_KEYS));
    expect(fired && audio.playsOf("enemyShot.wav").length > shotSoundsBefore, `a spitter fires at the ship with its shot sound (${audio.playsOf("enemyShot.wav").length - shotSoundsBefore} plays)`);
    clearField(driver);
    enemyShots.dispose();
}

function checkArmourAndNeedles(world: DebugWorld, driver: SwarmDriver, config: SwarmConfig, sideX: number, shipY: number): void {
    spawnAt(world, enemyPrefabEndingWith(config, ARMOURED_PREFAB_SUFFIX), sideX, shipY);
    driver.step();
    const target = enemyMatching(world, enemy => enemy.armour > 0);
    if (target === undefined) {
        expect(false, "an armoured enemy spawned for the armour check");
    } else {
        const armour = target.enemy.armour, hitPointsBefore = target.enemy.hitPoints;
        spawnAt(world, config.weapon.bullet, target.x, target.y).rootComponent(Bullet).remainingDamage = armour + ONE_DAMAGE_THROUGH_ARMOUR;
        driver.step(SPAWN_AND_ACT_FRAMES);
        const hitPointsAfterHit = target.enemy.hitPoints;
        const moved = enemyMatching(world, enemy => enemy === target.enemy) ?? target;
        spawnAt(world, config.weapon.bullet, moved.x, moved.y).rootComponent(Bullet).remainingDamage = armour;
        driver.step(SPAWN_AND_ACT_FRAMES);
        expect(hitPointsAfterHit === hitPointsBefore - ONE_DAMAGE_THROUGH_ARMOUR,
            `armour ${armour} turns a ${armour + ONE_DAMAGE_THROUGH_ARMOUR}-damage bullet into ${hitPointsBefore - hitPointsAfterHit} damage`);
        expect(target.enemy.hitPoints === hitPointsAfterHit - MIN_HIT_DAMAGE,
            `a ${armour}-damage bullet still deals ${hitPointsAfterHit - target.enemy.hitPoints} damage to armour ${armour}`);
    }
    clearField(driver);

    const brutePrefab = enemyPrefabEndingWith(config, BRUTE_PREFAB_SUFFIX);
    const bruteHitPoints = world.resources.get(PrefabSpawner).templateOf(brutePrefab).rootComponentDefaults(Enemy)?.hitPoints ?? NO_HIT_POINTS;
    spawnAt(world, brutePrefab, sideX, shipY);
    spawnAt(world, brutePrefab, sideX, shipY);
    const needleBullet = spawnAt(world, config.weapon.needleBullet, sideX, shipY);
    needleBullet.rootComponent(Bullet).remainingDamage = NEEDLE_TEST_DAMAGE;
    const needle = new Needle();
    needle.damageLossPerHit = NEEDLE_TEST_LOSS_PER_HIT;
    commandBufferOf(world).addComponent(needleBullet.root, needle);
    driver.step(SPAWN_AND_ACT_FRAMES + NEEDLE_LINGER_FRAMES);
    const remainingHitPoints = liveHitPoints(world);
    const expectedHitPoints = [bruteHitPoints - NEEDLE_TEST_DAMAGE, bruteHitPoints - NEEDLE_TEST_DAMAGE + NEEDLE_TEST_LOSS_PER_HIT];
    expect(JSON.stringify(remainingHitPoints) === JSON.stringify(expectedHitPoints),
        `a lingering needle hits each of two overlapping enemies exactly once (hit points ${remainingHitPoints.join(", ")}, expected ${expectedHitPoints.join(", ")})`);
    clearField(driver);
}

function checkBulletAugments(world: DebugWorld, driver: SwarmDriver, config: SwarmConfig, audio: SwarmHostCommandLog, sideX: number, shipY: number): void {
    const state = driver.state, list = config.augments.list;
    const ricochetIndex = list.findIndex(augment => augment.ricochetBouncesAdded > 0);
    pickAugment(driver, ricochetIndex);
    const bouncing = new EntityQuery(world, [Ricochet, Velocity, LocalPosition]);
    driver.hold([Key.Right]);
    driver.step(FIRE_FRAMES);
    driver.hold(NO_KEYS);
    expect(ricochetIndex >= FIRST_CHOICE && bouncing.enabledEntityCount() > 0, `after ${list[ricochetIndex]?.name} fired bullets carry a ricochet`);
    driver.step(BULLET_CLEAR_FRAMES);
    const arena = world.resources.get(SwarmArena);
    const edgeBullet = spawnAt(world, config.weapon.bullet, arena.halfWidthUnits - EDGE_INSET_UNITS, shipY);
    edgeBullet.rootComponent(Velocity).xUnitsPerSecond = TEST_BULLET_SPEED_UNITS_PER_SECOND;
    const ricochet = new Ricochet();
    ricochet.remainingBounces = ONE_BOUNCE;
    commandBufferOf(world).addComponent(edgeBullet.root, ricochet);
    driver.step(SPAWN_AND_ACT_FRAMES);
    let bounced = false;
    bouncing.stream({read: {ricochet: Ricochet, velocity: Velocity, position: LocalPosition}}).forEach(({ricochet: candidate, velocity, position}) => {
        if (candidate.remainingBounces === NO_BOUNCES_LEFT && velocity.xUnitsPerSecond < 0 && position.x <= arena.halfWidthUnits) bounced = true;
    });
    expect(bounced, "a ricochet bullet bounces off the arena edge and spends its bounce");
    bouncing.dispose();
    driver.step(BULLET_CLEAR_FRAMES);

    const ship = driver.shipPosition();
    spawnAt(world, enemyPrefabEndingWith(config, BRUTE_PREFAB_SUFFIX), ship.x + HOMING_TARGET_OFFSET_UNITS, ship.y + HOMING_TARGET_OFFSET_UNITS);
    const homingBullet = spawnAt(world, config.weapon.bullet, ship.x, ship.y);
    homingBullet.rootComponent(Velocity).xUnitsPerSecond = TEST_BULLET_SPEED_UNITS_PER_SECOND;
    const homing = new Homing();
    homing.turnRadPerSecond = HOMING_TEST_TURN_RAD_PER_SECOND;
    homing.searchRadiusUnits = HOMING_TEST_SEARCH_UNITS;
    commandBufferOf(world).addComponent(homingBullet.root, homing);
    driver.step(HOMING_FRAMES);
    const turned = driver.bulletHeadings();
    expect(turned.length === ONE_BULLET && turned[FIRST_CHOICE] > 0, `a homing bullet turns toward the nearest enemy (heading ${turned.map(heading => heading.toFixed(MS_DECIMALS)).join(", ")} rad)`);
    clearField(driver);

    const swarmerPrefab = enemyPrefabEndingWith(config, SWARMER_PREFAB_SUFFIX);
    spawnAt(world, swarmerPrefab, sideX, shipY);
    spawnAt(world, swarmerPrefab, sideX + EXPLOSIVE_NEIGHBOUR_OFFSET_UNITS, shipY);
    driver.step();
    const first = enemyMatching(world, () => true);
    const killsBefore = state.kills, burstsBefore = audio.playsOf("burst.wav").length;
    if (first !== undefined) {
        const explosiveBullet = spawnAt(world, config.weapon.bullet, first.x, first.y);
        explosiveBullet.rootComponent(Bullet).remainingDamage = SWARMER_KILL_DAMAGE;
        const explosive = new Explosive();
        explosive.radiusUnits = EXPLOSIVE_TEST_RADIUS_UNITS;
        explosive.damage = EXPLOSIVE_TEST_DAMAGE;
        commandBufferOf(world).addComponent(explosiveBullet.root, explosive);
        driver.step(SPAWN_AND_ACT_FRAMES);
    }
    expect(first !== undefined && state.kills - killsBefore === TWO_KILLS && driver.enemyCount() === 0 && audio.playsOf("burst.wav").length > burstsBefore
        && particleSpots(world, config.effects.enemyExplosion).length > 0,
        `an explosive bullet's last hit bursts, killing its neighbour too, with the burst sound and explosion (${state.kills - killsBefore} kills)`);
    clearField(driver);
}

function checkDasher(world: DebugWorld, driver: SwarmDriver, config: SwarmConfig, sideX: number, shipY: number): void {
    const dasherPrefab = enemyPrefabEndingWith(config, DASHER_PREFAB_SUFFIX);
    const windUpTint = world.resources.get(PrefabSpawner).templateOf(dasherPrefab).rootComponentDefaults(Dasher)?.windUpTint;
    spawnAt(world, dasherPrefab, sideX, shipY);
    const dashers = new EntityQuery(world, [Dasher, Sprite]);
    let flashed = false, phase: DasherPhase | undefined;
    const lunged = driver.runUntil(() => phase === DasherPhase.Lunging, () => driver.hold(NO_KEYS), () => {
        dashers.stream({read: {dasher: Dasher, sprite: Sprite}}).forEach(({dasher, sprite}) => {
            phase = dasher.phase;
            if (dasher.phase === DasherPhase.WindingUp && sprite.tint === windUpTint) flashed = true;
        });
    });
    expect(lunged && flashed, "a dasher drifts in, flashes while winding up, then lunges");
    dashers.dispose();
    clearField(driver);
}

export async function checkEnemyBehaviours(world: DebugWorld, driver: SwarmDriver, config: SwarmConfig, audio: SwarmHostCommandLog): Promise<void> {
    const state = driver.state;
    state.intermissionRemainingMs = HELD_INTERMISSION_MS;
    state.lives = TEST_LIVES;
    driver.ship().invulnerableRemainingMs = 0;
    driver.hold(NO_KEYS);
    driver.step(BULLET_CLEAR_FRAMES);
    const ship = driver.shipPosition();
    const sideX = ship.x + BEHAVIOUR_OFFSET_UNITS, shipY = ship.y;
    checkSplitterAndSpitter(world, driver, config, audio, sideX, shipY);
    checkArmourAndNeedles(world, driver, config, sideX, shipY);
    checkDasher(world, driver, config, sideX, shipY);
    await checkDasherHitTints({player: "a single player", simulated: world, shown: world, tickMs: FRAME_MS, x: sideX, y: shipY, tick: () => driver.step()});
    checkBulletAugments(world, driver, config, audio, sideX, shipY);
    expect(audio.loadedFiles().every(file => file !== UNMATCHED_CLIP) && ENEMY_SOUND_FILES.every(file => audio.loadedFiles().includes(file)),
        `the enemy shot and burst sounds load from their swarm sound files (${ENEMY_SOUND_FILES.join(", ")})`);
    state.lives = SAFE_LIVES;
    state.intermissionRemainingMs = config.waves.intermissionMs;
}
