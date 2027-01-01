import {InvitePrompt} from "@jsengine/engine/coop";
import {Component} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";
import {showUiNode, writeUiText} from "@jsengine/engine/ui";
import type {GameMenu} from "@jsengine/engine/ui/gameMenu";
import {TanksConfig} from "../../../generated/resources";
import {TANKS_CATEGORY} from "../../components";
import {TanksMenuAction} from "../menu/menuComponents";
import type {TanksMenuButton} from "../menu/menuComponents";
import {arrangeOffered, closeGapsForCoveredEdges} from "../menu/offeredLayout";

const SHOWN = true;
const HIDDEN = false;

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
    private readonly _prompt = new InvitePrompt();
    private _arranged = false;

    public constructor(private readonly _menu: GameMenu<TanksMenuButton>) {
    }

    public begin(): void {
        this._prompt.begin();
        this._arranged = false;
    }

    public copy(world: World): void {
        this._prompt.copy(world);
    }

    public refresh(world: World): void {
        const invite = this._prompt.shownIn(world, world.resources.get(TanksConfig).coop.invite), copy = this._menu.buttonOf(TanksMenuAction.CopyInvite);
        if (invite === undefined) return;
        this.arrange(world);
        showUiNode(world, this._menu.buttonOf(TanksMenuAction.RestartStage), HIDDEN);
        showUiNode(world, copy, SHOWN);
        writeUiText(world, copy, invite.button);
        for (const entity of this._menu.entities) {
            closeGapsForCoveredEdges(world, entity);
            switch (world.entityManager.getComponent<TanksInvitePart>(entity, TanksInvitePart)?.part) {
                case InvitePartKind.Box:
                    showUiNode(world, entity, SHOWN);
                    break;
                case InvitePartKind.Note:
                    writeUiText(world, entity, invite.note);
                    break;
                case InvitePartKind.Link:
                    writeUiText(world, entity, invite.link);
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
