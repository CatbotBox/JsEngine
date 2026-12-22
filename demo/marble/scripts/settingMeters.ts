import {Component, NULL_ENTITY, System, Unchanged} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {AfterPhysicsSystemGroup} from "@jsengine/engine/physics";
import {Parent} from "@jsengine/engine/translation";
import {UiOffset, UiSize, UiSlider} from "@jsengine/engine/ui";
import {MARBLE_CATEGORY} from "./components";

export const MeterPart = {
    Fill: "fill",
    Knob: "knob",
} as const;

export type MeterPart = typeof MeterPart[keyof typeof MeterPart];

export class SettingMeter extends Component {
    public static readonly category = MARBLE_CATEGORY;

    public part: MeterPart = MeterPart.Fill;
}

export const METER_FIRST_COLUMN = 1;
export const METER_COLUMNS = 11;
const HALF = 0.5;
const EMPTY = 0;
const FULL = 1;
const METER_ROWS = {read: {meter: SettingMeter, parent: Parent}, write: {offset: UiOffset, size: UiSize}};

interface MeterRow {
    readonly meter: Readonly<Pick<SettingMeter, "part">>;
    readonly parent: Readonly<Pick<Parent, "entity">>;
    readonly offset: UiOffset;
    readonly size: UiSize;
}

export function filledShareOf({value, min, max}: Readonly<Pick<UiSlider, "value" | "min" | "max">>): number {
    return max <= min ? EMPTY : Math.min(FULL, Math.max(EMPTY, (value - min) / (max - min)));
}

export class MarbleSettingMeterSystem extends System {
    private readonly _meters = this.createEntityQuery([SettingMeter, Parent, UiOffset, UiSize]);

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._meters);
    }

    onUpdate(): void {
        this._meters.stream(METER_ROWS).consume(this.place);
    }

    private sliderAbove(entity: Entity): UiSlider | undefined {
        const entities = this.entityManager, holder = entities.getComponent<Parent>(entity, Parent)?.entity ?? NULL_ENTITY;
        return holder === NULL_ENTITY ? undefined : entities.getComponent<UiSlider>(holder, UiSlider);
    }

    private readonly place = ({meter, parent, offset, size}: MeterRow): typeof Unchanged | undefined => {
        const slider = this.sliderAbove(parent.entity);
        if (slider === undefined) return Unchanged;
        const filledColumns = filledShareOf(slider) * METER_COLUMNS;
        if (meter.part === MeterPart.Fill) {
            if (size.width === filledColumns) return Unchanged;
            size.width = filledColumns;
            return undefined;
        }
        const x = METER_FIRST_COLUMN + filledColumns - size.width * HALF;
        if (offset.x === x) return Unchanged;
        offset.x = x;
        return undefined;
    };
}
