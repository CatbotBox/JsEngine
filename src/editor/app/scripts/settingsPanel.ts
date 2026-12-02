import {commandBufferOf, System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {RenderingSystemGroup} from "@jsengine/engine/rendering";
import {TranslationSystemGroup} from "@jsengine/engine/translation";
import {NOT_IN_TREE, UiTreeIndex} from "@jsengine/engine/ui";
import type {EditorResourceDescription, EditorResourceDetails} from "../../editorProtocol";
import type {EditorWorkspace} from "../../model/editorWorkspace";
import {resourceLookOf, settingsPollIntervalMs} from "../../model/settingsLooks";
import {SettingsResources} from "../../model/settingsResources";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppFieldForms} from "./fieldForms";
import {EditorAppSettingsEmpty, EditorAppSettingsResources} from "./settingsComponents";
import {SettingsFoldoutBuilder, showResourceLook} from "./settingsFoldouts";
import {EditorAppSettingsPanel} from "./settingsPanelState";
import {showIf} from "./shownEntities";
import {destroyUiTrees} from "./uiTrees";

const INCLUDE_DISABLED = true;
const WITH_ENTITY = {includeEntity: true as const};
const EVERY_ENTITY = {includeEntity: true as const, includeDisabled: INCLUDE_DISABLED};
const KEY_SEPARATOR = "|";

export class EditorAppSettingsSystem extends System {
    private readonly _lists = this.createEntityQuery([EditorAppSettingsResources]);
    private readonly _empties = this.createEntityQuery([EditorAppSettingsEmpty]);
    private _shownSchemas: ReadonlyMap<string, EditorResourceDescription> | undefined;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [RenderingSystemGroup];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._lists);
        const resources = this.world.resources;
        resources.getOrCreate(EditorAppFieldForms).forms.add(resources.getOrCreate(EditorAppSettingsPanel).form);
    }

    protected override onDestroy(): void {
        const panel = this.world.resources.tryGet(EditorAppSettingsPanel);
        if (panel === undefined) return;
        this.world.resources.tryGet(EditorAppFieldForms)?.forms.delete(panel.form);
        panel.form.dispose();
    }

    onUpdate(): void {
        const resources = this.world.resources;
        const panel = resources.getOrCreate(EditorAppSettingsPanel);
        const workspace = resources.getOrCreate(EditorAppProject).workspace;
        const list = this.list();
        if (workspace !== panel.resources?.workspace) this.follow(panel, workspace);
        const settings = panel.resources;
        if (workspace === undefined || settings === undefined || list === undefined) return;
        const change = settings.followState();
        if (change.modeChanged) for (const [typeName, path] of panel.dataAssetPaths) showResourceLook(this.world, panel, typeName, resourceLookOf(typeName, path, workspace.mode));
        if (change.refresh || workspace.resourceSchemas !== this._shownSchemas) panel.refreshRequested = true;
        this._shownSchemas = workspace.resourceSchemas;
        const tree = resources.tryGet(UiTreeIndex);
        const visible = tree !== undefined && tree.indexOf(list) !== NOT_IN_TREE;
        panel.sinceReadMs += this.world.time.frameDeltaTimeMs;
        if (visible && panel.sinceReadMs >= settingsPollIntervalMs(workspace.mode)) panel.refreshRequested = true;
        if (visible && panel.refreshRequested && !panel.reading) this.read(panel, settings);
        if (panel.pending !== undefined) this.show(panel, workspace, settings, list, panel.pending);
    }

    private follow(panel: EditorAppSettingsPanel, workspace: EditorWorkspace | undefined): void {
        destroyUiTrees(this.world, commandBufferOf(this.world), panel.foldouts);
        panel.clear();
        panel.resources = workspace === undefined ? undefined : new SettingsResources(workspace);
        panel.pending = undefined;
        panel.refreshRequested = true;
    }

    private read(panel: EditorAppSettingsPanel, settings: SettingsResources): void {
        panel.refreshRequested = false;
        panel.reading = true;
        panel.sinceReadMs = 0;
        const done = (details: readonly EditorResourceDetails[] | undefined): void => {
            panel.reading = false;
            if (details !== undefined && panel.resources === settings) panel.pending = details;
        };
        settings.read().then(done, () => done(undefined));
    }

    private show(panel: EditorAppSettingsPanel, workspace: EditorWorkspace, settings: SettingsResources, list: Entity, details: readonly EditorResourceDetails[]): void {
        const key = details.map(entry => entry.typeName).join(KEY_SEPARATOR);
        const rebuilds = key !== panel.shownKey || workspace.resourceSchemas !== panel.shownSchemas;
        if (rebuilds && panel.form.editing) return;
        panel.pending = undefined;
        this.showEmpty(details.length === 0);
        if (!rebuilds) {
            for (const entry of details) this.showValues(panel, workspace, entry);
            return;
        }
        destroyUiTrees(this.world, commandBufferOf(this.world), panel.foldouts);
        panel.clear();
        panel.shownKey = key;
        panel.shownSchemas = workspace.resourceSchemas;
        const builder = new SettingsFoldoutBuilder(this.world, workspace, panel, settings);
        panel.foldouts = details.flatMap(entry => builder.build(list, entry) ?? []);
    }

    private showValues(panel: EditorAppSettingsPanel, workspace: EditorWorkspace, details: EditorResourceDetails): void {
        for (const [key, value] of Object.entries(details.fields)) panel.form.show(details.typeName, key, [value]);
        panel.dataAssetPaths.set(details.typeName, details.dataAssetPath);
        showResourceLook(this.world, panel, details.typeName, resourceLookOf(details.typeName, details.dataAssetPath, workspace.mode));
    }

    private showEmpty(empty: boolean): void {
        const empties: Entity[] = [];
        this._empties.stream({}, EVERY_ENTITY).consume(({entity}) => void empties.push(entity));
        for (const entity of empties) showIf(this.world, entity, empty);
    }

    private list(): Entity | undefined {
        let found: Entity | undefined;
        this._lists.stream({}, WITH_ENTITY).consume(({entity}) => {
            if (found === undefined) found = entity;
        });
        return found;
    }
}
