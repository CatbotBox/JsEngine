import {System, Unchanged} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {RenderingSystemGroup} from "@jsengine/engine/rendering";
import {TranslationSystemGroup} from "@jsengine/engine/translation";
import {UiEvents, UiInteractable, UiText, UiTextField} from "@jsengine/engine/ui";
import type {Command} from "../../model/commandRegistry";
import {EMPTY_FOLDER_TEXT, NO_SEARCH_RESULTS_TEXT, projectCrumbs, SEARCH_RESULTS_TEXT} from "../../model/projectListing";
import type {ProjectPanel} from "../../model/projectPanel";
import type {EditorAppCommands} from "./editorAppCommands";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppProjectCommand, EditorAppProjectEmpty, EditorAppProjectPath, EditorAppProjectSearch} from "./projectComponents";
import {EditorAppProjectPanelSystem} from "./projectPanelHost";

export const PROJECT_PATH_SEPARATOR = " / ";

const INCLUDE_DISABLED = true;
const NO_TEXT = "";
const EVERY_ENTITY = {includeEntity: true as const, includeDisabled: INCLUDE_DISABLED};
const SEARCH_COMPONENTS = {write: {field: UiTextField}};
const TEXT_COMPONENTS = {write: {text: UiText}};
const COMMAND_COMPONENTS = {read: {command: EditorAppProjectCommand}, write: {interactable: UiInteractable}};

export function projectPathText(panel: ProjectPanel, rootLabel: string): string {
    return panel.searching ? SEARCH_RESULTS_TEXT : projectCrumbs(rootLabel, panel.currentFolder).map(crumb => crumb.label).join(PROJECT_PATH_SEPARATOR);
}

export function projectEmptyText(panel: ProjectPanel): string {
    if (panel.shownItems().length > 0) return NO_TEXT;
    return panel.searching ? NO_SEARCH_RESULTS_TEXT : EMPTY_FOLDER_TEXT;
}

function headerCommand(commands: EditorAppCommands, id: string): Command<string> | Command<void> | undefined {
    const assets = commands.assets;
    return [assets.createFolder, assets.createScene, assets.refresh].find(command => command.id === id);
}

export class EditorAppProjectHeaderSystem extends System {
    private readonly _searches = this.createEntityQuery([EditorAppProjectSearch, UiTextField]);
    private readonly _paths = this.createEntityQuery([EditorAppProjectPath, UiText]);
    private readonly _empties = this.createEntityQuery([EditorAppProjectEmpty, UiText]);
    private readonly _commands = this.createEntityQuery([EditorAppProjectCommand, UiInteractable]);
    private readonly _toggled: Entity[] = [];
    private _shownSearch = NO_TEXT;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup, EditorAppProjectPanelSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [RenderingSystemGroup];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._commands);
    }

    onUpdate(): void {
        const project = this.world.resources.getOrCreate(EditorAppProject);
        const panel = project.projectPanel;
        const events = this.world.resources.tryGet(UiEvents);
        this._commands.stream(COMMAND_COMPONENTS, EVERY_ENTITY).consume(({entity, command, interactable}) => {
            const shown = headerCommand(project.commands, command.command);
            if (shown !== undefined && events?.clicked(entity) === true) shown.runAlone();
            const disabled = shown === undefined || !shown.stateAlone().enabled;
            if (interactable.disabled === disabled) return Unchanged;
            interactable.disabled = disabled;
            return undefined;
        });
        const workspace = project.workspace;
        if (panel !== undefined && workspace !== undefined) this.followSearch(panel);
        const pathText = panel === undefined || workspace === undefined ? NO_TEXT : projectPathText(panel, workspace.session.files.rootLabel);
        this._paths.stream(TEXT_COMPONENTS, EVERY_ENTITY).consume(({text}) => this.show(text, pathText));
        this.showEmptyText(panel === undefined ? NO_TEXT : projectEmptyText(panel));
    }

    private followSearch(panel: ProjectPanel): void {
        this._searches.stream(SEARCH_COMPONENTS, EVERY_ENTITY).consume(({field}) => {
            if (field.text !== this._shownSearch) panel.setSearch(field.text);
            const changed = field.text !== panel.search;
            if (changed) field.text = panel.search;
            this._shownSearch = field.text;
            return changed ? undefined : Unchanged;
        });
    }

    private showEmptyText(emptyText: string): void {
        const toggled = this._toggled;
        toggled.length = 0;
        const entityManager = this.entityManager;
        this._empties.stream(TEXT_COMPONENTS, EVERY_ENTITY).consume(({entity, text}) => {
            if (entityManager.isEnabled(entity) !== (emptyText !== NO_TEXT)) toggled.push(entity);
            return this.show(text, emptyText);
        });
        for (const entity of toggled) entityManager.setEnabledState(entity, emptyText !== NO_TEXT);
    }

    private show(text: UiText, shown: string): undefined | typeof Unchanged {
        if (text.text === shown) return Unchanged;
        text.text = shown;
        return undefined;
    }
}
