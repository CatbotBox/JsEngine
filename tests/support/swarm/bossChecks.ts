import {CameraShake} from "../../../src/engine/cameraControllers/2d";
import {commandBufferOf, EntityQuery} from "../../../src/engine/core";
import type {DebugWorld, Entity} from "../../../src/engine/core";
import {Velocity} from "../../../src/engine/motion";
import {particleSpots} from "../particleSpots";
import {expect} from "./report";
import {LocalPosition} from "../../../src/engine/translation";
import {SphereCollider} from "../../../src/engine/physics";
import {Bullet, Needle} from "../../../demo/swarm/scripts/combat/combatComponents";
import {Boss, BossPhase, ExplosionChain, Juggernaut, JuggernautAction} from "../../../demo/swarm/scripts/bosses/bossComponents";
import {EnemyShot, Scatter} from "../../../demo/swarm/scripts/enemies/enemyComponents";
import {SwarmArenaFrame} from "../../../demo/swarm/scripts/arena/arenaComponents";
import {SwarmHud} from "../../../demo/swarm/scripts/ui/hud/hudComponents";
import {BossKind, SwarmConfig, SwarmPhase} from "../../../demo/swarm/generated/resources";
import type {BossStats} from "../../../demo/swarm/generated/resources";
import {arenaLimitOf} from "../../../demo/swarm/scripts/bosses/bossActions";
import {bossHitPointsAt, bossKindAt, TWIN_LANCER_BODIES} from "../../../demo/swarm/scripts/bosses/bossWaves";
import {showsBossBar} from "./hudNodes";
import {scheduledPickAfter} from "../../../demo/swarm/scripts/augments/augmentSchedule";
import {PrefabSpawner} from "../../../src/engine/scene";
import {UiBox, UiText} from "../../../src/engine/ui";
import {FULL_TURN_RAD} from "../../../src/engine/math/units";
import {bossHitPointsScaleOf, SwarmArena} from "../../../demo/swarm/scripts/arena/arena";
import {SwarmDriver} from "./driver";
import {bombAndStep, countOf, destroyEnemies, liveBosses, phaseOf, spawnAt} from "./entities";
import {CHOICE_KEYS, EXTRA_FRAME, FIRST_CHOICE, FIRST_CHOICE_NUMBER, FIRST_CYCLE, FRAME_MS, INCLUDING_BOSSES, MS_DECIMALS, NEEDLE_LINGER_FRAMES, NEEDLE_TEST_DAMAGE, NEEDLE_TEST_LOSS_PER_HIT, NO_ENEMIES, NO_KEYS, NO_OFFSET, NOT_PICKED, ONE_BOSS, ONE_DAMAGE_THROUGH_ARMOUR, ONE_LIFE, ONE_PICK, ONE_PLAY, POSITION_TOLERANCE_UNITS, SAFE_LIVES, SPAWN_AND_ACT_FRAMES, UNIT_DECIMALS, UNSCALED} from "./testConstants";
import {BOSS_SOUND_FILES, SwarmHostCommandLog, UNMATCHED_CLIP} from "./hostCommandLog";
import type {ShownBoss} from "./entities";

const ONE_HIT_POINT = 1;
const BOMB_TEST_OFFSET_UNITS = 8;
const WALL_INSET_UNITS = 1;
const NO_BOSSES = 0;
const ONE_KILL_REWARD = 1;
const MIN_CHAINED_EXPLOSIONS = 3;
const ORBIT_FRAMES = 30;
const ANGLE_TOLERANCE_RAD = 0.01;
const RIGHTWARD_X = 1;
const LEVEL_Y = 0;
const SPARE_BOSSES = true;
const PERCENT = 100;

function juggernautOf(world: DebugWorld): Juggernaut | undefined {
    let found: Juggernaut | undefined;
    const query = new EntityQuery(world, [Juggernaut]);
    query.stream({write: {juggernaut: Juggernaut}}).forEach(({juggernaut}) => {
        found = juggernaut;
    });
    query.dispose();
    return found;
}

function moveBossTo(world: DebugWorld, entity: Entity, x: number, y: number): void {
    const query = new EntityQuery(world, [Boss, LocalPosition]);
    query.stream({write: {position: LocalPosition}}, {includeEntity: true}).forEach(({entity: candidate, position}) => {
        if (candidate !== entity) return;
        position.x = x;
        position.y = y;
    });
    query.dispose();
}

function clearAroundBoss(world: DebugWorld, driver: SwarmDriver): void {
    destroyEnemies(world, SPARE_BOSSES);
    driver.step();
}

function enemyShotHeadings(world: DebugWorld): number[] {
    const headings: number[] = [];
    const query = new EntityQuery(world, [EnemyShot, Velocity]);
    query.stream({read: {velocity: Velocity}}).forEach(({velocity}) => headings.push(Math.atan2(velocity.yUnitsPerSecond, velocity.xUnitsPerSecond)));
    query.dispose();
    return headings;
}

function largestGapRad(headings: readonly number[]): number {
    const sorted = [...headings].sort((a, b) => a - b);
    let largest = sorted.length > 0 ? sorted[0] + FULL_TURN_RAD - sorted[sorted.length - 1] : FULL_TURN_RAD;
    for (let i = 1; i < sorted.length; i++) largest = Math.max(largest, sorted[i] - sorted[i - 1]);
    return largest;
}

export function firstWaveOf(config: SwarmConfig, kind: BossKind): number {
    return (config.bosses.order.indexOf(kind) + FIRST_CHOICE_NUMBER) * config.bosses.everyWaves;
}

function bossRadiusOf(world: DebugWorld, stats: BossStats): number {
    if (stats.prefab === undefined) throw new Error(`${stats.name} has no prefab`);
    return world.resources.get(PrefabSpawner).templateOf(stats.prefab).rootComponentDefaults(SphereCollider)?.radiusUnits ?? NO_OFFSET;
}

function killBoss(world: DebugWorld, driver: SwarmDriver, config: SwarmConfig, entity: Entity): void {
    clearAroundBoss(world, driver);
    const target = liveBosses(world).find(shown => shown.entity === entity);
    if (target === undefined) return;
    target.enemy.hitPoints = ONE_HIT_POINT;
    spawnAt(world, config.weapon.bullet, target.x, target.y).rootComponent(Bullet).remainingDamage = target.enemy.armour + ONE_HIT_POINT;
    driver.step(SPAWN_AND_ACT_FRAMES);
}

export function awaitBossWave(world: DebugWorld, driver: SwarmDriver, wave: number, bodies: number): ShownBoss[] {
    driver.state.wave = wave;
    driver.state.lives = SAFE_LIVES;
    driver.runUntil(() => liveBosses(world).length >= bodies, () => driver.hold(NO_KEYS));
    driver.step(SPAWN_AND_ACT_FRAMES);
    return liveBosses(world);
}

function pickBonusAugment(world: DebugWorld, driver: SwarmDriver, config: SwarmConfig, bossName: string, wave: number, rerollsBefore: number): void {
    const state = driver.state;
    destroyEnemies(world, INCLUDING_BOSSES);
    const offered = driver.runUntil(() => state.phase === SwarmPhase.Choosing, () => driver.hold(NO_KEYS));
    const onCadence = scheduledPickAfter(config.augments, wave);
    const expectedQueued = config.bosses.bonusAugmentPicks + (onCadence ? ONE_PICK : NOT_PICKED) - ONE_PICK;
    expect(offered && state.augmentChoices.length === config.augments.choices && state.augmentOffersQueued === expectedQueued,
        `clearing boss wave ${wave} offers ${expectedQueued + ONE_PICK} augment pick(s): the ${bossName} bonus${onCadence ? " plus the regular pick" : ", off the regular cadence"}`);
    expect(state.rerolls === rerollsBefore + config.augments.rerollsPerBossKill,
        `killing the ${bossName} earns ${config.augments.rerollsPerBossKill} reroll (${rerollsBefore} -> ${state.rerolls})`);
    for (let pick = 0; pick < expectedQueued; pick++) {
        driver.tap(CHOICE_KEYS[FIRST_CHOICE]);
        driver.step();
        expect(phaseOf(state) === SwarmPhase.Choosing && state.augmentChoices.length > 0, `pick ${pick + FIRST_CHOICE_NUMBER} of wave ${wave} moves on to the next queued offer`);
    }
    driver.tap(CHOICE_KEYS[FIRST_CHOICE]);
    driver.step();
    expect(phaseOf(state) === SwarmPhase.Playing && state.augmentOffersQueued === NOT_PICKED, `the last pick of wave ${wave} resumes play (${state.phase})`);
}

function checkHiveQueen(world: DebugWorld, driver: SwarmDriver, config: SwarmConfig, audio: SwarmHostCommandLog, screenText: () => string): void {
    const state = driver.state, bosses = config.bosses, queenConfig = bosses.hiveQueen, stats = queenConfig.stats;
    const wave = firstWaveOf(config, BossKind.HiveQueen);
    const warningsBefore = audio.playsOf("bossWarning.wav").length;
    state.wave = wave;
    driver.step();
    expect(wave === bosses.everyWaves && bossKindAt(bosses, wave) === BossKind.HiveQueen && screenText().includes(stats.name) && screenText().includes(stats.warning),
        `the wave ${wave} banner names the ${stats.name} and warns "${stats.warning}"`);
    const shown = awaitBossWave(world, driver, wave, ONE_BOSS);
    const queen = shown[0];
    if (queen === undefined) {
        expect(false, `wave ${wave} spawns the ${stats.name}`);
        return;
    }
    expect(shown.length === ONE_BOSS && queen.boss.kind === BossKind.HiveQueen && queen.enemy.hitPoints === bossHitPointsAt(stats, FIRST_CYCLE) && state.waveEnemyTarget === NO_ENEMIES,
        `wave ${wave} spawns one ${stats.name} with ${queen.enemy.hitPoints} hit points instead of the swarm`);
    expect(audio.playsOf("bossWarning.wav").length > warningsBefore, "the boss wave starts with the boss warning sound");
    checkBossIntro(world, driver, config, audio, stats);
    expect(screenText().includes(stats.name) && showsBossBar(world, stats.name, queen.enemy.hitPoints, queen.boss.maxHitPoints),
        `the HUD draws the ${stats.name}'s name over a bar filled to ${queen.enemy.hitPoints} of ${queen.boss.maxHitPoints} hit points`);

    clearAroundBoss(world, driver);
    const brooded = driver.runUntil(() => countOf(world, Scatter) >= queenConfig.broodCount, () => driver.hold(NO_KEYS));
    expect(brooded, `the ${stats.name} bursts ${queenConfig.broodCount} swarmers from her body`);

    clearAroundBoss(world, driver);
    const ship = driver.shipPosition(), livesBeforeContact = state.lives;
    driver.ship().invulnerableRemainingMs = 0;
    moveBossTo(world, queen.entity, ship.x, ship.y);
    driver.step(SPAWN_AND_ACT_FRAMES);
    expect(state.lives === livesBeforeContact - ONE_LIFE && liveBosses(world).length === ONE_BOSS, "touching a boss costs a life and leaves the boss standing");

    moveBossTo(world, queen.entity, ship.x + BOMB_TEST_OFFSET_UNITS, ship.y);
    driver.step();
    const beforeBomb = queen.enemy.hitPoints;
    bombAndStep(driver);
    expect(queen.enemy.hitPoints === beforeBomb - bosses.bombDamage && liveBosses(world).length === ONE_BOSS,
        `a bomb takes ${bosses.bombDamage} hit points off a boss instead of killing it (${beforeBomb} -> ${queen.enemy.hitPoints})`);

    const beforeNeedle = queen.enemy.hitPoints;
    const needleBullet = spawnAt(world, config.weapon.needleBullet, ship.x + BOMB_TEST_OFFSET_UNITS, ship.y);
    needleBullet.rootComponent(Bullet).remainingDamage = NEEDLE_TEST_DAMAGE;
    const needle = new Needle();
    needle.damageLossPerHit = NEEDLE_TEST_LOSS_PER_HIT;
    commandBufferOf(world).addComponent(needleBullet.root, needle);
    driver.step(SPAWN_AND_ACT_FRAMES);
    const afterNeedleHit = queen.enemy.hitPoints;
    driver.step(NEEDLE_LINGER_FRAMES);
    expect(afterNeedleHit < beforeNeedle && queen.enemy.hitPoints === afterNeedleHit,
        `a needle lingering in a boss hits it once (${beforeNeedle} -> ${afterNeedleHit} -> ${queen.enemy.hitPoints})`);

    queen.enemy.hitPoints = Math.floor(queen.boss.maxHitPoints * stats.phaseTwoHitPointFraction);
    driver.step(SPAWN_AND_ACT_FRAMES);
    expect(queen.boss.phase === BossPhase.Second && queen.enemy.woundedTint === stats.phaseTwoTint && queen.sprite.tint === stats.phaseTwoTint,
        `at ${stats.phaseTwoHitPointFraction * PERCENT}% hit points the ${stats.name} enters phase two and changes tint`);
    clearAroundBoss(world, driver);
    const ringShots = queenConfig.ringShots - queenConfig.ringGapShots, spacingRad = FULL_TURN_RAD / queenConfig.ringShots;
    const ringed = driver.runUntil(() => countOf(world, EnemyShot) > 0, () => driver.hold(NO_KEYS));
    const headings = enemyShotHeadings(world);
    expect(ringed && headings.length === ringShots && largestGapRad(headings) > spacingRad * queenConfig.ringGapShots,
        `in phase two the ${stats.name} fires a ring of ${ringShots} shots with a gap (${headings.length} shots, widest gap ${largestGapRad(headings).toFixed(UNIT_DECIMALS)} rad)`);

    const killsBefore = state.kills, scoreBefore = state.score, defeatsBefore = audio.playsOf("bossDefeated.wav").length, rerollsBefore = state.rerolls;
    killBoss(world, driver, config, queen.entity);
    expect(liveBosses(world).length === NO_BOSSES && state.kills === killsBefore + ONE_KILL_REWARD && state.score - scoreBefore >= stats.points,
        `killing the ${stats.name} scores at least ${stats.points} (${state.score - scoreBefore})`);
    expect(countOf(world, ExplosionChain) === ONE_BOSS && audio.playsOf("bossDefeated.wav").length > defeatsBefore
        && world.resources.getOrCreate(CameraShake).amplitudeUnits >= bosses.defeat.shake.amplitudeUnits && state.hitStopRemainingMs > 0,
        "a boss goes down with an explosion chain, a big shake, hit-stop and its defeat sound");
    let mostExplosions = 0;
    const chainDone = driver.runUntil(() => countOf(world, ExplosionChain) === 0, () => driver.hold(NO_KEYS), () => {
        mostExplosions = Math.max(mostExplosions, particleSpots(world, config.effects.bossExplosion).length);
    });
    expect(chainDone && mostExplosions >= MIN_CHAINED_EXPLOSIONS, `the explosion chain overlaps explosions over about a second (up to ${mostExplosions} at once)`);
    pickBonusAugment(world, driver, config, stats.name, wave, rerollsBefore);
}

function checkBossIntro(world: DebugWorld, driver: SwarmDriver, config: SwarmConfig, audio: SwarmHostCommandLog, stats: BossStats): void {
    const intro = config.hud.bossIntro, state = driver.state;
    const introText = hudNodeText(world, hud => hud.bossIntro), border = arenaBorderBox(world);
    expect(introText !== undefined && introText.includes(stats.name) && audio.playsOf("bossIntro.wav").length === ONE_PLAY,
        `the ${stats.name} arrives with a boss intro banner naming her and one intro warning (${JSON.stringify(introText)})`);
    expect(border !== undefined && border.borderColor !== config.hud.arenaBorder.color, "the arena border flashes as the boss arrives");
    const runTimeBefore = state.runTimeMs;
    driver.step(Math.ceil(intro.shownMs / FRAME_MS) + EXTRA_FRAME);
    expect(hudNodeText(world, hud => hud.bossIntro) === undefined && state.runTimeMs > runTimeBefore && state.phase === SwarmPhase.Playing && !state.paused,
        `the intro banner hides after ${intro.shownMs} ms while the fight runs on (${(state.runTimeMs - runTimeBefore).toFixed(MS_DECIMALS)} ms of play)`);
    expect(audio.playsOf("bossIntro.wav").length === ONE_PLAY, "the intro warning plays once per boss arrival");
}

function forceChargeRight(world: DebugWorld, juggernaut: Juggernaut, entity: Entity, x: number, chargeMs: number): void {
    moveBossTo(world, entity, x, NO_OFFSET);
    juggernaut.action = JuggernautAction.Charging;
    juggernaut.chargeX = RIGHTWARD_X;
    juggernaut.chargeY = LEVEL_Y;
    juggernaut.actionRemainingMs = chargeMs;
}

function checkJuggernaut(world: DebugWorld, driver: SwarmDriver, config: SwarmConfig): void {
    const juggernautConfig = config.bosses.juggernaut, stats = juggernautConfig.stats;
    const wave = firstWaveOf(config, BossKind.Juggernaut);
    const boss = awaitBossWave(world, driver, wave, ONE_BOSS)[0], juggernaut = juggernautOf(world);
    if (boss === undefined || juggernaut === undefined) {
        expect(false, `wave ${wave} spawns the ${stats.name}`);
        return;
    }
    const hitPointsScale = bossHitPointsScaleOf(world.resources.get(SwarmArena), stats);
    expect(boss.boss.kind === BossKind.Juggernaut && boss.enemy.armour === stats.armour && boss.enemy.hitPoints === Math.round(bossHitPointsAt(stats, FIRST_CYCLE) * hitPointsScale),
        `wave ${wave} spawns the ${stats.name} with armour ${boss.enemy.armour} and ${boss.enemy.hitPoints} hit points (x${hitPointsScale.toFixed(UNIT_DECIMALS)} for the arena)`);
    let telegraphFlashed = false, charged = false;
    const opened = driver.runUntil(() => juggernaut.action === JuggernautAction.Recovering, () => driver.hold(NO_KEYS), () => {
        if (juggernaut.action === JuggernautAction.Telegraphing && boss.sprite.tint === juggernautConfig.telegraphTint) telegraphFlashed = true;
        if (juggernaut.action === JuggernautAction.Charging) charged = true;
    });
    expect(opened && telegraphFlashed && charged && boss.enemy.damageTakenMultiplier === juggernautConfig.weakPointDamageMultiplier,
        `the ${stats.name} flashes while it telegraphs, charges, then opens its weak point`);

    clearAroundBoss(world, driver);
    const weak = liveBosses(world)[0] ?? boss, beforeWeakHit = boss.enemy.hitPoints;
    spawnAt(world, config.weapon.bullet, weak.x, weak.y).rootComponent(Bullet).remainingDamage = stats.armour + ONE_DAMAGE_THROUGH_ARMOUR;
    driver.step(SPAWN_AND_ACT_FRAMES);
    const weakDamage = beforeWeakHit - boss.enemy.hitPoints;
    expect(weakDamage === ONE_DAMAGE_THROUGH_ARMOUR * juggernautConfig.weakPointDamageMultiplier,
        `a ${stats.armour + ONE_DAMAGE_THROUGH_ARMOUR}-damage bullet deals ${weakDamage} through armour ${stats.armour} at the weak point`);
    driver.runUntil(() => juggernaut.action === JuggernautAction.Advancing, () => driver.hold(NO_KEYS));
    clearAroundBoss(world, driver);
    const armoured = liveBosses(world)[0] ?? boss, beforeArmouredHit = boss.enemy.hitPoints;
    spawnAt(world, config.weapon.bullet, armoured.x, armoured.y).rootComponent(Bullet).remainingDamage = stats.armour + ONE_DAMAGE_THROUGH_ARMOUR;
    driver.step(SPAWN_AND_ACT_FRAMES);
    expect(beforeArmouredHit - boss.enemy.hitPoints === ONE_DAMAGE_THROUGH_ARMOUR && boss.enemy.damageTakenMultiplier === UNSCALED,
        `outside the weak point the same bullet deals ${beforeArmouredHit - boss.enemy.hitPoints}`);

    const limitX = arenaLimitOf(world.resources.get(SwarmArena).halfWidthUnits, bossRadiusOf(world, stats));
    forceChargeRight(world, juggernaut, boss.entity, limitX - WALL_INSET_UNITS, juggernautConfig.chargeMs);
    driver.step(SPAWN_AND_ACT_FRAMES);
    const stopped = liveBosses(world)[0];
    expect(juggernaut.action === JuggernautAction.Recovering && stopped !== undefined && stopped.x <= limitX + POSITION_TOLERANCE_UNITS,
        `in phase one a charge into the wall stops there (x ${stopped?.x.toFixed(UNIT_DECIMALS)}, limit ${limitX.toFixed(UNIT_DECIMALS)})`);
    boss.enemy.hitPoints = Math.floor(boss.boss.maxHitPoints * stats.phaseTwoHitPointFraction);
    driver.step(SPAWN_AND_ACT_FRAMES);
    expect(boss.boss.phase === BossPhase.Second && boss.enemy.woundedTint === stats.phaseTwoTint,
        `at ${stats.phaseTwoHitPointFraction * PERCENT}% hit points the ${stats.name} enters phase two and changes tint`);
    forceChargeRight(world, juggernaut, boss.entity, limitX - WALL_INSET_UNITS, juggernautConfig.chargeMs);
    driver.step(SPAWN_AND_ACT_FRAMES);
    const bounced = liveBosses(world)[0];
    expect(juggernaut.action === JuggernautAction.Charging && juggernaut.chargeX < 0 && bounced !== undefined && bounced.x <= limitX + POSITION_TOLERANCE_UNITS,
        `in phase two the ${stats.name}'s charge bounces off the wall and keeps going`);
    const rerollsBefore = driver.state.rerolls;
    killBoss(world, driver, config, boss.entity);
    pickBonusAugment(world, driver, config, stats.name, wave, rerollsBefore);
}

function checkTwinLancers(world: DebugWorld, driver: SwarmDriver, config: SwarmConfig): void {
    const lancersConfig = config.bosses.twinLancers, stats = lancersConfig.stats;
    const wave = firstWaveOf(config, BossKind.TwinLancers);
    const bodies = awaitBossWave(world, driver, wave, TWIN_LANCER_BODIES);
    const hitPoints = bossHitPointsAt(stats, FIRST_CYCLE);
    expect(bodies.length === TWIN_LANCER_BODIES && bodies.every(body => body.boss.kind === BossKind.TwinLancers && body.enemy.hitPoints === hitPoints
        && body.boss.maxHitPoints === hitPoints * TWIN_LANCER_BODIES),
        `wave ${wave} spawns ${TWIN_LANCER_BODIES} ${stats.name} bodies of ${hitPoints} hit points each`);
    const anglesBefore = bodies.map(body => Math.atan2(body.y, body.x));
    driver.step(ORBIT_FRAMES);
    const anglesAfter = liveBosses(world).map(body => Math.atan2(body.y, body.x));
    expect(anglesAfter.length === TWIN_LANCER_BODIES && anglesAfter.every((angle, index) => Math.abs(angle - anglesBefore[index]) > ANGLE_TOLERANCE_RAD),
        `the ${stats.name} circle the arena centre`);
    clearAroundBoss(world, driver);
    const volleyed = driver.runUntil(() => countOf(world, EnemyShot) >= lancersConfig.volleyShots, () => driver.hold(NO_KEYS));
    expect(volleyed, `the ${stats.name} fire ${lancersConfig.volleyShots}-shot volleys at the nearest ship`);

    for (const body of bodies) body.enemy.hitPoints = Math.floor(hitPoints * stats.phaseTwoHitPointFraction);
    driver.step(SPAWN_AND_ACT_FRAMES);
    expect(bodies.every(body => body.boss.phase === BossPhase.Second && body.enemy.woundedTint === stats.phaseTwoTint),
        `at ${stats.phaseTwoHitPointFraction * PERCENT}% of their shared hit points both ${stats.name} enter phase two and change tint`);
    const rerollsBefore = driver.state.rerolls;
    killBoss(world, driver, config, bodies[0].entity);
    driver.step();
    const survivors = liveBosses(world);
    expect(survivors.length === ONE_BOSS && survivors[0].boss.enraged && survivors[0].enemy.woundedTint === lancersConfig.enragedTint,
        `killing one of the ${stats.name} enrages the other`);
    if (survivors[0] !== undefined) killBoss(world, driver, config, survivors[0].entity);
    pickBonusAugment(world, driver, config, stats.name, wave, rerollsBefore);
}

export function checkBosses(world: DebugWorld, driver: SwarmDriver, config: SwarmConfig, audio: SwarmHostCommandLog, screenText: () => string): void {
    driver.hold(NO_KEYS);
    driver.state.lives = SAFE_LIVES;
    checkHiveQueen(world, driver, config, audio, screenText);
    checkJuggernaut(world, driver, config);
    checkTwinLancers(world, driver, config);
    expect(audio.loadedFiles().every(file => file !== UNMATCHED_CLIP) && BOSS_SOUND_FILES.every(file => audio.loadedFiles().includes(file)),
        `the boss warning and defeat sounds load from their swarm sound files (${BOSS_SOUND_FILES.join(", ")})`);
}

function hudNodeText(world: DebugWorld, pick: (hud: SwarmHud) => Entity): string | undefined {
    const query = new EntityQuery(world, [SwarmHud]);
    const hud = query.tryGetSingleton({hud: SwarmHud})?.hud;
    query.dispose();
    if (hud === undefined) return undefined;
    const node = pick(hud as SwarmHud);
    return world.entityManager.isEnabled(node) ? world.entityManager.getComponent<UiText>(node, UiText)?.text : undefined;
}

function arenaBorderBox(world: DebugWorld): UiBox | undefined {
    const frames = new EntityQuery(world, [SwarmArenaFrame]);
    const frame = frames.tryGetSingleton({frame: SwarmArenaFrame})?.frame;
    frames.dispose();
    return frame === undefined ? undefined : world.entityManager.getComponent<UiBox>(frame.border, UiBox);
}
