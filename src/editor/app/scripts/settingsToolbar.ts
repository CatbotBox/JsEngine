import {ENTITIES_INCLUDING_DISABLED, NULL_ENTITY, System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {RenderingSystemGroup} from "@jsengine/engine/rendering";
import {TranslationSystemGroup} from "@jsengine/engine/translation";
import {pickerItem, UiEvents, UiPicker, UiPickerState, UiTooltip} from "@jsengine/engine/ui";
import type {EditorMode} from "../../editorProtocol";
import {NO_ADDABLE_RESOURCES_TEXT, settingsToolbarLookOf} from "../../model/settingsLooks";
import type {SettingsResources} from "../../model/settingsResources";
import {showDisabled, showText} from "./dialogTree";
import {EditorAppProject} from "./editorAppProject";
import {widgetOf} from "./inspectorDrawer";
import {EditorAppSettingsAdd, EditorAppSettingsNote, EditorAppSettingsRefresh} from "./settingsComponents";
import {EditorAppSettingsSystem} from "./settingsPanel";
import {EditorAppSettingsPanel} from "./settingsPanelState";

const NO_CHOICES: readonly string[] = [];
const UNAVAILABLE = true;

export class EditorAppSettingsToolbarSystem extends System {
    private readonly _notes = this.createEntityQuery([EditorAppSettingsNote]);
    private readonly _adds = this.createEntityQuery([EditorAppSettingsAdd, UiPicker]);
    private readonly _refreshes = this.createEntityQuery([EditorAppSettingsRefresh]);
    private _shownMode: EditorMode | undefined;
    private _shownPopup: Entity = NULL_ENTITY;
    private _choices: readonly string[] = NO_CHOICES;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup, EditorAppSettingsSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [RenderingSystemGroup];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._adds);
    }

    onUpdate(): void {
        const resources = this.world.resources;
        const panel = resources.getOrCreate(EditorAppSettingsPanel);
        const workspace = resources.getOrCreate(EditorAppProject).workspace;
        const settings = panel.resources;
        if (workspace === undefined || settings === undefined) return;
        const adds = this.entitiesOf(this._adds);
        if (workspace.mode !== this._shownMode) this.showMode(workspace.mode, adds);
        const events = resources.tryGet(UiEvents);
        const requestRefresh = (changed: boolean): void => {
            if (changed) panel.refreshRequested = true;
        };
        for (const refresh of this.entitiesOf(this._refreshes)) if (events?.clicked(refresh) === true) panel.refreshRequested = true;
        for (const [remove, typeName] of panel.removeButtons) if (events?.clicked(remove) === true) void settings.remove(typeName).then(requestRefresh);
        for (const submit of events?.of("submit") ?? []) {
            const chosen = adds.includes(submit.target) ? this._choices[submit.index] : undefined;
            if (chosen !== undefined) void settings.add(chosen).then(requestRefresh);
        }
        for (const add of adds) this.followPopup(add, settings);
    }

    private showMode(mode: EditorMode, adds: readonly Entity[]): void {
        this._shownMode = mode;
        const look = settingsToolbarLookOf(mode);
        for (const note of this.entitiesOf(this._notes)) showText(this.world, note, look.note);
        for (const add of adds) {
            showDisabled(this.world, add, !look.addEnabled);
            const tooltip = widgetOf(this.world, add, UiTooltip);
            if (tooltip !== undefined) tooltip.text = look.addTitle;
        }
    }

    private followPopup(add: Entity, settings: SettingsResources): void {
        const popup = widgetOf(this.world, add, UiPickerState)?.popup ?? NULL_ENTITY;
        if (popup === this._shownPopup) return;
        this._shownPopup = popup;
        if (popup === NULL_ENTITY) return;
        this._choices = NO_CHOICES;
        settings.addableTypeNames().then(names => {
            const picker = widgetOf(this.world, add, UiPicker);
            if (picker === undefined || this._shownPopup !== popup) return;
            this._choices = names;
            picker.items = names.length === 0 ? [Object.assign(pickerItem(NO_ADDABLE_RESOURCES_TEXT), {disabled: UNAVAILABLE})] : names.map(name => pickerItem(name));
        }, error => settings.workspace.reportError(error));
    }

    private entitiesOf(query: typeof this._notes): Entity[] {
        const entities: Entity[] = [];
        query.stream({}, ENTITIES_INCLUDING_DISABLED).consume(({entity}) => void entities.push(entity));
        return entities;
    }
}
