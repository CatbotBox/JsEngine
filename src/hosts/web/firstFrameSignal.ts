export const FIRST_FRAME_EVENT = "jsengine-first-frame";
export const FIRST_FRAME_SHOWN = "shown";
export const FRAME_CHECK_INTERVAL_MS = 100;

const NEVER_CHECKED_MS = Number.NEGATIVE_INFINITY;

export interface FirstFrameDocument {
    readonly documentElement: {readonly dataset: {firstFrame?: string}};
}

export interface FirstFrameWindow {
    readonly document: FirstFrameDocument;
    dispatchEvent(event: Event): unknown;
    requestAnimationFrame(callback: (timestampMs: number) => void): number;
    cancelAnimationFrame(handle: number): void;
}

export type FrameVisibleCheck = () => boolean;

export class FirstFrameSignal {
    private sent = false;

    public constructor(private readonly view: FirstFrameWindow) {
    }

    public sendOnceVisible(frameVisible: FrameVisibleCheck): () => void {
        const view = this.view;
        let checkedAtMs = NEVER_CHECKED_MS;
        let handle = 0;
        const check = (timestampMs: number): void => {
            if (this.sent) return;
            if (timestampMs - checkedAtMs >= FRAME_CHECK_INTERVAL_MS) {
                checkedAtMs = timestampMs;
                if (frameVisible()) return this.send();
            }
            handle = view.requestAnimationFrame(check);
        };
        handle = view.requestAnimationFrame(check);
        return () => view.cancelAnimationFrame(handle);
    }

    private send(): void {
        this.sent = true;
        this.view.document.documentElement.dataset.firstFrame = FIRST_FRAME_SHOWN;
        this.view.dispatchEvent(new CustomEvent(FIRST_FRAME_EVENT));
    }
}
