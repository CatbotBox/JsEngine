import {liveNameText} from "../text/exampleMarker";
import type {LiveName} from "../text/exampleMarker";
import type {LiveField, SettableValue} from "./liveField";
import {numberStepsOf, valueText} from "./liveNumber";
import type {NumberSteps} from "./liveNumber";

const NOT_WRITTEN_YET = "…";
const KEY_SEPARATOR = " ";

interface ReadyValue {
    readonly field: LiveField;
    readonly start: SettableValue;
    readonly steps: NumberSteps | undefined;
}

export function liveValueKey(name: LiveName, scope: readonly string[]): string {
    return [liveNameText(name), ...scope].join(KEY_SEPARATOR);
}

export class LiveValue {
    private _ready: ReadyValue | undefined;
    private _wanted: SettableValue | undefined;
    private _text: string;

    public constructor(public readonly name: LiveName, public readonly scope: readonly string[], writtenText: string = NOT_WRITTEN_YET) {
        this._text = writtenText;
    }

    public get field(): LiveField | undefined {
        return this._ready?.field;
    }

    public get steps(): NumberSteps | undefined {
        return this._ready?.steps;
    }

    public get current(): SettableValue | undefined {
        return this._wanted ?? this._ready?.start;
    }

    public get wanted(): SettableValue | undefined {
        return this._wanted;
    }

    public get isChanged(): boolean {
        return this._wanted !== undefined && this._wanted !== this._ready?.start;
    }

    public get text(): string {
        return this._text;
    }

    public startAt(field: LiveField, start: SettableValue): void {
        const {settable, path} = field;
        const steps = settable.kind === "number" && typeof start === "number" ? numberStepsOf({key: path[path.length - 1], ...settable}, start) : undefined;
        this._ready = {field, start, steps};
        this.writeText();
    }

    public change(value: SettableValue): void {
        const {steps, current} = this;
        if (current === undefined || typeof value === "number" && !Number.isFinite(value)) return;
        const wanted = typeof value === "number" && steps?.isWhole === true ? Math.round(value) : value;
        if (wanted === current) return;
        this._wanted = wanted;
        this.writeText();
    }

    public changeToNext(): void {
        const settable = this._ready?.field.settable, {current} = this;
        if (settable?.kind === "boolean") this.change(current !== true);
        if (settable?.kind !== "enum") return;
        const {members} = settable, at = members.findIndex(({value}) => value === current);
        this.change(members[(at + 1) % members.length].value);
    }

    public reset(): void {
        this._wanted = undefined;
        this.writeText();
    }

    private writeText(): void {
        const {current} = this, settable = this._ready?.field.settable;
        if (current === undefined) return;
        const member = settable?.kind === "enum" ? settable.members.find(({value}) => value === current) : undefined;
        this._text = member?.name ?? valueText(current);
    }
}
