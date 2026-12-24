import {commandBufferOf, NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity, System, SystemCtor} from "@jsengine/engine/core";
import {TranslationSystemGroup} from "@jsengine/engine/translation";
import type {EditorComponentDescription} from "../../editorProtocol";
import {EMPTY_SELECTION_DETAILS} from "../../model/editorRefresh";
import type {EditorWorkspace} from "../../model/editorWorkspace";
import type {FieldDrawerFactories} from "../../model/fieldDrawerExtensions";
import {inspectedComponents} from "../../model/inspectorSelection";
import {fieldValuesOf} from "../../model/multiSelection";
import type {SharedComponent} from "../../model/multiSelection";
import {prefabOverrideMarksOf} from "../../model/prefabOverrideMarks";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppSystem} from "./editorAppSystem";
import {EditorAppFieldDrawers} from "./fieldDrawers";
import {inspectionOf, sameEntities} from "./inspection";
import type {Inspection} from "./inspection";
import {InspectorFoldoutBuilder} from "./inspectorBuild";
import {EditorAppInspector} from "./inspectorComponents";
import {EditorAppInspectorEditSystem} from "./inspectorEdits";
import {EditorAppInspectorHeaderSystem} from "./inspectorHeader";
import {EditorAppInspectorPanel} from "./inspectorPanelState";
import {showOverrideMarks} from "./inspectorOverrideMarks";
import {inspectorStructureKey} from "./inspectorStructure";
import {destroyUiTrees} from "./uiTrees";

const LIST_COMPONENTS = {read: {list: EditorAppInspector}};
const WITH_ENTITY = {includeEntity: true as const};
const NO_SCHEMAS: ReadonlyMap<string, EditorComponentDescription> = new Map();

export class EditorAppInspectorSystem extends EditorAppSystem {
    private readonly _lists = this.createEntityQuery([EditorAppInspector]);

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup, EditorAppInspectorEditSystem, EditorAppInspectorHeaderSystem];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._lists);
    }

    protected override onDestroy(): void {
        this.world.resources.tryGet(EditorAppInspectorPanel)?.dispose();
    }

    onUpdate(): void {
        const resources = this.world.resources;
        const workspace = resources.getOrCreate(EditorAppProject).workspace;
        const panel = resources.getOrCreate(EditorAppInspectorPanel);
        const inspection = inspectionOf(workspace);
        if (inspection.selectionDetails !== panel.shownDetails || workspace?.schemas !== panel.shownSchemas || this.drawers() !== panel.shownDrawers || panel.rebuildPending) this.follow(workspace, panel, inspection);
        for (const {binding} of panel.fields) binding.refresh();
    }

    private drawers(): FieldDrawerFactories {
        return this.world.resources.getOrCreate(EditorAppFieldDrawers).factories;
    }

    private follow(workspace: EditorWorkspace | undefined, panel: EditorAppInspectorPanel, inspection: Inspection): void {
        const components = workspace === undefined ? [] : inspectedComponents(inspection.details, workspace.schemas);
        const key = inspectorStructureKey(inspection.entities, components, workspace?.schemas ?? NO_SCHEMAS);
        const rebuilds = key !== panel.shownKey || workspace?.schemas !== panel.shownSchemas || this.drawers() !== panel.shownDrawers;
        panel.rebuildPending = rebuilds && sameEntities(inspection.entities, panel.entities) && panel.editing;
        if (rebuilds && !panel.rebuildPending) this.rebuild(workspace, panel, inspection, components, key);
        else this.showValues(workspace, panel, inspection, components);
    }

    private rebuild(workspace: EditorWorkspace | undefined, panel: EditorAppInspectorPanel, inspection: Inspection, components: readonly SharedComponent[], key: string): void {
        const buffer = commandBufferOf(this.world);
        destroyUiTrees(this.world, buffer, panel.foldouts);
        panel.clear();
        panel.shownKey = key;
        panel.shownSchemas = workspace?.schemas;
        panel.shownDrawers = this.drawers();
        panel.shownDetails = inspection.selectionDetails;
        const list = this.list();
        if (workspace === undefined || list === NULL_ENTITY) return;
        panel.entities = inspection.entities;
        panel.rotations.retainEntities(new Set(workspace.entities.map(summary => summary.entity)));
        const marks = prefabOverrideMarksOf(inspection.selectionDetails ?? EMPTY_SELECTION_DETAILS);
        const builder = new InspectorFoldoutBuilder(this.world, buffer, workspace, panel, marks, this.world.resources.getOrCreate(EditorAppProject).commands.component);
        panel.foldouts = components.map(component => builder.build(list, component));
    }

    private showValues(workspace: EditorWorkspace | undefined, panel: EditorAppInspectorPanel, inspection: Inspection, components: readonly SharedComponent[]): void {
        panel.shownDetails = inspection.selectionDetails;
        if (workspace !== undefined && inspection.selectionDetails !== undefined) showOverrideMarks(this.world, panel, prefabOverrideMarksOf(inspection.selectionDetails));
        const byTypeName = new Map(components.map(component => [component.typeName, component]));
        for (const {typeName, key, binding} of panel.fields) {
            const component = byTypeName.get(typeName);
            if (component !== undefined) binding.show(fieldValuesOf(component, key));
        }
    }

    private list(): Entity {
        let found: Entity = NULL_ENTITY;
        this._lists.stream(LIST_COMPONENTS, WITH_ENTITY).consume(({entity}) => {
            if (found === NULL_ENTITY) found = entity;
        });
        return found;
    }
}
