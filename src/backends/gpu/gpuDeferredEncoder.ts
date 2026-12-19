import {recordedValue, sameRecordedValue} from "./gpuRecordedValues";

interface RecordedCommand {
    readonly method: string;
    readonly args: readonly unknown[];
}

interface RecordedPass {
    readonly descriptor: GPURenderPassDescriptor;
    readonly commands: RecordedCommand[];
}

type CommandTarget = Record<string, (...args: readonly unknown[]) => unknown>;
type Attachment = GPURenderPassColorAttachment | null | undefined;
type AttachedView = GPUTexture | GPUTextureView;

const BLEND_CONSTANT = "setBlendConstant";
const PASS_COMMANDS: readonly string[] = [
    "setPipeline", "setBindGroup", "setVertexBuffer", "setIndexBuffer", "draw", "drawIndexed", "drawIndirect", "drawIndexedIndirect",
    "setScissorRect", "setViewport", BLEND_CONSTANT, "setStencilReference", "end",
];
const LOAD: GPULoadOp = "load";
const STORE: GPUStoreOp = "store";

function replayed(target: object, command: RecordedCommand): void {
    (target as CommandTarget)[command.method](...command.args);
}

function recordedArgument(arg: unknown): unknown {
    return ArrayBuffer.isView(arg) || Array.isArray(arg) ? recordedValue(arg) : arg;
}

function deferredPass(commands: RecordedCommand[]): GPURenderPassEncoder {
    const pass: Record<string, (...args: readonly unknown[]) => undefined> = {};
    for (const method of PASS_COMMANDS) {
        pass[method] = (...args) => {
            commands.push({method, args: args.map(method === BLEND_CONSTANT ? recordedValue : recordedArgument)});
            return undefined;
        };
    }
    return pass as unknown as GPURenderPassEncoder;
}

export class GpuDeferredEncoder {
    private readonly passes: RecordedPass[] = [];
    private readonly writtenViews = new Set<AttachedView>();
    private _provable = true;

    public get provable(): boolean {
        return this._provable;
    }

    public beginRenderPass(descriptor: GPURenderPassDescriptor): GPURenderPassEncoder {
        const recorded = recordedValue(descriptor);
        this.checkLoads(recorded);
        const pass: RecordedPass = {descriptor: recorded, commands: []};
        this.passes.push(pass);
        return deferredPass(pass.commands);
    }

    public sameCommandsAs(other: GpuDeferredEncoder): boolean {
        return sameRecordedValue(this.passes, other.passes);
    }

    public replayOn(encoder: GPUCommandEncoder, canvasPlaceholder: GPUTextureView, canvasView: GPUTextureView): void {
        const viewOf = (view: AttachedView): AttachedView => view === canvasPlaceholder ? canvasView : view;
        for (const {descriptor, commands} of this.passes) {
            const colorAttachments = Array.from(descriptor.colorAttachments, (attachment: Attachment) => attachment === null || attachment === undefined ? attachment
                : {...attachment, view: viewOf(attachment.view), resolveTarget: attachment.resolveTarget === undefined ? undefined : viewOf(attachment.resolveTarget)});
            const pass = encoder.beginRenderPass({...descriptor, colorAttachments});
            for (const command of commands) replayed(pass, command);
        }
    }

    private checkLoads(descriptor: GPURenderPassDescriptor): void {
        const colors = Array.from(descriptor.colorAttachments).filter((attachment: Attachment) => attachment !== null && attachment !== undefined);
        const depth = descriptor.depthStencilAttachment;
        const loadsDepth = depth !== undefined && (depth.depthLoadOp === LOAD || depth.stencilLoadOp === LOAD || depth.depthReadOnly === true || depth.stencilReadOnly === true);
        if (colors.some(color => color.loadOp === LOAD && !this.writtenViews.has(color.view))) this._provable = false;
        if (loadsDepth && !this.writtenViews.has(depth.view)) this._provable = false;
        for (const color of colors) {
            if (color.storeOp === STORE) this.writtenViews.add(color.view);
            if (color.resolveTarget !== undefined) this.writtenViews.add(color.resolveTarget);
        }
        if (depth !== undefined && (depth.depthStoreOp === STORE || depth.stencilStoreOp === STORE)) this.writtenViews.add(depth.view);
    }
}
