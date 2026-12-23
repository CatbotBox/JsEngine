import {createSystems, EntityQuery, World} from "@jsengine/engine/core";
import type {Component, ComponentCtor, Entity, SystemCtor, System} from "@jsengine/engine/core";
import type {Platform} from "@jsengine/engine/platform";
import {Parent} from "@jsengine/engine/translation";
import {UI_INPUT_SYSTEMS, UI_LIST_SYSTEMS, UI_SCROLL_LAYOUT_SYSTEMS, UI_TREE_VIEW_SYSTEMS, UiListRow, UiText} from "@jsengine/engine/ui";
import type {EditorWorkspace} from "../../model/editorWorkspace";
import {FakeSystemsEditorWorld} from "../../model/fakeSystemsEditorWorld";
import {MemoryProjectTree} from "../../model/memoryProjectTree";
import systemRowPrefab from "../prefabs/systemRow.prefab.json";
import {loadAppPanel} from "./appPanelLoading";
import type {AppPanelList} from "./appPanelLoading";
import {openFakeWorkspace} from "./appTestWorkspace";
import {AppUiTestWorld} from "./appUiTestWorld";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppEntitySystemsSystem} from "./entitySystemsList";
import {INSPECTOR_PANEL_SCHEMAS} from "./inspectorPanelTestSchemas";
import {EditorAppSystemInspectorSystem} from "./systemInspector";
import {EditorAppSystemLinkSystem} from "./systemLinks";
import {EditorAppSystemRowFillSystem} from "./systemRowFill";
import {EditorAppSystemRowState, EditorAppSystemRowTiming, EditorAppSystemRowWarning} from "./systemsComponents";
import {EditorAppSystemsSystem} from "./systemsPanel";

export type SystemsPanelName = "systemsPanel" | "entitySystemsPanel" | "inspectorPanel";

export interface ShownSystemRow {
    readonly index: number;
    readonly row: Entity;
    readonly label: Readonly<UiText>;
    readonly state: string;
    readonly timing: string;
    readonly warning: string;
}

const SCREEN_WIDTH = 80;
const SCREEN_HEIGHT = 30;
const SYSTEM_TREE_LIST: AppPanelList = {name: "systemsTree", rowPrefabPath: "prefabs/systemRow.prefab.json", rowPrefabDocument: systemRowPrefab};
const INCLUDE_DISABLED = true;
const ALSO_DISABLED = {includeEntity: true as const, includeDisabled: INCLUDE_DISABLED};
const PANEL_SYSTEMS: readonly SystemCtor<System>[] = [EditorAppSystemsSystem, EditorAppSystemRowFillSystem, EditorAppSystemLinkSystem, EditorAppEntitySystemsSystem, EditorAppSystemInspectorSystem];

export class SystemsTestWorld extends AppUiTestWorld {
    public readonly project: EditorAppProject;
    public readonly editorWorld = new FakeSystemsEditorWorld();
    private readonly named: ReadonlyMap<string, Entity>;

    public constructor(platform: Platform, panelName: SystemsPanelName) {
        super(new World({platform}));
        createSystems(this.world, [...UI_INPUT_SYSTEMS, ...UI_SCROLL_LAYOUT_SYSTEMS, ...UI_LIST_SYSTEMS, ...UI_TREE_VIEW_SYSTEMS, ...PANEL_SYSTEMS]);
        this.named = loadAppPanel(this.world, {
            panelName, schemas: INSPECTOR_PANEL_SCHEMAS, screenWidth: SCREEN_WIDTH, screenHeight: SCREEN_HEIGHT, ...(panelName === "systemsPanel" ? {list: SYSTEM_TREE_LIST} : {}),
        });
        this.project = this.world.resources.getOrCreate(EditorAppProject);
    }

    public get workspace(): EditorWorkspace {
        const workspace = this.project.workspace;
        if (workspace === undefined) throw new Error("the systems test world has no workspace; call open() first");
        return workspace;
    }

    public async open(): Promise<void> {
        openFakeWorkspace(this.project, this.editorWorld.client, new MemoryProjectTree());
        await this.settle();
    }

    public entity(name: string): Entity {
        const found = this.named.get(name);
        if (found === undefined) throw new Error(`the panel has no entity named ${name}`);
        return found;
    }

    public shown(name: string): boolean {
        return this.world.entityManager.isEnabled(this.entity(name));
    }

    public text(name: string): string {
        return this.component(this.entity(name), UiText).text;
    }

    public builtNamed(name: string): Entity {
        let found: Entity | undefined;
        new EntityQuery(this.world, [Parent]).stream({read: {parent: Parent}}, ALSO_DISABLED).forEach(({entity}) => {
            if (this.world.entityManager.nameOf(entity) === name) found = entity;
        });
        if (found === undefined) throw new Error(`no built entity named ${name}`);
        return found;
    }

    public shownTexts(): string[] {
        const texts: string[] = [];
        new EntityQuery(this.world, [UiText]).stream({read: {text: UiText}}).forEach(({text}) => {
            if (text.text.length > 0) texts.push(text.text);
        });
        return texts;
    }

    public shownSystemRows(): ShownSystemRow[] {
        const entityManager = this.world.entityManager;
        const states = this.rowPartTexts(EditorAppSystemRowState), timings = this.rowPartTexts(EditorAppSystemRowTiming), warnings = this.rowPartTexts(EditorAppSystemRowWarning);
        const rows: ShownSystemRow[] = [];
        new EntityQuery(this.world, [UiListRow, UiText]).stream({read: {row: UiListRow, label: UiText}}, {includeEntity: true}).forEach(({entity, row, label}) => {
            if (row.index >= 0 && entityManager.isEnabled(entity)) rows.push({index: row.index, row: entity, label, state: states.get(entity) ?? "", timing: timings.get(entity) ?? "", warning: warnings.get(entity) ?? ""});
        });
        return rows.sort((a, b) => a.index - b.index);
    }

    private rowPartTexts(marker: ComponentCtor<Component>): ReadonlyMap<Entity, string> {
        const texts = new Map<Entity, string>();
        new EntityQuery(this.world, [marker, UiText, Parent]).stream({read: {text: UiText, parent: Parent}}).forEach(({text, parent}) => {
            texts.set(parent.entity, text.text);
        });
        return texts;
    }

    public rowLabeled(label: string): ShownSystemRow {
        const found = this.shownSystemRows().find(row => row.label.text === label);
        if (found === undefined) throw new Error(`the System Hierarchy shows no row ${label}`);
        return found;
    }

    public dispose(): void {
        this.project.dispose();
    }
}
