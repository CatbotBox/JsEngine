import {LightComponent} from "./lightComponent";
import type {Color} from "../../color";
import {DIRECTIONAL_LIGHTS_CAST_SHADOWS} from "./sceneLights";

export class DirectionalLight extends LightComponent {
    public castsShadows: boolean = DIRECTIONAL_LIGHTS_CAST_SHADOWS;

    public constructor(color?: Color, intensity?: number) {
        super(color, intensity);
    }
}
