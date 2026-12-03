import {NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import {SwarmCoopAddress, SwarmCoopButton, SwarmCoopPanel, SwarmCoopText} from "./coopComponents";
import type {SwarmCoopAction, SwarmCoopTextRole, SwarmCoopView} from "./coopComponents";

const NO_ENTITIES: readonly Entity[] = [];

export class CoopMenuParts {
    public entities: readonly Entity[] = NO_ENTITIES;
    public address: Entity = NULL_ENTITY;
    public readonly panels = new Map<SwarmCoopView, Entity>();
    public readonly texts = new Map<SwarmCoopTextRole, Entity>();
    public readonly buttons = new Map<SwarmCoopAction, Entity>();
    private _found = false;

    public get found(): boolean {
        return this._found;
    }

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
            const panel = entityManager.getComponent<SwarmCoopPanel>(entity, SwarmCoopPanel);
            if (panel !== undefined) this.panels.set(panel.view, entity);
            const text = entityManager.getComponent<SwarmCoopText>(entity, SwarmCoopText);
            if (text !== undefined) this.texts.set(text.role, entity);
            const button = entityManager.getComponent<SwarmCoopButton>(entity, SwarmCoopButton);
            if (button !== undefined) this.buttons.set(button.action, entity);
            if (entityManager.hasComponent(entity, SwarmCoopAddress)) this.address = entity;
        }
        this._found = true;
        return true;
    }

    public text(role: SwarmCoopTextRole): Entity {
        return this.texts.get(role) ?? NULL_ENTITY;
    }

    public button(action: SwarmCoopAction): Entity {
        return this.buttons.get(action) ?? NULL_ENTITY;
    }

    public panel(view: SwarmCoopView): Entity {
        return this.panels.get(view) ?? NULL_ENTITY;
    }
}
