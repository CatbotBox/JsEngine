import {Resource} from "../../engine/core";

export const NO_COMMAND_KINDS = 0;

export interface UiCommandKindClaim {
    claimedCommandKinds(): number;
}

export function commandKindsOf(kinds: readonly number[]): number {
    return kinds.reduce((mask, kind) => mask | (1 << kind), NO_COMMAND_KINDS);
}

export function includesCommandKind(kinds: number, kind: number): boolean {
    return (kinds & (1 << kind)) !== NO_COMMAND_KINDS;
}

export class UiCommandKindsDrawnElsewhere extends Resource {
    private readonly _claims = new Set<UiCommandKindClaim>();

    public add(claim: UiCommandKindClaim): void {
        this._claims.add(claim);
    }

    public remove(claim: UiCommandKindClaim): void {
        this._claims.delete(claim);
    }

    public kinds(): number {
        let kinds = NO_COMMAND_KINDS;
        for (const claim of this._claims) kinds |= claim.claimedCommandKinds();
        return kinds;
    }
}
