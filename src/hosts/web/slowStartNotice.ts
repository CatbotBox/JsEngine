export const SLOW_START_WAIT_MS = 8000;
export const SLOW_START_TEXT = "This is taking long. The connection may be slow.";

export class SlowStartNotice {
    private wait: ReturnType<typeof setTimeout> | undefined;
    private ended = false;

    public constructor(private readonly showText: (text: string) => void) {
    }

    public statusShown(status: string): void {
        if (this.ended) return;
        clearTimeout(this.wait);
        this.wait = setTimeout(() => this.showText(`${status} ${SLOW_START_TEXT}`), SLOW_START_WAIT_MS);
    }

    public end(): void {
        this.ended = true;
        clearTimeout(this.wait);
    }
}
