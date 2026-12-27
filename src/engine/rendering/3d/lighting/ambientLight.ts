import type {Color} from "../../color";
import {LightComponent} from "./lightComponent";

const DEFAULT_AMBIENT_INTENSITY = 0.2;

export class AmbientLight extends LightComponent {
    public constructor(color?: Color, intensity: number = DEFAULT_AMBIENT_INTENSITY) {
        super(color, intensity);
    }
}
