import {System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {Input} from "@jsengine/engine/input";
import {RenderingSystemGroup} from "@jsengine/engine/rendering";
import {TranslationSystemGroup} from "@jsengine/engine/translation";
import {UiFocus, UiRect, UiTreeIndex, UiWorldView} from "@jsengine/engine/ui";
import {EditorAppClientGameView} from "./components";
import {EditorAppProject} from "./editorAppProject";
import {FloatingPanelCover} from "./floatingPanelCover";
import {laidOutGameViewArea} from "./gameViewArea";

const INCLUDE_DISABLED = true;
const VIEW_COMPONENTS = {read: {marker: EditorAppClientGameView, view: UiWorldView, rect: UiRect}};
const EVERY_VIEW = {includeEntity: true as const, includeDisabled: INCLUDE_DISABLED};

export class EditorAppClientGameInputSystem extends System {
    private readonly _views = this.createEntityQuery([EditorAppClientGameView, UiWorldView, UiRect]);
    private _cover!: FloatingPanelCover;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [RenderingSystemGroup];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._views);
        this._cover = new FloatingPanelCover(this.world);
    }

    onUpdate(): void {
        const resources = this.world.resources;
        const views = resources.getOrCreate(EditorAppProject).session?.clientViews.views;
        if (views === undefined) return;
        const focused = resources.getOrCreate(UiFocus).focused, tree = resources.tryGet(UiTreeIndex), events = resources.getOrCreate(Input).events;
        this._views.stream(VIEW_COMPONENTS, EVERY_VIEW).consume(({entity, marker, view, rect}) => {
            const client = views.find(shown => shown.client === marker.client);
            if (client === undefined || view.source !== client.frames) return;
            const areaOrNone = laidOutGameViewArea(entity, rect, tree, client.frames, this._cover.unitBoxesOver(entity));
            client.sendInput(client.input.forward({focused: focused === entity, areaOrNone, events}));
        });
    }
}
