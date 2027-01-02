import {HOST_COMMAND_CHANNEL_OFFSET, HOST_COMMAND_FIELD_COUNT_OFFSET, HOST_COMMAND_HEADER_LENGTH, HOST_COMMAND_OPCODE_OFFSET, hostCommandBatchProblem} from "./hostCommandBatch";
import type {HostCommandBatch} from "./hostCommandBatch";

const NOT_STARTED = -1;
const EMPTY = 0;
const NO_CHANNEL = "";
const EMPTY_BATCH: HostCommandBatch = {channels: [], records: new Float64Array(EMPTY), payloads: []};

export class HostCommandReader {
    private batch: HostCommandBatch = EMPTY_BATCH;
    private start = NOT_STARTED;
    private _channelIndex = NOT_STARTED;
    private _opcode = NOT_STARTED;
    private _fieldCount = EMPTY;

    public get channelIndex(): number {
        return this._channelIndex;
    }

    public get channel(): string {
        return this._channelIndex === NOT_STARTED ? NO_CHANNEL : this.batch.channels[this._channelIndex];
    }

    public get opcode(): number {
        return this._opcode;
    }

    public get fieldCount(): number {
        return this._fieldCount;
    }

    public reset(batch: HostCommandBatch): void {
        const problem = hostCommandBatchProblem(batch);
        this.batch = problem === undefined ? batch : EMPTY_BATCH;
        this.start = NOT_STARTED;
        this._channelIndex = NOT_STARTED;
        this._opcode = NOT_STARTED;
        this._fieldCount = EMPTY;
        if (problem !== undefined) throw new Error(`A batch of host commands is refused: ${problem}`);
    }

    public next(): boolean {
        const records = this.batch.records;
        const start = this.start === NOT_STARTED ? EMPTY : this.start + HOST_COMMAND_HEADER_LENGTH + this._fieldCount;
        if (start >= records.length) {
            this.start = records.length;
            this._channelIndex = NOT_STARTED;
            this._opcode = NOT_STARTED;
            this._fieldCount = EMPTY;
            return false;
        }
        this.start = start;
        this._channelIndex = records[start + HOST_COMMAND_CHANNEL_OFFSET];
        this._opcode = records[start + HOST_COMMAND_OPCODE_OFFSET];
        this._fieldCount = records[start + HOST_COMMAND_FIELD_COUNT_OFFSET];
        return true;
    }

    public field(index: number): number {
        if (index < EMPTY || index >= this._fieldCount) throw new Error(`HostCommandReader.field: the record has ${this._fieldCount} fields, not field ${index}`);
        return this.batch.records[this.start + HOST_COMMAND_HEADER_LENGTH + index];
    }

    public payload(fieldIndex: number): ArrayBuffer {
        const payloadIndex = this.field(fieldIndex);
        const payload = this.batch.payloads[payloadIndex];
        if (payload === undefined) throw new Error(`HostCommandReader.payload: field ${fieldIndex} holds ${payloadIndex}, which names no payload of this batch`);
        return payload;
    }
}
