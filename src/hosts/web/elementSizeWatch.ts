import type {TouchOverlaySize} from "./touchControlsDom";

const WITH_PADDING: ResizeObserverOptions = {box: "border-box"};

interface ObservingView {
    readonly ResizeObserver?: typeof ResizeObserver;
}

interface LaidOutPage {
    readonly documentElement: {readonly clientWidth: number; readonly clientHeight: number};
}

export function stopNothing(): void {
}

export function watchElementSizes(view: ObservingView, elements: readonly Element[], changed: () => void): () => void {
    if (view.ResizeObserver === undefined) return stopNothing;
    const observer = new view.ResizeObserver(changed);
    for (const element of elements) observer.observe(element, WITH_PADDING);
    return () => observer.disconnect();
}

export function layoutViewportSizeOf({documentElement}: LaidOutPage): TouchOverlaySize {
    return {widthPx: documentElement.clientWidth, heightPx: documentElement.clientHeight};
}
