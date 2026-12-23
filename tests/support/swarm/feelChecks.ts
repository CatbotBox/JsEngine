import {EntityQuery} from "../../../src/engine/core";
import type {DebugWorld} from "../../../src/engine/core";
import {Key} from "../../../src/engine/input";
import {expect} from "./report";
import {Camera, TextColor, TextSprite} from "../../../src/engine/rendering";
import {LocalPosition} from "../../../src/engine/translation";
import {RGBA_BYTES_PER_PIXEL} from "../../../src/backends/pixels";
import {Spitter} from "../../../demo/swarm/scripts/enemies/enemyKindComponents";
import {Enemy} from "../../../demo/swarm/scripts/enemies/enemyComponents";
import {ScorePopup} from "../../../demo/swarm/scripts/fx/fxComponents";
import {SwarmConfig, SwarmPhase} from "../../../demo/swarm/generated/config";
import {picksOf} from "../../../demo/swarm/scripts/augments/augmentPicks";
import {difficultyAt, shipModelAt} from "../../../demo/swarm/scripts/flow/runOptions";
import {PrefabSpawner} from "../../../src/engine/scene";
import {comboMultiplierOf} from "../../../demo/swarm/scripts/fx/killScoring";
import {HitFlashes} from "../../../demo/swarm/scripts/fx/hitFlashes";
import {KillEffects, PopupAnchor} from "../../../demo/swarm/scripts/fx/popups";
import {simulationStepMs} from "../../../demo/swarm/scripts/session";
import type {SpriteImage} from "../../../src/engine/rendering/2d";
import {SwarmDriver} from "./driver";
import {bombAndStep, enemyMatching, enemyPrefabEndingWith, phaseOf, shootEnemyAt, spawnAt} from "./entities";
import {BEHAVIOUR_OFFSET_UNITS, BRUTE_PREFAB_SUFFIX, FRAME_MS, HELD_INTERMISSION_MS, LAST_LIFE, MIN_HIT_DAMAGE, MS_DECIMALS, MS_PER_SECOND, NO_COMBO, NO_HIT_POINTS, NO_KEYS, NO_OFFSET, NOT_PICKED, ONE_LIFE, POSITION_TOLERANCE_UNITS, RESTART_FRAMES, SETTLE_FRAMES, SPAWN_AND_ACT_FRAMES, SPITTER_PREFAB_SUFFIX, SWARMER_KILL_DAMAGE, SWARMER_PREFAB_SUFFIX, TEST_LIVES, UNSCALED} from "./testConstants";

const REPEATED_SPACES = / +/g;
const FIRST_TIER = 0;
const ONE_KILL = 1;
const COMBO_LAPSE_EXTRA_FRAMES = 2;
const FLASH_FADE_FRAMES = 10;
const HIT_STOP_SETTLE_FRAMES = 15;
const SHAKE_SETTLE_FRAMES = 60;
const FLOODED_POPUPS = 20;
const POPUP_TEXT = "+1";
const WHITE_CHANNEL = 255;
const ALPHA_OFFSET = 3;
const TRANSPARENT_ALPHA = 0;
const SECONDS_PER_MINUTE = 60;
const LAST_LIFE_TEXT = "LAST LIFE";

function isWhiteSilhouette(image: SpriteImage | undefined): boolean {
    if (image === undefined) return false;
    for (let i = 0; i < image.rgba.length; i += RGBA_BYTES_PER_PIXEL) {
        if (image.rgba[i + ALPHA_OFFSET] === TRANSPARENT_ALPHA) continue;
        if (image.rgba[i] !== WHITE_CHANNEL || image.rgba[i + 1] !== WHITE_CHANNEL || image.rgba[i + 2] !== WHITE_CHANNEL) return false;
    }
    return true;
}

function cameraOffset(world: DebugWorld): {x: number, y: number} | undefined {
    let offset: {x: number, y: number} | undefined;
    const query = new EntityQuery(world, [Camera, LocalPosition]);
    query.stream({read: {position: LocalPosition}}).forEach(({position}) => {
        offset = {x: position.x, y: position.y};
    });
    query.dispose();
    return offset;
}

function popupTexts(world: DebugWorld): string[] {
    const texts: string[] = [];
    const query = new EntityQuery(world, [ScorePopup, TextSprite]);
    query.stream({read: {text: TextSprite}}).forEach(({text}) => {
        texts.push(text.image.join(""));
    });
    query.dispose();
    return texts;
}

export function killSwarmerBesideShip(world: DebugWorld, driver: SwarmDriver, config: SwarmConfig, sideX: number): number {
    spawnAt(world, enemyPrefabEndingWith(config, SWARMER_PREFAB_SUFFIX), sideX, driver.shipPosition().y);
    driver.step();
    const swarmer = enemyMatching(world, () => true);
    if (swarmer === undefined) return NO_HIT_POINTS;
    const scoreBefore = driver.state.score;
    shootEnemyAt(world, config, swarmer, SWARMER_KILL_DAMAGE);
    driver.step(SPAWN_AND_ACT_FRAMES);
    return driver.state.score - scoreBefore;
}

function checkComboAndPopups(world: DebugWorld, driver: SwarmDriver, config: SwarmConfig, screenText: () => string, sideX: number): void {
    const state = driver.state, feel = config.feel;
    const swarmerPoints = world.resources.get(PrefabSpawner).templateOf(enemyPrefabEndingWith(config, SWARMER_PREFAB_SUFFIX)).rootComponentDefaults(Enemy)?.points ?? NO_HIT_POINTS;
    state.combo = NO_COMBO;
    const firstGain = killSwarmerBesideShip(world, driver, config, sideX);
    expect(state.combo === ONE_KILL && firstGain === swarmerPoints, `a kill starts a combo of ${state.combo} and scores x1 (${firstGain} points)`);
    expect(driver.animationsOf(config.explosion.prefab).length > 0, "a kill shows the enemy explosion");

    const firstTierKills = feel.combo.tierKills[FIRST_TIER];
    state.combo = firstTierKills - ONE_KILL;
    const tierGain = killSwarmerBesideShip(world, driver, config, sideX);
    const tierMultiplier = comboMultiplierOf(firstTierKills, feel.combo);
    expect(tierMultiplier > ONE_KILL && tierGain === swarmerPoints * tierMultiplier,
        `kill ${firstTierKills} of a combo scores x${tierMultiplier} (${tierGain} points for a ${swarmerPoints}-point swarmer)`);
    driver.step();
    expect(popupTexts(world).some(text => text.includes(`x${tierMultiplier}`)), `the combo tier-up shows a popup (${popupTexts(world).join(" | ")})`);
    expect(screenText().includes(`x${tierMultiplier} COMBO ${state.combo}`), "the HUD shows the combo multiplier and count");
    expect(state.bestCombo >= firstTierKills, `the run remembers its best combo (${state.bestCombo})`);
    driver.step(Math.ceil(feel.combo.windowMs / FRAME_MS) + COMBO_LAPSE_EXTRA_FRAMES);
    expect(state.combo === NO_COMBO && state.bestCombo >= firstTierKills, `the combo resets after ${feel.combo.windowMs} ms without a kill, the best combo stays`);

    spawnAt(world, enemyPrefabEndingWith(config, BRUTE_PREFAB_SUFFIX), sideX, driver.shipPosition().y);
    driver.step();
    const brute = enemyMatching(world, enemy => enemy.hitPoints > MIN_HIT_DAMAGE);
    if (brute === undefined) {
        expect(false, "a brute spawned for the hit flash check");
    } else {
        const flashes = world.resources.getOrCreate(HitFlashes);
        const restImage = brute.sprite.image;
        shootEnemyAt(world, config, brute, MIN_HIT_DAMAGE);
        driver.step(SPAWN_AND_ACT_FRAMES);
        expect(flashes.entities.length > 0 && flashes.isFlashImage(brute.sprite.image) && isWhiteSilhouette(brute.sprite.image),
            `a non-lethal hit flashes the enemy white (${flashes.entities.length} flashing)`);
        driver.step(FLASH_FADE_FRAMES);
        expect(brute.sprite.image === restImage && brute.sprite.tint === brute.enemy.woundedTint, "the hit flash reverts to the sprite in its wounded tint");
        const moved = enemyMatching(world, enemy => enemy === brute.enemy) ?? brute;
        shootEnemyAt(world, config, moved, brute.enemy.hitPoints);
        driver.step(SPAWN_AND_ACT_FRAMES);
        expect(popupTexts(world).some(text => text.startsWith("+")), `a brute kill shows a score popup (${popupTexts(world).join(" | ")})`);
    }

    const effects = world.resources.getOrCreate(KillEffects);
    for (let i = 0; i < FLOODED_POPUPS; i++) effects.queuePopup(PopupAnchor.World, sideX, driver.shipPosition().y, POPUP_TEXT, TextColor.DEFAULT);
    driver.step(SPAWN_AND_ACT_FRAMES);
    expect(popupTexts(world).length <= feel.popups.maxLive, `popups are capped at ${feel.popups.maxLive} (${popupTexts(world).length} live after queueing ${FLOODED_POPUPS})`);
}

function checkHitStopAndShake(world: DebugWorld, driver: SwarmDriver, config: SwarmConfig, screenText: () => string): void {
    const state = driver.state, feel = config.feel;
    const fullStepMs = Math.min(FRAME_MS, config.maxSimulationStepMs);
    bombAndStep(driver);
    driver.step();
    const slowedStepMs = simulationStepMs(world);
    expect(state.simulationTimeScale === feel.hitStop.timeScale && Math.abs(slowedStepMs - fullStepMs * feel.hitStop.timeScale) < POSITION_TOLERANCE_UNITS,
        `a bomb hit-stops the simulation (step ${slowedStepMs.toFixed(MS_DECIMALS)} ms instead of ${fullStepMs.toFixed(MS_DECIMALS)} ms)`);
    let shakenFrames = 0, cameraFollowedShake = true, wholeCells = true;
    for (let frame = 0; frame < SHAKE_SETTLE_FRAMES; frame++) {
        driver.step();
        if (state.shakeOffsetX !== NO_OFFSET || state.shakeOffsetY !== NO_OFFSET) shakenFrames++;
        if (!Number.isInteger(state.shakeOffsetX) || !Number.isInteger(state.shakeOffsetY)) wholeCells = false;
        const camera = cameraOffset(world);
        if (camera === undefined || camera.x !== state.shakeOffsetX || camera.y !== state.shakeOffsetY) cameraFollowedShake = false;
    }
    expect(shakenFrames > 0 && wholeCells && cameraFollowedShake, `a bomb shakes the camera in whole cells (${shakenFrames} frames shaken)`);
    const settledCamera = cameraOffset(world);
    expect(state.shakeOffsetX === NO_OFFSET && state.shakeOffsetY === NO_OFFSET && settledCamera?.x === NO_OFFSET && settledCamera?.y === NO_OFFSET,
        "the shake decays back to an unshaken camera");
    expect(state.simulationTimeScale === UNSCALED && simulationStepMs(world) === fullStepMs, "the hit-stop ends and the step returns to full speed");

    const spitterShot = world.resources.get(PrefabSpawner).templateOf(enemyPrefabEndingWith(config, SPITTER_PREFAB_SUFFIX)).rootComponentDefaults(Spitter)?.projectile;
    state.combo = feel.combo.tierKills[FIRST_TIER];
    driver.ship().invulnerableRemainingMs = 0;
    const livesBefore = state.lives;
    const ship = driver.shipPosition();
    spawnAt(world, spitterShot, ship.x, ship.y);
    driver.step(SPAWN_AND_ACT_FRAMES);
    expect(state.lives === livesBefore - ONE_LIFE && state.combo === NO_COMBO, "losing a life breaks the combo");
    expect(state.hitStopRemainingMs > 0 || state.simulationTimeScale === feel.hitStop.timeScale, "losing a life hit-stops the simulation");

    state.lives = LAST_LIFE;
    driver.step();
    expect(screenText().includes(LAST_LIFE_TEXT), "the status line warns on the last life");
    state.lives = livesBefore;
    driver.step(HIT_STOP_SETTLE_FRAMES);
}

function checkNewEnemyBanner(driver: SwarmDriver, config: SwarmConfig, screenText: () => string): void {
    const state = driver.state;
    const newcomer = config.waves.enemies.find(enemy => enemy.firstWave > config.waves.firstWave && enemy.incoming !== "");
    const shownWave = state.wave;
    if (newcomer === undefined) {
        expect(false, "SwarmConfig introduces an enemy after the first wave");
        return;
    }
    state.wave = newcomer.firstWave;
    driver.step();
    expect(screenText().includes(`NEW: ${newcomer.name}`), `the wave ${newcomer.firstWave} banner introduces the ${newcomer.name}`);
    state.wave = shownWave;
    driver.step();
}

export function checkGameFeel(world: DebugWorld, driver: SwarmDriver, config: SwarmConfig, screenText: () => string): void {
    const state = driver.state;
    state.intermissionRemainingMs = HELD_INTERMISSION_MS;
    state.lives = TEST_LIVES;
    driver.ship().invulnerableRemainingMs = 0;
    driver.hold(NO_KEYS);
    driver.step(HIT_STOP_SETTLE_FRAMES);
    const sideX = driver.shipPosition().x + BEHAVIOUR_OFFSET_UNITS;
    checkComboAndPopups(world, driver, config, screenText, sideX);
    checkHitStopAndShake(world, driver, config, screenText);
    checkNewEnemyBanner(driver, config, screenText);
    state.intermissionRemainingMs = config.waves.intermissionMs;
}

export function checkGameOverSummary(world: DebugWorld, driver: SwarmDriver, config: SwarmConfig, screenText: () => string): void {
    const state = driver.state, augments = config.augments.list;
    const owned = augments.filter((_, index) => picksOf(state.augmentPicks, index) > NOT_PICKED);
    state.lives = LAST_LIFE;
    driver.ship().invulnerableRemainingMs = 0;
    const spitterShot = world.resources.get(PrefabSpawner).templateOf(enemyPrefabEndingWith(config, SPITTER_PREFAB_SUFFIX)).rootComponentDefaults(Spitter)?.projectile;
    const ship = driver.shipPosition();
    spawnAt(world, spitterShot, ship.x, ship.y);
    driver.step(SPAWN_AND_ACT_FRAMES + SETTLE_FRAMES);
    const summary = screenText().replace(REPEATED_SPACES, " ");
    const seconds = Math.floor(state.runTimeMs / MS_PER_SECOND);
    expect(phaseOf(state) === SwarmPhase.GameOver && summary.includes(`BEST COMBO ${state.bestCombo}`) && summary.includes(`KILLS ${state.kills}`)
        && summary.includes(`TIME ${Math.floor(seconds / SECONDS_PER_MINUTE)}:`),
        `the game over summary shows score, wave, kills, best combo ${state.bestCombo} and run time`);
    const shipName = shipModelAt(config, driver.ship().model).name, difficultyName = difficultyAt(config, state.difficulty).name;
    expect(summary.includes(`SHIP ${shipName}`) && summary.includes(`DIFFICULTY ${difficultyName}`), `the game over summary names the ship and difficulty (${shipName}, ${difficultyName})`);
    expect(owned.length > 0 && owned.every(augment => summary.includes(`${augment.name} x${picksOf(state.augmentPicks, augments.indexOf(augment))}`)),
        `the game over summary lists the augments taken (${owned.map(augment => augment.name).join(", ")})`);
    driver.tap(Key.R);
    driver.step(RESTART_FRAMES);
}
