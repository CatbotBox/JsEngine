export interface WebAudioParam {
    value: number;
    setTargetAtTime(target: number, startTimeSeconds: number, timeConstantSeconds: number): unknown;
}

export interface WebAudioNode {
    connect(destination: WebAudioNode): unknown;
    disconnect(): void;
}

export interface WebAudioGainNode extends WebAudioNode {
    readonly gain: WebAudioParam;
}

export interface WebAudioPannerNode extends WebAudioNode {
    readonly pan: WebAudioParam;
}

export interface WebAudioBuffer {
    readonly duration: number;
}

export interface WebAudioBufferSourceNode extends WebAudioNode {
    buffer: WebAudioBuffer | null;
    loop: boolean;
    loopStart: number;
    loopEnd: number;
    readonly playbackRate: WebAudioParam;
    onended: ((event: Event) => void) | null;
    start(): void;
    stop(): void;
}

export interface WebAudioContext {
    readonly destination: WebAudioNode;
    readonly currentTime: number;
    readonly state: string;
    createGain(): WebAudioGainNode;
    createStereoPanner(): WebAudioPannerNode;
    createBufferSource(): WebAudioBufferSourceNode;
    decodeAudioData(bytes: ArrayBuffer): Promise<WebAudioBuffer>;
    resume(): Promise<void>;
    suspend(): Promise<void>;
    close(): Promise<void>;
}
