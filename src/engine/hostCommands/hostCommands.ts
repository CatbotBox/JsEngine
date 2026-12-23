import {Resource} from "../core/resource";
import {HOST_COMMAND_CHANNEL_OFFSET, HOST_COMMAND_FIELD_COUNT_OFFSET, HOST_COMMAND_HEADER_LENGTH, HOST_COMMAND_OPCODE_OFFSET} from "./hostCommandBatch";
import type {HostCommandBatch, HostCommandPlayer} from "./hostCommandBatch";
import type {HostCommandReply, HostCommandReplyListener} from "./hostCommandReply";
import {HostCommandScope} from "./hostCommandScope";
import {outermostScopeOrNone, withoutOutermostScope} from "./hostCommandScopeNames";

const INITIAL_RECORD_CAPACITY = 256;
const RECORD_GROWTH_FACTOR = 2;
const NO_OPEN_RECORD = -1;
const EMPTY = 0;
const ONE_FIELD = 1;
const FIRST_SCOPE = 1;

class RecordedBatch implements HostCommandBatch {
    public records: Float64Array = new Float64Array(EMPTY);

    public constructor(public readonly channels: readonly string[], public readonly payloads: readonly ArrayBuffer[]) {
    }
}

export class HostCommands extends Resource {
    public player: HostCommandPlayer | undefined = undefined;
    private readonly channelNames: string[] = [];
    private readonly channelIndices = new Map<string, number>();
    private readonly payloads: ArrayBuffer[] = [];
    private readonly warnedChannels = new Set<string>();
    private readonly batch = new RecordedBatch(this.channelNames, this.payloads);
    private records = new Float64Array(INITIAL_RECORD_CAPACITY);
    private length = EMPTY;
    private fieldCountAt = NO_OPEN_RECORD;
    private readonly replyListeners = new Map<string, Set<HostCommandReplyListener>>();
    private readonly scopes = new Map<string, HostCommandScope>();
    private nextScope = FIRST_SCOPE;

    public openScope(): HostCommandScope {
        const scope = new HostCommandScope(this, String(this.nextScope++));
        this.scopes.set(scope.name, scope);
        return scope;
    }

    public scopeClosed(scope: HostCommandScope): void {
        this.scopes.delete(scope.name);
    }

    public onReply(channel: string, listener: HostCommandReplyListener): () => void {
        const listeners = this.replyListeners.get(channel) ?? new Set();
        this.replyListeners.set(channel, listeners);
        listeners.add(listener);
        return () => {
            listeners.delete(listener);
        };
    }

    public receive(reply: HostCommandReply): void {
        const scopeName = outermostScopeOrNone(reply.channel);
        if (scopeName !== undefined) {
            this.scopes.get(scopeName)?.receive({...reply, channel: withoutOutermostScope(reply.channel)});
            return;
        }
        for (const listener of [...this.replyListeners.get(reply.channel) ?? []]) listener(reply);
    }

    public channel(name: string): number {
        const known = this.channelIndices.get(name);
        if (known !== undefined) return known;
        const index = this.channelNames.length;
        this.channelNames.push(name);
        this.channelIndices.set(name, index);
        return index;
    }

    public beginRecord(channel: number, opcode: number): void {
        if (channel < EMPTY || channel >= this.channelNames.length) throw new Error(`HostCommands.beginRecord: ${channel} is not a channel index; get one from channel(name)`);
        this.reserve(HOST_COMMAND_HEADER_LENGTH);
        const start = this.length, records = this.records;
        records[start + HOST_COMMAND_CHANNEL_OFFSET] = channel;
        records[start + HOST_COMMAND_OPCODE_OFFSET] = opcode;
        records[start + HOST_COMMAND_FIELD_COUNT_OFFSET] = EMPTY;
        this.fieldCountAt = start + HOST_COMMAND_FIELD_COUNT_OFFSET;
        this.length = start + HOST_COMMAND_HEADER_LENGTH;
    }

    public pushField(value: number): void {
        if (this.fieldCountAt === NO_OPEN_RECORD) throw new Error("HostCommands.pushField: no record is open; call beginRecord first");
        this.reserve(ONE_FIELD);
        this.records[this.length++] = value;
        this.records[this.fieldCountAt]++;
    }

    public pushPayload(bytes: ArrayBuffer): void {
        this.pushField(this.payloads.length);
        this.payloads.push(bytes);
    }

    public playBack(): void {
        if (this.length === EMPTY) return;
        const batch = this.batch;
        batch.records = this.records.subarray(EMPTY, this.length);
        try {
            const player = this.player;
            if (player !== undefined) player.play(batch);
            else this.warnDroppedChannels(batch.records);
        } finally {
            batch.records = this.records.subarray(EMPTY, EMPTY);
            this.length = EMPTY;
            this.fieldCountAt = NO_OPEN_RECORD;
            this.payloads.length = EMPTY;
        }
    }

    private warnDroppedChannels(records: Float64Array): void {
        if (this.warnedChannels.size === this.channelNames.length) return;
        for (let start = EMPTY; start < records.length; start += HOST_COMMAND_HEADER_LENGTH + records[start + HOST_COMMAND_FIELD_COUNT_OFFSET]) {
            const name = this.channelNames[records[start + HOST_COMMAND_CHANNEL_OFFSET]];
            if (this.warnedChannels.has(name)) continue;
            this.warnedChannels.add(name);
            console.warn(`This host has no player for "${name}" host commands; they are dropped`);
        }
    }

    private reserve(count: number): void {
        const needed = this.length + count;
        if (needed <= this.records.length) return;
        const grown = new Float64Array(Math.max(needed, this.records.length * RECORD_GROWTH_FACTOR));
        grown.set(this.records.subarray(EMPTY, this.length));
        this.records = grown;
    }
}
