import {Color, lumaOf} from "./color";
import {smoothstep} from "./noise";
import {Random} from "./random";

export interface Light {
    readonly x: number;
    readonly y: number;
    readonly z: number;
    readonly radius: number;
    readonly power: Color;
    readonly beamOrNull: Beam | null;
}

export interface Beam {
    readonly towardX: number;
    readonly towardY: number;
    readonly towardZ: number;
    readonly innerCosine: number;
    readonly outerCosine: number;
}

export class LightPick {
    public directionX = 0;
    public directionY = 0;
    public directionZ = 0;
    public distance = 0;
    public red = 0;
    public green = 0;
    public blue = 0;
    private readonly weights: Float64Array;

    public constructor(private readonly lights: readonly Light[]) {
        this.weights = new Float64Array(lights.length);
    }

    public choose(x: number, y: number, z: number, random: Random): boolean {
        let total = 0;
        for (let index = 0; index < this.lights.length; index++) {
            const light = this.lights[index];
            const dx = light.x - x, dy = light.y - y, dz = light.z - z;
            const weight = lumaOf(light.power[0], light.power[1], light.power[2]) / (dx * dx + dy * dy + dz * dz + light.radius * light.radius)
                * beamShare(light.beamOrNull, dx, dy, dz, Math.sqrt(dx * dx + dy * dy + dz * dz));
            this.weights[index] = weight;
            total += weight;
        }
        if (total <= 0) return false;
        let remaining = random.next() * total, chosen = 0;
        while (chosen < this.lights.length - 1 && remaining >= this.weights[chosen]) remaining -= this.weights[chosen++];
        const light = this.lights[chosen];
        random.pointOnSphere();
        const dx = light.x + random.x * light.radius - x, dy = light.y + random.y * light.radius - y, dz = light.z + random.z * light.radius - z;
        const squared = dx * dx + dy * dy + dz * dz, distance = Math.sqrt(squared);
        this.directionX = dx / distance;
        this.directionY = dy / distance;
        this.directionZ = dz / distance;
        this.distance = distance;
        const strength = total / this.weights[chosen] * beamShare(light.beamOrNull, dx, dy, dz, distance) / Math.max(squared, light.radius * light.radius);
        this.red = light.power[0] * strength;
        this.green = light.power[1] * strength;
        this.blue = light.power[2] * strength;
        return strength > 0;
    }
}

export function beamToward(from: {x: number; y: number; z: number}, x: number, y: number, z: number, innerCosine: number, outerCosine: number): Beam {
    const dx = x - from.x, dy = y - from.y, dz = z - from.z;
    const length = Math.sqrt(dx * dx + dy * dy + dz * dz);
    return {towardX: dx / length, towardY: dy / length, towardZ: dz / length, innerCosine, outerCosine};
}

function beamShare(beam: Beam | null, toLightX: number, toLightY: number, toLightZ: number, distance: number): number {
    if (beam === null) return 1;
    return smoothstep(beam.outerCosine, beam.innerCosine, -(toLightX * beam.towardX + toLightY * beam.towardY + toLightZ * beam.towardZ) / distance);
}
