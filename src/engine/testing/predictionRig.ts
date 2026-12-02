import {BeforeTranslationSystemGroup, createSystems, NetworkRoles, System} from "../core";
import type {World} from "../core";
import {resolveInputActions} from "../input/inputActionResolution";
import type {ResolvedInputActions} from "../input/inputActionResolution";
import {ActionInput, actionInputAxis} from "../network/actionInput";
import {localGhostOwnerOf} from "../network/localGhostOwner";
import {ClientInputCommands} from "../network/clientInputCommands";
import {GhostOwner} from "../network/ghostOwner";
import {InterpolatedGhost} from "../network/interpolatedGhost";
import {NetworkId, NO_NETWORK_ID} from "../network/networkId";
import {NetworkServer} from "../network/networkServer";
import {PredictedGhost} from "../network/predictedGhost";
import {PredictedSimulationGroup} from "../network/predictedSimulationGroup";
import {PredictionTick} from "../network/predictionTick";
import {Vec} from "../math/types/vec";
import {RenderingSystemGroup} from "../rendering/renderingSystemGroup";
import {LocalPosition} from "../translation/localPosition";
import {LocalToWorld} from "../translation/localToWorld";
import type {DeepReadonly} from "../util/tokenUtils";
import {PILOT_ACTIONS, pilotInputMap} from "./inputCommandRig";
import type {MemoryNetworkConditions} from "./memoryNetwork";
import type {ClientSession} from "./networkSessions";
import {ReplicationRig, spawnPrefab} from "./replicationRig";
import {Aim} from "./replicationComponents";
import {SHIP_PREFAB_PATH} from "./replicationPrefabs";
import {AfterPhysicsSystemGroup} from "../physics/afterPhysicsSystemGroup";
import {EntityCommandBufferSystem} from "../core/entityCommandBufferSystem";
import {InputCommandSendSystem} from "../network/inputCommandSendSystem";
import {PredictionCorrectionDrawSystem, PredictionCorrectionRestoreSystem} from "../network/predictionCorrectionSystems";
import {TranslationSystemGroup} from "../translation/translationSystemGroup";
import {GcSystem} from "../core/gcSystem";
import {TransformInterpolationCaptureSystem} from "../rendering/transformInterpolationCaptureSystem";
import type {SystemCtor} from "../core/system";
import {PredictedMotionSystem} from "../network/predictedMotionSystem";

export const SHIP_UNITS_PER_TICK = 0.5;
export const AIM_ANGLE_PER_TICK = 0.0173;
export const AIM_PERIOD_TICKS = 97;

export interface ShipStep {
    readonly worldTick: number;
    readonly tick: number;
    readonly isResimulating: boolean;
}

export interface ShipPosition {
    readonly x: number;
    readonly y: number;
    readonly z: number;
    readonly worldTick: number;
}

export interface DrawnOffset {
    readonly frame: number;
    readonly x: number;
    readonly y: number;
    readonly z: number;
}

export interface AdvanceRecord {
    readonly worldTick: number;
    readonly ticksAdvanced: number;
}

export interface PredictingClient {
    readonly session: ClientSession;
    readonly ships: ShipMoveSystem;
    readonly drawn: DrawnShipLog;
    readonly advances: AdvanceLog;
}

interface ShipRow {
    readonly input: DeepReadonly<ActionInput>;
    readonly position: LocalPosition;
    readonly id: DeepReadonly<NetworkId> | undefined;
    readonly aim: DeepReadonly<Aim> | undefined;
}

interface DrawnRow {
    readonly position: DeepReadonly<LocalPosition>;
    readonly localToWorld: DeepReadonly<LocalToWorld>;
}

const SHIP_ROWS = {read: {input: ActionInput}, write: {position: LocalPosition}, optional: {id: NetworkId, aim: Aim}};
const OWNED_AIM_ROWS = {read: {owner: GhostOwner}, write: {aim: Aim}};
const DRAWN_ROWS = {read: {position: LocalPosition, localToWorld: LocalToWorld}};
const INCLUDING_DISABLED = {includeDisabled: true};
const NO_TICK = 0;
const NO_PUSH_UNITS = 0;
const NO_AIM = 0;

export class ShipMoveSystem extends System {
    public readonly steps: ShipStep[] = [];
    public readonly touchedGhostIds = new Set<number>();
    private readonly positions = new Map<number, Map<number, ShipPosition>>();
    private readonly ships = this.createEntityQuery([ActionInput, LocalPosition], [InterpolatedGhost]);
    private actions: ResolvedInputActions<typeof PILOT_ACTIONS> | undefined;
    private tick = NO_TICK;

    protected override systemGroup() {
        return PredictedSimulationGroup;
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [PredictedMotionSystem];
    }

    protected override onCreate(): void {
        this.actions = resolveInputActions(this.world, PILOT_ACTIONS);
    }

    public positionsOf(ghostId: number): Map<number, ShipPosition> {
        let positions = this.positions.get(ghostId);
        if (positions === undefined) {
            positions = new Map();
            this.positions.set(ghostId, positions);
        }
        return positions;
    }

    public onUpdate(): void {
        const prediction = this.world.resources.get(PredictionTick);
        this.tick = prediction.tick;
        this.steps.push({worldTick: this.world.time.tickCount, tick: prediction.tick, isResimulating: prediction.isResimulating});
        this.ships.stream(SHIP_ROWS, INCLUDING_DISABLED).consume(this.move);
    }

    private readonly move = ({input, position, id, aim}: ShipRow): void => {
        const actions = this.actions!;
        position.x += actionInputAxis(input, actions.right, actions.left) * SHIP_UNITS_PER_TICK;
        position.z += aim?.angle ?? NO_AIM;
        const ghostId = id?.id ?? NO_NETWORK_ID;
        this.touchedGhostIds.add(ghostId);
        this.positionsOf(ghostId).set(this.tick, {x: position.x, y: position.y, z: position.z, worldTick: this.world.time.tickCount});
    };
}

export class ShipPusher extends System {
    public pushTick = NO_TICK;
    public pushUnits = NO_PUSH_UNITS;
    private readonly ships = this.createEntityQuery([GhostOwner, ActionInput, LocalPosition]);

    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    protected override systemGroup() {
        return PredictedSimulationGroup;
    }

    public override updateBefore(): readonly SystemCtor<System>[] {
        return [ShipMoveSystem, PredictedMotionSystem];
    }

    public onUpdate(): void {
        if (this.world.time.tickCount !== this.pushTick) return;
        this.ships.stream({write: {position: LocalPosition}}).consume(({position}) => {
            position.y += this.pushUnits;
        });
    }
}

export class ShipSpawner extends System {
    private readonly piloted = new Set<number>();

    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    public onUpdate(): void {
        const server = this.world.resources.tryGet(NetworkServer);
        if (server === undefined) return;
        const connections = server.connections;
        for (let i = 0; i < connections.length; i++) {
            const id = connections[i].id;
            if (this.piloted.has(id)) continue;
            this.piloted.add(id);
            spawnPrefab(this.world, SHIP_PREFAB_PATH).rootComponent(GhostOwner).connectionId = id;
        }
    }
}

export class AimWriter extends System {
    private readonly ships = this.createEntityQuery([GhostOwner, Aim], [InterpolatedGhost]);

    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    public override updateBefore(): readonly SystemCtor<System>[] {
        return [PredictedSimulationGroup];
    }

    public onUpdate(): void {
        const tick = this.world.time.tickCount, local = localGhostOwnerOf(this.world);
        this.ships.stream(OWNED_AIM_ROWS, INCLUDING_DISABLED).consume(({owner, aim}) => {
            if (owner.connectionId !== local) return;
            aim.angle = (tick % AIM_PERIOD_TICKS) * AIM_ANGLE_PER_TICK;
        });
    }
}

export class AdvanceLog extends System {
    public readonly records: AdvanceRecord[] = [];

    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [GcSystem, TranslationSystemGroup, AfterPhysicsSystemGroup];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [InputCommandSendSystem, TransformInterpolationCaptureSystem, EntityCommandBufferSystem];
    }

    public onUpdate(): void {
        const commands = this.world.resources.tryGet(ClientInputCommands);
        if (commands === undefined || !commands.hasPredictedTick) return;
        this.records.push({worldTick: this.world.time.tickCount, ticksAdvanced: commands.predictedTicksAdvanced});
    }
}

export class DrawnShipLog extends System {
    public readonly offsets: DrawnOffset[] = [];
    private readonly ships = this.createEntityQuery([PredictedGhost, LocalPosition, LocalToWorld]);

    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return RenderingSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [PredictionCorrectionDrawSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [PredictionCorrectionRestoreSystem];
    }

    public onUpdate(): void {
        const frame = this.world.time.frameCount;
        this.ships.stream(DRAWN_ROWS).consume(({position, localToWorld}: DrawnRow) => {
            const drawn = localToWorld.position;
            this.offsets.push({frame, x: Vec.x(drawn) - position.x, y: Vec.y(drawn) - position.y, z: Vec.z(drawn) - position.z});
        });
    }
}

export class PredictionRig {
    public readonly rig: ReplicationRig;
    public readonly serverShips: ShipMoveSystem;
    public readonly pusher: ShipPusher;

    public constructor(conditions?: MemoryNetworkConditions) {
        this.rig = new ReplicationRig(conditions);
        const server = this.rig.server.world;
        server.resources.insert(pilotInputMap());
        createSystems(server, [ShipSpawner, ShipPusher, ShipMoveSystem], NetworkRoles.Server);
        this.serverShips = server.getOrCreateSystem(ShipMoveSystem);
        this.pusher = server.getOrCreateSystem(ShipPusher);
    }

    public get serverWorld(): World {
        return this.rig.server.world;
    }

    public get serverTick(): number {
        return this.rig.server.world.time.tickCount;
    }

    public addClient(): PredictingClient {
        const session = this.rig.addClient();
        const world = session.world;
        world.resources.insert(pilotInputMap());
        createSystems(world, [AimWriter, ShipMoveSystem, AdvanceLog, DrawnShipLog], NetworkRoles.Client);
        return {
            session,
            ships: world.getOrCreateSystem(ShipMoveSystem),
            drawn: world.getOrCreateSystem(DrawnShipLog),
            advances: world.getOrCreateSystem(AdvanceLog),
        };
    }

    public tick(): void {
        this.rig.tick();
    }

    public run(ticks: number): void {
        this.rig.run(ticks);
    }
}
