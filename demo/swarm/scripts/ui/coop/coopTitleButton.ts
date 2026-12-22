import {BeforeTranslationSystemGroup, commandBufferOf, NetworkRoles, System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {NetworkClient} from "@jsengine/engine/network";
import {SwarmTitleAction, SwarmTitleButton} from "../title/titleComponents";
import {SwarmCoopMenuSystem} from "./coopMenu";

const TITLE_BUTTON_ROWS = {read: {button: SwarmTitleButton}};
const EVERY_TITLE_BUTTON = {includeEntity: true, includeDisabled: true} as const;

export class SwarmCoopTitleButtonSystem extends System {
    private _buttons = this.createEntityQuery([SwarmTitleButton]);
    private readonly _placedButtons = new Set<Entity>();
    private _placedAvailable: boolean | undefined;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [SwarmCoopMenuSystem];
    }

    onUpdate(): void {
        const available = this.world.resources.tryGet(NetworkClient) !== undefined, entityManager = this.world.entityManager;
        if (available !== this._placedAvailable) {
            this._placedAvailable = available;
            this._placedButtons.clear();
        }
        for (const placed of this._placedButtons) {
            if (!entityManager.exists(placed)) this._placedButtons.delete(placed);
        }
        this._buttons.stream(TITLE_BUTTON_ROWS, EVERY_TITLE_BUTTON).consume(({entity, button}) => {
            if (button.action !== SwarmTitleAction.Coop) return;
            if (this._placedButtons.has(entity) && entityManager.isEnabled(entity) === available) return;
            this._placedButtons.add(entity);
            commandBufferOf(this.world).setEnabledState(entity, available);
        });
    }
}
