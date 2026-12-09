import type {Entity} from "../core/entity";
import {Resource} from "../core/resource";
import {PREDICTION_HISTORY_CAPACITY_TICKS} from "./ghostPrediction";
import type {LagCompensatedPosition} from "./lagCompensatedPosition";

const NO_HISTORY_RECORD = -1;
const EMPTY_TICK = -1;
const NO_RECORDING_TICK = -1;
const RECORD_X = 0;
const RECORD_Y = 1;
const RECORD_Z = 2;
const RECORD_TELEPORT_COUNT = 3;
const RECORD_FLOATS = 4;
const NO_BLEND = 0;

class EntityHistory {
    public readonly ticks = new Float64Array(PREDICTION_HISTORY_CAPACITY_TICKS).fill(EMPTY_TICK);
    public readonly records = new Float64Array(PREDICTION_HISTORY_CAPACITY_TICKS * RECORD_FLOATS);
    public recordedTick = NO_RECORDING_TICK;

    public recordStartAt(tick: number): number {
        const slot = tick % PREDICTION_HISTORY_CAPACITY_TICKS;
        return this.ticks[slot] === tick ? slot * RECORD_FLOATS : NO_HISTORY_RECORD;
    }

    public record(tick: number, x: number, y: number, z: number, teleportCount: number): void {
        const slot = tick % PREDICTION_HISTORY_CAPACITY_TICKS, start = slot * RECORD_FLOATS, records = this.records;
        this.ticks[slot] = tick;
        records[start + RECORD_X] = x;
        records[start + RECORD_Y] = y;
        records[start + RECORD_Z] = z;
        records[start + RECORD_TELEPORT_COUNT] = teleportCount;
        this.recordedTick = tick;
    }
}

export class LagCompensationHistory extends Resource {
    private readonly histories = new Map<Entity, EntityHistory>();
    private recordingTick = NO_RECORDING_TICK;
    private readonly dropUnrecorded = (history: EntityHistory, entity: Entity): void => {
        if (history.recordedTick !== this.recordingTick) this.histories.delete(entity);
    };

    public get entityCount(): number {
        return this.histories.size;
    }

    public beginTick(tick: number): void {
        this.recordingTick = tick;
    }

    public record(entity: Entity, x: number, y: number, z: number, teleportCount: number): void {
        let history = this.histories.get(entity);
        if (history === undefined) {
            history = new EntityHistory();
            this.histories.set(entity, history);
        }
        history.record(this.recordingTick, x, y, z, teleportCount);
    }

    public finishTick(): void {
        this.histories.forEach(this.dropUnrecorded);
    }

    public positionAt(entity: Entity, viewTick: number, ticksPerSnapshot: number, out: LagCompensatedPosition): boolean {
        const history = this.histories.get(entity);
        if (history === undefined) return false;
        const olderTick = Math.floor(viewTick / ticksPerSnapshot) * ticksPerSnapshot;
        const older = history.recordStartAt(olderTick);
        if (older === NO_HISTORY_RECORD) return false;
        const newer = history.recordStartAt(olderTick + ticksPerSnapshot), records = history.records;
        const blend = (viewTick - olderTick) / ticksPerSnapshot;
        if (blend === NO_BLEND || newer === NO_HISTORY_RECORD || records[older + RECORD_TELEPORT_COUNT] !== records[newer + RECORD_TELEPORT_COUNT]) {
            out.copyFrom(records, older);
            return true;
        }
        out.lerpBetween(records, older, records, newer, blend);
        return true;
    }
}
