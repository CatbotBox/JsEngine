import {HostCommandReader} from "../hostCommands/hostCommandReader";
import type {HostCommandBatch, HostCommandPlayer} from "../hostCommands/hostCommandBatch";

export interface PlayedHostCommand {
    readonly channel: string;
    readonly opcode: number;
    readonly fields: readonly number[];
    readonly payloads: readonly ArrayBuffer[];
}

export class MemoryHostCommandPlayer implements HostCommandPlayer {
    public readonly played: PlayedHostCommand[] = [];
    public readonly batches: HostCommandBatch[] = [];
    private readonly reader = new HostCommandReader();

    public get batchCount(): number {
        return this.batches.length;
    }

    public play(batch: HostCommandBatch): void {
        const copy: HostCommandBatch = {
            channels: [...batch.channels],
            records: batch.records.slice(),
            payloads: batch.payloads.map(payload => payload.slice(0)),
        };
        this.batches.push(copy);
        const reader = this.reader;
        reader.reset(copy);
        while (reader.next()) {
            const fields: number[] = [];
            for (let i = 0; i < reader.fieldCount; i++) fields.push(reader.field(i));
            this.played.push({channel: reader.channel, opcode: reader.opcode, fields, payloads: copy.payloads});
        }
    }

    public clear(): void {
        this.played.length = 0;
        this.batches.length = 0;
    }
}
