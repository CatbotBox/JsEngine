import type {SceneJsonValue} from "../../engine/scene";
import type {EditorFieldValue} from "../editorProtocol";
import {numberOfWire} from "./fieldValueText";
import {fieldValuesEqual} from "./multiSelection";

export type FieldValueCommit = (before: readonly EditorFieldValue[], after: readonly SceneJsonValue[], coalesceKey?: string) => Promise<readonly EditorFieldValue[] | undefined>;

export type FieldCommitOutcome =
    | {readonly kind: "unchanged"}
    | {readonly kind: "failed"}
    | {readonly kind: "stored", readonly values: readonly EditorFieldValue[]};

const UNCHANGED: FieldCommitOutcome = {kind: "unchanged"};
const FAILED: FieldCommitOutcome = {kind: "failed"};

let nextGestureId = 1;

export function gestureKey(prefix: string): string {
    return `${prefix}:${nextGestureId++}`;
}

export class InvalidFieldText extends Error {
    public constructor(public readonly reason: string) {
        super(reason);
    }
}

export function numericOf(value: EditorFieldValue | undefined): number {
    if (value === undefined) return Number.NaN;
    return numberOfWire(value as SceneJsonValue) ?? Number.NaN;
}

export function showsStoredValues(editing: boolean, coalesceKey: string | undefined): boolean {
    return !editing || coalesceKey !== undefined;
}

export class FieldValueEdits {
    public values: readonly EditorFieldValue[] = [];

    public constructor(private readonly commitValues: FieldValueCommit) {
    }

    public show(values: readonly EditorFieldValue[], editing: boolean): boolean {
        this.values = values;
        return !editing;
    }

    public async commit(mapped: readonly SceneJsonValue[], coalesceKey: string | undefined): Promise<FieldCommitOutcome> {
        const unchanged = mapped.every((value, index) => fieldValuesEqual(value, this.values[index]));
        if (unchanged && coalesceKey === undefined) return UNCHANGED;
        const before = this.values;
        this.values = mapped;
        const stored = await this.commitValues(before, mapped, coalesceKey);
        if (stored === undefined) {
            this.values = before;
            return FAILED;
        }
        this.values = stored;
        return {kind: "stored", values: stored};
    }
}
