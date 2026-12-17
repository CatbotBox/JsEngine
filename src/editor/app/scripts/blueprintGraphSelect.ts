import {commandBufferOf, NULL_ENTITY, System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {RenderingSystemGroup} from "@jsengine/engine/rendering";
import {Children, Parent, TranslationSystemGroup} from "@jsengine/engine/translation";
import {UiDropdown, UiDropdownState, UiEvents} from "@jsengine/engine/ui";
import {EVENT_GRAPH, EVENT_GRAPH_TITLE, functionNamesOf} from "../../model/blueprints";
import type {BlueprintEditor, BlueprintGraphName} from "../../model/blueprints";
import {EditorAppBlueprintGraphs} from "./blueprintComponents";
import {EditorAppBlueprintViewSystem} from "./blueprintViewPanel";
import {textOf} from "./dialogTree";
import {editorAppLookOf} from "./editorAppLook";
import {EditorAppProject} from "./editorAppProject";
import {plainButton} from "./inspectorDrawer";
import {entitiesIncludingDisabled} from "./shownEntities";

export const BLUEPRINT_GRAPH_LABEL = "Graph";
export const BLUEPRINT_GRAPH_DROPDOWN = "blueprintGraphs.dropdown";

const EVENT_GRAPH_INDEX = 0;
const FIRST_FUNCTION_INDEX = 1;
const NO_NAMES: readonly string[] = [];

function sameNames(a: readonly string[], b: readonly string[]): boolean {
    return a.length === b.length && a.every((name, index) => name === b[index]);
}

export class EditorAppBlueprintGraphSystem extends System {
    private readonly _rows = this.createEntityQuery([EditorAppBlueprintGraphs]);
    private _dropdown: Entity = NULL_ENTITY;
    private _names: readonly string[] = NO_NAMES;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup, EditorAppBlueprintViewSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [RenderingSystemGroup];
    }

    protected onCreate(): void {
        this.requireQueryOrResourceForUpdate(this._rows, EditorAppProject);
    }

    onUpdate(): void {
        const editor = this.world.resources.getOrCreate(EditorAppProject).blueprints.active;
        const row = entitiesIncludingDisabled(this._rows)[0];
        if (row === undefined) return;
        if (this._dropdown === NULL_ENTITY) this.spawn(row);
        const dropdown = this.entityManager.exists(this._dropdown) ? this.entityManager.getComponent<UiDropdown>(this._dropdown, UiDropdown) : undefined;
        if (editor === undefined || dropdown === undefined) return;
        const changed = this.world.resources.tryGet(UiEvents)?.of("change").some(event => event.target === this._dropdown) === true;
        if (changed) editor.showGraph(this.graphAt(dropdown.selected));
        this.show(dropdown, editor);
    }

    private spawn(row: Entity): void {
        const buffer = commandBufferOf(this.world), look = editorAppLookOf(this.world);
        const label = buffer.createEntity("blueprintGraphs.label", [new Parent(row), textOf(BLUEPRINT_GRAPH_LABEL, look.note)]);
        const dropdown = Object.assign(new UiDropdown(), {options: [EVENT_GRAPH_TITLE], selected: EVENT_GRAPH_INDEX});
        this._dropdown = buffer.createEntity(BLUEPRINT_GRAPH_DROPDOWN, [new Parent(row), dropdown, plainButton()]);
        buffer.addComponents(row, [new Children(label, this._dropdown)]);
    }

    private graphAt(index: number): BlueprintGraphName {
        return index < FIRST_FUNCTION_INDEX ? EVENT_GRAPH : this._names[index - FIRST_FUNCTION_INDEX] ?? EVENT_GRAPH;
    }

    private show(dropdown: UiDropdown, editor: BlueprintEditor): void {
        const popup = this.entityManager.getComponent<UiDropdownState>(this._dropdown, UiDropdownState)?.popup ?? NULL_ENTITY;
        if (popup !== NULL_ENTITY) return;
        const state = editor.fileState, names = state === undefined ? NO_NAMES : functionNamesOf(state);
        if (!sameNames(names, this._names) || dropdown.options.length !== names.length + FIRST_FUNCTION_INDEX) {
            this._names = names;
            dropdown.options = [EVENT_GRAPH_TITLE, ...names];
        }
        const graph = editor.graph, selected = graph === EVENT_GRAPH ? EVENT_GRAPH_INDEX : FIRST_FUNCTION_INDEX + names.indexOf(graph);
        if (dropdown.selected !== selected) dropdown.selected = selected;
    }
}
