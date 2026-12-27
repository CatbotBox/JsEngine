import type {Entity, System, SystemCtor} from "@jsengine/engine/core";
import {GallerySystem} from "./gallerySystem";
import {Input} from "@jsengine/engine/input";
import {formattedNumber, UiColorField, UiDock, UiEvents, UiText, UiVectorField, vectorValues} from "@jsengine/engine/ui";
import type {UiVectorFieldView} from "@jsengine/engine/ui";
import {GalleryDock, GalleryInspector, GalleryInspectorField} from "./components";
import {INSPECTOR_PANEL, toggledGalleryPanel} from "./galleryDockLayout";
import {projectInputActionsOf} from "../generated/inputActions";
import {hexColorText} from "@jsengine/engine/rendering";
import type {ProjectInputActions} from "../generated/inputActions";
import {GalleryDockSystem} from "./galleryDock";

const VALUE_SEPARATOR = ", ";
const OPEN_VALUES = "(";
const CLOSE_VALUES = ")";
const INCLUDE_DISABLED = true;
const EVERY_INSPECTOR = {includeEntity: true as const, includeDisabled: INCLUDE_DISABLED};
const INSPECTOR_COMPONENTS = {read: {inspector: GalleryInspector}};
const DOCK_COMPONENTS = {read: {gallery: GalleryDock}, write: {dock: UiDock}};

export function galleryVectorText(field: UiVectorFieldView): string {
    return OPEN_VALUES + vectorValues(field).map(value => formattedNumber(value, field.decimals) + field.unit).join(VALUE_SEPARATOR) + CLOSE_VALUES;
}

export function galleryInspectorStatus(label: string, field: UiVectorFieldView): string {
    return `last change: ${label} ${galleryVectorText(field)}`;
}

export function galleryColorStatus(label: string, field: Readonly<UiColorField>): string {
    return `last change: ${label} ${hexColorText(field.value)}`;
}

export class GalleryInspectorSystem extends GallerySystem {
    private readonly _inspectors = this.createEntityQuery([GalleryInspector]);
    private readonly _docks = this.createEntityQuery([GalleryDock, UiDock]);
    private _actions!: ProjectInputActions;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [...super.updateAfter(), GalleryDockSystem];
    }

    protected onCreate(): void {
        this._actions = projectInputActionsOf(this.world);
    }

    onUpdate(): void {
        if (this.world.resources.getOrCreate(Input).actionPressed(this._actions.inspector)) this.toggleInspectorPanel();
        const changes = this.world.resources.getOrCreate(UiEvents).of("change");
        for (let i = 0; i < changes.length; i++) this.report(changes[i].target);
    }

    private toggleInspectorPanel(): void {
        this._docks.stream(DOCK_COMPONENTS).consume(({dock}) => {
            dock.layout = toggledGalleryPanel(dock.layout, INSPECTOR_PANEL);
        });
    }

    private report(target: Entity): void {
        const entityManager = this.entityManager;
        if (!entityManager.exists(target)) return;
        const named = entityManager.getComponent<GalleryInspectorField>(target, GalleryInspectorField);
        if (named === undefined) return;
        const line = this.statusOf(target, named.label);
        if (line === undefined) return;
        this._inspectors.stream(INSPECTOR_COMPONENTS, EVERY_INSPECTOR).consume(({inspector}) => {
            const status = entityManager.getComponent<UiText>(inspector.status, UiText);
            if (status !== undefined) status.text = line;
        });
    }

    private statusOf(target: Entity, label: string): string | undefined {
        const entityManager = this.entityManager;
        const vector = entityManager.getComponent<UiVectorField>(target, UiVectorField);
        if (vector !== undefined) return galleryInspectorStatus(label, vector);
        const color = entityManager.getComponent<UiColorField>(target, UiColorField);
        return color === undefined ? undefined : galleryColorStatus(label, color);
    }
}
