import type {ServerGhost} from "./serverGhost";

const UNKNOWN_COMPONENT_SET_VERSION = -1;
const NOT_BEHIND = undefined;

export class ConnectionGhost {
    private _baselineWhenBehind: Float64Array | undefined = NOT_BEHIND;
    private _componentSetVersion: number;

    public constructor(public readonly ghost: ServerGhost) {
        this._componentSetVersion = ghost.componentSetVersion;
    }

    public get baselineWhenBehind(): Float64Array | undefined {
        return this._baselineWhenBehind;
    }

    public hasGhostComponentSet(): boolean {
        return this._componentSetVersion === this.ghost.componentSetVersion;
    }

    public catchUp(): void {
        this._baselineWhenBehind = NOT_BEHIND;
        this._componentSetVersion = this.ghost.componentSetVersion;
    }

    public fallBehind(): void {
        this._baselineWhenBehind ??= this.ghost.previousValues.slice();
    }

    public forgetState(): void {
        this._baselineWhenBehind = NOT_BEHIND;
        this._componentSetVersion = UNKNOWN_COMPONENT_SET_VERSION;
    }
}
