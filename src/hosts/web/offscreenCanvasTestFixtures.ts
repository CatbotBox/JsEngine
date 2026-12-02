class FakeOffscreenCanvas {
}

export function withOffscreenCanvasGlobal<T>(body: () => T): T {
    const scope = globalThis as {OffscreenCanvas?: unknown};
    const previous = scope.OffscreenCanvas;
    scope.OffscreenCanvas = FakeOffscreenCanvas;
    try {
        return body();
    } finally {
        if (previous === undefined) delete scope.OffscreenCanvas;
        else scope.OffscreenCanvas = previous;
    }
}

export function offscreenCanvas(): OffscreenCanvas {
    return new FakeOffscreenCanvas() as unknown as OffscreenCanvas;
}
