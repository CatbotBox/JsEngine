import {varuintByteCount} from "./networkBytes";
import type {ConnectionGhost, ServerGhost} from "./serverGhosts";

export const CandidateKind = {
    Spawn: 0,
    FullState: 1,
    Delta: 2,
} as const;

export type CandidateKind = typeof CandidateKind[keyof typeof CandidateKind];

export const NO_PREFAB_DEFINITION = -1;

const NO_BYTES = 0;
const NO_PRIORITY = 0;
const NO_COMPONENTS = 0;
const NO_GHOST_ID = 0;
const REQUIRED_FIRST = -1;
const REQUIRED_LAST = 1;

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

function byDescendingPriority(a: SnapshotCandidate, b: SnapshotCandidate): number {
    if (a.isRequired !== b.isRequired) return a.isRequired ? REQUIRED_FIRST : REQUIRED_LAST;
    return b.priority - a.priority || a.ghost.id - b.ghost.id;
}

function addGhostIdAllowance(section: readonly SnapshotCandidate[]): void {
    let previousId = NO_GHOST_ID;
    for (let i = 0; i < section.length; i++) {
        const candidate = section[i], id = candidate.ghost.id;
        candidate.bytes += varuintByteCount(id) - varuintByteCount(id - previousId);
        previousId = id;
    }
}

export class SnapshotCandidates {
    public readonly spawned: SnapshotCandidate[] = [];
    public readonly fullStates: SnapshotCandidate[] = [];
    public readonly deltas: SnapshotCandidate[] = [];
    private readonly pool: SnapshotCandidate[] = [];
    private readonly order: SnapshotCandidate[] = [];
    private readonly definitionBytes: number[] = [];
    private readonly paidDefinitions: boolean[] = [];
    private _count = 0;
    private _deferredCount = 0;
    private _unsendable: SnapshotCandidate | undefined;

    public get count(): number {
        return this._count;
    }

    public get deferredCount(): number {
        return this._deferredCount;
    }

    public get unsendable(): SnapshotCandidate | undefined {
        return this._unsendable;
    }

    public at(index: number): SnapshotCandidate {
        return this.pool[index];
    }

    public clear(): void {
        this._count = 0;
        this._deferredCount = 0;
        this._unsendable = undefined;
        this.definitionBytes.length = 0;
    }

    public add(ghost: ServerGhost, kind: CandidateKind, record: ConnectionGhost | undefined, isRequired: boolean): void {
        const pool = this.pool;
        if (this._count < pool.length) pool[this._count].reset(ghost, kind, record, isRequired);
        else pool.push(new SnapshotCandidate(ghost, kind, record, isRequired));
        this._count++;
    }

    public fillSections(): void {
        const spawned = this.spawned, fullStates = this.fullStates, deltas = this.deltas, pool = this.pool;
        spawned.length = 0;
        fullStates.length = 0;
        deltas.length = 0;
        for (let k = 0; k < this._count; k++) {
            const candidate = pool[k];
            if (!candidate.isSelected) continue;
            switch (candidate.kind) {
                case CandidateKind.Spawn:
                    spawned.push(candidate);
                    if (candidate.ghost.componentCount > NO_COMPONENTS) fullStates.push(candidate);
                    break;
                case CandidateKind.FullState:
                    fullStates.push(candidate);
                    break;
                case CandidateKind.Delta:
                    deltas.push(candidate);
                    break;
            }
        }
    }

    public recordDefinitionBytes(definition: number, bytes: number): void {
        this.definitionBytes[definition] = bytes;
    }

    public measuredBytes(): number {
        let total = NO_BYTES;
        for (let k = 0; k < this._count; k++) total += this.pool[k].bytes;
        const definitionBytes = this.definitionBytes;
        for (let d = 0; d < definitionBytes.length; d++) total += definitionBytes[d];
        return total;
    }

    public selectWithin(budgetBytes: number, capBytes: number): void {
        addGhostIdAllowance(this.fullStates);
        addGhostIdAllowance(this.deltas);
        const order = this.order, pool = this.pool, paid = this.paidDefinitions, definitionBytes = this.definitionBytes;
        order.length = 0;
        for (let k = 0; k < this._count; k++) order.push(pool[k]);
        order.sort(byDescendingPriority);
        paid.length = 0;
        for (let d = 0; d < definitionBytes.length; d++) paid.push(false);
        let usedBytes = NO_BYTES, isFull = false, selectedAny = false;
        for (let i = 0; i < order.length; i++) {
            const candidate = order[i], definition = candidate.definition;
            const owesDefinition = definition !== NO_PREFAB_DEFINITION && !paid[definition];
            const cost = candidate.bytes + (owesDefinition ? definitionBytes[definition] : NO_BYTES);
            if (cost > capBytes) {
                this._unsendable ??= candidate;
                this.defer(candidate);
                continue;
            }
            const limitBytes = candidate.isRequired ? capBytes : budgetBytes;
            if (isFull || (selectedAny && usedBytes + cost > limitBytes)) {
                isFull = true;
                this.defer(candidate);
                continue;
            }
            usedBytes += cost;
            selectedAny = true;
            if (owesDefinition) paid[definition] = true;
        }
    }

    public deferAll(): void {
        for (let k = 0; k < this._count; k++) this.defer(this.pool[k]);
    }

    private defer(candidate: SnapshotCandidate): void {
        candidate.isSelected = false;
        this._deferredCount++;
    }
}
