import {System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {RenderingSystemGroup} from "@jsengine/engine/rendering";
import {TranslationSystemGroup} from "@jsengine/engine/translation";
import {UiEvents} from "@jsengine/engine/ui";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppSystemLink} from "./systemsComponents";

export class EditorAppSystemLinkSystem extends System {
    private readonly _links = this.createEntityQuery([EditorAppSystemLink]);

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [RenderingSystemGroup];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._links);
    }

    onUpdate(): void {
        const resources = this.world.resources;
        const events = resources.tryGet(UiEvents);
        const workspace = resources.getOrCreate(EditorAppProject).workspace;
        if (events === undefined || workspace === undefined) return;
        const entityManager = this.entityManager;
        for (const click of events.of("click")) {
            if (!entityManager.exists(click.target)) continue;
            const link = entityManager.getComponent<EditorAppSystemLink>(click.target, EditorAppSystemLink);
            if (link !== undefined) workspace.selectSystem(link.system);
        }
    }
}
