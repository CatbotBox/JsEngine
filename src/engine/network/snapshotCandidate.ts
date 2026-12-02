import type {ConnectionGhost} from "./connectionGhost";
import type {ServerGhost} from "./serverGhost";

export const CandidateKind = {
    Spawn: 0,
    FullState: 1,
    Delta: 2,
} as const;

export type CandidateKind = typeof CandidateKind[keyof typeof CandidateKind];

export const NO_PREFAB_DEFINITION = -1;

const NO_BYTES = 0;
const NO_PRIORITY = 0;

export class SnapshotCandidate {
    public bytes = NO_BYTES;
    public priority = NO_PRIORITY;
    public definition = NO_PREFAB_DEFINITION;
    public isSelected = true;

    public constructor(public ghost: ServerGhost, public kind: CandidateKind, public record: ConnectionGhost | undefined, public isRequired: boolean) {
    }

    public reset(ghost: ServerGhost, kind: CandidateKind, record: ConnectionGhost | undefined, isRequired: boolean): void {
        this.ghost = ghost;
        this.kind = kind;
        this.record = record;
        this.isRequired = isRequired;
        this.bytes = NO_BYTES;
        this.priority = NO_PRIORITY;
        this.definition = NO_PREFAB_DEFINITION;
        this.isSelected = true;
    }
}
