import {Random} from "./random";
import {Surface} from "./surface";

const GRAZING_POWER = 5;
const TINY = 1e-9;

export class Bounce {
    public x = 0;
    public y = 0;
    public z = 0;
    public keepsColor = false;

    public leave(surface: Surface, dx: number, dy: number, dz: number, random: Random): void {
        const nx = surface.normalX, ny = surface.normalY, nz = surface.normalZ;
        const into = dx * nx + dy * ny + dz * nz;
        const mirror = surface.metallic > 0 ? 1 : surface.reflectance + (1 - surface.reflectance) * Math.pow(1 - Math.min(1, Math.abs(into)), GRAZING_POWER) * (1 - surface.roughness);
        const isReflected = random.next() < mirror;
        random.pointOnSphere();
        const spread = isReflected ? surface.roughness : 1;
        let bx = (isReflected ? dx - 2 * into * nx : nx) + random.x * spread;
        let by = (isReflected ? dy - 2 * into * ny : ny) + random.y * spread;
        let bz = (isReflected ? dz - 2 * into * nz : nz) + random.z * spread;
        const lift = Math.min(0, bx * nx + by * ny + bz * nz);
        bx -= 2 * lift * nx;
        by -= 2 * lift * ny;
        bz -= 2 * lift * nz;
        const scale = 1 / Math.sqrt(bx * bx + by * by + bz * bz + TINY);
        this.x = bx * scale;
        this.y = by * scale;
        this.z = bz * scale;
        this.keepsColor = isReflected && surface.metallic === 0;
    }
}
