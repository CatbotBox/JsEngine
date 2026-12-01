import {App, EntityQuery} from "../src/engine/core";
import type {DebugWorld} from "../src/engine/core";
import {MemoryPlatform, MemoryTerminal} from "../src/engine/testing/memoryPlatform";
import {Input, Key, NO_MODIFIERS} from "../src/engine/input";
import {consoleOverride} from "../src/engine/debugging";
import {originalConsole} from "../src/engine/debugging/originalConsole";
import {GREEN_SHIFT, RED_SHIFT, SCREEN_UNIT_HEIGHT_PER_WIDTH} from "../src/engine/rendering";
import {LocalPosition} from "../src/engine/translation";
import {MemoryPixelPresenter, RGBA_BYTES_PER_PIXEL} from "../src/backends/pixels";
import type {PixelFrame, PixelPresenterSize} from "../src/backends/pixels";
import {AnsiCellPresenter, nodePlatform} from "../src/hosts/terminal";
import {TerminalScreen} from "./support/terminalScreen";
import {startCellsDemo, startPixelsDemo, SWARM_PROJECT} from "./support/demoProjects";
import {Bullet, Enemy, EnemyShot, Needle, Ricochet, Ship, Spitter, Splitter, SpriteAnimation} from "../demo/swarm/components";
import {ShipLoadout, SwarmPhase, SwarmState} from "../demo/swarm/resources";
import {SwarmConfig, UNSCALED} from "../demo/swarm/config";
import type {AugmentConfig} from "../demo/swarm/config";
import {commandBufferOf, SwarmArena} from "../demo/swarm/simulation";
import {PrefabSpawner} from "../src/engine/scene";
import type {PrefabAsset, SpawnedPrefab} from "../src/engine/scene";
import {Velocity} from "../src/engine/motion";
import {Sprite} from "../src/engine/rendering/2d";
import type {SpriteImage} from "../src/engine/rendering/2d";
import {bombEffectFor} from "../demo/swarm/effects";
import {seededSwarmFiles} from "./support/demoFrameHashLaunch";
import {pendingWorkSettled} from "./support/demoFrameHashScripts";

const SEED = 20261113;
const FRAME_MS = 1000 / 60;
const FRAMES_PER_SECOND = 60;
const TERMINAL_SIZE = {columns: 120, rows: 40};
const PIXEL_SIZE: PixelPresenterSize = {widthPx: 640, heightPx: 384};
const SETTLE_FRAMES = 3;
const RESTART_FRAMES = 2;
const MAX_WAIT_FRAMES = 90 * FRAMES_PER_SECOND;
const SAFE_LIVES = 99;
const LAST_LIFE = 1;
const ALIGN_TOLERANCE_UNITS = 1;
const MIN_BOMB_TARGETS = 3;
const SECOND_WAVE = 2;
const PERF_WAVE = 10;
const PERF_MIN_WAVE_ENEMIES = 2000;
const PERF_SPAWNED_FRACTION_BEFORE_MEASURING = 0.6;
const PERF_MEASURED_FRAMES = 120;
const PERF_MIN_ENEMIES_ALIVE = 1000;
const WAVE_10_STEP_BUDGET_MS = 50;
const MS_DECIMALS = 2;
const HALF = 0.5;
const OCTANTS = 8;
const OCTANT_RAD = Math.PI / 4;
const BACKGROUND_RGB = 0x000000;
const HUD_BAND_PX = 16;
const KEEP_LAST_FRAME = 1;
const NO_KEYS: readonly Key[] = [];
const SWARMER_PREFAB_SUFFIX = "swarmer.prefab.json";
const HIDDEN_OPACITY = 0;
const FIRST_CHOICE = 0;
const FIRST_FRAME = 0;
const FOLLOW_FRAMES = 5;
const POSITION_TOLERANCE_UNITS = 0.01;
const ONE_BOMB = 1;
const FIRST_CHOICE_NUMBER = 1;
const ONE_PICK = 1;
const RELATIVE_TOLERANCE = 1e-9;
const CHOICE_KEYS: readonly Key[] = [Key.Num1, Key.Num2, Key.Num3];
const HELD_INTERMISSION_MS = 600000;
const TEST_LIVES = 5;
const BEHAVIOUR_OFFSET_UNITS = 20;
const SPAWN_AND_ACT_FRAMES = 2;
const ONE_LIFE = 1;
const ONE_ENEMY = 1;
const ONE_ENEMY_SHOT = 1;
const ONE_DAMAGE_THROUGH_ARMOUR = 1;
const EDGE_INSET_UNITS = 0.5;
const RICOCHET_TEST_SPEED_UNITS_PER_SECOND = 90;
const ONE_BOUNCE = 1;
const NO_SPLIT = 0;
const NO_BOUNCES_LEFT = 0;
const FIRE_FRAMES = 2;
const SPLITTER_PREFAB_SUFFIX = "splitter.prefab.json";
const SPITTER_PREFAB_SUFFIX = "spitter.prefab.json";
const ARMOURED_PREFAB_SUFFIX = "armoured.prefab.json";
const BRUTE_PREFAB_SUFFIX = "brute.prefab.json";
const MIN_HIT_DAMAGE = 1;
const NO_HIT_POINTS = 0;
const NEEDLE_TEST_DAMAGE = 3;
const NEEDLE_TEST_LOSS_PER_HIT = 1;
const NEEDLE_LINGER_FRAMES = 10;

const FIRE_KEYS_BY_OCTANT: readonly (readonly Key[])[] = [
    [Key.Right], [Key.Right, Key.Down], [Key.Down], [Key.Left, Key.Down],
    [Key.Left], [Key.Left, Key.Up], [Key.Up], [Key.Right, Key.Up],
];
const MOVE_KEYS_BY_OCTANT: readonly (readonly Key[])[] = [
    [Key.D], [Key.D, Key.S], [Key.S], [Key.A, Key.S],
    [Key.A], [Key.A, Key.W], [Key.W], [Key.D, Key.W],
];

function log(message: string) {
    process.stdout.write(message + "\n");
}

let failures = 0;
function expect(condition: boolean, label: string) {
    if (condition) log(`ok   ${label}`);
    else {
        failures++;
        log(`FAIL ${label}`);
    }
}

const errors: string[] = [];
const errorRecorder: Console = Object.create(originalConsole);
errorRecorder.error = (...data: unknown[]) => errors.push(data.map(String).join(" "));
consoleOverride.addConsoleEventListener(errorRecorder);

function octantOf(dx: number, dy: number): number {
    return ((Math.round(Math.atan2(dy, dx) / OCTANT_RAD) % OCTANTS) + OCTANTS) % OCTANTS;
}

interface EnemyOffset {
    readonly dx: number;
    readonly dy: number;
    readonly distance: number;
    readonly radius: number;
}

function swarmQueries(world: DebugWorld) {
    return {
        enemies: new EntityQuery(world, [Enemy, LocalPosition]),
        bullets: new EntityQuery(world, [Bullet]),
        effects: new EntityQuery(world, [SpriteAnimation, LocalPosition]),
        ship: new EntityQuery(world, [Ship, Sprite]),
    };
}

interface ShownEffect {
    readonly firstFrame: SpriteImage | undefined;
    readonly x: number;
    readonly y: number;
}

function firstFrameOf(world: DebugWorld, prefab: PrefabAsset | undefined): SpriteImage | undefined {
    if (prefab === undefined) return undefined;
    return world.resources.get(PrefabSpawner).templateOf(prefab).rootComponentDefaults(SpriteAnimation)?.frames[FIRST_FRAME];
}

class SwarmDriver {
    public readonly input: Input;
    public readonly state: SwarmState;
    private readonly queries: ReturnType<typeof swarmQueries>;
    private held = new Set<Key>();

    public constructor(private readonly world: DebugWorld, private readonly afterStep: () => void) {
        this.input = world.resources.getOrCreate(Input);
        this.state = world.resources.get(SwarmState);
        this.queries = swarmQueries(world);
    }

    public step(frames: number = 1): void {
        for (let frame = 0; frame < frames; frame++) {
            this.world.step(FRAME_MS);
            this.afterStep();
        }
    }

    public runUntil(done: () => boolean, beforeEachStep: () => void, afterEachStep: () => void = () => undefined): boolean {
        for (let frame = 0; frame < MAX_WAIT_FRAMES; frame++) {
            if (done()) return true;
            beforeEachStep();
            this.step();
            afterEachStep();
        }
        return done();
    }

    public tap(key: Key): void {
        this.input.enqueue({type: "keyDown", key, repeat: false, ...NO_MODIFIERS});
        this.input.enqueue({type: "keyUp", key, ...NO_MODIFIERS});
    }

    public hold(keys: readonly Key[]): void {
        const next = new Set(keys);
        for (const key of this.held) if (!next.has(key)) this.input.enqueue({type: "keyUp", key, ...NO_MODIFIERS});
        for (const key of next) if (!this.held.has(key)) this.input.enqueue({type: "keyDown", key, repeat: false, ...NO_MODIFIERS});
        this.held = next;
    }

    public enemyCount(): number {
        return this.queries.enemies.enabledEntityCount();
    }

    public bulletCount(): number {
        return this.queries.bullets.enabledEntityCount();
    }

    public effectCount(): number {
        return this.queries.effects.enabledEntityCount();
    }

    public effects(): ShownEffect[] {
        const shown: ShownEffect[] = [];
        this.queries.effects.stream({read: {animation: SpriteAnimation, position: LocalPosition}}).forEach(({animation, position}) => {
            shown.push({firstFrame: animation.frames[FIRST_FRAME], x: position.x, y: position.y});
        });
        return shown;
    }

    public effectsOf(prefab: PrefabAsset | undefined): ShownEffect[] {
        const firstFrame = firstFrameOf(this.world, prefab);
        return this.effects().filter(effect => firstFrame !== undefined && effect.firstFrame === firstFrame);
    }

    public shipOpacity(): number | undefined {
        return this.queries.ship.tryGetSingleton({sprite: Sprite})?.sprite.opacity;
    }

    public enemyOffsets(): EnemyOffset[] {
        const shipX = this.state.shipX, shipY = this.state.shipY * SCREEN_UNIT_HEIGHT_PER_WIDTH;
        const offsets: EnemyOffset[] = [];
        this.queries.enemies.stream({read: {enemy: Enemy, position: LocalPosition}}).forEach(({enemy, position}) => {
            if (enemy.hitPoints <= 0) return;
            const dx = position.x - shipX, dy = position.y * SCREEN_UNIT_HEIGHT_PER_WIDTH - shipY;
            offsets.push({dx, dy, distance: Math.hypot(dx, dy), radius: enemy.radiusUnits});
        });
        return offsets;
    }

    public nearestEnemy(): EnemyOffset | undefined {
        let nearest: EnemyOffset | undefined;
        for (const offset of this.enemyOffsets()) if (nearest === undefined || offset.distance < nearest.distance) nearest = offset;
        return nearest;
    }

    public enemiesWithin(radius: number): number {
        return this.enemyOffsets().filter(offset => offset.distance < radius).length;
    }

    public enemiesTouchingShip(): number {
        const shipRadius = this.world.resources.get(SwarmConfig).ship.radiusUnits;
        return this.enemyOffsets().filter(offset => offset.distance <= shipRadius + offset.radius).length;
    }

    public aimAtNearest(): void {
        const target = this.nearestEnemy();
        if (target === undefined) {
            this.hold(NO_KEYS);
            return;
        }
        const octant = octantOf(target.dx, target.dy);
        const directionX = Math.cos(octant * OCTANT_RAD), directionY = Math.sin(octant * OCTANT_RAD);
        const along = target.dx * directionX + target.dy * directionY;
        const offAxisX = target.dx - along * directionX, offAxisY = target.dy - along * directionY;
        const keys = [...FIRE_KEYS_BY_OCTANT[octant]];
        if (Math.hypot(offAxisX, offAxisY) > ALIGN_TOLERANCE_UNITS) keys.push(...MOVE_KEYS_BY_OCTANT[octantOf(offAxisX, offAxisY)]);
        this.hold(keys);
    }

    public ramNearest(): void {
        const target = this.nearestEnemy();
        this.hold(target === undefined ? NO_KEYS : MOVE_KEYS_BY_OCTANT[octantOf(target.dx, target.dy)]);
    }
}

function swarmerColorOf(world: DebugWorld): number {
    const spawner = world.resources.get(PrefabSpawner);
    const swarmer = world.resources.get(SwarmConfig).waves.enemies.find(enemy => enemy.prefab?.sourcePath.endsWith(SWARMER_PREFAB_SUFFIX))?.prefab;
    if (swarmer === undefined) throw new Error(`SwarmConfig lists no ${SWARMER_PREFAB_SUFFIX}`);
    const palette = spawner.templateOf(swarmer).rootComponentDefaults(Sprite)?.image?.pattern?.palette;
    if (palette === undefined || palette.length === 0) throw new Error(`${SWARMER_PREFAB_SUFFIX} has no sprite pattern colour`);
    return palette[0].rgb;
}

function loadoutSnapshot(loadout: ShipLoadout): ShipLoadout {
    return Object.assign(new ShipLoadout(), loadout);
}

function closeTo(actual: number, expected: number): boolean {
    return Math.abs(actual - expected) <= RELATIVE_TOLERANCE * Math.max(UNSCALED, Math.abs(expected));
}

function appliesAugment(before: ShipLoadout, after: ShipLoadout, augment: AugmentConfig, minBulletDamage: number): boolean {
    return closeTo(after.fireRateShotsPerSecond, before.fireRateShotsPerSecond * augment.fireRateMultiplier)
        && after.bulletsPerShot === before.bulletsPerShot + augment.bulletsPerShotAdded
        && after.bulletDamage === Math.max(minBulletDamage, before.bulletDamage + augment.bulletDamageAdded)
        && closeTo(after.bulletSpeedUnitsPerSecond, before.bulletSpeedUnitsPerSecond * augment.bulletSpeedMultiplier)
        && closeTo(after.bulletLifetimeMs, before.bulletLifetimeMs * augment.bulletLifetimeMultiplier)
        && after.rearShots === before.rearShots + augment.rearShotsAdded
        && after.magazineCapacity === before.magazineCapacity + augment.magazineCapacityAdded
        && after.ricochetBounces === before.ricochetBounces + augment.ricochetBouncesAdded
        && after.explosionRadiusUnits === before.explosionRadiusUnits + augment.explosionRadiusAdded
        && after.needleStacks === before.needleStacks + augment.needleStacksAdded
        && closeTo(after.moveSpeedUnitsPerSecond, before.moveSpeedUnitsPerSecond * augment.moveSpeedMultiplier)
        && closeTo(after.enemySpeedMultiplier, before.enemySpeedMultiplier * augment.enemySpeedMultiplier)
        && closeTo(after.bombRadiusUnits, before.bombRadiusUnits * augment.bombRadiusMultiplier)
        && after.bombEarnedEveryWaves === before.bombEarnedEveryWaves + augment.bombEarnedEveryWavesAdded
        && after.maxLives === Math.max(LAST_LIFE, before.maxLives + augment.maxLivesAdded);
}

function enemyPrefabEndingWith(config: SwarmConfig, suffix: string): PrefabAsset {
    const prefab = config.waves.enemies.find(enemy => enemy.prefab?.sourcePath.endsWith(suffix))?.prefab;
    if (prefab === undefined) throw new Error(`SwarmConfig lists no ${suffix}`);
    return prefab;
}

function spawnAt(world: DebugWorld, prefab: PrefabAsset | undefined, x: number, y: number): SpawnedPrefab {
    if (prefab === undefined) throw new Error("the test needs a prefab to spawn");
    const spawned = world.resources.get(PrefabSpawner).spawn(commandBufferOf(world), prefab);
    const position = spawned.rootComponent(LocalPosition);
    position.x = x;
    position.y = y;
    return spawned;
}

interface ShownEnemy {
    readonly enemy: Enemy;
    readonly sprite: Sprite;
    readonly x: number;
    readonly y: number;
}

function armouredEnemy(world: DebugWorld): ShownEnemy | undefined {
    let found: ShownEnemy | undefined;
    new EntityQuery(world, [Enemy, Sprite, LocalPosition]).stream({read: {position: LocalPosition}, write: {enemy: Enemy, sprite: Sprite}}).forEach(({enemy, sprite, position}) => {
        if (enemy.armour > 0) found = {enemy, sprite, x: position.x, y: position.y};
    });
    return found;
}

function bombAndStep(driver: SwarmDriver): void {
    driver.state.bombs = ONE_BOMB;
    driver.tap(Key.Space);
    driver.step();
}

function checkEnemyBehaviours(world: DebugWorld, driver: SwarmDriver, config: SwarmConfig): void {
    const state = driver.state;
    const spawner = world.resources.get(PrefabSpawner);
    const enemyShots = new EntityQuery(world, [EnemyShot]);
    state.intermissionRemainingMs = HELD_INTERMISSION_MS;
    state.lives = TEST_LIVES;
    state.invulnerableRemainingMs = 0;
    driver.hold(NO_KEYS);
    const sideX = state.shipX + BEHAVIOUR_OFFSET_UNITS, shipY = state.shipY;

    const splitterPrefab = enemyPrefabEndingWith(config, SPLITTER_PREFAB_SUFFIX);
    const splitCount = spawner.templateOf(splitterPrefab).rootComponentDefaults(Splitter)?.spawnCount ?? NO_SPLIT;
    spawnAt(world, splitterPrefab, sideX, shipY);
    driver.step();
    const splitterAlone = driver.enemyCount() === ONE_ENEMY;
    bombAndStep(driver);
    expect(splitterAlone && splitCount > 0 && driver.enemyCount() === splitCount, `a splitter death spawns ${splitCount} swarmers (${driver.enemyCount()} enemies after the bomb)`);
    bombAndStep(driver);

    const spitterTemplate = spawner.templateOf(enemyPrefabEndingWith(config, SPITTER_PREFAB_SUFFIX));
    const shotPrefab = spitterTemplate.rootComponentDefaults(Spitter)?.projectile;
    const livesBeforeShot = state.lives;
    spawnAt(world, shotPrefab, state.shipX, state.shipY);
    driver.step(SPAWN_AND_ACT_FRAMES);
    expect(state.lives === livesBeforeShot - ONE_LIFE && state.invulnerableRemainingMs > 0 && enemyShots.enabledEntityCount() === 0,
        `a spitter projectile costs a life and is spent (${livesBeforeShot} -> ${state.lives})`);
    spawnAt(world, shotPrefab, state.shipX, state.shipY);
    driver.step(SPAWN_AND_ACT_FRAMES);
    expect(state.lives === livesBeforeShot - ONE_LIFE && enemyShots.enabledEntityCount() === ONE_ENEMY_SHOT, "an invulnerable ship ignores spitter projectiles");
    bombAndStep(driver);
    expect(enemyShots.enabledEntityCount() === 0, "a bomb clears spitter projectiles");

    spawnAt(world, enemyPrefabEndingWith(config, ARMOURED_PREFAB_SUFFIX), sideX, shipY);
    driver.step();
    const target = armouredEnemy(world);
    if (target === undefined) {
        expect(false, "an armoured enemy spawned for the armour check");
    } else {
        const armour = target.enemy.armour, hitPointsBefore = target.enemy.hitPoints;
        spawnAt(world, config.weapon.bullet, target.x, target.y).rootComponent(Bullet).remainingDamage = armour + ONE_DAMAGE_THROUGH_ARMOUR;
        driver.step(SPAWN_AND_ACT_FRAMES);
        const hitPointsAfterHit = target.enemy.hitPoints;
        const moved = armouredEnemy(world) ?? target;
        spawnAt(world, config.weapon.bullet, moved.x, moved.y).rootComponent(Bullet).remainingDamage = armour;
        driver.step(SPAWN_AND_ACT_FRAMES);
        expect(hitPointsAfterHit === hitPointsBefore - ONE_DAMAGE_THROUGH_ARMOUR,
            `armour ${armour} turns a ${armour + ONE_DAMAGE_THROUGH_ARMOUR}-damage bullet into ${hitPointsBefore - hitPointsAfterHit} damage`);
        expect(target.enemy.hitPoints === hitPointsAfterHit - MIN_HIT_DAMAGE,
            `a ${armour}-damage bullet still deals ${hitPointsAfterHit - target.enemy.hitPoints} damage to armour ${armour}`);
    }
    bombAndStep(driver);

    const brutePrefab = enemyPrefabEndingWith(config, BRUTE_PREFAB_SUFFIX);
    const bruteHitPoints = spawner.templateOf(brutePrefab).rootComponentDefaults(Enemy)?.hitPoints ?? NO_HIT_POINTS;
    spawnAt(world, brutePrefab, sideX, shipY);
    spawnAt(world, brutePrefab, sideX, shipY);
    const needleBullet = spawnAt(world, config.weapon.needleBullet, sideX, shipY);
    needleBullet.rootComponent(Bullet).remainingDamage = NEEDLE_TEST_DAMAGE;
    const needle = new Needle();
    needle.damageLossPerHit = NEEDLE_TEST_LOSS_PER_HIT;
    commandBufferOf(world).addComponent(needleBullet.root, needle);
    driver.step(SPAWN_AND_ACT_FRAMES + NEEDLE_LINGER_FRAMES);
    const remainingHitPoints: number[] = [];
    new EntityQuery(world, [Enemy]).stream({read: {enemy: Enemy}}).forEach(({enemy}) => {
        remainingHitPoints.push(enemy.hitPoints);
    });
    remainingHitPoints.sort((a, b) => a - b);
    const expectedHitPoints = [bruteHitPoints - NEEDLE_TEST_DAMAGE, bruteHitPoints - NEEDLE_TEST_DAMAGE + NEEDLE_TEST_LOSS_PER_HIT];
    expect(JSON.stringify(remainingHitPoints) === JSON.stringify(expectedHitPoints),
        `a lingering needle hits each of two overlapping enemies exactly once (hit points ${remainingHitPoints.join(", ")}, expected ${expectedHitPoints.join(", ")})`);
    bombAndStep(driver);

    const ricochetIndex = config.augments.list.findIndex(augment => augment.ricochetBouncesAdded > 0);
    state.phase = SwarmPhase.Choosing;
    state.augmentChoices = [ricochetIndex];
    driver.tap(CHOICE_KEYS[FIRST_CHOICE]);
    driver.step();
    const bouncing = new EntityQuery(world, [Ricochet, Velocity, LocalPosition]);
    driver.hold([Key.Right]);
    driver.step(FIRE_FRAMES);
    driver.hold(NO_KEYS);
    expect(ricochetIndex >= FIRST_CHOICE && bouncing.enabledEntityCount() > 0, `after ${config.augments.list[ricochetIndex]?.name} fired bullets carry a ricochet`);
    driver.step(SETTLE_FRAMES);
    const arena = world.resources.get(SwarmArena);
    const edgeBullet = spawnAt(world, config.weapon.bullet, arena.halfWidthUnits - EDGE_INSET_UNITS, shipY);
    edgeBullet.rootComponent(Velocity).xUnitsPerSecond = RICOCHET_TEST_SPEED_UNITS_PER_SECOND;
    const ricochet = new Ricochet();
    ricochet.remainingBounces = ONE_BOUNCE;
    commandBufferOf(world).addComponent(edgeBullet.root, ricochet);
    driver.step(SPAWN_AND_ACT_FRAMES);
    let bounced = false;
    bouncing.stream({read: {ricochet: Ricochet, velocity: Velocity, position: LocalPosition}}).forEach(({ricochet: candidate, velocity, position}) => {
        if (candidate.remainingBounces === NO_BOUNCES_LEFT && velocity.xUnitsPerSecond < 0 && position.x <= arena.halfWidthUnits) bounced = true;
    });
    expect(bounced, "a ricochet bullet bounces off the arena edge and spends its bounce");
    state.intermissionRemainingMs = config.waves.intermissionMs;
}

function median(values: readonly number[]): number {
    const sorted = [...values].sort((a, b) => a - b);
    return sorted[Math.floor(sorted.length * HALF)];
}

function projectPlatform(): MemoryPlatform {
    return new MemoryPlatform({fileSource: seededSwarmFiles(nodePlatform().files, SEED)});
}

async function runOnCells(): Promise<void> {
    log("--- Swarm on cells");
    const terminal = new MemoryTerminal(TERMINAL_SIZE);
    const screen = new TerminalScreen(TERMINAL_SIZE.columns, TERMINAL_SIZE.rows);
    const platform = projectPlatform();
    const world = new App({platform}).createDebugWorld();
    const presenter = new AnsiCellPresenter(terminal);
    await startCellsDemo(world, presenter, SWARM_PROJECT);
    const driver = new SwarmDriver(world, () => {
        screen.write(terminal.text());
        terminal.clear();
    });
    const state = driver.state;
    const config = world.resources.get(SwarmConfig);
    const startLives = config.ship.startLives, startBombs = config.bomb.startBombs, bombRadiusUnits = config.bomb.radiusUnits;
    const perfWaveEnemies = config.waves.enemyCount.valueAt(PERF_WAVE - config.waves.firstWave);

    driver.step(SETTLE_FRAMES);
    expect(state.phase === SwarmPhase.Title, "the game opens on the title screen");
    expect(screen.text().includes("press ENTER to start"), "the title screen is drawn as HUD text");

    driver.tap(Key.Enter);
    driver.step();
    await pendingWorkSettled();
    driver.step();
    expect(state.phase === SwarmPhase.Playing, `Enter starts a game (${state.phase})`);
    expect(state.score === 0 && state.wave === 1 && state.lives === startLives && state.bombs === startBombs,
        `a new game starts at score 0, wave 1, ${startLives} lives, ${startBombs} bombs`);
    expect(screen.text().includes(`SCORE 0   WAVE 1   LIVES ${startLives}   BOMBS ${startBombs}`), "the HUD shows score, wave, lives and bombs");
    expect(screen.text().includes("W A V E   1"), "the wave banner shows before the first wave");

    const hit = driver.runUntil(() => state.lives < startLives, () => driver.hold(NO_KEYS));
    expect(hit && state.lives === startLives - 1, `enemy contact costs one life (${state.lives} left)`);
    expect(state.invulnerableRemainingMs > 0, "losing a life makes the ship invulnerable");
    expect(driver.effectCount() > 0, "losing a life plays the ship hit animation");
    let overlapsWhileInvulnerable = 0;
    driver.runUntil(() => state.invulnerableRemainingMs <= FRAME_MS, () => driver.ramNearest(), () => {
        if (driver.enemiesTouchingShip() > 0) overlapsWhileInvulnerable++;
    });
    driver.hold(NO_KEYS);
    expect(overlapsWhileInvulnerable > 0, `the invulnerable ship rammed enemies (${overlapsWhileInvulnerable} frames touching)`);
    expect(state.lives === startLives - 1, `invulnerability prevented further hits (${state.lives} lives)`);

    state.lives = SAFE_LIVES;
    const killsBeforeFiring = state.kills, scoreBeforeFiring = state.score;
    let bulletsSeen = 0;
    const killed = driver.runUntil(() => state.kills > killsBeforeFiring, () => driver.aimAtNearest(), () => {
        bulletsSeen = Math.max(bulletsSeen, driver.bulletCount());
    });
    expect(bulletsSeen > 0, `holding an arrow fires bullets (up to ${bulletsSeen} in flight)`);
    expect(killed && state.score > scoreBeforeFiring, `firing kills enemies and the score rises (${state.kills} kills, score ${state.score})`);

    const cleared = driver.runUntil(() => state.wave === SECOND_WAVE, () => driver.aimAtNearest());
    driver.hold(NO_KEYS);
    expect(cleared && driver.enemyCount() === 0, `clearing wave 1 advances to wave ${state.wave}`);
    driver.step();
    expect(screen.text().includes(`W A V E   ${SECOND_WAVE}`), "the wave banner announces the next wave");

    const gathered = driver.runUntil(() => driver.enemiesWithin(bombRadiusUnits) >= MIN_BOMB_TARGETS, () => driver.hold(NO_KEYS));
    const bombsBefore = state.bombs, killsBefore = state.kills, near = driver.enemiesWithin(bombRadiusUnits);
    driver.tap(Key.Space);
    driver.step();
    expect(gathered, `enemies gathered within the bomb radius (${near})`);
    expect(state.bombs === bombsBefore - 1, `the bomb used a charge (${bombsBefore} -> ${state.bombs})`);
    expect(driver.enemiesWithin(bombRadiusUnits) === 0 && state.kills >= killsBefore + near,
        `the bomb cleared every enemy within its radius (${state.kills - killsBefore} killed)`);
    const baseRing = bombEffectFor(config.effects.bomb, bombRadiusUnits);
    expect(driver.effectsOf(baseRing.prefab).length > 0, `the bomb plays the ${baseRing.radiusUnits}-unit shockwave ring`);
    const effectsFinished = driver.runUntil(() => driver.effectCount() === 0, () => driver.hold(NO_KEYS));
    expect(effectsFinished, "effect animations remove themselves after their last frame");

    state.lives = LAST_LIFE;
    const over = driver.runUntil(() => state.phase === SwarmPhase.GameOver, () => driver.hold(NO_KEYS));
    driver.step();
    expect(over && state.lives === 0, "losing the last life ends the game");
    expect(driver.shipOpacity() === HIDDEN_OPACITY && driver.effectCount() > 0, "the ship is hidden and its destruction animation plays in its place");
    expect(screen.text().includes("GAME OVER") && screen.text().includes("press R to restart"), "the game over screen is drawn as HUD text");

    driver.tap(Key.R);
    driver.step(RESTART_FRAMES);
    expect(state.phase === SwarmPhase.Playing, `R restarts (${state.phase})`);
    expect(state.score === 0 && state.kills === 0 && state.wave === 1 && state.lives === startLives && state.bombs === startBombs,
        "the restarted game has fresh state");
    expect(driver.enemyCount() === 0 && driver.bulletCount() === 0 && driver.effectCount() === 0,
        "restarting cleared every enemy, bullet and effect");

    const augments = config.augments;
    const loadout = world.resources.get(ShipLoadout);
    driver.runUntil(() => state.waveEnemyTarget > 0, () => driver.hold(NO_KEYS));
    state.wave = augments.everyWaves;
    state.lives = SAFE_LIVES;
    const offered = driver.runUntil(() => state.phase === SwarmPhase.Choosing, () => driver.aimAtNearest());
    driver.hold(NO_KEYS);
    driver.step();
    const choices = [...state.augmentChoices];
    expect(offered && choices.length === augments.choices && new Set(choices).size === choices.length,
        `clearing wave ${augments.everyWaves} offers ${augments.choices} distinct augments (${choices.map(index => augments.list[index].name).join(", ")})`);
    expect(choices.every(index => screen.text().includes(augments.list[index].name) && screen.text().includes(augments.list[index].downside)),
        "the banner lists each offered augment with its upside and downside");
    const pausedIntermissionMs = state.intermissionRemainingMs;
    driver.step(SETTLE_FRAMES);
    expect(state.phase === SwarmPhase.Choosing && state.intermissionRemainingMs === pausedIntermissionMs && driver.enemyCount() === 0,
        "choosing an augment holds the intermission and spawns no enemies");
    const pickedChoice = Math.max(FIRST_CHOICE, choices.findIndex(index => augments.list[index].fireRateMultiplier !== UNSCALED));
    const picked = augments.list[choices[pickedChoice]];
    const before = loadoutSnapshot(loadout);
    driver.tap(CHOICE_KEYS[pickedChoice]);
    driver.step();
    expect(state.phase === SwarmPhase.Playing && state.augmentPicks[choices[pickedChoice]] === ONE_PICK,
        `pressing ${pickedChoice + FIRST_CHOICE_NUMBER} picks ${picked.name} and resumes the intermission`);
    expect(appliesAugment(before, loadoutSnapshot(loadout), picked, config.weapon.minBulletDamage),
        `${picked.name} changes the loadout (fire rate ${before.fireRateShotsPerSecond} -> ${loadout.fireRateShotsPerSecond})`);
    expect(driver.effectsOf(config.effects.augmentPicked).length > 0, "picking an augment plays the pick burst on the ship");
    driver.step();
    expect(screen.text().includes(`${picked.tag} x${ONE_PICK}`), `the HUD lists the owned augment (${picked.tag} x${ONE_PICK})`);
    const shipXBeforeMoving = state.shipX;
    driver.hold([Key.D]);
    driver.step(FOLLOW_FRAMES);
    driver.hold(NO_KEYS);
    const burst = driver.effectsOf(config.effects.augmentPicked)[FIRST_FRAME];
    expect(burst !== undefined && state.shipX !== shipXBeforeMoving && Math.abs(burst.x - state.shipX) < POSITION_TOLERANCE_UNITS && Math.abs(burst.y - state.shipY) < POSITION_TOLERANCE_UNITS,
        `the pick burst follows the moving ship (burst x ${burst?.x.toFixed(MS_DECIMALS)}, ship x ${state.shipX.toFixed(MS_DECIMALS)})`);

    const bigBangIndex = augments.list.findIndex(augment => augment.bombRadiusMultiplier !== UNSCALED);
    const baseBombVariant = bombEffectFor(config.effects.bomb, config.bomb.radiusUnits);
    state.phase = SwarmPhase.Choosing;
    state.augmentChoices = [bigBangIndex];
    driver.tap(CHOICE_KEYS[FIRST_CHOICE]);
    driver.step();
    const bigBangVariant = bombEffectFor(config.effects.bomb, loadout.bombRadiusUnits);
    state.bombs = ONE_BOMB;
    driver.tap(Key.Space);
    driver.step();
    expect(bigBangIndex >= FIRST_CHOICE && bigBangVariant !== baseBombVariant && driver.effectsOf(bigBangVariant.prefab).length > 0
        && driver.effectsOf(baseBombVariant.prefab).length === 0,
        `after ${augments.list[bigBangIndex]?.name} the bomb plays the ${bigBangVariant.radiusUnits}-unit ring instead of the ${baseBombVariant.radiusUnits}-unit one (radius ${loadout.bombRadiusUnits.toFixed(MS_DECIMALS)})`);
    driver.step(SETTLE_FRAMES);
    checkEnemyBehaviours(world, driver, config);

    expect(perfWaveEnemies >= PERF_MIN_WAVE_ENEMIES, `wave ${PERF_WAVE} sends ${perfWaveEnemies} enemies`);
    state.wave = PERF_WAVE;
    state.lives = SAFE_LIVES;
    driver.runUntil(() => state.waveEnemyTarget > 0 && state.waveEnemiesSpawned >= state.waveEnemyTarget * PERF_SPAWNED_FRACTION_BEFORE_MEASURING,
        () => driver.hold([Key.Right, Key.Up]));
    const stepTimesMs: number[] = [];
    for (let frame = 0; frame < PERF_MEASURED_FRAMES; frame++) {
        const started = performance.now();
        world.step(FRAME_MS);
        stepTimesMs.push(performance.now() - started);
        screen.write(terminal.text());
        terminal.clear();
    }
    const alive = driver.enemyCount();
    const meanMs = stepTimesMs.reduce((sum, value) => sum + value, 0) / stepTimesMs.length;
    const medianMs = median(stepTimesMs);
    log(`wave ${state.wave}: ${alive} enemies alive, ${world.enabledEntityCount} entities; step median ${medianMs.toFixed(MS_DECIMALS)} ms, `
        + `mean ${meanMs.toFixed(MS_DECIMALS)} ms, max ${Math.max(...stepTimesMs).toFixed(MS_DECIMALS)} ms (budget ${WAVE_10_STEP_BUDGET_MS} ms)`);
    expect(state.wave === PERF_WAVE && alive >= PERF_MIN_ENEMIES_ALIVE, `wave ${PERF_WAVE} fields thousands of enemies (${alive} alive)`);
    expect(medianMs < WAVE_10_STEP_BUDGET_MS, `a wave ${PERF_WAVE} step stays under ${WAVE_10_STEP_BUDGET_MS} ms (median ${medianMs.toFixed(MS_DECIMALS)} ms)`);
    expect(screen.text().includes(`WAVE ${PERF_WAVE}`) && screen.text().includes("FPS"), "the HUD shows the wave and FPS during the swarm");

    driver.hold(NO_KEYS);
    driver.tap(Key.Escape);
    driver.step();
    expect(platform.quitCount === 1, "Esc stops the world and quits the platform");
}

function rgbAt(frame: PixelFrame, index: number): number {
    const i = index * RGBA_BYTES_PER_PIXEL;
    return (frame.rgba[i] << RED_SHIFT) | (frame.rgba[i + 1] << GREEN_SHIFT) | frame.rgba[i + 2];
}

function pixelsMatching(frame: PixelFrame, firstRow: number, lastRow: number, matches: (rgb: number) => boolean): number {
    let count = 0;
    for (let index = firstRow * frame.widthPx; index < lastRow * frame.widthPx; index++) if (matches(rgbAt(frame, index))) count++;
    return count;
}

async function runOnPixels(): Promise<void> {
    log("--- Swarm on pixels");
    const presenter = new MemoryPixelPresenter(PIXEL_SIZE);
    const platform = projectPlatform();
    const world = new App({platform}).createDebugWorld();
    await startPixelsDemo(world, presenter, SWARM_PROJECT);
    const driver = new SwarmDriver(world, () => presenter.frames.splice(0, presenter.frames.length - KEEP_LAST_FRAME));
    const isPainted = (rgb: number) => rgb !== BACKGROUND_RGB;
    const swarmerRgb = swarmerColorOf(world);
    const isSwarmer = (rgb: number) => rgb === swarmerRgb;

    driver.step(SETTLE_FRAMES);
    const title = presenter.lastFrame!;
    expect(title.widthPx === PIXEL_SIZE.widthPx && title.heightPx === PIXEL_SIZE.heightPx, "the pixel frame has the presenter's size");
    expect(pixelsMatching(title, 0, title.heightPx, isPainted) > 0, "the title screen paints pixels");

    driver.tap(Key.Enter);
    driver.step();
    await pendingWorkSettled();
    const swarmersVisible = driver.runUntil(() => pixelsMatching(presenter.lastFrame!, 0, PIXEL_SIZE.heightPx, isSwarmer) > 0, () => driver.hold(NO_KEYS));
    const playing = presenter.lastFrame!;
    expect(swarmersVisible, `swarmers are drawn in their colour (${pixelsMatching(playing, 0, playing.heightPx, isSwarmer)} px)`);
    expect(pixelsMatching(playing, 0, HUD_BAND_PX, isPainted) > 0, "the HUD text paints the top band");
    expect(pixelsMatching(playing, HUD_BAND_PX, playing.heightPx, isPainted) > 0, "the playfield paints non-background pixels");

    driver.tap(Key.Escape);
    driver.step();
    expect(platform.quitCount === 1, "Esc quits on pixels too");
}

async function main(): Promise<void> {
    await runOnCells();
    await runOnPixels();
    expect(errors.length === 0, `no errors logged${errors.length > 0 ? ": " + errors.join(" | ") : ""}`);
    consoleOverride.removeConsoleEventListener(errorRecorder);

    if (failures > 0) {
        console.error(`${failures} swarm integration failures`);
        process.exit(1);
    }
    log("swarm integration test OK");
}

void main();
