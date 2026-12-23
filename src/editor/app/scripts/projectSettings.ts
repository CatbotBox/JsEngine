import {commandBufferOf} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {UiTabs} from "@jsengine/engine/ui";
import type {UiEvents} from "@jsengine/engine/ui";
import {ProjectSettingsModel} from "../../model/projectSettingsModel";
import {CLOSE_PROMPT, PROJECT_SETTINGS_CLOSE_CHOICES, PROJECT_SETTINGS_TABS, PROJECT_SETTINGS_TITLE} from "../../model/projectSettingsTexts";
import type {ProjectSettingsCloseChoice} from "../../model/projectSettingsTexts";
import {columnLayout, fillWidth} from "./dialogTree";
import {EditorAppDialogSystem} from "./dialogSystem";
import type {EditorAppDialogKind} from "./editorAppDialogs";
import {EditorAppProject} from "./editorAppProject";
import {PROJECT_SETTINGS_PAGES, projectSettingsServicesOf} from "./projectSettingsPages";
import {asksToSave, showProjectSettingsFooter, showProjectSettingsTabTitles, spawnProjectSettingsModal} from "./projectSettingsModal";
import type {ProjectSettingsModal} from "./projectSettingsModal";
import {SettingsFocusKeeper} from "./settingsFocus";
import type {SettingsPage} from "./settingsPage";
import {destroyUiTrees} from "./uiTrees";
import {UiTreeBuilder} from "./uiTreeBuilder";

const NOT_SHOWN = -1;
const NO_ROOTS: readonly Entity[] = [];
const PAGE_GAP = 0;

function nothingToStop(): void {
}

export class EditorAppProjectSettingsSystem extends EditorAppDialogSystem<ProjectSettingsModal> {
    protected readonly kind: EditorAppDialogKind = "projectSettings";
    private _model: ProjectSettingsModel | undefined;
    private _stopFollowingFiles: () => void = nothingToStop;
    private _page: SettingsPage | undefined;
    private readonly _focusKeeper = new SettingsFocusKeeper();
    private _shownRoots: readonly Entity[] = NO_ROOTS;
    private _shownTab = NOT_SHOWN;
    private _shownRevision = NOT_SHOWN;
    private _rebuildRequested = false;
    private _closing = false;

    protected spawn(project: EditorAppProject): ProjectSettingsModal {
        const model = this._model = project.projectSettings = new ProjectSettingsModel(projectSettingsServicesOf(project), project.keptSettings);
        project.keptSettings = undefined;
        this._stopFollowingFiles = project.workspace?.session.files.onChange(change => void model.filesChanged(change.paths)) ?? nothingToStop;
        this._shownRoots = NO_ROOTS;
        this._shownTab = this._shownRevision = NOT_SHOWN;
        void model.load();
        return spawnProjectSettingsModal(this.world);
    }

    protected override forgotten(): void {
        const project = this.world.resources.tryGet(EditorAppProject);
        if (project !== undefined && project.projectSettings === this._model) project.projectSettings = undefined;
        this._stopFollowingFiles();
        this._stopFollowingFiles = nothingToStop;
        this._model = undefined;
        this._page = undefined;
    }

    protected follow(shown: ProjectSettingsModal, events: UiEvents, project: EditorAppProject): void {
        const model = this._model;
        if (model === undefined) return;
        this._focusKeeper.restoreSelection(this.world);
        if (events.clicked(shown.close)) void this.closeAsked(project, model);
        if (model.savable && asksToSave(shown, events)) void model.save();
        if (events.clicked(shown.revert)) void model.load();
        this._page?.follow(events);
        const active = this.entityManager.getComponent<UiTabs>(shown.tabs, UiTabs)?.active ?? NOT_SHOWN;
        if (active !== this._shownTab || model.revision !== this._shownRevision || this._rebuildRequested) this.rebuild(shown, model, active);
        this._page?.showState();
        showProjectSettingsTabTitles(this.world, shown, model);
        showProjectSettingsFooter(this.world, shown, model);
    }

    private rebuild(shown: ProjectSettingsModal, model: ProjectSettingsModel, active: number): void {
        const tab = PROJECT_SETTINGS_TABS[active];
        this._shownTab = active;
        this._shownRevision = model.revision;
        this._rebuildRequested = false;
        this._focusKeeper.hold(this.world);
        destroyUiTrees(this.world, commandBufferOf(this.world), this._shownRoots);
        this._shownRoots = NO_ROOTS;
        if (tab === undefined) return;
        const tree = new UiTreeBuilder(this.world, `projectSettings.${tab}`);
        const content = tree.add(shown.pages[tab], "content", [columnLayout(PAGE_GAP), fillWidth()]);
        this._page = PROJECT_SETTINGS_PAGES[tab]({world: this.world, model, tree, page: content, rebuild: () => this._rebuildRequested = true});
        this._shownRoots = [content];
        tree.finish();
        this._focusKeeper.regainIn(this.world, tree);
    }

    private async closeAsked(project: EditorAppProject, model: ProjectSettingsModel): Promise<void> {
        if (this._closing) return;
        this._closing = true;
        try {
            const choice = model.dirty ? await project.prompts.askForChoice<ProjectSettingsCloseChoice>({title: PROJECT_SETTINGS_TITLE, message: CLOSE_PROMPT, choices: PROJECT_SETTINGS_CLOSE_CHOICES}) : "discard";
            if (choice === undefined || (choice === "save" && !await model.save())) return;
            if (this._model === model) this.close();
        } finally {
            this._closing = false;
        }
    }
}
