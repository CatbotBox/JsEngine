import {System, Unchanged} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {RenderingSystemGroup} from "@jsengine/engine/rendering";
import {TranslationSystemGroup} from "@jsengine/engine/translation";
import {UiDropValidators, UiEvents, UiKeyHandlers, UiText, UiTextField, UiTreeSources, UiTreeView} from "@jsengine/engine/ui";
import {EditorAppCommandKeys} from "./commandKeys";
import {EditorAppHierarchy, EditorAppHierarchyCount, EditorAppHierarchyCreate, EditorAppHierarchySearch} from "./components";
import {EditorAppConsoleCopySystem} from "./consoleCopy";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppHierarchyDrops} from "./hierarchyDropTargets";
import {EditorAppHierarchyPanel} from "./hierarchyPanelState";

const INCLUDE_DISABLED = true;
const ALSO_DISABLED = {includeDisabled: INCLUDE_DISABLED};
const WITH_ENTITY = {includeEntity: true as const, includeDisabled: INCLUDE_DISABLED};
const CLICKABLE = {includeEntity: true as const};
const VIEW_COMPONENTS = {write: {view: UiTreeView}};
const SEARCH_COMPONENTS = {read: {field: UiTextField}};
const COUNT_COMPONENTS = {write: {text: UiText}};
const CREATE_COMPONENTS = {read: {create: EditorAppHierarchyCreate}};
const NO_SEARCH = "";
const NO_ENTITIES = 0;

export function hierarchyCountText(entityCount: number): string {
    return entityCount === 1 ? "1 entity" : `${entityCount} entities`;
}

export class EditorAppHierarchySystem extends System {
    private readonly _views = this.createEntityQuery([EditorAppHierarchy, UiTreeView]);
    private readonly _searches = this.createEntityQuery([EditorAppHierarchySearch, UiTextField]);
    private readonly _counts = this.createEntityQuery([EditorAppHierarchyCount, UiText]);
    private readonly _creates = this.createEntityQuery([EditorAppHierarchyCreate]);
    private _panel!: EditorAppHierarchyPanel;
    private _project!: EditorAppProject;
    private _drops!: EditorAppHierarchyDrops;
    private _keys!: EditorAppCommandKeys;
    private readonly _shownViews: Entity[] = [];

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup, EditorAppConsoleCopySystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [RenderingSystemGroup];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._views);
        const resources = this.world.resources;
        const panel = this._panel = resources.getOrCreate(EditorAppHierarchyPanel);
        const project = this._project = resources.getOrCreate(EditorAppProject);
        resources.getOrCreate(UiTreeSources).add(panel.tree);
        this._drops = new EditorAppHierarchyDrops(this.world, panel.tree, () => project.workspace);
        resources.getOrCreate(UiDropValidators).add(this._drops);
        this._keys = new EditorAppCommandKeys(this.world, project.commands, () => project.workspace);
        resources.getOrCreate(UiKeyHandlers).addAfterTextField(this._keys);
    }

    protected override onDestroy(): void {
        const resources = this.world.resources;
        resources.tryGet(UiTreeSources)?.remove(this._panel.tree);
        resources.tryGet(UiDropValidators)?.remove(this._drops);
        resources.tryGet(UiKeyHandlers)?.remove(this._keys);
    }

    onUpdate(): void {
        const workspace = this._project.workspace;
        const tree = this._panel.tree;
        tree.show(workspace);
        const views = this._shownViews;
        views.length = 0;
        const search = this.searchText();
        this._views.stream(VIEW_COMPONENTS, WITH_ENTITY).consume(({entity, view}) => {
            views.push(entity);
            if (view.search === search) return Unchanged;
            view.search = search;
            return undefined;
        });
        if (views.length !== tree.views.size || views.some(view => !tree.views.has(view))) tree.views = new Set(views);
        const countText = hierarchyCountText(workspace?.entities.length ?? NO_ENTITIES);
        this._counts.stream(COUNT_COMPONENTS, ALSO_DISABLED).consume(({text}) => {
            if (text.text === countText) return Unchanged;
            text.text = countText;
            return undefined;
        });
        this.createOnClicks();
    }

    private searchText(): string {
        let search = NO_SEARCH;
        this._searches.stream(SEARCH_COMPONENTS, ALSO_DISABLED).consume(({field}) => {
            if (search === NO_SEARCH) search = field.text;
        });
        return search;
    }

    private createOnClicks(): void {
        const events = this.world.resources.tryGet(UiEvents);
        if (events === undefined) return;
        this._creates.stream(CREATE_COMPONENTS, CLICKABLE).consume(({entity}) => {
            if (events.clicked(entity)) this._project.commands.entity.createEmpty.runAlone();
        });
    }
}
