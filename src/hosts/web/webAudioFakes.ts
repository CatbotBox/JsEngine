import {AUDIO_CHANNEL_NAME} from "../../engine/audio/audioCommands";
import {consoleOverride} from "../../engine/debugging/consoleOverride";
import {originalConsole} from "../../engine/debugging/originalConsole";
import type {HostCommandBatch} from "../../engine/hostCommands/hostCommands";
import type {WebAudioBuffer, WebAudioBufferSourceNode, WebAudioContext, WebAudioGainNode, WebAudioNode, WebAudioPannerNode, WebAudioParam} from "./webAudioPlayer";

export const TEST_CURRENT_TIME_SECONDS = 5;

const DEFAULT_GAIN = 1;
const DEFAULT_PAN = 0;
const DEFAULT_RATE = 1;
const AUDIO_CHANNEL_INDEX = 0;

export interface ParamTarget {
    readonly value: number;
    readonly startTimeSeconds: number;
    readonly timeConstantSeconds: number;
}

export class FakeParam implements WebAudioParam {
    public readonly targets: ParamTarget[] = [];

    public constructor(public value: number) {
    }

    public setTargetAtTime(value: number, startTimeSeconds: number, timeConstantSeconds: number): void {
        this.targets.push({value, startTimeSeconds, timeConstantSeconds});
    }
}

export class FakeNode implements WebAudioNode {
    public readonly connections: FakeNode[] = [];
    public disconnects = 0;

    public constructor(public readonly label: string) {
    }

    public connect(destination: WebAudioNode): void {
        this.connections.push(destination as FakeNode);
    }

    public disconnect(): void {
        this.connections.length = 0;
        this.disconnects++;
    }
}

export class FakeGainNode extends FakeNode implements WebAudioGainNode {
    public readonly gain = new FakeParam(DEFAULT_GAIN);
}

export class FakePannerNode extends FakeNode implements WebAudioPannerNode {
    public readonly pan = new FakeParam(DEFAULT_PAN);
}

export class FakeSourceNode extends FakeNode implements WebAudioBufferSourceNode {
    public buffer: WebAudioBuffer | null = null;
    public loop = false;
    public readonly playbackRate = new FakeParam(DEFAULT_RATE);
    public onended: ((event: Event) => void) | null = null;
    public starts = 0;
    public stops = 0;

    public start(): void {
        this.starts++;
    }

    public stop(): void {
        this.stops++;
    }

    public end(): void {
        this.onended?.({} as Event);
    }
}

interface PendingDecode {
    readonly bytes: ArrayBuffer;
    readonly resolve: (buffer: WebAudioBuffer) => void;
    readonly reject: (error: unknown) => void;
}

export class FakeAudioContext implements WebAudioContext {
    public readonly destination = new FakeNode("destination");
    public currentTime = TEST_CURRENT_TIME_SECONDS;
    public state = "suspended";
    public readonly gains: FakeGainNode[] = [];
    public readonly panners: FakePannerNode[] = [];
    public readonly sources: FakeSourceNode[] = [];
    public readonly decodes: PendingDecode[] = [];
    public resumes = 0;
    public suspends = 0;
    public closes = 0;
    public failNextResume = false;

    public createGain(): FakeGainNode {
        const node = new FakeGainNode(`gain${this.gains.length}`);
        this.gains.push(node);
        return node;
    }

    public createStereoPanner(): FakePannerNode {
        const node = new FakePannerNode(`panner${this.panners.length}`);
        this.panners.push(node);
        return node;
    }

    public createBufferSource(): FakeSourceNode {
        const node = new FakeSourceNode(`source${this.sources.length}`);
        this.sources.push(node);
        return node;
    }

    public decodeAudioData(bytes: ArrayBuffer): Promise<WebAudioBuffer> {
        return new Promise((resolve, reject) => this.decodes.push({bytes, resolve, reject}));
    }

    public resume(): Promise<void> {
        this.resumes++;
        if (this.failNextResume) {
            this.failNextResume = false;
            return Promise.reject(new Error("not allowed"));
        }
        this.state = "running";
        return Promise.resolve();
    }

    public suspend(): Promise<void> {
        this.suspends++;
        this.state = "suspended";
        return Promise.resolve();
    }

    public close(): Promise<void> {
        this.closes++;
        this.state = "closed";
        return Promise.resolve();
    }
}

export function audioRecord(opcode: number, ...fields: number[]): number[] {
    return [AUDIO_CHANNEL_INDEX, opcode, fields.length, ...fields];
}

export function audioBatch(records: readonly (readonly number[])[], payloads: readonly ArrayBuffer[] = []): HostCommandBatch {
    return {channels: [AUDIO_CHANNEL_NAME], records: Float64Array.from(records.flat()), payloads};
}

export function settled(): Promise<void> {
    return new Promise<void>(done => setTimeout(done, 0));
}

function ignore(): void {
}

export interface CapturedConsole {
    readonly warnings: string[];
    readonly errors: string[];
}

export async function capturedConsole(run: (captured: CapturedConsole) => void | Promise<void>): Promise<CapturedConsole> {
    const captured: CapturedConsole = {warnings: [], errors: []};
    const methods: Record<string, (...args: unknown[]) => void> = {};
    for (const key in originalConsole) methods[key] = ignore;
    methods.warn = (...args: unknown[]) => captured.warnings.push(args.map(String).join(" "));
    methods.error = (...args: unknown[]) => captured.errors.push(args.map(String).join(" "));
    const recorder = methods as unknown as Console;
    consoleOverride.removeConsoleEventListener(originalConsole);
    consoleOverride.addConsoleEventListener(recorder);
    try {
        await run(captured);
    } finally {
        consoleOverride.removeConsoleEventListener(recorder);
        consoleOverride.addConsoleEventListener(originalConsole);
    }
    return captured;
}
