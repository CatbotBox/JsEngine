import {System, Unchanged} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {RenderingSystemGroup} from "@jsengine/engine/rendering";
import {TranslationSystemGroup} from "@jsengine/engine/translation";
import {NO_ROW_INDEX, UiEvents, UiKeyHandlers, UiMenuBar, UiMenuBarState} from "@jsengine/engine/ui";
import {editorMenuBar} from "../../model/editorMenuBar";
import {CommandUiMenuBar, sameMenuBarMenus} from "./commandMenuBar";
import {EditorAppCommandKeys} from "./commandKeys";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppMenuBar} from "./menuComponents";

export const CLOSED_MENU_REFRESH_MS = 250;

const NO_ELAPSED_MS = 0;
const INCLUDE_DISABLED = true;
const BAR_COMPONENTS = {read: {state: UiMenuBarState}, write: {bar: UiMenuBar}};
const EVERY_BAR = {includeEntity: true as const, includeDisabled: INCLUDE_DISABLED};

export class EditorAppMenuBarSystem extends System {
    private readonly _bars = this.createEntityQuery([EditorAppMenuBar, UiMenuBar, UiMenuBarState]);
    private _project!: EditorAppProject;
    private _keys!: EditorAppCommandKeys;
    private _built: CommandUiMenuBar | undefined;
    private _sinceRefreshMs = CLOSED_MENU_REFRESH_MS;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [RenderingSystemGroup];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._bars);
        const project = this._project = this.world.resources.getOrCreate(EditorAppProject);
        project.ui.bind(this.world);
        this._keys = new EditorAppCommandKeys(this.world, project.commands, () => project.workspace);
        this.world.resources.getOrCreate(UiKeyHandlers).addAfterTextField(this._keys);
    }

    protected override onDestroy(): void {
        this.world.resources.tryGet(UiKeyHandlers)?.remove(this._keys);
    }

    onUpdate(): void {
        const events = this.world.resources.tryGet(UiEvents);
        const entityManager = this.entityManager;
        for (const choice of events?.of("choose") ?? []) {
            if (entityManager.exists(choice.target) && entityManager.hasComponent(choice.target, EditorAppMenuBar)) this._built?.run(choice.id);
        }
        this._sinceRefreshMs += this.world.time.deltaTimeMs;
        let menuOpen = false;
        this._bars.stream({read: {state: UiMenuBarState}}, EVERY_BAR).consume(({state}) => {
            if (state.open !== NO_ROW_INDEX) menuOpen = true;
        });
        if (!menuOpen && this._built !== undefined && this._sinceRefreshMs < CLOSED_MENU_REFRESH_MS) return;
        this._sinceRefreshMs = NO_ELAPSED_MS;
        const built = this._built = new CommandUiMenuBar(editorMenuBar(this._project.commands));
        this._bars.stream(BAR_COMPONENTS, EVERY_BAR).consume(({bar}) => {
            if (sameMenuBarMenus(bar.menus, built.menus)) return Unchanged;
            bar.menus = built.menus;
            return undefined;
        });
    }
}
