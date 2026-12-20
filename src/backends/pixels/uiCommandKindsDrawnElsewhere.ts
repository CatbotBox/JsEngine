import {Resource} from "../../engine/core";
import {UI_DRAW_PAINTER} from "../../engine/ui/node/uiDrawList";
import type {UiDrawPainter} from "../../engine/ui/node/uiDrawList";

export const NO_COMMAND_KINDS = 0;

const CLAIMS_EVERY_PAINTER = true;
const FIRST_VERSION = 0;

export interface UiCommandKindClaim {
    claimedCommandKinds(): number;
    claimsPainter?(painterOrNone: UiDrawPainter | undefined): boolean;
}

export function commandKindsOf(kinds: readonly number[]): number {
    return kinds.reduce((mask, kind) => mask | (1 << kind), NO_COMMAND_KINDS);
}

export function includesCommandKind(kinds: number, kind: number): boolean {
    return (kinds & (1 << kind)) !== NO_COMMAND_KINDS;
}

export class UiCommandKindsDrawnElsewhere extends Resource {
    private readonly _claims = new Set<UiCommandKindClaim>();
    private _version = FIRST_VERSION;

    public get version(): number {
        return this._version;
    }

    public add(claim: UiCommandKindClaim): void {
        this._claims.add(claim);
        this._version++;
    }

    public remove(claim: UiCommandKindClaim): void {
        if (this._claims.delete(claim)) this._version++;
    }

    public kinds(): number {
        let kinds = NO_COMMAND_KINDS;
        for (const claim of this._claims) kinds |= claim.claimedCommandKinds();
        return kinds;
    }

    public claimsPainter(painterOrNone: UiDrawPainter | undefined): boolean {
        for (const claim of this._claims) {
            if (includesCommandKind(claim.claimedCommandKinds(), UI_DRAW_PAINTER) && (claim.claimsPainter?.(painterOrNone) ?? CLAIMS_EVERY_PAINTER)) return true;
        }
        return false;
    }
}
