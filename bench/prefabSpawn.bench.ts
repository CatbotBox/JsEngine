import * as os from "node:os";
import {Component, EntityCommandBufferSystem, World} from "../src/engine/core";
import type {Entity, EntityCommandBuffer} from "../src/engine/core";
import {Mulberry32Random} from "../src/engine/math/randomSource";
import type {RandomSource} from "../src/engine/math/randomSource";
import {Lifetime, Velocity} from "../src/engine/motion";
import {Color, RenderBounds} from "../src/engine/rendering";
import {Sprite, SpritePatternColor, spritePatternImage} from "../src/engine/rendering/2d";
import {ComponentSchemaRegistry, parseSceneDocument, platformSceneAssetLoader, PrefabAsset, prefabSpawnerOf, registerEngineComponentSchemas} from "../src/engine/scene";
import type {PrefabSpawner} from "../src/engine/scene";
import {LocalPosition, LocalToWorld} from "../src/engine/translation";
import {nodePlatform} from "../src/hosts/terminal";
import {formatMs, median} from "./_harness";
import {detectGc, parseRounds, runtimeLabel} from "./benchRuntime";
import type {GcMode} from "./benchRuntime";

class Spark extends Component {
}

const SPARK_NAME = "spark";
const SPARK_DEPTH = 2;
const SPARK_ROW = "#";
const SPARK_CHAR = "#";
const SPARK_PATTERN_RGB = Color.hex("#ffffff");
const SPARK_TINTS = [Color.hex("#ffd040"), Color.hex("#ff8020"), Color.hex("#ffffff")];
const SPARKS_PER_BOMB = 240;
const BOMBS_PER_SAMPLE = 250;
const US_PER_MS = 1000;
const RANDOM_SEED = 20261124;
const MIN_LIFETIME_MS = 300;
const MAX_LIFETIME_MS = 600;
const REACH_UNITS = 30;
const MS_PER_SECOND = 1000;
const FULL_TURN_RAD = 2 * Math.PI;
const SPARK_PREFAB = {format: "jsengine-scene", version: 3, entities: [{id: 1, name: SPARK_NAME, enabled: true, components: {
    LocalPosition: {xyz: [0, 0, SPARK_DEPTH]}, Sprite: {image: {rows: [SPARK_ROW], palette: [{char: SPARK_CHAR, rgb: "#ffffff"}]}, tint: "#ffffff", opacity: 1}, LocalToWorld: {}, RenderBounds: {},
    Lifetime: {durationMs: MAX_LIFETIME_MS, remainingMs: MAX_LIFETIME_MS}, Spark: {}, Velocity: {xUnitsPerSecond: 0, yUnitsPerSecond: 0, zUnitsPerSecond: 0},
}}]};
const SPARK_IMAGE = spritePatternImage([SPARK_ROW], [new SpritePatternColor(SPARK_CHAR, SPARK_PATTERN_RGB)]);

interface Fixture {
    readonly world: World;
    readonly buffer: EntityCommandBuffer;
    readonly spawner: PrefabSpawner;
    readonly prefab: PrefabAsset;
    readonly spawned: Entity[];
    readonly random: RandomSource;
}

type SparkSpawn = (fixture: Fixture, x: number, y: number) => void;

interface Scenario {
    readonly name: string;
    readonly spawn: SparkSpawn;
    readonly playsBack: boolean;
}

function between(fixture: Fixture, min: number, max: number): number {
    return min + fixture.random.next() * (max - min);
}

function tintOf(fixture: Fixture): Color {
    return SPARK_TINTS[Math.floor(fixture.random.next() * SPARK_TINTS.length)];
}

const handBuiltSpark: SparkSpawn = (fixture, x, y) => {
    const angle = fixture.random.next() * FULL_TURN_RAD;
    const lifetimeMs = between(fixture, MIN_LIFETIME_MS, MAX_LIFETIME_MS);
    const speed = REACH_UNITS * MS_PER_SECOND / lifetimeMs;
    const velocity = new Velocity();
    velocity.xUnitsPerSecond = Math.cos(angle) * speed;
    velocity.yUnitsPerSecond = Math.sin(angle) * speed;
    const lifetime = new Lifetime();
    lifetime.durationMs = lifetimeMs;
    lifetime.remainingMs = lifetimeMs;
    fixture.spawned.push(fixture.buffer.createEntity(SPARK_NAME, [
        new LocalPosition(x, y, SPARK_DEPTH),
        new Sprite(SPARK_IMAGE, tintOf(fixture)),
        new LocalToWorld(),
        new RenderBounds(),
        lifetime,
        new Spark(),
        velocity,
    ]));
};

const prefabSpark: SparkSpawn = (fixture, x, y) => {
    const angle = fixture.random.next() * FULL_TURN_RAD;
    const lifetimeMs = between(fixture, MIN_LIFETIME_MS, MAX_LIFETIME_MS);
    const speed = REACH_UNITS * MS_PER_SECOND / lifetimeMs;
    const spark = fixture.spawner.spawn(fixture.buffer, fixture.prefab);
    const velocity = spark.rootComponent(Velocity);
    velocity.xUnitsPerSecond = Math.cos(angle) * speed;
    velocity.yUnitsPerSecond = Math.sin(angle) * speed;
    const lifetime = spark.rootComponent(Lifetime);
    lifetime.durationMs = lifetimeMs;
    lifetime.remainingMs = lifetimeMs;
    spark.rootComponent(Sprite).tint = tintOf(fixture);
    const position = spark.rootComponent(LocalPosition);
    position.x = x;
    position.y = y;
    fixture.spawned.push(spark.root);
};

const scenarios: Scenario[] = [
    {name: "queue 240 sparks, hand-built", spawn: handBuiltSpark, playsBack: false},
    {name: "queue 240 sparks, prefab", spawn: prefabSpark, playsBack: false},
    {name: "queue + playback, hand-built", spawn: handBuiltSpark, playsBack: true},
    {name: "queue + playback, prefab", spawn: prefabSpark, playsBack: true},
];

const PAIRS: readonly (readonly [number, number])[] = [[0, 1], [2, 3]];

function newFixture(): Fixture {
    const platform = nodePlatform();
    const world = new World({platform});
    const registry = new ComponentSchemaRegistry();
    registerEngineComponentSchemas(registry);
    registry.registerGeneratedComponent(Spark, "Spark", []);
    const assets = platformSceneAssetLoader({files: platform.files, inflate: platform.inflate});
    const spawner = prefabSpawnerOf(world, registry, assets);
    const prefab = new PrefabAsset(SPARK_NAME, parseSceneDocument(SPARK_PREFAB));
    spawner.templateOf(prefab);
    const buffer = world.getOrCreateSystem(EntityCommandBufferSystem).getEntityCommandBuffer();
    return {world, buffer, spawner, prefab, spawned: [], random: new Mulberry32Random(RANDOM_SEED)};
}

function clearBomb(fixture: Fixture, playedBack: boolean): void {
    const em = fixture.world.entityManager;
    if (playedBack) {
        for (const entity of fixture.spawned) em.destroyEntity(entity);
    } else {
        fixture.buffer.discard();
    }
    fixture.spawned.length = 0;
}

function verifyBomb(fixture: Fixture, scenario: Scenario): void {
    if (fixture.spawned.length !== SPARKS_PER_BOMB) throw new Error(`${scenario.name}: queued ${fixture.spawned.length} sparks, expected ${SPARKS_PER_BOMB}`);
    if (!scenario.playsBack) return;
    const enabled = fixture.world.enabledEntityCount;
    if (enabled !== SPARKS_PER_BOMB) throw new Error(`${scenario.name}: ${enabled} entities after playback, expected ${SPARKS_PER_BOMB}`);
}

function sample(scenario: Scenario, gc: GcMode): number {
    const fixture = newFixture();
    gc.collect();
    let total = 0;
    for (let bomb = 0; bomb < BOMBS_PER_SAMPLE; bomb++) {
        const x = bomb, y = -bomb;
        const t0 = performance.now();
        for (let i = 0; i < SPARKS_PER_BOMB; i++) scenario.spawn(fixture, x, y);
        if (scenario.playsBack) fixture.buffer.playback(fixture.world.entityManager);
        total += performance.now() - t0;
        verifyBomb(fixture, scenario);
        clearBomb(fixture, scenario.playsBack);
    }
    return total / BOMBS_PER_SAMPLE;
}

function main(): void {
    const rounds = parseRounds();
    const gc = detectGc();
    const cpu = os.cpus()[0]?.model.trim() ?? "unknown cpu";

    console.log(`prefab spawn bench | ${runtimeLabel()} | ${os.platform()} ${os.arch()} | ${cpu}`);
    console.log(`spark prefab, ${SPARKS_PER_BOMB} sparks per bomb, ${BOMBS_PER_SAMPLE} bombs per sample`);
    console.log(`rounds: ${rounds} (+1 warm-up), interleaved | gc: ${gc.label}`);
    console.log("");

    for (const scenario of scenarios) sample(scenario, gc);

    const samples: number[][] = scenarios.map(() => []);
    for (let r = 0; r < rounds; r++) {
        for (let s = 0; s < scenarios.length; s++) samples[s].push(sample(scenarios[s], gc));
    }

    const nameWidth = Math.max(...scenarios.map(s => s.name.length)) + 2;
    console.log("scenario".padEnd(nameWidth) + " ms/bomb     min     max   per spark");
    const medians = samples.map(median);
    for (let s = 0; s < scenarios.length; s++) {
        const xs = samples[s];
        const perSparkUs = (medians[s] * US_PER_MS / SPARKS_PER_BOMB).toFixed(3);
        console.log(`${scenarios[s].name.padEnd(nameWidth)}   ${formatMs(medians[s])} ${formatMs(Math.min(...xs))} ${formatMs(Math.max(...xs))}   ${perSparkUs} us`);
    }
    console.log("");
    for (const [handBuilt, prefab] of PAIRS) {
        console.log(`${scenarios[prefab].name} / ${scenarios[handBuilt].name}: ${(medians[prefab] / medians[handBuilt]).toFixed(2)}x`);
    }
}

main();
