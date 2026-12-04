import {System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {Input} from "@jsengine/engine/input";
import {RenderingSystemGroup} from "@jsengine/engine/rendering";
import {TranslationSystemGroup} from "@jsengine/engine/translation";
import {POINTER_FOCUS, UiClipboard, UiFocus, UiHost, UiKeyHandlers, UiRect, UiTreeIndex, UiWorldView} from "@jsengine/engine/ui";
import type {EditorMode} from "../../editorProtocol";
import {NO_CLIENT} from "../../model/projectGameView";
import type {ProjectGameView} from "../../model/projectGameView";
import type {ProjectViewArea} from "../../model/projectViewPointer";
import {withClipboardCommands} from "../../model/projectWorldClipboard";
import {ProjectWorldHostRelay} from "../../model/projectWorldHostRelay";
import type {NestedTextInputFrame} from "../../model/projectWorldHostRelay";
import {EditorAppGameView} from "./components";
import {EditorAppProject} from "./editorAppProject";
import {laidOutGameViewArea} from "./gameViewArea";
import {EditorAppGameViewKeys} from "./gameViewKeys";
import {ViewPointerCover} from "./viewPointerCover";

interface ShownGameView {
    readonly entity: Entity;
    readonly client: number;
    readonly areaOrNone: ProjectViewArea | undefined;
}

const VIEW_COMPONENTS = {read: {marker: EditorAppGameView, view: UiWorldView, rect: UiRect}};
const WITH_ENTITY = {includeEntity: true as const};
const PLAY_MODE: EditorMode = "play";
const NOTHING_FOCUSED: NestedTextInputFrame = {focused: false, areaOrNone: undefined, textInputOrNone: undefined};

export class EditorAppGameInputSystem extends System {
    private readonly _views = this.createEntityQuery([EditorAppGameView, UiWorldView, UiRect]);
    private readonly _hostRelay = new ProjectWorldHostRelay();
    private readonly _shown = new Map<ProjectGameView, ShownGameView>();
    private _keys!: EditorAppGameViewKeys;
    private _cover!: ViewPointerCover;
    private _shownMode: EditorMode | undefined;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [RenderingSystemGroup];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._views);
        this._cover = new ViewPointerCover(this.world);
        this._keys = new EditorAppGameViewKeys(this.world);
        this.world.resources.getOrCreate(UiKeyHandlers).add(this._keys);
    }

    protected override onDestroy(): void {
        const resources = this.world.resources;
        resources.tryGet(UiKeyHandlers)?.remove(this._keys);
        const host = resources.tryGet(UiHost);
        if (host === undefined) return;
        const restored = this._hostRelay.restoredHost(host);
        if (restored !== host) resources.insert(restored);
    }

    onUpdate(): void {
        const resources = this.world.resources;
        const project = resources.getOrCreate(EditorAppProject);
        const focus = resources.getOrCreate(UiFocus);
        const shown = this.shownGameViews(project);
        this.focusMainViewOnPlay(project.play.mode, focus, shown);
        const events = resources.getOrCreate(Input).events, clipboard = resources.getOrCreate(UiClipboard);
        const hostClipboard = this.relayedHost()?.clipboard;
        let relayed = NOTHING_FOCUSED;
        project.forEachGameView(gameView => {
            const shownView = shown.get(gameView), areaOrNone = shownView?.areaOrNone;
            const focused = shownView !== undefined && focus.focused === shownView.entity, textInputOrNone = gameView.textInput;
            const forwarded = gameView.input.forward({focused, areaOrNone, events});
            gameView.sendInput(withClipboardCommands({forwarded, textInputOrNone, hostOrNone: hostClipboard, clipboard}));
            if (focused) relayed = {focused, areaOrNone, textInputOrNone};
        });
        this._hostRelay.relay(relayed);
    }

    private shownGameViews(project: EditorAppProject): ReadonlyMap<ProjectGameView, ShownGameView> {
        const shown = this._shown, tree = this.world.resources.tryGet(UiTreeIndex), cover = this._cover;
        shown.clear();
        this._views.stream(VIEW_COMPONENTS, WITH_ENTITY).consume(({entity, marker, view, rect}) => {
            const gameView = project.gameViewOf(marker.client);
            if (gameView === undefined || view.source !== gameView.frames || shown.has(gameView)) return;
            const areaOrNone = laidOutGameViewArea(entity, rect, tree, gameView.frames, cover.unitBoxesOver(entity));
            shown.set(gameView, {entity, client: marker.client, areaOrNone});
        });
        return shown;
    }

    private relayedHost(): UiHost | undefined {
        const resources = this.world.resources;
        const host = resources.tryGet(UiHost);
        if (host === undefined) return undefined;
        const relayed = this._hostRelay.relayedHost(host);
        if (relayed !== host) resources.insert(relayed);
        return relayed;
    }

    private focusMainViewOnPlay(mode: EditorMode, focus: UiFocus, shown: ReadonlyMap<ProjectGameView, ShownGameView>): void {
        const entersPlay = this._shownMode !== undefined && this._shownMode !== mode && mode === PLAY_MODE;
        this._shownMode = mode;
        if (!entersPlay) return;
        for (const view of shown.values()) if (view.client === NO_CLIENT) focus.focus(view.entity, POINTER_FOCUS);
    }
}
