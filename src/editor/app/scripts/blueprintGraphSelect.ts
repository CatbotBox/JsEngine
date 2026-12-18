import {commandBufferOf, NULL_ENTITY, System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {RenderingSystemGroup} from "@jsengine/engine/rendering";
import {Children, Parent, TranslationSystemGroup} from "@jsengine/engine/translation";
import {UiButton, UiTooltip} from "@jsengine/engine/ui";
import {EVENT_GRAPH_TITLE} from "../../model/blueprints";
import {dropdownText} from "../../model/toolbarTexts";
import {EditorAppBlueprintGraphs} from "./blueprintComponents";
import {textOf} from "./dialogTree";
import {editorAppLookOf} from "./editorAppLook";
import {EditorAppToolbarMenu} from "./menuComponents";
import {entitiesIncludingDisabled} from "./shownEntities";
import {BLUEPRINT_GRAPH_MENU} from "./toolbarMenus";

export const BLUEPRINT_GRAPH_LABEL = "Graph";
export const BLUEPRINT_GRAPH_SELECTOR = "blueprintGraphs.selector";

const NO_BORDER = "none";

export class EditorAppBlueprintGraphSystem extends System {
    private readonly _rows = this.createEntityQuery([EditorAppBlueprintGraphs]);
    private _selector: Entity = NULL_ENTITY;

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
        const row = entitiesIncludingDisabled(this._rows)[0];
        if (row === undefined || this._selector !== NULL_ENTITY) return;
        const buffer = commandBufferOf(this.world), look = editorAppLookOf(this.world);
        const label = buffer.createEntity("blueprintGraphs.label", [new Parent(row), textOf(BLUEPRINT_GRAPH_LABEL, look.note)]);
        const menu = Object.assign(new EditorAppToolbarMenu(), {menu: BLUEPRINT_GRAPH_MENU});
        this._selector = buffer.createEntity(BLUEPRINT_GRAPH_SELECTOR, [new Parent(row), Object.assign(new UiButton(), {border: NO_BORDER}), textOf(dropdownText(EVENT_GRAPH_TITLE)), new UiTooltip(), menu]);
        buffer.addComponents(row, [new Children(label, this._selector)]);
    }
}
