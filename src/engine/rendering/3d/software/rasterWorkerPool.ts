import {rasterizeTriangleBand, sumSamples, TRI_STRIDE} from "./rasterKernel";
import type {SampleSums} from "./rasterTarget";
import {TextureStore} from "./textureStore";
import {optionalFeature, WORKER_ENTRY_POINT} from "../../../platform";
import type {WorkerFactory, WorkerHandle} from "../../../platform";

const CTRL_JOB_GENERATION = 0;
const CTRL_NEXT_BAND = 1;
const CTRL_FINISHED_BANDS = 2;
const CTRL_WIDTH = 3;
const CTRL_RASTER_HEIGHT = 4;
const CTRL_SAMPLES_X = 5;
const CTRL_SAMPLES_Y = 6;
const CTRL_ROWS_PER_BAND = 7;
const CTRL_QUANT_MASK = 8;
const CTRL_EXIT = 9;
const CTRL_BOOTED_WORKERS = 10;
const CTRL_SLOTS = 11;

const FCTRL_DEPTH_FADE = 0;
const FCTRL_SLOTS = 1;

const INT32_BYTES = Int32Array.BYTES_PER_ELEMENT;
const FLOAT32_BYTES = Float32Array.BYTES_PER_ELEMENT;
const FLOAT64_BYTES = Float64Array.BYTES_PER_ELEMENT;
const FIXED_SIZE = false;
const BANDS_PER_THREAD = 4;

export interface RasterJob {
    readonly triCount: number;
    readonly width: number;
    readonly samplesX: number;
    readonly samplesY: number;
    readonly rasterHeight: number;
    readonly rowsPerBand: number;
    readonly maxDepthFade: number;
    readonly quantMask: number;
}

function buildWorkerSource(bandCount: number): string {
    return `'use strict';
function ${WORKER_ENTRY_POINT}(workerData) {
    const raster = ${rasterizeTriangleBand.toString()};
    const sum = ${sumSamples.toString()};
    const ctrl = new Int32Array(workerData.ctrl);
    const fctrl = new Float64Array(workerData.fctrl);
    const trisF = new Float32Array(workerData.tris);
    const trisI = new Int32Array(workerData.tris);
    const depthLayer = new Float32Array(workerData.depth);
    const colorLayer = new Int32Array(workerData.color);
    const nearestDepth = new Float32Array(workerData.nearestDepth);
    const redAndBlue = new Int32Array(workerData.redAndBlue);
    const greenAndUncovered = new Int32Array(workerData.greenAndUncovered);
    const texels = new Int32Array(workerData.texels);
    const textureTable = new Int32Array(workerData.textureTable);
    const bandIndexes = new Int32Array(workerData.bandIndexes);
    const bandCounts = new Int32Array(workerData.bandCounts);
    function drawBand(band) {
        const width = ctrl[${CTRL_WIDTH}], samplesX = ctrl[${CTRL_SAMPLES_X}], samplesY = ctrl[${CTRL_SAMPLES_Y}], rasterWidth = width * samplesX;
        const yStart = Math.min(ctrl[${CTRL_RASTER_HEIGHT}], band * ctrl[${CTRL_ROWS_PER_BAND}]), yEnd = Math.min(ctrl[${CTRL_RASTER_HEIGHT}], yStart + ctrl[${CTRL_ROWS_PER_BAND}]);
        depthLayer.fill(Infinity, yStart * rasterWidth, yEnd * rasterWidth);
        raster(trisF, trisI, 0, bandIndexes, band * ${RasterWorkerPool.MAX_TRIS}, bandCounts[band], depthLayer, colorLayer, texels, textureTable, rasterWidth, yStart, yEnd, fctrl[${FCTRL_DEPTH_FADE}], ctrl[${CTRL_QUANT_MASK}]);
        sum(depthLayer, colorLayer, nearestDepth, redAndBlue, greenAndUncovered, width, samplesX, samplesY, yStart, yEnd);
    }
    let lastJob = Atomics.load(ctrl, ${CTRL_JOB_GENERATION});
    Atomics.add(ctrl, ${CTRL_BOOTED_WORKERS}, 1);
    for (;;) {
        Atomics.wait(ctrl, ${CTRL_JOB_GENERATION}, lastJob);
        lastJob = Atomics.load(ctrl, ${CTRL_JOB_GENERATION});
        if (Atomics.load(ctrl, ${CTRL_EXIT}) !== 0) break;
        for (let band = Atomics.add(ctrl, ${CTRL_NEXT_BAND}, 1); band < ${bandCount}; band = Atomics.add(ctrl, ${CTRL_NEXT_BAND}, 1)) {
            drawBand(band);
            if (Atomics.add(ctrl, ${CTRL_FINISHED_BANDS}, 1) === ${bandCount} - 1) Atomics.notify(ctrl, ${CTRL_FINISHED_BANDS});
        }
    }
}
`;
}

export class RasterWorkerPool {
    public static readonly MAX_CELLS = 2048 * 512;
    public static readonly MAX_TRIS = 1 << 17;
    public static readonly MAX_TEXELS = 8 << 20;
    public static readonly MAX_TEXTURES = 256;
    private static readonly JOIN_SPIN_MS = 20;
    private static readonly JOIN_SLEEP_MS = 5;
    private static readonly JOIN_TIMEOUT_MS = 2000;

    public readonly triData: Float32Array;
    public readonly triInts: Int32Array;
    public readonly depthLayer: Float32Array;
    public readonly colorLayer: Int32Array;
    public readonly sums: SampleSums;
    public readonly bandCount: number;
    public readonly textureStore: TextureStore;
    public readonly bandIndexes: Int32Array;
    public readonly bandCounts: Int32Array;

    private readonly ctrl: Int32Array;
    private readonly fctrl: Float64Array;
    private readonly workers: WorkerHandle[] = [];
    private broken = false;

    public constructor(workerCount: number, workerFactory: WorkerFactory) {
        if (optionalFeature("sharedMemory", () => typeof SharedArrayBuffer === "function") !== true) {
            throw new Error("SharedArrayBuffer unavailable");
        }

        this.bandCount = (workerCount + 1) * BANDS_PER_THREAD;
        const ctrlSab = new SharedArrayBuffer(CTRL_SLOTS * INT32_BYTES);
        const fctrlSab = new SharedArrayBuffer(FCTRL_SLOTS * FLOAT64_BYTES);
        const triSab = new SharedArrayBuffer(RasterWorkerPool.MAX_TRIS * TRI_STRIDE * FLOAT32_BYTES);
        const depthSab = new SharedArrayBuffer(RasterWorkerPool.MAX_CELLS * FLOAT32_BYTES);
        const colorSab = new SharedArrayBuffer(RasterWorkerPool.MAX_CELLS * INT32_BYTES);
        const nearestDepthSab = new SharedArrayBuffer(RasterWorkerPool.MAX_CELLS * FLOAT32_BYTES);
        const redAndBlueSab = new SharedArrayBuffer(RasterWorkerPool.MAX_CELLS * INT32_BYTES);
        const greenAndUncoveredSab = new SharedArrayBuffer(RasterWorkerPool.MAX_CELLS * INT32_BYTES);
        const bandIndexSab = new SharedArrayBuffer(this.bandCount * RasterWorkerPool.MAX_TRIS * INT32_BYTES);
        const bandCountSab = new SharedArrayBuffer(this.bandCount * INT32_BYTES);
        const texelSab = new SharedArrayBuffer(RasterWorkerPool.MAX_TEXELS * INT32_BYTES);
        const textureTableSab = new SharedArrayBuffer(RasterWorkerPool.MAX_TEXTURES * TextureStore.DESCRIPTOR_STRIDE * INT32_BYTES);

        this.ctrl = new Int32Array(ctrlSab);
        this.fctrl = new Float64Array(fctrlSab);
        this.triData = new Float32Array(triSab);
        this.triInts = new Int32Array(triSab);
        this.depthLayer = new Float32Array(depthSab);
        this.colorLayer = new Int32Array(colorSab);
        this.sums = {nearestDepth: new Float32Array(nearestDepthSab), redAndBlue: new Int32Array(redAndBlueSab), greenAndUncovered: new Int32Array(greenAndUncoveredSab)};
        this.bandIndexes = new Int32Array(bandIndexSab);
        this.bandCounts = new Int32Array(bandCountSab);
        this.textureStore = new TextureStore(new Int32Array(texelSab), new Int32Array(textureTableSab), FIXED_SIZE);

        Atomics.store(this.ctrl, CTRL_NEXT_BAND, this.bandCount);

        const source = buildWorkerSource(this.bandCount);
        for (let i = 0; i < workerCount; i++) {
            const worker = workerFactory.spawn(source, {
                ctrl: ctrlSab,
                fctrl: fctrlSab,
                tris: triSab,
                depth: depthSab,
                color: colorSab,
                nearestDepth: nearestDepthSab,
                redAndBlue: redAndBlueSab,
                greenAndUncovered: greenAndUncoveredSab,
                bandIndexes: bandIndexSab,
                bandCounts: bandCountSab,
                texels: texelSab,
                textureTable: textureTableSab,
            });
            worker.onError(() => {
                this.broken = true;
            });
            worker.unref?.();
            this.workers.push(worker);
        }
    }

    public get workerCount(): number {
        return this.workers.length;
    }

    public get usable(): boolean {
        return !this.broken && this.workers.length > 0;
    }

    public get ready(): boolean {
        return Atomics.load(this.ctrl, CTRL_BOOTED_WORKERS) >= this.workers.length;
    }

    public stillUsableAfterDispatch(job: RasterJob): boolean {
        const ctrl = this.ctrl, bandCount = this.bandCount;
        ctrl[CTRL_WIDTH] = job.width;
        ctrl[CTRL_RASTER_HEIGHT] = job.rasterHeight;
        ctrl[CTRL_SAMPLES_X] = job.samplesX;
        ctrl[CTRL_SAMPLES_Y] = job.samplesY;
        ctrl[CTRL_ROWS_PER_BAND] = job.rowsPerBand;
        ctrl[CTRL_QUANT_MASK] = job.quantMask;
        this.fctrl[FCTRL_DEPTH_FADE] = job.maxDepthFade;

        Atomics.store(ctrl, CTRL_FINISHED_BANDS, 0);
        Atomics.store(ctrl, CTRL_NEXT_BAND, 0);
        Atomics.add(ctrl, CTRL_JOB_GENERATION, 1);
        Atomics.notify(ctrl, CTRL_JOB_GENERATION);

        for (let band = Atomics.add(ctrl, CTRL_NEXT_BAND, 1); band < bandCount; band = Atomics.add(ctrl, CTRL_NEXT_BAND, 1)) {
            this.drawBand(job, band);
            Atomics.add(ctrl, CTRL_FINISHED_BANDS, 1);
        }

        const startedAt = performance.now();
        const spinDeadline = startedAt + RasterWorkerPool.JOIN_SPIN_MS;
        for (;;) {
            const done = Atomics.load(ctrl, CTRL_FINISHED_BANDS);
            if (done >= bandCount) return true;
            const now = performance.now();
            if (now < spinDeadline) continue;
            Atomics.wait(ctrl, CTRL_FINISHED_BANDS, done, RasterWorkerPool.JOIN_SLEEP_MS);
            if (now - startedAt > RasterWorkerPool.JOIN_TIMEOUT_MS) {
                this.broken = true;
                for (let band = 0; band < bandCount; band++) this.drawBand(job, band);
                return false;
            }
        }
    }

    private drawBand(job: RasterJob, band: number): void {
        const {width, samplesX, samplesY, rasterHeight, rowsPerBand} = job, rasterWidth = width * samplesX;
        const yStart = Math.min(rasterHeight, band * rowsPerBand), yEnd = Math.min(rasterHeight, yStart + rowsPerBand);
        const {texels, table} = this.textureStore, {nearestDepth, redAndBlue, greenAndUncovered} = this.sums;
        this.depthLayer.fill(Number.POSITIVE_INFINITY, yStart * rasterWidth, yEnd * rasterWidth);
        rasterizeTriangleBand(this.triData, this.triInts, job.triCount, this.bandIndexes, band * RasterWorkerPool.MAX_TRIS, this.bandCounts[band], this.depthLayer, this.colorLayer, texels, table, rasterWidth, yStart, yEnd, job.maxDepthFade, job.quantMask);
        sumSamples(this.depthLayer, this.colorLayer, nearestDepth, redAndBlue, greenAndUncovered, width, samplesX, samplesY, yStart, yEnd);
    }

    public dispose(): void {
        this.broken = true;
        Atomics.store(this.ctrl, CTRL_EXIT, 1);
        Atomics.add(this.ctrl, CTRL_JOB_GENERATION, 1);
        Atomics.notify(this.ctrl, CTRL_JOB_GENERATION);
        for (const worker of this.workers) {
            worker.terminate();
        }
        this.workers.length = 0;
    }
}
