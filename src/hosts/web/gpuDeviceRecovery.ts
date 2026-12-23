import {GpuDeviceResource, pauseGpuRendering, replaceGpuPresentation} from "../../backends/gpu";
import type {OpenedGpuDevice} from "../../backends/gpu";
import type {World} from "../../engine/core/world";
import {errorText} from "../../engine/debugging/errorText";
import {gpuCanvasPresenter, workerGpu} from "./gpuWorldDevice";
import type {PageConnection} from "./worldWorkerPlatform";

export const RECOVERY_ATTEMPTS = 6;
export const MS_BETWEEN_RECOVERY_ATTEMPTS = 500;
export const RECOVERIES_PER_WINDOW = 3;
export const RECOVERY_WINDOW_MS = 60_000;
const CLOSING_PERIOD = /\.$/;

export interface GpuRecoveryClock {
    readonly now: () => number;
    readonly wait: (ms: number) => Promise<void>;
}

const TIMER_CLOCK: GpuRecoveryClock = {
    now: () => performance.now(),
    wait: ms => new Promise(resolve => setTimeout(resolve, ms)),
};

async function openedAgain(clock: GpuRecoveryClock): Promise<OpenedGpuDevice> {
    const gpu = workerGpu();
    if (gpu === undefined) throw new Error("navigator.gpu is missing");
    for (let attempt = 1; ; attempt++) {
        try {
            return await GpuDeviceResource.open(gpu);
        } catch (error) {
            if (attempt === RECOVERY_ATTEMPTS) throw error;
        }
        await clock.wait(MS_BETWEEN_RECOVERY_ATTEMPTS);
    }
}

class GpuDeviceRecovery {
    private recoveredAtMs: number[] = [];

    public constructor(private readonly world: World, private readonly page: PageConnection, private readonly clock: GpuRecoveryClock) {
    }

    public async recover(message: string): Promise<void> {
        pauseGpuRendering(this.world);
        try {
            this.countRecovery();
            const opened = await openedAgain(this.clock);
            this.drawOn(await this.page.requestNewGpuCanvas(), opened);
        } catch (error) {
            this.page.reportGpuDeviceLost(`${message.replace(CLOSING_PERIOD, "")}, and no new one could be used: ${errorText(error)}`);
            return;
        }
        console.warn(`Drawing on a new WebGPU device because ${message}`);
    }

    private countRecovery(): void {
        const nowMs = this.clock.now();
        this.recoveredAtMs = this.recoveredAtMs.filter(recoveredAtMs => nowMs - recoveredAtMs < RECOVERY_WINDOW_MS);
        if (this.recoveredAtMs.length === RECOVERIES_PER_WINDOW) throw new Error(`it was lost ${RECOVERIES_PER_WINDOW} times before within ${RECOVERY_WINDOW_MS} ms`);
        this.recoveredAtMs.push(nowMs);
    }

    private drawOn(canvas: OffscreenCanvas, opened: OpenedGpuDevice): void {
        const page = this.page;
        replaceGpuPresentation(this.world, () => {
            const device = GpuDeviceResource.drawingOn(canvas, opened, message => page.gpuDeviceLost(message));
            return {device, presenter: gpuCanvasPresenter(page, device)};
        });
    }
}

export function recoverLostGpuDevice(world: World, page: PageConnection, clock: GpuRecoveryClock = TIMER_CLOCK): void {
    const recovery = new GpuDeviceRecovery(world, page, clock);
    page.handleGpuDeviceLossesWith(message => void recovery.recover(message));
}
