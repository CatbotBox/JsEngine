import {System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {RenderingSystemGroup} from "@jsengine/engine/rendering";
import {TranslationSystemGroup} from "@jsengine/engine/translation";
import {UiEvents, UiTabs} from "@jsengine/engine/ui";
import {EditorAppBlueprintTabs} from "./blueprintComponents";
import {blueprintTabsOf, NO_BLUEPRINT_TABS} from "./blueprintTabStrip";
import type {BlueprintTabs} from "./blueprintTabStrip";
import type {EditorAppBlueprints} from "./editorAppBlueprints";
import {EditorAppProject} from "./editorAppProject";
import {widgetOf} from "./inspectorDrawer";

const STRIP_COMPONENTS = {write: {tabs: UiTabs}};
const CLOSABLE = true;

export class EditorAppBlueprintTabsSystem extends System {
    private readonly _strips = this.createEntityQuery([EditorAppBlueprintTabs, UiTabs]);
    private _shown: BlueprintTabs = NO_BLUEPRINT_TABS;
    private _shownKey: string | undefined;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [RenderingSystemGroup];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._strips);
    }

    onUpdate(): void {
        const blueprints = this.world.resources.getOrCreate(EditorAppProject).blueprints;
        const events = this.world.resources.tryGet(UiEvents);
        if (events !== undefined) this.handle(events, blueprints);
        const shown = blueprintTabsOf(blueprints);
        if (shown.key === this._shownKey) return;
        this._shownKey = shown.key;
        this._shown = shown;
        this._strips.stream(STRIP_COMPONENTS).consume(({tabs}) => {
            tabs.titles = [...shown.titles];
            tabs.active = shown.active;
            tabs.closable = CLOSABLE;
        });
    }

    private isStrip(entity: Entity): boolean {
        return this.entityManager.exists(entity) && this.entityManager.hasComponent(entity, EditorAppBlueprintTabs);
    }

    private handle(events: UiEvents, blueprints: EditorAppBlueprints): void {
        const resync = (): void => {
            this._shownKey = undefined;
        };
        for (const change of events.of("change")) {
            const index = this.isStrip(change.target) ? widgetOf(this.world, change.target, UiTabs)?.active : undefined;
            const path = index === undefined ? undefined : this._shown.paths[index];
            if (path !== undefined) blueprints.showBlueprint(path);
            if (index !== undefined) resync();
        }
        for (const close of events.of("close")) {
            const path = this.isStrip(close.target) ? this._shown.paths[close.index] : undefined;
            if (path !== undefined) blueprints.close(path).then(resync, resync);
        }
    }
}
