import {BeforeTranslationSystemGroup, NetworkRoles, System, Unchanged} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {NetworkClient} from "@jsengine/engine/network";
import {UiInteractable} from "@jsengine/engine/ui";
import {TanksMenuAction, TanksMenuButton} from "../menu/menuComponents";
import {TanksPauseMenuSystem} from "../pause/pauseMenuSystem";
import {TanksTitleMenuSystem} from "../title/titleMenuSystem";

const BUTTON_ROWS = {read: {button: TanksMenuButton}, write: {interactable: UiInteractable}};

export class TanksCoopTitleButtonSystem extends System {
    private _buttons = this.createEntityQuery([TanksMenuButton, UiInteractable]);
    private _unavailable = false;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [TanksTitleMenuSystem, TanksPauseMenuSystem];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._buttons);
    }

    onUpdate(): void {
        this._unavailable = this.world.resources.tryGet(NetworkClient) === undefined;
        this._buttons.stream(BUTTON_ROWS).consume(({button, interactable}) => {
            if (button.action !== TanksMenuAction.Coop || interactable.disabled === this._unavailable) return Unchanged;
            interactable.disabled = this._unavailable;
            return undefined;
        });
    }
}
