import type {Color} from "../../color";
import {DEFAULT_LIGHT_RANGE, RangedLightComponent} from "./rangedLightComponent";

export class PointLight extends RangedLightComponent {
    public constructor(range: number = DEFAULT_LIGHT_RANGE, color?: Color, intensity?: number) {
        super(range, color, intensity);
    }
}
