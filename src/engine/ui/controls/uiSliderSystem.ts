import {NULL_ENTITY, Unchanged} from "../../core";
import type {Entity} from "../../core";
import {PointerButton} from "../../input/pointerButton";
import {UiContentBox} from "../node/uiContentBox";
import {measuredContentOf} from "../node/uiEntityContent";
import {UiEvents} from "../input/uiEvents";
import type {UiDragEvent, UiPressEvent} from "../input/uiEvents";
import {UiControlSystem} from "../input/uiControlSystem";
import {acceptsUiInput} from "../input/uiInputTarget";
import {UiInteractable} from "../input/uiInteractable";
import {pointerUnitsFrom} from "../input/uiPointerUnits";
import {UiSlider} from "./uiSlider";
import {UiSliderDrawer} from "./uiSliderDrawer";
import {UiSliderKeys} from "./uiSliderKeys";
import {sliderThemeOf} from "./uiSliderTheme";
import {sliderStartColumns, sliderTrackColumns, sliderValueAtColumn, sliderWidthColumns} from "./uiSliderTrack";
import {UiKeyboardSystem} from "../input/uiKeyboardSystem";
import {UiTextFieldHostSystem} from "../textField/uiTextFieldHostSystem";
import {UiSliderLookSystem} from "./uiSliderLookSystem";
import type {System, SystemCtor} from "../../core/system";

const INCLUDE_DISABLED = true;
const DRAG_INTEREST_COMPONENTS = {read: {slider: UiSlider}, write: {interactable: UiInteractable}};

export class UiSliderSystem extends UiControlSystem {
    private readonly _sliders = this.createEntityQuery([UiSlider, UiInteractable]);
    private readonly _changedSliders = {includeDisabled: INCLUDE_DISABLED, filterLastUpdated: 0, structuralFilter: "additions" as const};
    private readonly _drawer = new UiSliderDrawer(this);
    private readonly _content = new UiContentBox();
    private _sliding: Entity = NULL_ENTITY;
    private _trackColumns = 0;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [UiKeyboardSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [UiTextFieldHostSystem];
    }

    protected onCreate() {
        this.requireAnyForUpdate(this._sliders);
        this.world.resources.getOrCreate(UiEvents);
        this.useDrawer(this._drawer);
        this.useKeys(new UiSliderKeys(this.world));
    }

    onUpdate() {
        this.syncDragInterest();
        this._trackColumns = sliderTrackColumns(sliderThemeOf(this.world));
        const events = this.world.resources.getOrCreate(UiEvents);
        const all = events.events;
        const count = all.length;
        for (let i = 0; i < count; i++) {
            const event = all[i];
            if (event.type === "press" && event.button === PointerButton.Left) this.press(events, event);
            else if (event.type === "drag" && event.button === PointerButton.Left && event.target === this._sliding) this.slide(events, event);
            else if (event.type === "release" && event.button === PointerButton.Left && event.target === this._sliding) this._sliding = NULL_ENTITY;
        }
    }

    private syncDragInterest(): void {
        this._changedSliders.filterLastUpdated = this.lastUpdateStamp;
        this._sliders.stream(DRAG_INTEREST_COMPONENTS, this._changedSliders).consume(({slider, interactable}) => {
            if (interactable.drag === slider.dragEnabled) return Unchanged;
            interactable.drag = slider.dragEnabled;
            return undefined;
        });
    }

    private press(events: UiEvents, press: UiPressEvent): void {
        this._sliding = NULL_ENTITY;
        const entity = press.target;
        const slider = this.movableSlider(entity);
        if (slider === undefined) return;
        const column = this.columnAt(entity, press.x);
        if (column < 0 || column >= sliderWidthColumns(this._trackColumns)) return;
        this._sliding = entity;
        this.moveTo(events, entity, slider, column, press);
    }

    private slide(events: UiEvents, drag: UiDragEvent): void {
        const entity = drag.target;
        const slider = this.movableSlider(entity);
        if (slider === undefined) {
            this._sliding = NULL_ENTITY;
            return;
        }
        this.moveTo(events, entity, slider, this.columnAt(entity, drag.x), drag);
    }

    private moveTo(events: UiEvents, entity: Entity, slider: UiSlider, column: number, pointer: UiPressEvent | UiDragEvent): void {
        const value = sliderValueAtColumn(slider, column - sliderStartColumns(), this._trackColumns);
        if (value === slider.value) return;
        slider.value = value;
        events.emit("change", entity, pointer.origin, pointer.x, pointer.y);
    }

    private columnAt(entity: Entity, x: number): number {
        const content = measuredContentOf(this.entityManager, entity, this._content);
        return Math.floor(pointerUnitsFrom(this.world, entity, content.left, x));
    }

    private movableSlider(entity: Entity): UiSlider | undefined {
        if (!acceptsUiInput(this.entityManager, entity)) return undefined;
        const slider = this.entityManager.getComponent<UiSlider>(entity, UiSlider);
        return slider?.dragEnabled === true ? slider : undefined;
    }
}

export const UI_SLIDER_SYSTEMS: readonly SystemCtor<System>[] = [UiSliderSystem, UiSliderLookSystem];
