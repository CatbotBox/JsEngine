import {commandBufferOf} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {UiEvents} from "@jsengine/engine/ui";
import type {EditorWorkspace} from "../../model/editorWorkspace";
import {fileFactsOf} from "../../model/fileFacts";
import {baseNameOf, projectFileKind} from "../../model/projectFiles";
import type {ProjectFileKind} from "../../model/projectFiles";
import type {ProjectEntry} from "../../project/projectFileSystem";
import {audioFileSection} from "./audioFileSection";
import {contentsFileSection} from "./contentsFileSection";
import {curveFileSection} from "./curveFileSection";
import {columnLayout, fillWidth, showText, textOf} from "./dialogTree";
import {editorAppLookOf} from "./editorAppLook";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppSystem} from "./editorAppSystem";
import {addFileFactRows} from "./fileFactRows";
import {EditorAppFileInspector} from "./fileInspectorComponents";
import {WorkspaceFileReadings} from "./fileReadings";
import type {FileSection, FileSectionFactory} from "./fileSection";
import {inspectorSubjectOf} from "./inspectorSubject";
import {entitiesIncludingDisabled, showIf} from "./shownEntities";
import {showPadding} from "./systemsLayout";
import {systemsLookOf} from "./systemsLook";
import {destroyUiTrees} from "./uiTrees";
import {UiTreeBuilder} from "./uiTreeBuilder";

const SECTIONS: Partial<Record<ProjectFileKind, FileSectionFactory>> = {
    audio: audioFileSection,
    curve: curveFileSection,
    image: contentsFileSection,
    pattern: contentsFileSection,
    code: contentsFileSection,
    scene: contentsFileSection,
    prefab: contentsFileSection,
    dataAsset: contentsFileSection,
    other: contentsFileSection,
};
const NO_PARTS: readonly Entity[] = [];

export class EditorAppFileInspectorSystem extends EditorAppSystem {
    private readonly _inspectors = this.createEntityQuery([EditorAppFileInspector]);
    private readonly _readings = new WorkspaceFileReadings();
    private _shownWorkspace: EditorWorkspace | undefined;
    private _shownPath: string | undefined;
    private _shownEntry: ProjectEntry | undefined;
    private _parts: readonly Entity[] = NO_PARTS;
    private _factValues: readonly Entity[] = NO_PARTS;
    private _section: FileSection | undefined;

    protected onCreate(): void {
        this.requireQueryOrResourceForUpdate(this._inspectors, EditorAppProject);
    }

    protected override onDestroy(): void {
        this._section?.dispose?.();
        this._readings.dispose();
    }

    onUpdate(): void {
        const project = this.world.resources.getOrCreate(EditorAppProject), workspace = project.workspace;
        const inspectors = entitiesIncludingDisabled(this._inspectors), inspector = inspectors[0];
        const shown = inspectorSubjectOf(project) === "file";
        for (const container of inspectors) showIf(this.world, container, shown);
        if (inspector === undefined) return;
        const entry = shown ? workspace?.inspectedFile : undefined;
        if (entry?.path !== this._shownPath || workspace !== this._shownWorkspace) this.rebuild(workspace, inspector, entry);
        else if (entry !== undefined && entry !== this._shownEntry) this.showFacts(entry);
        this._shownEntry = entry;
        if (this._section === undefined) return;
        for (const event of this.world.resources.tryGet(UiEvents)?.within(inspector) ?? []) this._section.handle(event);
        this._section.refresh();
    }

    private rebuild(workspace: EditorWorkspace | undefined, inspector: Entity, entry: ProjectEntry | undefined): void {
        destroyUiTrees(this.world, commandBufferOf(this.world), this._parts);
        this._parts = this._factValues = NO_PARTS;
        this._section?.dispose?.();
        this._section = undefined;
        this._shownPath = entry?.path;
        this._shownWorkspace = workspace;
        if (workspace === undefined || entry === undefined) return;
        const look = editorAppLookOf(this.world), spacing = systemsLookOf(this.world), {world} = this;
        showPadding(world, inspector, spacing.inspectorPaddingX, spacing.inspectorPaddingY);
        const tree = new UiTreeBuilder(world, "fileInspector");
        const page = tree.add(inspector, "page", [columnLayout(spacing.inspectorRowGap), fillWidth()]);
        tree.add(page, "name", [Object.assign(textOf(baseNameOf(entry.path), look.text), {overflow: "ellipsis"}), fillWidth()]);
        this._factValues = addFileFactRows(tree, page, fileFactsOf(entry), look, spacing);
        this._section = SECTIONS[projectFileKind(entry.path)]?.({world, tree, look, workspace, readings: this._readings.of(workspace), parent: page, path: entry.path, sizeBytes: entry.size});
        this._parts = [page];
        tree.finishReplacingChildrenOf(inspector);
    }

    private showFacts(entry: ProjectEntry): void {
        fileFactsOf(entry).forEach(([, value], index) => showText(this.world, this._factValues[index], value));
    }
}
