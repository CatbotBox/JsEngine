export interface PlayerKeyRecord {
    readonly verifier: string;
    readonly playerId: string;
    readonly hasMoved: boolean;
}

export interface PlayerKeyStore {
    get(tag: string): PlayerKeyRecord | undefined;

    set(tag: string, record: PlayerKeyRecord): void;
}

export class MemoryPlayerKeyStore implements PlayerKeyStore {
    public readonly records = new Map<string, PlayerKeyRecord>();

    public get(tag: string): PlayerKeyRecord | undefined {
        return this.records.get(tag);
    }

    public set(tag: string, record: PlayerKeyRecord): void {
        this.records.set(tag, record);
    }
}
