import {Color} from "../../color";
import {LightComponent, writeScaledPackedRgb} from "./lightComponent";

const DEFAULT_HEMISPHERE_INTENSITY = 0.2;

export class HemisphereLight extends LightComponent {
    private _groundColor: Color = Color.BLACK;

    public constructor(skyColor: Color = Color.WHITE, groundColor: Color = Color.BLACK, intensity: number = DEFAULT_HEMISPHERE_INTENSITY) {
        super(skyColor, intensity);
        this.groundColor = groundColor;
    }

    get skyColor(): Color {
        return this.color;
    }

    set skyColor(packedRgb: Color) {
        this.color = packedRgb;
    }

    get groundColor(): Color {
        return this._groundColor;
    }

    set groundColor(packedRgb: Color) {
        this._groundColor = Color.packedRgb(packedRgb);
    }

    public writeScaledGroundRgb(out: Float32Array, offset: number): void {
        writeScaledPackedRgb(this._groundColor, this.intensity, out, offset);
    }
}
