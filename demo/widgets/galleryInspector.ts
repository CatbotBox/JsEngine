import {EntityCommandBufferSystem, System} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {Input, resolveInputActions} from "@jsengine/engine/input";
import type {ResolvedInputActions} from "@jsengine/engine/input";
import {formattedNumber, hexColorText, UiColorField, UiEvents, UiText, UiVectorField, vectorValues} from "@jsengine/engine/ui";
import type {UiVectorFieldView} from "@jsengine/engine/ui";
import {GalleryInspector, GalleryInspectorField} from "./components";

const VALUE_SEPARATOR = ", ";
const OPEN_VALUES = "(";
const CLOSE_VALUES = ")";
const INCLUDE_DISABLED = true;
const EVERY_INSPECTOR = {includeEntity: true as const, includeDisabled: INCLUDE_DISABLED};
const INSPECTOR_COMPONENTS = {read: {inspector: GalleryInspector}};

const GalleryInspectorAction = {
    Toggle: "inspector",
} as const;

export function galleryVectorText(field: UiVectorFieldView): string {
    return OPEN_VALUES + vectorValues(field).map(value => formattedNumber(value, field.decimals) + field.unit).join(VALUE_SEPARATOR) + CLOSE_VALUES;
}

export function galleryInspectorStatus(label: string, field: UiVectorFieldView): string {
    return `last change: ${label} ${galleryVectorText(field)}`;
}

export function galleryColorStatus(label: string, field: Readonly<UiColorField>): string {
    return `last change: ${label} ${hexColorText(field.value)}`;
}

export class GalleryInspectorSystem extends System {
    private readonly _inspectors = this.createEntityQuery([GalleryInspector]);
    private _actions!: ResolvedInputActions<typeof GalleryInspectorAction>;

    protected onCreate(): void {
        this.world.ensureSystemExists(EntityCommandBufferSystem);
        this._actions = resolveInputActions(this.world, GalleryInspectorAction);
    }

    onUpdate(): void {
        if (this.world.resources.getOrCreate(Input).actionPressed(this._actions.Toggle)) this.toggleInspectors();
        const changes = this.world.resources.getOrCreate(UiEvents).of("change");
        for (let i = 0; i < changes.length; i++) this.report(changes[i].target);
    }

    private toggleInspectors(): void {
        const buffer = this.world.getOrCreateSystem(EntityCommandBufferSystem).getEntityCommandBuffer();
        this._inspectors.stream(INSPECTOR_COMPONENTS, EVERY_INSPECTOR).consume(({entity}) => {
            buffer.setEnabledState(entity, !this.entityManager.isEnabled(entity));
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
