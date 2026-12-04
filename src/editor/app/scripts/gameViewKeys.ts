import {NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import type {KeyDownEvent} from "@jsengine/engine/input";
import type {UiKeyHandler} from "@jsengine/engine/ui";
import {EditorAppClientGameView, EditorAppGameView} from "./components";

export class EditorAppGameViewKeys implements UiKeyHandler {
    public constructor(private readonly _world: World) {
    }

    public ownerOf(focused: Entity): Entity {
        return this.isGameView(focused) ? focused : NULL_ENTITY;
    }

    public keyDown(_event: KeyDownEvent, focused: Entity): boolean {
        return this.isGameView(focused);
    }

    public typed(_text: string, focused: Entity): boolean {
        return this.isGameView(focused);
    }

    private isGameView(focused: Entity): boolean {
        const entityManager = this._world.entityManager;
        if (focused === NULL_ENTITY || !entityManager.exists(focused)) return false;
        return entityManager.hasComponent(focused, EditorAppGameView) || entityManager.hasComponent(focused, EditorAppClientGameView);
    }
}
