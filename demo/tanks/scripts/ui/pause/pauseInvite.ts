import {copyInviteLink, inviteCopyStateOf, InviteCopyState, inviteLinkOf} from "@jsengine/engine/coop";
import {Component} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";
import {showUiNode, writeUiText} from "@jsengine/engine/ui";
import type {GameMenu} from "@jsengine/engine/ui/gameMenu";
import {TanksConfig} from "../../../generated/config";
import {TANKS_CATEGORY} from "../../components";
import {TanksMenuAction} from "../menu/menuComponents";
import type {TanksMenuButton} from "../menu/menuComponents";
import {arrangeOffered} from "../menu/offeredLayout";

const SHOWN = true;
const HIDDEN = false;
const QUERY_START = "?";
const LINE_SEPARATOR = "\n";

export const InvitePartKind = {
    Box: "box",
    Note: "note",
    Link: "link",
} as const;

export type InvitePartKind = typeof InvitePartKind[keyof typeof InvitePartKind];

export class TanksInvitePart extends Component {
    public static readonly category = TANKS_CATEGORY;

    public part: InvitePartKind = InvitePartKind.Box;
}

export class PauseInvite {
    private _copyAsked = false;
    private _arranged = false;

    public constructor(private readonly _menu: GameMenu<TanksMenuButton>) {
    }

    public begin(): void {
        this._copyAsked = false;
        this._arranged = false;
    }

    public copy(world: World): void {
        this._copyAsked = true;
        copyInviteLink(world);
    }

    public refresh(world: World): void {
        const link = inviteLinkOf(world);
        if (link === undefined) return;
        this.arrange(world);
        const {copyButton, copiedButton, note, refusedNote} = world.resources.get(TanksConfig).coop.invite;
        const state = this._copyAsked ? inviteCopyStateOf(world) : InviteCopyState.None, copy = this._menu.buttonOf(TanksMenuAction.CopyInvite);
        showUiNode(world, this._menu.buttonOf(TanksMenuAction.RestartStage), HIDDEN);
        showUiNode(world, copy, SHOWN);
        writeUiText(world, copy, state === InviteCopyState.Copied ? copiedButton : copyButton);
        for (const entity of this._menu.entities) {
            switch (world.entityManager.getComponent<TanksInvitePart>(entity, TanksInvitePart)?.part) {
                case InvitePartKind.Box:
                    showUiNode(world, entity, SHOWN);
                    break;
                case InvitePartKind.Note:
                    writeUiText(world, entity, state === InviteCopyState.Refused ? refusedNote : note);
                    break;
                case InvitePartKind.Link:
                    writeUiText(world, entity, link.replace(QUERY_START, LINE_SEPARATOR + QUERY_START));
                    break;
            }
        }
    }

    private arrange(world: World): void {
        if (this._arranged) return;
        this._arranged = true;
        for (const entity of this._menu.entities) arrangeOffered(world, entity);
    }
}
