import {Component, NULL_ENTITY, Resource} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {Color} from "@jsengine/engine/rendering";
import {componentSchema} from "@jsengine/engine/scene";
import {PlateStyle} from "../../art/plateArt";
import {TANKS_CATEGORY} from "../../components";

export class UiPlate extends Component {
    public static readonly schema = componentSchema(UiPlate, "UiPlate")
        .entity("host")
        .enum("style", PlateStyle)
        .rgb("accentRgb")
        .boolean("shown")
        .category(TANKS_CATEGORY)
        .build();

    public host: Entity = NULL_ENTITY;
    public style: PlateStyle = PlateStyle.Panel;
    public accentRgb: Color = Color.BLACK;
    public shown = true;
    public entity: Entity = NULL_ENTITY;
}

export class UiPlates extends Resource {
    public focus = new UiPlate();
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
            plate = new UiPlate();
            plate.host = host;
            this._plates.set(host, plate);
        }
        plate.style = style;
        plate.accentRgb = accentRgb;
        plate.shown = shown;
        return plate;
    }

    public takeBack(plate: UiPlate): void {
        if (plate.style === PlateStyle.Focus) {
            this.focus = plate;
            return;
        }
        const asked = this._plates.get(plate.host);
        this._plates.set(plate.host, plate);
        if (asked !== undefined) this.ask(plate.host, asked.style, asked.accentRgb, asked.shown);
    }

    public drop(host: Entity): void {
        this._plates.delete(host);
    }
}
