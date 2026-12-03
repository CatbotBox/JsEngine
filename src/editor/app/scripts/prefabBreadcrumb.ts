import {commandBufferOf, System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {RenderingSystemGroup} from "@jsengine/engine/rendering";
import {TranslationSystemGroup} from "@jsengine/engine/translation";
import {UiEvents} from "@jsengine/engine/ui";
import type {EditorSceneTab} from "../../model/sceneDocuments";
import {PREFAB_MODE_TEXT, prefabBreadcrumbOf} from "../../model/sceneTabStrip";
import type {PrefabCrumb} from "../../model/sceneTabStrip";
import {rowLayout, textOf} from "./dialogTree";
import {editorAppLookOf} from "./editorAppLook";
import {EditorAppProject} from "./editorAppProject";
import {plainButton} from "./inspectorDrawer";
import {EditorAppPrefabBreadcrumb} from "./sceneTabsComponents";
import {UiTreeBuilder} from "./uiTreeBuilder";
import {destroyUiTrees} from "./uiTrees";

const CRUMB_SEPARATOR = "▸";
const CRUMB_GAP = 1;
const NO_CRUMBS: readonly PrefabCrumb[] = [];
const NOTHING_SHOWN = "";
const TREE_NAME = "prefabBreadcrumb";
const INCLUDE_DISABLED = true;
const ROW_COMPONENTS = {read: {marker: EditorAppPrefabBreadcrumb}};
const EVERY_ROW = {includeEntity: true as const, includeDisabled: INCLUDE_DISABLED};

function crumbsKey(crumbs: readonly PrefabCrumb[]): string {
    return crumbs.map(crumb => `${crumb.tab.key}:${crumb.label}:${crumb.current}`).join("|");
}

export class EditorAppPrefabBreadcrumbSystem extends System {
    private readonly _rows = this.createEntityQuery([EditorAppPrefabBreadcrumb]);
    private readonly _buttons = new Map<Entity, EditorSceneTab>();
    private _parts: Entity[] = [];
    private _shownKey: string | undefined;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [RenderingSystemGroup];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._rows);
    }

    onUpdate(): void {
        const resources = this.world.resources;
        const workspace = resources.getOrCreate(EditorAppProject).workspace;
        const events = resources.tryGet(UiEvents);
        for (const [button, tab] of this._buttons) {
            if (workspace !== undefined && events?.clicked(button) === true) void workspace.scenes.activate(tab);
        }
        const crumbs = workspace === undefined ? NO_CRUMBS : prefabBreadcrumbOf(workspace);
        const key = workspace === undefined ? NOTHING_SHOWN : crumbsKey(crumbs);
        if (key === this._shownKey) return;
        this._shownKey = key;
        this.show(crumbs);
    }

    private show(crumbs: readonly PrefabCrumb[]): void {
        const buffer = commandBufferOf(this.world);
        destroyUiTrees(this.world, buffer, this._parts);
        this._parts = [];
        this._buttons.clear();
        const rows: Entity[] = [];
        this._rows.stream(ROW_COMPONENTS, EVERY_ROW).consume(({entity}) => {
            rows.push(entity);
        });
        const tree = new UiTreeBuilder(this.world, TREE_NAME);
        const note = editorAppLookOf(this.world).note;
        for (const row of rows) {
            if (crumbs.length === 0) continue;
            const crumbsRow = tree.add(row, "crumbs", [rowLayout(CRUMB_GAP)]);
            tree.add(crumbsRow, "mode", [textOf(PREFAB_MODE_TEXT, note)]);
            crumbs.forEach((crumb, index) => {
                if (index > 0) tree.add(crumbsRow, `separator${index}`, [textOf(CRUMB_SEPARATOR, note)]);
                if (crumb.current) tree.add(crumbsRow, `crumb${index}`, [textOf(crumb.label)]);
                else this._buttons.set(tree.add(crumbsRow, `crumb${index}`, [plainButton(), textOf(crumb.label)]), crumb.tab);
            });
            this._parts.push(crumbsRow);
        }
        tree.finish();
    }
}
