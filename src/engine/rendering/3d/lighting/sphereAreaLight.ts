import type {Color} from "../../color";
import {DEFAULT_LIGHT_RANGE, RangedLightComponent} from "./rangedLightComponent";

const DEFAULT_SPHERE_RADIUS = 0.25;

export class SphereAreaLight extends RangedLightComponent {
    private _radius = DEFAULT_SPHERE_RADIUS;

    public constructor(range: number = DEFAULT_LIGHT_RANGE, radius: number = DEFAULT_SPHERE_RADIUS, color?: Color, intensity?: number) {
        super(range, color, intensity);
        this.radius = radius;
    }

    get radius(): number {
        return this._radius;
    }

    set radius(value: number) {
        this._radius = Math.max(0, value);
    }
}
