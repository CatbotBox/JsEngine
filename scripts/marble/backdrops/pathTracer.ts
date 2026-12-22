import {Bounce} from "./bounce";
import {Haze} from "./haze";
import {LightPick} from "./light";
import {describeHit} from "./propMarch";
import {PropTree} from "./propTree";
import {Random} from "./random";
import {Surface} from "./surface";
import {World} from "./world";

const MAX_BOUNCES = 3;
const SURFACE_OFFSET = 0.015;
const FARTHEST = 400;
const INDIRECT_LIMIT = 3;
const SHARPEST_LOBE = 0.004;
const GRAZING_FACING = 0.2;
const HALF_VECTOR_SHARE = 0.25;
const TINY = 1e-9;

export class PathTracer {
    public red = 0;
    public green = 0;
    public blue = 0;
    private readonly tree: PropTree;
    private readonly light: LightPick;
    private readonly hazeOrNull: Haze | null;
    private readonly surface = new Surface();
    private readonly through = Float64Array.of(1, 1, 1);
    private readonly bounce = new Bounce();

    public constructor(private readonly world: World) {
        this.tree = new PropTree(world.props);
        this.light = new LightPick(world.lights);
        this.hazeOrNull = world.mediumOrNull === null ? null : new Haze(world.mediumOrNull, this.tree, this.light);
    }

    public trace(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, random: Random): void {
        const through = this.through.fill(1), surface = this.surface;
        this.red = this.green = this.blue = 0;
        for (let depth = 0; depth <= MAX_BOUNCES; depth++) {
            const distance = this.tree.nearest(ox, oy, oz, dx, dy, dz, FARTHEST);
            const prop = this.tree.hitProp;
            if (depth === 0 && this.hazeOrNull !== null) {
                this.hazeOrNull.march(ox, oy, oz, dx, dy, dz, distance, random);
                this.add(this.hazeOrNull.red, this.hazeOrNull.green, this.hazeOrNull.blue, FARTHEST);
                through.fill(this.hazeOrNull.transmittance);
            }
            const limit = depth === 0 ? FARTHEST : INDIRECT_LIMIT;
            if (prop === null) {
                const sky = this.world.sky(dx, dy, dz);
                this.add(sky[0], sky[1], sky[2], limit);
                return;
            }
            const x = ox + dx * distance, y = oy + dy * distance, z = oz + dz * distance;
            describeHit(prop, x, y, z, surface);
            this.add(surface.glowRed, surface.glowGreen, surface.glowBlue, limit);
            ox = x + surface.normalX * SURFACE_OFFSET;
            oy = y + surface.normalY * SURFACE_OFFSET;
            oz = z + surface.normalZ * SURFACE_OFFSET;
            this.addDirectLight(ox, oy, oz, dx, dy, dz, random, limit);
            this.bounce.leave(surface, dx, dy, dz, random);
            dx = this.bounce.x;
            dy = this.bounce.y;
            dz = this.bounce.z;
            if (this.bounce.keepsColor) continue;
            through[0] *= surface.red;
            through[1] *= surface.green;
            through[2] *= surface.blue;
        }
    }

    private add(red: number, green: number, blue: number, limit: number): void {
        this.red += Math.min(red * this.through[0], limit);
        this.green += Math.min(green * this.through[1], limit);
        this.blue += Math.min(blue * this.through[2], limit);
    }

    private addDirectLight(x: number, y: number, z: number, dx: number, dy: number, dz: number, random: Random, limit: number): void {
        const light = this.light, surface = this.surface;
        if (!light.choose(x, y, z, random)) return;
        const facing = light.directionX * surface.normalX + light.directionY * surface.normalY + light.directionZ * surface.normalZ;
        if (facing <= 0 || this.tree.isBlocked(x, y, z, light.directionX, light.directionY, light.directionZ, light.distance)) return;
        const hx = light.directionX - dx, hy = light.directionY - dy, hz = light.directionZ - dz;
        const halfFacing = Math.max(0, (hx * surface.normalX + hy * surface.normalY + hz * surface.normalZ) / Math.sqrt(hx * hx + hy * hy + hz * hz + TINY));
        const alpha = Math.max(surface.roughness * surface.roughness, SHARPEST_LOBE), spread = halfFacing * halfFacing * (alpha * alpha - 1) + 1;
        const shine = HALF_VECTOR_SHARE * surface.reflectance * alpha * alpha / (spread * spread * Math.max(facing, GRAZING_FACING));
        const diffuse = 1 - surface.metallic, metal = surface.metallic;
        this.add(
            light.red * facing * (surface.red * diffuse + shine * (1 - metal + metal * surface.red)),
            light.green * facing * (surface.green * diffuse + shine * (1 - metal + metal * surface.green)),
            light.blue * facing * (surface.blue * diffuse + shine * (1 - metal + metal * surface.blue)), limit);
    }
}
