import {BLACK} from "./color";
import {Prop} from "./prop";
import {Surface} from "./surface";

const MAX_STEPS = 90;
const HIT_DISTANCE = 0.004;
const BOUNDS_MARGIN = 0.01;
const NORMAL_STEP = 0.006;
const TINY = 1e-12;
const MISS = Infinity;

export function marchProp(prop: Prop, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, limit: number): number {
    const a = prop.axes, at = prop.at, shape = prop.shape;
    const px = ox - at.x, py = oy - at.y, pz = oz - at.z;
    const lx = a[0] * px + a[1] * py + a[2] * pz, ly = a[3] * px + a[4] * py + a[5] * pz, lz = a[6] * px + a[7] * py + a[8] * pz;
    const ux = a[0] * dx + a[1] * dy + a[2] * dz || TINY, uy = a[3] * dx + a[4] * dy + a[5] * dz || TINY, uz = a[6] * dx + a[7] * dy + a[8] * dz || TINY;
    const reachX = (shape.halfX + BOUNDS_MARGIN) / Math.abs(ux), reachY = (shape.halfY + BOUNDS_MARGIN) / Math.abs(uy), reachZ = (shape.halfZ + BOUNDS_MARGIN) / Math.abs(uz);
    const middleX = -lx / ux, middleY = -ly / uy, middleZ = -lz / uz;
    let travelled = Math.max(middleX - reachX, middleY - reachY, middleZ - reachZ, 0);
    const end = Math.min(middleX + reachX, middleY + reachY, middleZ + reachZ, limit);
    const distance = shape.distance, stepScale = shape.stepScale;
    for (let step = 0; step < MAX_STEPS && travelled < end; step++) {
        const gap = distance(lx + ux * travelled, ly + uy * travelled, lz + uz * travelled);
        if (gap < HIT_DISTANCE) return travelled;
        travelled += gap * stepScale;
    }
    return MISS;
}

export function describeHit(prop: Prop, x: number, y: number, z: number, surface: Surface): void {
    const a = prop.axes, at = prop.at, distance = prop.shape.distance;
    const px = x - at.x, py = y - at.y, pz = z - at.z;
    const lx = a[0] * px + a[1] * py + a[2] * pz, ly = a[3] * px + a[4] * py + a[5] * pz, lz = a[6] * px + a[7] * py + a[8] * pz;
    const h = NORMAL_STEP;
    const d0 = distance(lx + h, ly - h, lz - h), d1 = distance(lx - h, ly - h, lz + h);
    const d2 = distance(lx - h, ly + h, lz - h), d3 = distance(lx + h, ly + h, lz + h);
    const nx = d0 - d1 - d2 + d3, ny = d2 + d3 - d0 - d1, nz = d1 - d0 - d2 + d3;
    const scale = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || TINY);
    surface.x = lx;
    surface.y = ly;
    surface.z = lz;
    surface.worldX = x;
    surface.worldY = y;
    surface.worldZ = z;
    surface.normalX = (a[0] * nx + a[3] * ny + a[6] * nz) * scale;
    surface.normalY = (a[1] * nx + a[4] * ny + a[7] * nz) * scale;
    surface.normalZ = (a[2] * nx + a[5] * ny + a[8] * nz) * scale;
    surface.setGlow(BLACK, 0);
    prop.material(surface);
}
