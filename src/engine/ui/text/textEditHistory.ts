export const MAX_UNDO_STEPS = 100;

export const NO_RUN = 0;
export const TYPING_RUN = 1;
export const BACKSPACE_RUN = 2;
export const DELETE_RUN = 3;

export class TextSnapshot {
    public constructor(public readonly text: string, public readonly caret: number, public readonly anchor: number) {
    }
}

export class TextEditHistory {
    private readonly _undo: TextSnapshot[] = [];
    private readonly _redo: TextSnapshot[] = [];
    private _run = NO_RUN;

    public get canUndo(): boolean {
        return this._undo.length > 0;
    }

    public get canRedo(): boolean {
        return this._redo.length > 0;
    }

    public get undoSteps(): number {
        return this._undo.length;
    }

    public continues(run: number): boolean {
        return run !== NO_RUN && run === this._run;
    }

    public push(before: TextSnapshot, run: number): void {
        this._undo.push(before);
        if (this._undo.length > MAX_UNDO_STEPS) this._undo.shift();
        this._redo.length = 0;
        this._run = run;
    }

    public endRun(): void {
        this._run = NO_RUN;
    }

    public undo(current: TextSnapshot): TextSnapshot | undefined {
        return this.step(this._undo, this._redo, current);
    }

    public redo(current: TextSnapshot): TextSnapshot | undefined {
        return this.step(this._redo, this._undo, current);
    }

    public clear(): void {
        this._undo.length = 0;
        this._redo.length = 0;
        this._run = NO_RUN;
    }

    private step(from: TextSnapshot[], to: TextSnapshot[], current: TextSnapshot): TextSnapshot | undefined {
        this._run = NO_RUN;
        const restored = from.pop();
        if (restored !== undefined) to.push(current);
        return restored;
    }
}
