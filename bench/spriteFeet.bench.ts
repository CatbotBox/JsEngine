import {DebugWorld} from "../src/engine/core";
import {Mulberry32Random} from "../src/engine/math/randomSource";
import {Color} from "../src/engine/rendering";
import {Sprite, SpriteFoot, SpriteImage} from "../src/engine/rendering/2d";
import {LocalPosition, LocalToWorld} from "../src/engine/translation";
import {GpuSpritePassSystem} from "../src/backends/gpu/2d/gpuSpritePassSystem";
import {createGpuTestWorld, stepGpuWorld} from "../src/backends/gpu/testing/gpuTestWorld";
import type {GpuTestWorld} from "../src/backends/gpu/testing/gpuTestWorld";
import {SpritePixelPassSettings} from "../src/backends/pixels/2d/spritePixelPassSettings";
import {PixelRenderSettings} from "../src/backends/pixels/pixelRenderSettings";
import {formatMs, median} from "./_harness";

const SIZE = {widthPx: 1920, heightPx: 1080};
const VIEW_AREA_SQUARE_UNITS = 5184;
const HALF_VIEW = {width: 48, height: 27};
const PIXELS_PER_UNIT = 8;
const GROUND_PX = 258;
const GROUND_PIECES = 25;
const SCENERY = 300;
const SCENERY_PX = {width: 112, height: 90};
const SCENERY_PICTURES = 40;
const PERSON_PX = {width: 26, height: 32};
const PERSON_PICTURES = 48;
const PEOPLE = [0, 50, 200, 800];
const FRAMES = 120;
const WARMUP_FRAMES = 60;
const SEED = 20270102;
const FULL_TURN_RAD = 2 * Math.PI;
const LAND_DEPTH = 3;
const STANDING_DEPTH = 1;

const SortedBy = {Depth: "Depth", Foot: "Foot"} as const;

type SortedBy = typeof SortedBy[keyof typeof SortedBy];

interface Crowd {
    readonly rig: GpuTestWorld;
    readonly walkers: readonly LocalPosition[];
    readonly drawsPerFrame: () => number;
}

function pictureOf(widthPx: number, heightPx: number): SpriteImage {
    return SpriteImage.fromPixels(widthPx, heightPx, new Uint8Array(widthPx * heightPx * 4).fill(Color.WHITE & 0xff), PIXELS_PER_UNIT);
}

function crowdOf(people: number, sortedBy: SortedBy): Crowd {
    const rig = createGpuTestWorld(SIZE, DebugWorld), {world, device, errors} = rig, random = new Mulberry32Random(SEED), walkers: LocalPosition[] = [];
    world.resources.insert(new SpritePixelPassSettings());
    world.resources.insert(Object.assign(new PixelRenderSettings(), {fitAreaSquareUnits: VIEW_AREA_SQUARE_UNITS}));
    world.ensureSystemExists(GpuSpritePassSystem);
    const across = (half: number): number => (random.next() * 2 - 1) * half, add = (image: SpriteImage, x: number, y: number, z: number, belowUnits?: number): LocalPosition => {
        const position = new LocalPosition(x, y, z);
        world.entityManager.createEntity(undefined, [position, new LocalToWorld(), new Sprite(image), ...sortedBy === SortedBy.Foot && belowUnits !== undefined ? [Object.assign(new SpriteFoot(), {belowUnits})] : []]);
        return position;
    };
    for (let piece = 0; piece < GROUND_PIECES; piece++) add(pictureOf(GROUND_PX, GROUND_PX), across(HALF_VIEW.width), across(HALF_VIEW.height), LAND_DEPTH);
    const scenery = Array.from({length: SCENERY_PICTURES}, () => pictureOf(SCENERY_PX.width, SCENERY_PX.height)), suits = Array.from({length: PERSON_PICTURES}, () => pictureOf(PERSON_PX.width, PERSON_PX.height));
    for (let tree = 0; tree < SCENERY; tree++) add(scenery[tree % SCENERY_PICTURES], across(HALF_VIEW.width), across(HALF_VIEW.height), STANDING_DEPTH, 5);
    for (let person = 0; person < people; person++) walkers.push(add(suits[person % PERSON_PICTURES], across(HALF_VIEW.width), across(HALF_VIEW.height), STANDING_DEPTH, 1.75));
    return {
        rig, walkers,
        drawsPerFrame: () => {
            if (errors.length > 0) throw errors[0];
            const pass = device.encoders.flatMap(encoder => encoder.passes).filter(({calls}) => calls.some(({method}) => method === "draw")).at(-1);
            return pass?.callsOf("draw").length ?? 0;
        },
    };
}

async function measure(people: number, sortedBy: SortedBy): Promise<{readonly passMs: number, readonly draws: number}> {
    const {rig, walkers, drawsPerFrame} = crowdOf(people, sortedBy), pass = rig.world.tryGetSystem(GpuSpritePassSystem)!, update = pass.onUpdate.bind(pass), samples: number[] = [];
    pass.onUpdate = () => {
        const start = performance.now();
        update();
        samples.push(performance.now() - start);
    };
    for (let frame = 0; frame < WARMUP_FRAMES + FRAMES; frame++) {
        walkers.forEach((position, index) => {
            position.y += Math.sin(frame / FRAMES * FULL_TURN_RAD + index) * 0.3;
        });
        await stepGpuWorld(rig);
    }
    return {passMs: median(samples.slice(WARMUP_FRAMES)), draws: drawsPerFrame()};
}

async function main(): Promise<void> {
    console.log(`sprite pass of one frame, ${GROUND_PIECES} ground pieces and ${SCENERY} trees in view`);
    for (const people of PEOPLE) {
        const without = await measure(people, SortedBy.Depth), sorted = await measure(people, SortedBy.Foot);
        console.log(`${String(people).padStart(4)} people: by depth ${formatMs(without.passMs)} in ${without.draws} draws, by foot ${formatMs(sorted.passMs)} in ${sorted.draws} draws`);
    }
}

void main();
