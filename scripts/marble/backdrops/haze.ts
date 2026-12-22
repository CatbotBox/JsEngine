import {mix} from "./noise";
import {LightPick} from "./light";
import {PropTree} from "./propTree";
import {Random} from "./random";
import {Medium} from "./world";

const MIN_DENSITY = 0.0005;
const MIN_TRANSMITTANCE = 0.01;
const ISOTROPIC_SHARE = 0.25;
const TINY = 1e-9;

export class Haze {
    public transmittance = 1;
    public red = 0;
    public green = 0;
    public blue = 0;

    public constructor(private readonly medium: Medium, private readonly tree: PropTree, private readonly light: LightPick) {}

    public march(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, limit: number, random: Random): void {
        const medium = this.medium;
        this.transmittance = 1;
        this.red = this.green = this.blue = 0;
        const slope = dy || TINY;
        const toTop = (medium.topY - oy) / slope, toBottom = (medium.bottomY - oy) / slope;
        const start = Math.max(Math.min(toTop, toBottom), 0), end = Math.min(Math.max(toTop, toBottom), limit);
        if (end <= start) return;
        const stride = (end - start) / medium.steps, jitter = random.next();
        let scattered = 0, chosenAt = 0;
        for (let step = 0; step < medium.steps && this.transmittance > MIN_TRANSMITTANCE; step++) {
            const at = start + (step + jitter) * stride;
            const y = oy + dy * at;
            const density = medium.density(ox + dx * at, y, oz + dz * at);
            if (density < MIN_DENSITY) continue;
            const passed = Math.exp(-density * stride);
            const share = this.transmittance * (1 - passed);
            const height = (y - medium.bottomY) / (medium.topY - medium.bottomY);
            this.red += share * medium.scatter[0] * mix(medium.bottomAmbient[0], medium.topAmbient[0], height);
            this.green += share * medium.scatter[1] * mix(medium.bottomAmbient[1], medium.topAmbient[1], height);
            this.blue += share * medium.scatter[2] * mix(medium.bottomAmbient[2], medium.topAmbient[2], height);
            this.transmittance *= passed;
            scattered += share;
            if (random.next() * scattered < share) chosenAt = at;
        }
        if (scattered > 0) this.addDirectLight(ox + dx * chosenAt, oy + dy * chosenAt, oz + dz * chosenAt, scattered, random);
    }

    private addDirectLight(x: number, y: number, z: number, scattered: number, random: Random): void {
        const light = this.light, medium = this.medium;
        if (!light.choose(x, y, z, random)) return;
        if (this.tree.isBlocked(x, y, z, light.directionX, light.directionY, light.directionZ, light.distance)) return;
        let depth = 0;
        const jitter = random.next(), stride = medium.shadowStepUnits;
        for (let step = 0; step < medium.shadowSteps; step++) {
            const at = (step + jitter) * stride;
            const sampleY = y + light.directionY * at;
            if (at > light.distance || sampleY > medium.topY || sampleY < medium.bottomY) break;
            depth += medium.density(x + light.directionX * at, sampleY, z + light.directionZ * at) * stride;
        }
        const share = scattered * ISOTROPIC_SHARE * shadowThrough(depth);
        this.red += light.red * medium.scatter[0] * share;
        this.green += light.green * medium.scatter[1] * share;
        this.blue += light.blue * medium.scatter[2] * share;
    }
}

const FORWARD_SHARE = 0.7;
const SPREAD_SHARE = 0.3;
const SPREAD_FALLOFF = 0.22;

function shadowThrough(depth: number): number {
    return FORWARD_SHARE * Math.exp(-depth) + SPREAD_SHARE * Math.exp(-depth * SPREAD_FALLOFF);
}
