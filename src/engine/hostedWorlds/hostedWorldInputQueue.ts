import type {InputEvent, InputEventSink} from "../input/inputEvent";

const NEVER_DELIVERED = -1;

export class HostedWorldInputQueue implements InputEventSink {
    private readonly _waiting: InputEvent[] = [];
    private _deliveredAtTick = NEVER_DELIVERED;

    public enqueue(event: InputEvent): void {
        const waiting = this._waiting, last = waiting.length - 1;
        if (event.type === "pointerMove" && waiting[last]?.type === "pointerMove") waiting[last] = event;
        else waiting.push(event);
    }

    public deliver(sink: InputEventSink, tick: number): void {
        if (this._waiting.length === 0 || tick === this._deliveredAtTick) return;
        this._deliveredAtTick = tick;
        for (const event of this._waiting) sink.enqueue(event);
        this._waiting.length = 0;
    }
}
