import {BeforeTranslationSystemGroup, commandBufferOf, System} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";
import {FULL_TURN_RAD, MS_PER_SECOND, Quaternions, seededRandomOf, Vec} from "@jsengine/engine/math";
import {RenderMesh} from "@jsengine/engine/rendering/3d";
import {PrefabSpawner, requirePrefab} from "@jsengine/engine/scene";
import {LocalPosition, LocalRotation, LocalScale} from "@jsengine/engine/translation";
import {Sparkle} from "./components";
import {sparkleCountOf} from "./effectsLevel";
import {MARBLE_CONFIG_FILE} from "./sceneFlow";
import {MarbleConfig, MarblePhase, MarbleState, SparkleShape} from "../generated/config";
import type {SparkleBurst} from "../generated/config";

const SPARKLE_PREFAB_FIELD = "MarbleConfig.sparkles.prefab";
const EXPIRED_MS = 0;
const NO_SIZE = 0;
const NO_COLORS = 0;
const ACROSS = 0;
const UPWARD = 1;
const UP_AXIS = Vec.alloc3(ACROSS, UPWARD, ACROSS);
const SPARKLE_ROWS = {write: {sparkle: Sparkle, position: LocalPosition, scale: LocalScale}};
const WITH_ENTITIES = {includeEntity: true} as const;

export interface BurstOrigin {
    readonly xUnits: number;
    readonly yUnits: number;
    readonly zUnits: number;
}

function headingRad(burst: SparkleBurst, index: number, count: number, randomTurn: number): number {
    return burst.shape === SparkleShape.Ring ? FULL_TURN_RAD * index / count : FULL_TURN_RAD * randomTurn;
}

export function spawnSparkles(world: World, burst: SparkleBurst, origin: BurstOrigin): void {
    const settings = world.resources.get(MarbleConfig).sparkles, random = seededRandomOf(world, settings.seed);
    const prefab = requirePrefab(settings.prefab, SPARKLE_PREFAB_FIELD, MARBLE_CONFIG_FILE);
    const spawner = world.resources.get(PrefabSpawner), buffer = commandBufferOf(world), colors = burst.colors, count = sparkleCountOf(world, burst);
    for (let i = 0; i < count; i++) {
        const heading = headingRad(burst, i, count, random.next()), speed = random.between(burst.minSpeedUnitsPerSecond, burst.maxSpeedUnitsPerSecond);
        const lifetimeMs = random.between(burst.minLifetimeMs, burst.maxLifetimeMs), size = random.between(burst.minSizeUnits, burst.maxSizeUnits);
        const spawned = spawner.spawn(buffer, prefab), sparkle = spawned.rootComponent(Sparkle);
        sparkle.xUnitsPerSecond = Math.cos(heading) * speed;
        sparkle.yUnitsPerSecond = random.between(burst.minUpSpeedUnitsPerSecond, burst.maxUpSpeedUnitsPerSecond);
        sparkle.zUnitsPerSecond = Math.sin(heading) * speed;
        sparkle.sizeUnits = size;
        sparkle.lifetimeMs = sparkle.remainingMs = lifetimeMs;
        Vec.set3(spawned.rootComponent(LocalPosition).xyz, origin.xUnits, origin.yUnits, origin.zUnits);
        Vec.set3(spawned.rootComponent(LocalScale).xyz, size, size, size);
        Quaternions.qFromAxisAngleInto(spawned.rootComponent(LocalRotation).xyzw, UP_AXIS, FULL_TURN_RAD * random.next());
        if (colors.length > NO_COLORS) spawned.rootComponent(RenderMesh).color = colors[random.indexBelow(colors.length)];
    }
}

export class SparkleSystem extends System {
    private readonly sparkles = this.createEntityQuery([Sparkle, LocalPosition, LocalScale]);

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(MarbleConfig);
        this.requireResourceForUpdate(MarbleState);
        this.requireAnyForUpdate(this.sparkles);
    }

    onUpdate(): void {
        const buffer = commandBufferOf(this.world);
        if (this.world.resources.get(MarbleState).phase === MarblePhase.Loading) {
            buffer.destroyQuery(this.sparkles);
            return;
        }
        const deltaMs = this.world.time.deltaTimeMs, seconds = deltaMs / MS_PER_SECOND;
        const fall = this.world.resources.get(MarbleConfig).sparkles.gravityUnitsPerSecondSquared * seconds;
        this.sparkles.stream(SPARKLE_ROWS, WITH_ENTITIES).consume(({entity, sparkle, position, scale}) => {
            sparkle.remainingMs -= deltaMs;
            if (sparkle.remainingMs <= EXPIRED_MS) {
                buffer.destroyEntity(entity);
                return;
            }
            sparkle.yUnitsPerSecond -= fall;
            position.x += sparkle.xUnitsPerSecond * seconds;
            position.y += sparkle.yUnitsPerSecond * seconds;
            position.z += sparkle.zUnitsPerSecond * seconds;
            const size = Math.max(NO_SIZE, sparkle.sizeUnits * sparkle.remainingMs / sparkle.lifetimeMs);
            scale.x = scale.y = scale.z = size;
        });
    }
}
