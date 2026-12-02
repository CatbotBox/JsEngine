import type {ServerGhost} from "./serverGhost";

export class ConnectionGhost {
    public readonly baseline: Float64Array;
    private _componentSetVersion: number;
    private _baselineSnapshot: number;

    public constructor(public readonly ghost: ServerGhost, snapshot: number) {
        this.baseline = ghost.values.slice();
        this._componentSetVersion = ghost.componentSetVersion;
        this._baselineSnapshot = snapshot;
    }

    public get componentSetVersion(): number {
        return this._componentSetVersion;
    }

    public get baselineSnapshot(): number {
        return this._baselineSnapshot;
    }

    public hasGhostComponentSet(): boolean {
        return this._componentSetVersion === this.ghost.componentSetVersion;
    }

    public confirm(snapshot: number): void {
        this._baselineSnapshot = snapshot;
    }

    public rebase(snapshot: number): void {
        this.baseline.set(this.ghost.values);
        this._componentSetVersion = this.ghost.componentSetVersion;
        this._baselineSnapshot = snapshot;
    }
}
