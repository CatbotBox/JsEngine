import type {ColumnSpan} from "../core/entityQueryStream";
import type {EntityStreamOptions} from "../core/entityStreamOptions";
import {NetworkRoles} from "../core/networkRoles";
import {System} from "../core/system";
import {LocalPosition} from "../translation/localPosition";
import {GhostSendSystem} from "./ghostSendSystem";
import {GhostTeleport, NO_TELEPORTS} from "./ghostTeleport";
import {LagCompensated} from "./lagCompensated";
import {LagCompensationHistory} from "./lagCompensationHistory";
import {NetworkId} from "./networkId";
import {NetworkServer} from "./networkServer";
import {NO_QUANTIZE_STEP} from "./replicatedFieldLayout";
import {AfterPhysicsSystemGroup} from "../physics/afterPhysicsSystemGroup";
import {EntityCommandBufferSystem} from "../core/entityCommandBufferSystem";
import {TranslationSystemGroup} from "../translation/translationSystemGroup";
import {BeforeTranslationSystemGroup} from "../core/beforeTranslationSystemGroup";
import {TransformInterpolationCaptureSystem} from "../rendering/transformInterpolationCaptureSystem";
import type {SystemCtor} from "../core/system";

type RecordSpan = ColumnSpan<"position" | "teleport">;

const RECORD_SPANS = {read: {position: LocalPosition}, optional: {teleport: GhostTeleport}};
const INCLUDE_DISABLED = true;
const POSITION_X = 0;
const POSITION_Y = 1;
const POSITION_Z = 2;

function quantizedPosition(value: number, quantizeStep: number): number {
    return quantizeStep === NO_QUANTIZE_STEP ? value : Math.round(value / quantizeStep) * quantizeStep;
}

export class LagCompensationHistorySystem extends System {
    private readonly compensated = this.createEntityQuery([LagCompensated, NetworkId, LocalPosition]);
    private readonly recordOptions: EntityStreamOptions = {includeDisabled: INCLUDE_DISABLED};
    private history: LagCompensationHistory | undefined;
    private quantizeStep = NO_QUANTIZE_STEP;

    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [BeforeTranslationSystemGroup, TranslationSystemGroup, AfterPhysicsSystemGroup, GhostSendSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [TransformInterpolationCaptureSystem, EntityCommandBufferSystem];
    }

    protected override onCreate(): void {
        this.requireResourceForUpdate(NetworkServer);
    }

    public onUpdate(): void {
        const resources = this.world.resources;
        const history = resources.getOrCreate(LagCompensationHistory);
        this.history = history;
        this.quantizeStep = resources.get(NetworkServer).replicationLayout.positionQuantizeStep;
        history.beginTick(this.world.time.tickCount);
        this.compensated.stream(RECORD_SPANS, this.recordOptions).consumeSpans(this.recordSpan);
        history.finishTick();
        this.history = undefined;
    }

    private readonly recordSpan = (span: RecordSpan): void => {
        const history = this.history!, step = this.quantizeStep, positions = span.cols.position!, teleports = span.stores.teleport, entities = span.entities, stride = LocalPosition.f32Width;
        for (let i = span.start; i < span.end; i++) {
            const p = i * stride;
            const teleportCount = teleports === undefined ? NO_TELEPORTS : (teleports.get(i) as GhostTeleport).count;
            history.record(
                entities[i],
                quantizedPosition(positions[p + POSITION_X], step),
                quantizedPosition(positions[p + POSITION_Y], step),
                quantizedPosition(positions[p + POSITION_Z], step),
                teleportCount,
            );
        }
    };
}

export const LAG_COMPENSATION_SYSTEMS: readonly SystemCtor<System>[] = [LagCompensationHistorySystem];
