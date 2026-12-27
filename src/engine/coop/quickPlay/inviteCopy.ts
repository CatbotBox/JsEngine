import {Resource} from "../../core/resource";
import type {World} from "../../core/world";
import {UiHost} from "../../ui/node/uiHost";
import {inviteLinkOf, matchCodeOf} from "./quickPlay";

export const InviteCopyState = {
    None: "none",
    Asked: "asked",
    Copied: "copied",
    Refused: "refused",
} as const;

export type InviteCopyState = typeof InviteCopyState[keyof typeof InviteCopyState];

interface MatchCopy {
    readonly matchCode: string;
    state: InviteCopyState;
}

const NOT_WRITTEN = false;

export class InviteCopy extends Resource {
    private _latestOrNone: MatchCopy | undefined;

    public follow(matchCode: string, written: Promise<boolean>): void {
        const copy = this.begin(matchCode, InviteCopyState.Asked);
        void written.catch(() => NOT_WRITTEN).then(isWritten => {
            copy.state = isWritten ? InviteCopyState.Copied : InviteCopyState.Refused;
        });
    }

    public refuse(matchCode: string): void {
        this.begin(matchCode, InviteCopyState.Refused);
    }

    public stateOf(matchCode: string): InviteCopyState {
        const latest = this._latestOrNone;
        return latest?.matchCode === matchCode ? latest.state : InviteCopyState.None;
    }

    private begin(matchCode: string, state: InviteCopyState): MatchCopy {
        return this._latestOrNone = {matchCode, state};
    }
}

export function copyInviteLink(world: World): void {
    const link = inviteLinkOf(world);
    if (link === undefined) return;
    const inviteCopy = world.resources.getOrCreate(InviteCopy), written = world.resources.tryGet(UiHost)?.clipboard?.writeText?.(link);
    if (written === undefined) inviteCopy.refuse(matchCodeOf(world));
    else inviteCopy.follow(matchCodeOf(world), written);
}

export function inviteCopyStateOf(world: World): InviteCopyState {
    return world.resources.tryGet(InviteCopy)?.stateOf(matchCodeOf(world)) ?? InviteCopyState.None;
}
