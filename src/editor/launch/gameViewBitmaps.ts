import type {Platform} from "../../engine/platform/platform";
import {timerFrameScheduler} from "../../engine/platform/timerFrameScheduler";
import {GAME_VIEW_MESSAGE_TYPE, isGameViewPageMessage} from "../project/gameViewProtocol";
import type {GameViewBitmapFrame, GameViewBitmapFrameMessage, GameViewPageMessage} from "../project/gameViewProtocol";

export interface GameViewScope {
    postMessage(message: GameViewBitmapFrameMessage, transfer: ImageBitmap[]): void;
    addEventListener(type: "message", listener: (event: {readonly data: unknown}) => void): void;
}

const MAX_BITMAPS_IN_FLIGHT = 2;
const NO_BITMAPS_IN_FLIGHT = 0;

export class GameViewBitmaps {
    private sendingBitmaps = false;
    private bitmapsInFlight = NO_BITMAPS_IN_FLIGHT;
    private readonly presentedListeners = new Set<() => void>();

    public constructor(private readonly scope: GameViewScope) {
        scope.addEventListener("message", event => {
            if (isGameViewPageMessage(event.data)) this.receive(event.data);
        });
    }

    public backlogged(): boolean {
        return this.bitmapsInFlight >= MAX_BITMAPS_IN_FLIGHT;
    }

    public platformOf(platform: Platform): Platform {
        return this.sendingBitmaps ? {...platform, frameScheduler: timerFrameScheduler(platform.now)} : platform;
    }

    public onPresented(listener: () => void): () => void {
        const entry = (): void => listener();
        this.presentedListeners.add(entry);
        return () => {
            this.presentedListeners.delete(entry);
        };
    }

    public present(canvas: OffscreenCanvas, widthPx: number, heightPx: number): void {
        if (!this.sendingBitmaps || widthPx <= 0 || heightPx <= 0) return;
        const frame: GameViewBitmapFrame = {bitmap: canvas.transferToImageBitmap(), widthPx, heightPx};
        this.bitmapsInFlight++;
        this.scope.postMessage({type: GAME_VIEW_MESSAGE_TYPE, kind: "bitmapFrame", frame}, [frame.bitmap]);
    }

    private receive(message: GameViewPageMessage): void {
        if (message.kind === "sendBitmaps") {
            this.sendingBitmaps = true;
            return;
        }
        this.bitmapsInFlight = Math.max(NO_BITMAPS_IN_FLIGHT, this.bitmapsInFlight - 1);
        for (const listener of [...this.presentedListeners]) listener();
    }
}
