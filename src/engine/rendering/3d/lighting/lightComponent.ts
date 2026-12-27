import {Component} from "../../../core";
import {Color} from "../../color";
import {CHANNEL_MASK, CHANNEL_MAX, GREEN_SHIFT, RED_SHIFT} from "../../packedRgb";


export abstract class LightComponent extends Component {
    protected constructor(private _color: Color = Color.WHITE, private _intensity: number = 1) {
        super();
        this.color = _color;
        this.intensity = _intensity;
    }

    get color(): Color {
        return this._color;
    }

    set color(packedRgb: Color) {
        this._color = Color.packedRgb(packedRgb);
    }

    get intensity(): number {
        return this._intensity;
    }

    set intensity(value: number) {
        this._intensity = Math.max(0, value);
    }

    public writeScaledRgb(out: Float32Array, offset: number): void {
        writeScaledPackedRgb(this._color, this._intensity, out, offset);
    }
}

export function writeScaledPackedRgb(packedRgb: Color, intensity: number, out: Float32Array, offset: number): void {
    const scale = intensity / CHANNEL_MAX;
    out[offset] = ((packedRgb >> RED_SHIFT) & CHANNEL_MASK) * scale;
    out[offset + 1] = ((packedRgb >> GREEN_SHIFT) & CHANNEL_MASK) * scale;
    out[offset + 2] = (packedRgb & CHANNEL_MASK) * scale;
}
