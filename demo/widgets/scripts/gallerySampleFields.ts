import type {Component, ComponentCtor, Entity, EntityManager} from "@jsengine/engine/core";
import {isVectorAxisMixed, steppedNumber, UiColorField, UiDropdown, UiNumberField, UiToggle, UiVectorField} from "@jsengine/engine/ui";
import type {UiStepEvent} from "@jsengine/engine/ui";
import type {GallerySample} from "./galleryFieldsComponents";
import {mixedPositionAxes, POSITION_KEYS, samplesDiffer} from "./gallerySamples";
import type {GalleryShownSamples} from "./gallerySamples";

interface SampleFieldBinding {
    push(entityManager: EntityManager, field: Entity, samples: readonly Readonly<GallerySample>[]): void;
    pull(entityManager: EntityManager, field: Entity, shown: Readonly<GalleryShownSamples>, sample: GallerySample): void;
}

interface MixedValueWidget<Value> {
    mixed: boolean;
    value: Value;
}

function show<Value>(widget: MixedValueWidget<Value>, value: Value, mixed: boolean): void {
    if (widget.value !== value) widget.value = value;
    if (widget.mixed !== mixed) widget.mixed = mixed;
}

function toggleBinding(key: "enabled" | "visible"): SampleFieldBinding {
    return {
        push: (entityManager, field, samples) => {
            const toggle = entityManager.getComponent<UiToggle>(field, UiToggle);
            if (toggle === undefined) return;
            const on = samples[0][key], mixed = samplesDiffer(samples, key);
            if (toggle.on !== on) toggle.on = on;
            if (toggle.mixed !== mixed) toggle.mixed = mixed;
        },
        pull: (entityManager, field, _shown, sample) => {
            const toggle = entityManager.getComponent<UiToggle>(field, UiToggle);
            if (toggle !== undefined) sample[key] = toggle.on;
        },
    };
}

function valueBinding<Key extends "speed" | "tint">(ctor: ComponentCtor<Component & MixedValueWidget<GallerySample[Key]>>, key: Key): SampleFieldBinding {
    return {
        push: (entityManager, field, samples) => {
            const widget = entityManager.getComponent<Component & MixedValueWidget<GallerySample[Key]>>(field, ctor);
            if (widget !== undefined) show(widget, samples[0][key], samplesDiffer(samples, key));
        },
        pull: (entityManager, field, _shown, sample) => {
            const widget = entityManager.getComponent<Component & MixedValueWidget<GallerySample[Key]>>(field, ctor);
            if (widget !== undefined) sample[key] = widget.value;
        },
    };
}

const SAMPLE_FIELD_BINDINGS: Readonly<Record<string, SampleFieldBinding>> = {
    enabled: toggleBinding("enabled"),
    visible: toggleBinding("visible"),
    speed: valueBinding(UiNumberField, "speed"),
    tint: valueBinding(UiColorField, "tint"),
    layer: {
        push: (entityManager, field, samples) => {
            const dropdown = entityManager.getComponent<UiDropdown>(field, UiDropdown);
            if (dropdown === undefined) return;
            const mixed = samplesDiffer(samples, "layer");
            if (dropdown.selected !== samples[0].layer) dropdown.selected = samples[0].layer;
            if (dropdown.mixed !== mixed) dropdown.mixed = mixed;
        },
        pull: (entityManager, field, _shown, sample) => {
            const dropdown = entityManager.getComponent<UiDropdown>(field, UiDropdown);
            if (dropdown !== undefined) sample.layer = dropdown.selected;
        },
    },
    position: {
        push: (entityManager, field, samples) => {
            const vector = entityManager.getComponent<UiVectorField>(field, UiVectorField);
            if (vector === undefined) return;
            for (const axis of POSITION_KEYS) if (vector[axis] !== samples[0][axis]) vector[axis] = samples[0][axis];
            const mixedAxes = mixedPositionAxes(samples);
            if (vector.mixedAxes !== mixedAxes) vector.mixedAxes = mixedAxes;
        },
        pull: (entityManager, field, shown, sample) => {
            const vector = entityManager.getComponent<UiVectorField>(field, UiVectorField);
            if (vector === undefined) return;
            POSITION_KEYS.forEach((axis, index) => {
                const edited = vector[axis] !== shown.first[axis] || (isVectorAxisMixed(shown, index) && !isVectorAxisMixed(vector, index));
                if (edited) sample[axis] = vector[axis];
            });
        },
    },
};

export function pushSampleField(entityManager: EntityManager, field: Entity, key: string, samples: readonly Readonly<GallerySample>[]): void {
    SAMPLE_FIELD_BINDINGS[key]?.push(entityManager, field, samples);
}

export function pullSampleField(entityManager: EntityManager, field: Entity, key: string, shown: Readonly<GalleryShownSamples>, samples: readonly GallerySample[]): void {
    const binding = SAMPLE_FIELD_BINDINGS[key];
    if (binding !== undefined) for (const sample of samples) binding.pull(entityManager, field, shown, sample);
}

function steppedSampleKey(key: string, axis: number): "speed" | typeof POSITION_KEYS[number] | undefined {
    if (key === "speed") return key;
    return key === "position" ? POSITION_KEYS[axis] : undefined;
}

export function stepSampleField(entityManager: EntityManager, key: string, step: UiStepEvent, start: readonly Readonly<GallerySample>[], samples: readonly GallerySample[]): void {
    const limits = entityManager.getComponent<UiNumberField>(step.target, UiNumberField) ?? entityManager.getComponent<UiVectorField>(step.target, UiVectorField);
    const sampleKey = steppedSampleKey(key, step.index);
    if (limits === undefined || sampleKey === undefined) return;
    samples.forEach((sample, index) => sample[sampleKey] = steppedNumber(start[index][sampleKey], step.steps, limits));
}
