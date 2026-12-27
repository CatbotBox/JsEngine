import {NULL_ENTITY, Resource} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import type {Color} from "@jsengine/engine/rendering";
import type {PlateStyle} from "../../art/plateArt";

export class UiPlate {
    public entity: Entity = NULL_ENTITY;
    public shown = true;

    public constructor(public readonly host: Entity, public style: PlateStyle, public accentRgb: Color) {
    }
}

export class UiFocusPlate {
    public entity: Entity = NULL_ENTITY;
    public host: Entity = NULL_ENTITY;
}

export class UiPlates extends Resource {
    public readonly focus = new UiFocusPlate();
    private readonly _plates = new Map<Entity, UiPlate>();

    public get all(): Iterable<UiPlate> {
        return this._plates.values();
    }

    public of(host: Entity): UiPlate | undefined {
        return this._plates.get(host);
    }

    public ask(host: Entity, style: PlateStyle, accentRgb: Color, shown: boolean): UiPlate {
        let plate = this._plates.get(host);
        if (plate === undefined) {
            plate = new UiPlate(host, style, accentRgb);
            this._plates.set(host, plate);
        }
        plate.style = style;
        plate.accentRgb = accentRgb;
        plate.shown = shown;
        return plate;
    }

    public drop(host: Entity): void {
        this._plates.delete(host);
    }
}
