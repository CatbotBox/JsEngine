import {createSystems, EntityCommandBufferSystem, EntityQuery, NetworkRoles, System} from "../core";
import type {Entity, World} from "../core";
import {resolveInputActions} from "../input/inputActionResolution";
import type {ResolvedInputActions} from "../input/inputActionResolution";
import {MotionSystem} from "../motion/motionSystem";
import {Velocity} from "../motion/velocity";
import {ActionInput, actionInputHeld} from "../network/actionInput";
import {Ghost} from "../network/ghost";
import {GhostOwner} from "../network/ghostOwner";
import {InterpolatedGhost} from "../network/interpolatedGhost";
import {NetworkId, NO_NETWORK_ID} from "../network/networkId";
import {PredictedGhost} from "../network/predictedGhost";
import {PredictedSimulationGroup} from "../network/predictedSimulationGroup";
import {PredictionTick} from "../network/predictionTick";
import {spawnGhost} from "../network/spawnGhost";
import {DataAssets} from "../scene/dataAssets";
import type {PrefabAsset} from "../scene/prefabAsset";
import {LocalPosition} from "../translation/localPosition";
import type {DeepReadonly} from "../util/tokenUtils";
import {PILOT_ACTIONS} from "./inputCommandRig";
import type {MemoryNetworkConditions} from "./memoryNetwork";
import {PredictionRig, ShipMoveSystem} from "./predictionRig";
import type {PredictingClient} from "./predictionRig";
import {BULLET_PREFAB_PATH} from "./replicationPrefabs";
import {PredictedMotionSystem} from "../network/predictedMotionSystem";
import type {SystemCtor} from "../core/system";

export const FIRE_INTERVAL_TICKS = 10;
export const BULLET_SPREAD_UNITS_PER_SECOND = 6;
export const SINGLE_BULLET = 1;

export interface BulletShot {
    readonly worldTick: number;
    readonly tick: number;
    readonly isResimulating: boolean;
    readonly attempted: number;
    readonly roots: readonly Entity[];
}

export interface Bullet {
    readonly entity: Entity;
    readonly id: number;
    readonly x: number;
    readonly y: number;
    readonly z: number;
    readonly yUnitsPerSecond: number;
    readonly isPredicted: boolean;
    readonly isInterpolated: boolean;
}

export interface FiringClient extends PredictingClient {
    readonly fire: BulletFireSystem;
}

interface ShipRow {
    readonly input: DeepReadonly<ActionInput>;
    readonly owner: DeepReadonly<GhostOwner>;
    readonly position: DeepReadonly<LocalPosition>;
}

const SHIP_ROWS = {read: {input: ActionInput, owner: GhostOwner, position: LocalPosition}};
const BULLET_ROWS = {read: {position: LocalPosition, velocity: Velocity}, optional: {id: NetworkId, predicted: PredictedGhost, interpolated: InterpolatedGhost}};
const INCLUDING_DISABLED = {includeDisabled: true};
const WITH_ENTITY_INCLUDING_DISABLED = {includeEntity: true, includeDisabled: true} as const;
const NO_TICK = -1;
const NO_REMAINDER = 0;

export class BulletFireSystem extends System {
    public readonly shots: BulletShot[] = [];
    public bulletsPerShot = SINGLE_BULLET;
    public fireIntervalTicks = FIRE_INTERVAL_TICKS;
    public refusedTick = NO_TICK;
    private readonly ships = this.createEntityQuery([ActionInput, GhostOwner, LocalPosition], [InterpolatedGhost]);
    private actions: ResolvedInputActions<typeof PILOT_ACTIONS> | undefined;
    private bullet: PrefabAsset | undefined;
    private prediction: PredictionTick | undefined;

    protected override systemGroup() {
        return PredictedSimulationGroup;
    }

    public override updateAfter(): readonly SystemCtor<System>[] {
        return [ShipMoveSystem];
    }

    public override updateBefore(): readonly SystemCtor<System>[] {
        return [PredictedMotionSystem];
    }

    protected override onCreate(): void {
        this.actions = resolveInputActions(this.world, PILOT_ACTIONS);
        this.bullet = this.world.resources.get(DataAssets).assets.loadPrefab(BULLET_PREFAB_PATH);
    }

    public onUpdate(): void {
        const prediction = this.world.resources.get(PredictionTick);
        if (prediction.tick % this.fireIntervalTicks !== NO_REMAINDER || prediction.tick === this.refusedTick) return;
        this.prediction = prediction;
        this.ships.stream(SHIP_ROWS, INCLUDING_DISABLED).consume(this.fire);
    }

    private readonly fire = ({input, owner, position}: ShipRow): void => {
        if (!actionInputHeld(input, this.actions!.fire)) return;
        const world = this.world, prediction = this.prediction!;
        const commands = world.getOrCreateSystem(EntityCommandBufferSystem).getEntityCommandBuffer();
        const roots: Entity[] = [];
        for (let b = 0; b < this.bulletsPerShot; b++) {
            const spawned = spawnGhost(world, commands, this.bullet!);
            if (spawned === undefined) continue;
            const bulletPosition = spawned.rootComponent(LocalPosition);
            bulletPosition.x = position.x;
            bulletPosition.z = position.z;
            spawned.rootComponent(Velocity).yUnitsPerSecond = b * BULLET_SPREAD_UNITS_PER_SECOND;
            spawned.rootComponent(GhostOwner).connectionId = owner.connectionId;
            roots.push(spawned.root);
        }
        this.shots.push({worldTick: world.time.tickCount, tick: prediction.tick, isResimulating: prediction.isResimulating, attempted: this.bulletsPerShot, roots});
    };

    public spawnedRoots(): Entity[] {
        return this.shots.flatMap(shot => shot.roots);
    }
}

export function bulletsIn(world: World): Bullet[] {
    const bullets: Bullet[] = [];
    const query = new EntityQuery(world, [Ghost, LocalPosition, Velocity]);
    query.stream(BULLET_ROWS, WITH_ENTITY_INCLUDING_DISABLED).consume(({entity, position, velocity, id, predicted, interpolated}) => {
        bullets.push({
            entity,
            id: id?.id ?? NO_NETWORK_ID,
            x: position.x,
            y: position.y,
            z: position.z,
            yUnitsPerSecond: velocity.yUnitsPerSecond,
            isPredicted: predicted !== undefined,
            isInterpolated: interpolated !== undefined,
        });
    });
    query.dispose();
    return bullets.sort((a, b) => a.id - b.id);
}

export class PredictedSpawnRig {
    public readonly prediction: PredictionRig;
    public readonly serverFire: BulletFireSystem;

    public constructor(conditions?: MemoryNetworkConditions) {
        this.prediction = new PredictionRig(conditions);
        const server = this.prediction.serverWorld;
        createSystems(server, [BulletFireSystem, MotionSystem], NetworkRoles.Server);
        this.serverFire = server.getOrCreateSystem(BulletFireSystem);
    }

    public get serverWorld(): World {
        return this.prediction.serverWorld;
    }

    public get serverTick(): number {
        return this.prediction.serverTick;
    }

    public addClient(): FiringClient {
        const client = this.prediction.addClient();
        const world = client.session.world;
        createSystems(world, [BulletFireSystem, MotionSystem], NetworkRoles.Client);
        return {...client, fire: world.getOrCreateSystem(BulletFireSystem)};
    }

    public tick(): void {
        this.prediction.tick();
    }

    public run(ticks: number): void {
        this.prediction.run(ticks);
    }
}
