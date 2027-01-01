import {InvitePrompt} from "@jsengine/engine/coop";
import type {World} from "@jsengine/engine/core";
import {showUiNode, writeUiText} from "@jsengine/engine/ui";
import type {GameMenu} from "@jsengine/engine/ui/gameMenu";
import {SwarmConfig} from "../../../generated/resources";
import {applyOfferedFit} from "../look/offeredFit";
import {SwarmInviteBox, SwarmInviteLink, SwarmInviteNote, SwarmPauseAction} from "./pauseComponents";
import type {SwarmPauseButton} from "./pauseComponents";

const SHOWN = true;
const HIDDEN = false;

export class PauseInvite {
    private readonly _prompt = new InvitePrompt();

    public constructor(private readonly _menu: GameMenu<SwarmPauseButton>) {
    }

    public begin(): void {
        this._prompt.begin();
    }

    public copy(world: World): void {
        this._prompt.copy(world);
    }

    public refresh(world: World): void {
        const invite = this._prompt.shownIn(world, world.resources.get(SwarmConfig).coop.invite), copyButton = this._menu.buttonOf(SwarmPauseAction.CopyInvite);
        if (invite === undefined) return;
        for (const entity of this._menu.entities) applyOfferedFit(world, entity);
        this._menu.show(SwarmInviteBox, SHOWN);
        this._menu.write(SwarmInviteNote, invite.note);
        this._menu.write(SwarmInviteLink, invite.link);
        writeUiText(world, copyButton, invite.button);
        showUiNode(world, copyButton, SHOWN);
        showUiNode(world, this._menu.buttonOf(SwarmPauseAction.Restart), HIDDEN);
    }
}
