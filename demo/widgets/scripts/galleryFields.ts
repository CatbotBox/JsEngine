import type {Entity} from "@jsengine/engine/core";
import {UiEvents, UiPicker, UiText} from "@jsengine/engine/ui";
import type {UiStepEvent} from "@jsengine/engine/ui";
import {GalleryFields, GallerySample, GallerySampleField} from "./galleryFieldsComponents";
import {pullSampleField, pushSampleField, stepSampleField} from "./gallerySampleFields";
import {gallerySampleText, GalleryShownSamples, mixedPositionAxes} from "./gallerySamples";
import {GallerySystem} from "./gallerySystem";

export const NO_PICK = "picked: none";

const LINE_BREAK = "\n";
const INCLUDE_DISABLED = true;
const NO_SAMPLES = 0;
const SAMPLE_COMPONENTS = {read: {sample: GallerySample}};
const FIELD_COMPONENTS = {read: {field: GallerySampleField}};
const PANEL_COMPONENTS = {read: {panel: GalleryFields}};
const EVERY_ENTITY = {includeEntity: true as const, includeDisabled: INCLUDE_DISABLED};

export class GalleryFieldsSystem extends GallerySystem {
    private readonly _samples = this.createEntityQuery([GallerySample]);
    private readonly _fields = this.createEntityQuery([GallerySampleField]);
    private readonly _panels = this.createEntityQuery([GalleryFields]);
    private readonly _changed = {includeDisabled: INCLUDE_DISABLED, filterLastUpdated: 0};
    private readonly _sampleEntities: Entity[] = [];
    private readonly _shown = new GalleryShownSamples();
    private _stepStart: readonly Readonly<GallerySample>[] = [];
    private _picked = NO_PICK;

    protected onCreate(): void {
        this.requireAnyForUpdate(this._panels);
    }

    onUpdate(): void {
        const events = this.world.resources.getOrCreate(UiEvents);
        let stale = false;
        for (const change of events.of("change")) stale = this.pull(change.target) || stale;
        for (const step of events.of("step")) stale = this.step(step) || stale;
        for (const submit of events.of("submit")) stale = this.picked(submit.target, submit.index) || stale;
        this._changed.filterLastUpdated = this.lastUpdateStamp;
        if (stale || this._samples.stream(SAMPLE_COMPONENTS, this._changed).hasAny() || this._fields.stream(FIELD_COMPONENTS, this._changed).hasAny()) {
            this.push();
            this.report();
        }
    }

    private samples(): GallerySample[] {
        const entities = this._sampleEntities;
        entities.length = 0;
        this._samples.stream(SAMPLE_COMPONENTS, EVERY_ENTITY).consume(({entity}) => {
            entities.push(entity);
        });
        return entities.map(entity => this.entityManager.getComponent<GallerySample>(entity, GallerySample)!);
    }

    private pull(target: Entity): boolean {
        const field = this.fieldOf(target);
        if (field === undefined) return false;
        pullSampleField(this.entityManager, target, field.key, this._shown, this.samples());
        return true;
    }

    private step(step: UiStepEvent): boolean {
        const field = this.fieldOf(step.target);
        if (field === undefined) return false;
        const samples = this.samples();
        if (step.begins) this._stepStart = samples.map(sample => Object.assign(new GallerySample(), sample));
        stepSampleField(this.entityManager, field.key, step, this._stepStart, samples);
        return true;
    }

    private fieldOf(target: Entity): Readonly<GallerySampleField> | undefined {
        return this.entityManager.exists(target) ? this.entityManager.getComponent<GallerySampleField>(target, GallerySampleField) : undefined;
    }

    private push(): void {
        const samples = this.samples();
        if (samples.length === NO_SAMPLES) return;
        Object.assign(this._shown.first, samples[0]);
        this._shown.mixedAxes = mixedPositionAxes(samples);
        this._fields.stream(FIELD_COMPONENTS, EVERY_ENTITY).consume(({entity, field}) => pushSampleField(this.entityManager, entity, field.key, samples));
    }

    private picked(target: Entity, index: number): boolean {
        const picker = this.entityManager.exists(target) ? this.entityManager.getComponent<UiPicker>(target, UiPicker) : undefined;
        const item = picker?.items[index];
        if (item === undefined) return false;
        this._picked = `picked: ${item.label}`;
        return true;
    }

    private report(): void {
        const lines = this.samples().map(gallerySampleText).join(LINE_BREAK);
        this._panels.stream(PANEL_COMPONENTS, EVERY_ENTITY).consume(({panel}) => {
            const status = this.entityManager.getComponent<UiText>(panel.status, UiText);
            if (status !== undefined && status.text !== lines) status.text = lines;
            const picked = this.entityManager.getComponent<UiText>(panel.picked, UiText);
            if (picked !== undefined && picked.text !== this._picked) picked.text = this._picked;
        });
    }
}
