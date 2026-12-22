import {LightComponent} from "./lightComponent";

const DEFAULT_AMBIENT_INTENSITY = 0.2;

export class AmbientLight extends LightComponent {
    public constructor(color?: number, intensity: number = DEFAULT_AMBIENT_INTENSITY) {
        super(color, intensity);
    }
}
