export interface UiWorldViewSource {
    readonly frame: unknown;
    readonly frameNumber: number;

    show(width: number, height: number): void;

    hide(): void;

    frameShown(): void;

    onNewFrame?(listener: () => void): () => void;
}
