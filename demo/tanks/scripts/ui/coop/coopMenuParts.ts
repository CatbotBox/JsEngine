import {NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import {TanksCoopAddress, TanksCoopButton, TanksCoopPanel, TanksCoopText} from "./coopComponents";
import type {TanksCoopAction, TanksCoopTextRole, TanksCoopView} from "./coopComponents";

const NO_ENTITIES: readonly Entity[] = [];

export class CoopMenuParts {
    public entities: readonly Entity[] = NO_ENTITIES;
    public address: Entity = NULL_ENTITY;
    public readonly panels = new Map<TanksCoopView, Entity>();
    public readonly texts = new Map<TanksCoopTextRole, Entity>();
    public readonly buttons = new Map<TanksCoopAction, Entity>();
    private _found = false;

    public reset(entities: readonly Entity[]): void {
        this.entities = entities;
        this.address = NULL_ENTITY;
        this.panels.clear();
        this.texts.clear();
        this.buttons.clear();
        this._found = false;
    }

    public find(world: World): boolean {
        if (this._found) return true;
        const entityManager = world.entityManager;
        if (this.entities.length === 0 || !this.entities.every(entity => entityManager.exists(entity))) return false;
        for (const entity of this.entities) {
            const panel = entityManager.getComponent<TanksCoopPanel>(entity, TanksCoopPanel);
            if (panel !== undefined) this.panels.set(panel.view, entity);
            const text = entityManager.getComponent<TanksCoopText>(entity, TanksCoopText);
            if (text !== undefined) this.texts.set(text.role, entity);
            const button = entityManager.getComponent<TanksCoopButton>(entity, TanksCoopButton);
            if (button !== undefined) this.buttons.set(button.action, entity);
            if (entityManager.hasComponent(entity, TanksCoopAddress)) this.address = entity;
        }
        this._found = true;
        return true;
    }

    public text(role: TanksCoopTextRole): Entity {
        return this.texts.get(role) ?? NULL_ENTITY;
    }

    public button(action: TanksCoopAction): Entity {
        return this.buttons.get(action) ?? NULL_ENTITY;
    }

    public panel(view: TanksCoopView): Entity {
        return this.panels.get(view) ?? NULL_ENTITY;
    }
}
