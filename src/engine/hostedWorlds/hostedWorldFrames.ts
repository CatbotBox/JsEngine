import type {UiWorldViewSource} from "../ui/node/uiWorldViewSource";

export interface HostedWorldViewSize {
    readonly width: number;
    readonly height: number;
}

export interface HostedWorldScreenUnit {
    readonly x: number;
    readonly y: number;
}

export interface HostedWorldPicture {
    readonly frame: unknown;
    readonly screenUnit: HostedWorldScreenUnit;

    firstShown?(): void;

    release(): void;
}

type Listener = () => void;

const HIDDEN_SIZE: HostedWorldViewSize = {width: 0, height: 0};
const NO_FRAMES = 0;
const UNENLARGED_PIXELS = 1;

function listen(listeners: Set<Listener>, listener: Listener): () => void {
    const entry: Listener = () => listener();
    listeners.add(entry);
    return () => {
        listeners.delete(entry);
    };
}

export class HostedWorldFrames implements UiWorldViewSource {
    private _newest: HostedWorldPicture | undefined;
    private _newestShown = false;
    private _frameNumber = NO_FRAMES;
    private _size = HIDDEN_SIZE;
    private _closed = false;
    private readonly _replaced: HostedWorldPicture[] = [];
    private readonly _resizeListeners = new Set<Listener>();
    private readonly _newFrameListeners = new Set<Listener>();

    public constructor(public readonly leastCells: HostedWorldViewSize = HIDDEN_SIZE, public readonly pixelSize: number = UNENLARGED_PIXELS) {
    }

    public get frame(): unknown {
        return this._newest?.frame;
    }

    public get frameNumber(): number {
        return this._frameNumber;
    }

    public get screenUnit(): HostedWorldScreenUnit | undefined {
        return this._newest?.screenUnit;
    }

    public get size(): HostedWorldViewSize {
        return this._size;
    }

    public get hidden(): boolean {
        return this._size.width <= HIDDEN_SIZE.width || this._size.height <= HIDDEN_SIZE.height;
    }

    public get listenerCount(): number {
        return this._resizeListeners.size + this._newFrameListeners.size;
    }

    public show(width: number, height: number): void {
        if (!this._closed && (width !== this._size.width || height !== this._size.height)) this.resize({width, height});
    }

    public hide(): void {
        this.show(HIDDEN_SIZE.width, HIDDEN_SIZE.height);
    }

    public frameShown(): void {
        this.releaseReplaced();
        if (this._newestShown || this._newest === undefined) return;
        this._newestShown = true;
        this._newest.firstShown?.();
    }

    public receive(picture: HostedWorldPicture): void {
        if (this._closed) {
            picture.release();
            return;
        }
        if (this._newestShown) this._replaced.push(this._newest!);
        else this._newest?.release();
        this._newest = picture;
        this._newestShown = false;
        this._frameNumber++;
        for (const listener of [...this._newFrameListeners]) listener();
    }

    public onNewFrame(listener: Listener): () => void {
        return listen(this._newFrameListeners, listener);
    }

    public onResize(listener: Listener): () => void {
        return listen(this._resizeListeners, listener);
    }

    public withdraw(): void {
        this.releaseReplaced();
        this._newest?.release();
        this._newest = undefined;
        this._newestShown = false;
    }

    public close(): void {
        this._closed = true;
        this._size = HIDDEN_SIZE;
        this.withdraw();
        this._resizeListeners.clear();
        this._newFrameListeners.clear();
    }

    private releaseReplaced(): void {
        if (this._replaced.length === NO_FRAMES) return;
        for (const replaced of this._replaced) replaced.release();
        this._replaced.length = NO_FRAMES;
    }

    private resize(size: HostedWorldViewSize): void {
        this._size = size;
        for (const listener of [...this._resizeListeners]) listener();
    }
}
