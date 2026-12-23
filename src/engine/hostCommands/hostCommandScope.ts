import {HOST_COMMAND_HEADER_LENGTH, HOST_COMMAND_OPCODE_OFFSET} from "./hostCommandBatch";
import type {HostCommandBatch, HostCommandPlayer} from "./hostCommandBatch";
import type {HostCommandReply, HostCommandReplyListener} from "./hostCommandReply";
import {HOST_COMMAND_SCOPE_OPCODES, HOST_COMMAND_SCOPES_CHANNEL_NAME, scopedChannelName} from "./hostCommandScopeNames";

export interface HostCommandScopeOwner {
    readonly player: HostCommandPlayer | undefined;
    scopeClosed(scope: HostCommandScope): void;
}

function closeRecord(): Float64Array {
    const records = new Float64Array(HOST_COMMAND_HEADER_LENGTH);
    records[HOST_COMMAND_OPCODE_OFFSET] = HOST_COMMAND_SCOPE_OPCODES.close;
    return records;
}

export class HostCommandScope implements HostCommandPlayer {
    private readonly replyListeners = new Set<HostCommandReplyListener>();
    private closed = false;

    public constructor(private readonly owner: HostCommandScopeOwner, public readonly name: string) {
    }

    public play(batch: HostCommandBatch): void {
        if (this.closed) return;
        this.owner.player?.play({channels: batch.channels.map(channel => scopedChannelName(channel, this.name)), records: batch.records, payloads: batch.payloads});
    }

    public onReply(listener: HostCommandReplyListener): () => void {
        this.replyListeners.add(listener);
        return () => {
            this.replyListeners.delete(listener);
        };
    }

    public receive(reply: HostCommandReply): void {
        for (const listener of [...this.replyListeners]) listener(reply);
    }

    public close(): void {
        if (this.closed) return;
        this.play({channels: [HOST_COMMAND_SCOPES_CHANNEL_NAME], records: closeRecord(), payloads: []});
        this.closed = true;
        this.replyListeners.clear();
        this.owner.scopeClosed(this);
    }
}
