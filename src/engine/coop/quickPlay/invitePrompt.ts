import type {World} from "../../core/world";
import {copyInviteLink, inviteCopyStateOf, InviteCopyState} from "./inviteCopy";
import {inviteLinkOf} from "./quickPlay";

const QUERY_START = "?";
const LINE_SEPARATOR = "\n";

export interface InviteTexts {
    readonly copyButton: string;
    readonly copiedButton: string;
    readonly note: string;
    readonly refusedNote: string;
}

export interface ShownInvite {
    readonly link: string;
    readonly note: string;
    readonly button: string;
}

export class InvitePrompt {
    private _copyAsked = false;

    public begin(): void {
        this._copyAsked = false;
    }

    public copy(world: World): void {
        this._copyAsked = true;
        copyInviteLink(world);
    }

    public shownIn(world: World, {copyButton, copiedButton, note, refusedNote}: InviteTexts): ShownInvite | undefined {
        const link = inviteLinkOf(world), state = this._copyAsked ? inviteCopyStateOf(world) : InviteCopyState.None;
        if (link === undefined) return undefined;
        return {
            link: link.replace(QUERY_START, LINE_SEPARATOR + QUERY_START),
            note: state === InviteCopyState.Refused ? refusedNote : note,
            button: state === InviteCopyState.Copied ? copiedButton : copyButton,
        };
    }
}
