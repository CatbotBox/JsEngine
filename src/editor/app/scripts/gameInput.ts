import {NULL_ENTITY, System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {Input} from "@jsengine/engine/input";
import {RenderingSystemGroup} from "@jsengine/engine/rendering";
import {TranslationSystemGroup} from "@jsengine/engine/translation";
import {POINTER_FOCUS, UiFocus, UiKeyHandlers, UiRect, UiTreeIndex, UiWorldView} from "@jsengine/engine/ui";
import type {EditorMode} from "../../editorProtocol";
import type {ProjectViewArea} from "../../model/projectViewPointer";
import {EditorAppGameView} from "./components";
import {EditorAppProject} from "./editorAppProject";
import {laidOutGameViewArea} from "./gameViewArea";
import {EditorAppGameViewKeys} from "./gameViewKeys";

const VIEW_COMPONENTS = {read: {view: UiWorldView, rect: UiRect}};
const WITH_ENTITY = {includeEntity: true as const};
const PLAY_MODE: EditorMode = "play";

export class EditorAppGameInputSystem extends System {
    private readonly _views = this.createEntityQuery([EditorAppGameView, UiWorldView, UiRect]);
    private _keys!: EditorAppGameViewKeys;
    private _view: Entity = NULL_ENTITY;
    private _area: ProjectViewArea | undefined;
    private _shownMode: EditorMode | undefined;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [RenderingSystemGroup];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._views);
        this._keys = new EditorAppGameViewKeys(this.world);
        this.world.resources.getOrCreate(UiKeyHandlers).add(this._keys);
    }

    protected override onDestroy(): void {
        this.world.resources.tryGet(UiKeyHandlers)?.remove(this._keys);
    }

    onUpdate(): void {
        const resources = this.world.resources;
        const project = resources.getOrCreate(EditorAppProject);
        const frames = project.session?.frames;
        const tree = resources.tryGet(UiTreeIndex);
        this._view = NULL_ENTITY;
        this._area = undefined;
        this._views.stream(VIEW_COMPONENTS, WITH_ENTITY).consume(({entity, view, rect}) => {
            if (this._view !== NULL_ENTITY || frames === undefined || view.source !== frames) return;
            this._view = entity;
            this._area = laidOutGameViewArea(entity, rect, tree, frames);
        });
        const focus = resources.getOrCreate(UiFocus);
        this.focusViewOnPlay(project.play.mode, focus);
        const focused = this._view !== NULL_ENTITY && focus.focused === this._view;
        const forwarded = project.gameInput.forward({focused, areaOrNone: this._area, events: resources.getOrCreate(Input).events});
        project.session?.sendInput(forwarded);
    }

    private focusViewOnPlay(mode: EditorMode, focus: UiFocus): void {
        const entersPlay = this._shownMode !== undefined && this._shownMode !== mode && mode === PLAY_MODE;
        this._shownMode = mode;
        if (entersPlay && this._view !== NULL_ENTITY) focus.focus(this._view, POINTER_FOCUS);
    }
}
