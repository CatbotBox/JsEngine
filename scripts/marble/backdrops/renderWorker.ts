import {PathTracer} from "./pathTracer";
import {renderRow} from "./picture";
import {RowJob, RowResult} from "./renderPool";
import {World} from "./world";
import {WORLD_BUILDERS} from "./worlds";

interface Rendering {
    readonly world: World;
    readonly tracer: PathTracer;
}

const renderings = new Map<number, Rendering>();

function renderingOf(worldIndex: number): Rendering {
    const known = renderings.get(worldIndex);
    if (known !== undefined) return known;
    const world = WORLD_BUILDERS[worldIndex]();
    const rendering = {world, tracer: new PathTracer(world)};
    renderings.set(worldIndex, rendering);
    return rendering;
}

self.onmessage = (event: MessageEvent<RowJob>) => {
    const {worldIndex, row, samples} = event.data;
    const {tracer, world} = renderingOf(worldIndex);
    const result: RowResult = {worldIndex, row, pixels: renderRow(tracer, world.lens, row, samples, worldIndex)};
    self.postMessage(result);
};
