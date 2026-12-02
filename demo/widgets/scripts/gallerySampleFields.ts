import type {Entity, EntityManager} from "@jsengine/engine/core";
import {UiColorField, UiDropdown, UiNumberField, UiToggle, UiVectorField} from "@jsengine/engine/ui";
import type {GallerySample} from "./galleryFieldsComponents";
import {POSITION_KEYS} from "./gallerySamples";
import type {GalleryShownSamples} from "./gallerySamples";

interface SampleFieldBinding {
    push(entityManager: EntityManager, field: Entity, samples: readonly Readonly<GallerySample>[]): void;
    pull(entityManager: EntityManager, field: Entity, shown: Readonly<GalleryShownSamples>, sample: GallerySample): void;
}

function toggleBinding(key: "enabled" | "visible"): SampleFieldBinding {
    return {
        push: (entityManager, field, samples) => {
            const toggle = entityManager.getComponent<UiToggle>(field, UiToggle);
            if (toggle !== undefined && toggle.on !== samples[0][key]) toggle.on = samples[0][key];
        },
        pull: (entityManager, field, _shown, sample) => {
            const toggle = entityManager.getComponent<UiToggle>(field, UiToggle);
            if (toggle !== undefined) sample[key] = toggle.on;
        },
    };
}

function valueBinding(ctor: typeof UiNumberField | typeof UiColorField, key: "speed" | "tint"): SampleFieldBinding {
    return {
        push: (entityManager, field, samples) => {
            const widget = entityManager.getComponent<UiNumberField | UiColorField>(field, ctor);
            if (widget !== undefined && widget.value !== samples[0][key]) widget.value = samples[0][key];
        },
        pull: (entityManager, field, _shown, sample) => {
            const widget = entityManager.getComponent<UiNumberField | UiColorField>(field, ctor);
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
            if (dropdown !== undefined && dropdown.selected !== samples[0].layer) dropdown.selected = samples[0].layer;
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
        },
        pull: (entityManager, field, shown, sample) => {
            const vector = entityManager.getComponent<UiVectorField>(field, UiVectorField);
            if (vector === undefined) return;
            for (const axis of POSITION_KEYS) if (vector[axis] !== shown.first[axis]) sample[axis] = vector[axis];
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
