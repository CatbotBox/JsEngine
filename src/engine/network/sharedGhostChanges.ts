import {GhostChangeEncoder} from "./ghostChangeEncoder";
import {NetworkByteWriter} from "./networkBytes";
import type {ReplicationLayout} from "./replicationLayout";
import type {ServerGhost} from "./serverGhost";
import type {SnapshotWriter} from "./snapshotCodec";

export class SharedGhostChanges {
    private readonly bytes = new NetworkByteWriter();
    private readonly encoder = new GhostChangeEncoder(this.bytes);

    public clear(): void {
        this.bytes.reset();
    }

    public writeTo(writer: SnapshotWriter, ghost: ServerGhost, layout: ReplicationLayout, snapshot: number): void {
        if (!ghost.hasSharedChangeIn(snapshot)) {
            const start = this.bytes.length;
            this.encoder.encode(layout, ghost.carried, ghost.values, ghost.previousValues);
            ghost.shareChange(start, this.bytes.length, snapshot);
        }
        writer.encodedGhostDelta(ghost.id, this.bytes, ghost.sharedChangeStart, ghost.sharedChangeEnd);
    }
}
