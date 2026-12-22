import {NetworkRoles, System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {RenderingSystemGroup} from "@jsengine/engine/rendering";
import {UiLayoutSystem} from "@jsengine/engine/ui";
import {quittingOffered} from "../flow/quitting";
import {SwarmPauseAction, SwarmPauseButton} from "./pause/pauseComponents";
import {SwarmTitleAction, SwarmTitleButton} from "./title/titleComponents";

const TITLE_BUTTON_ROWS = {read: {button: SwarmTitleButton}};
const PAUSE_BUTTON_ROWS = {read: {button: SwarmPauseButton}};
const EVERY_BUTTON = {includeEntity: true, includeDisabled: true} as const;

export class SwarmQuitButtonsSystem extends System {
    private _titleButtons = this.createEntityQuery([SwarmTitleButton]);
    private _pauseButtons = this.createEntityQuery([SwarmPauseButton]);
    private readonly _quitButtons: Entity[] = [];

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return RenderingSystemGroup;
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [UiLayoutSystem];
    }

    onUpdate(): void {
        const offered = quittingOffered(this.world), entityManager = this.world.entityManager;
        this._quitButtons.length = 0;
        this._titleButtons.stream(TITLE_BUTTON_ROWS, EVERY_BUTTON).consume(({entity, button}) => {
            if (button.action === SwarmTitleAction.Quit) this._quitButtons.push(entity);
        });
        this._pauseButtons.stream(PAUSE_BUTTON_ROWS, EVERY_BUTTON).consume(({entity, button}) => {
            if (button.action === SwarmPauseAction.QuitGame) this._quitButtons.push(entity);
        });
        for (const button of this._quitButtons) {
            if (entityManager.isEnabled(button) !== offered) entityManager.setEnabledState(button, offered);
        }
    }
}
