import {createSystems, World} from "@jsengine/engine/core";
import type {Component, ComponentCtor, Entity, System, SystemCtor} from "@jsengine/engine/core";
import type {Platform} from "@jsengine/engine/platform";
import type {SchemaEntry} from "@jsengine/engine/scene";
import {
    UI_BUTTON_SYSTEMS, UI_COLOR_FIELD_SYSTEMS, UI_DROPDOWN_SYSTEMS, UI_FOLDOUT_SYSTEMS, UI_INPUT_SYSTEMS, UI_LIST_SYSTEMS, UI_MENU_SYSTEMS, UI_NUMBER_FIELD_SYSTEMS,
    UI_PICKER_SYSTEMS, UI_POPUP_SYSTEMS, UI_SCROLL_LAYOUT_SYSTEMS, UI_TOGGLE_SYSTEMS, UI_TOOLTIP_SYSTEMS, UI_VECTOR_FIELD_SYSTEMS,
} from "@jsengine/engine/ui";
import {UI_CURVE_GRAPH_SYSTEMS} from "@jsengine/engine/ui/curve";
import {UI_TEXT_AREA_SYSTEMS} from "@jsengine/engine/ui/textArea";
import {loadAppPanel} from "./appPanelLoading";
import {AppUiTestWorld} from "./appUiTestWorld";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppFieldFormSystem} from "./fieldForms";
import type {InspectorFieldBinding} from "./inspectorFieldBinding";

export const FIELD_FORM_UI_SYSTEMS: readonly SystemCtor<System>[] = [
    ...UI_INPUT_SYSTEMS, ...UI_SCROLL_LAYOUT_SYSTEMS, ...UI_BUTTON_SYSTEMS, ...UI_TOGGLE_SYSTEMS, ...UI_POPUP_SYSTEMS, ...UI_TOOLTIP_SYSTEMS, ...UI_MENU_SYSTEMS,
    ...UI_NUMBER_FIELD_SYSTEMS, ...UI_VECTOR_FIELD_SYSTEMS, ...UI_DROPDOWN_SYSTEMS, ...UI_COLOR_FIELD_SYSTEMS, ...UI_FOLDOUT_SYSTEMS, ...UI_LIST_SYSTEMS, ...UI_PICKER_SYSTEMS,
    ...UI_TEXT_AREA_SYSTEMS, ...UI_CURVE_GRAPH_SYSTEMS, EditorAppFieldFormSystem,
];

export interface FieldFormPanelLoad {
    readonly panelName: string;
    readonly schemas: readonly SchemaEntry[];
    readonly systems: readonly SystemCtor<System>[];
    readonly screenWidth: number;
    readonly screenHeight: number;
}

export function markerSchemas(markers: readonly ComponentCtor<Component>[]): SchemaEntry[] {
    return markers.map((ctor): SchemaEntry => ({kind: "component", ctor, name: ctor.name, fields: []}));
}

export class FieldFormTestWorld extends AppUiTestWorld {
    public readonly project: EditorAppProject;
    private readonly named: ReadonlyMap<string, Entity>;

    public constructor(platform: Platform, load: FieldFormPanelLoad, sharedProjectOrNone?: EditorAppProject) {
        super(new World({platform}));
        if (sharedProjectOrNone !== undefined) this.world.resources.insert(sharedProjectOrNone);
        createSystems(this.world, [...FIELD_FORM_UI_SYSTEMS, ...load.systems]);
        this.named = loadAppPanel(this.world, {
            panelName: load.panelName,
            schemas: load.schemas,
            screenWidth: load.screenWidth,
            screenHeight: load.screenHeight,
        });
        this.project = this.world.resources.getOrCreate(EditorAppProject);
    }

    public entity(name: string): Entity {
        const found = this.named.get(name);
        if (found === undefined) throw new Error(`the panel has no entity named ${name}`);
        return found;
    }

    public widgetOf(binding: InspectorFieldBinding | undefined): Entity {
        const widget = binding?.drawer.widgets[0];
        if (widget === undefined) throw new Error("the panel shows no such field");
        return widget;
    }

    public dispose(): void {
        this.project.dispose();
    }
}
