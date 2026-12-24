import type {InputEvent, InputEventSink} from "@jsengine/engine/input";

const NOTHING: readonly InputEvent[] = [];

export class InputBatches implements InputEventSink {
    private readonly _batches: InputEvent[][] = [];
    private _startsBatch = true;

    public get isEmpty(): boolean {
        return this._batches.length === 0;
    }

    public enqueue(event: InputEvent): void {
        if (this._startsBatch) this._batches.push([]);
        this._startsBatch = false;
        const batch = this._batches[this._batches.length - 1], last = batch.length - 1;
        if (event.type === "pointerMove" && batch[last]?.type === "pointerMove") batch[last] = event;
        else batch.push(event);
    }

    public endBatch(): void {
        this._startsBatch = true;
    }

    public take(): readonly InputEvent[] {
        if (this._batches.length <= 1) this._startsBatch = true;
        return this._batches.shift() ?? NOTHING;
    }
}
