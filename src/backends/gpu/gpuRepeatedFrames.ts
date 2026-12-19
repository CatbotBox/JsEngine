import {GpuDeferredEncoder} from "./gpuDeferredEncoder";
import type {GpuRepeatedFrameSkipping} from "./gpuDeviceResource";
import {FRAME_ENCODER} from "./gpuFrame";
import type {GpuFrameRepeats} from "./gpuFrame";
import {sameRecordedValue} from "./gpuRecordedValues";
import {recordingDevice} from "./gpuRecordingDevice";
import type {GpuDevice} from "./gpuTypes";
import {GpuWriteRecorder} from "./gpuWriteRecorder";
import type {GpuWriteWindow} from "./gpuWriteWindow";

export const FOREIGN_FRAME_ENCODER = "A repeated canvas frame submits only the encoder its own encoder() returned";

class GpuCanvasViewPlaceholder {
}

interface PresentedCanvasFrame {
    readonly shape: readonly number[];
    readonly writes: GpuWriteWindow;
    readonly commands: GpuDeferredEncoder;
}

export class GpuRepeatedCanvasFrames implements GpuFrameRepeats {
    public readonly canvasView = new GpuCanvasViewPlaceholder() as unknown as GPUTextureView;
    private presented: PresentedCanvasFrame | undefined;
    private writes: GpuWriteWindow;

    public constructor(private readonly device: GpuDevice, private readonly recorder: GpuWriteRecorder) {
        this.writes = recorder.open(undefined);
    }

    public encoder(): GPUCommandEncoder {
        return new GpuDeferredEncoder() as unknown as GPUCommandEncoder;
    }

    public submitUnlessRepeated(encoder: GPUCommandEncoder, shape: readonly number[], canvasViewOf: () => GPUTextureView): boolean {
        const commands: unknown = encoder;
        if (!(commands instanceof GpuDeferredEncoder)) throw new Error(FOREIGN_FRAME_ENCODER);
        const writes = this.writes, presented = this.presented;
        this.recorder.close(writes);
        if (presented !== undefined && commands.provable && sameRecordedValue(shape, presented.shape) && writes.repeats(presented.writes) && commands.sameCommandsAs(presented.commands)) {
            this.writes = this.recorder.open(presented.writes);
            return false;
        }
        const target = this.device.createCommandEncoder(FRAME_ENCODER);
        commands.replayOn(target, this.canvasView, canvasViewOf());
        this.device.queue.submit([target.finish()]);
        this.presented = writes.provable && commands.provable ? {shape, writes, commands} : undefined;
        this.writes = this.recorder.open(this.presented?.writes);
        return true;
    }

    public forgetPresentedFrame(): void {
        this.presented = undefined;
    }

    public dispose(): void {
        this.recorder.close(this.writes);
        this.presented = undefined;
    }
}

export function repeatedFrameSkipping(device: GpuDevice): GpuRepeatedFrameSkipping {
    const recorder = new GpuWriteRecorder();
    return {device: recordingDevice(device, recorder), frameRepeats: () => new GpuRepeatedCanvasFrames(device, recorder)};
}
