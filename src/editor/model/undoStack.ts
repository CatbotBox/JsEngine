import type {Entity} from "../../engine/core";
import {isSceneJsonObject} from "../../engine/scene/sceneDocument";
import type {SceneJsonObject, SceneJsonValue} from "../../engine/scene";
import {planRestore} from "../../engine/ui/tree/hierarchyDrop";
import type {MovePlan, ReadonlySiblingLists, SiblingKey, SiblingLists} from "../../engine/ui/tree/hierarchyDrop";
import type {
    EditorFieldEdit,
    EditorFieldTypeDescription,
    EditorRequest,
    EditorResultOf,
} from "../editorProtocol";
import {applyTransform} from "./entityTransforms";
import type {TransformValues} from "./entityTransforms";
import type {ProjectFileOperations} from "./fileUndo";
import {componentField, ENABLED_FIELD, NAME_FIELD, PARENT_FIELD} from "./writtenFields";

export interface EditorRequester {
    request<R extends EditorRequest>(request: R): Promise<EditorResultOf<R>>;
}

export interface EntityStableKey {
    readonly path: string;
    readonly recordId: number;
}

interface MutableEntityRef {
    handle: Entity;
    alive: boolean;
    stable: EntityStableKey | undefined;
}

export type EntityRef = Readonly<MutableEntityRef>;

interface RefsSince {
    readonly added: Map<Entity, EntityRef>;
    next: RefsSince | undefined;
}

export interface EntityRefsMark {
    readonly bound: ReadonlyMap<Entity, EntityRef>;
    readonly since: Readonly<RefsSince>;
}

export class DeadEntityRefError extends Error {
    public override readonly name = "DeadEntityRefError";

    public constructor(handle: Entity) {
        super(`Entity ${handle} no longer exists, so this step cannot be undone or redone`);
    }
}

function noRefsYet(): RefsSince {
    return {added: new Map(), next: undefined};
}

export class EntityRefs {
    private readonly byHandle = new Map<Entity, MutableEntityRef>();
    private sinceMark = noRefsYet();

    public get size(): number {
        return this.byHandle.size;
    }

    public refOf(handle: Entity): EntityRef {
        const existing = this.byHandle.get(handle);
        if (existing !== undefined) return existing;
        const created: MutableEntityRef = {handle, alive: true, stable: undefined};
        this.byHandle.set(handle, created);
        this.sinceMark.added.set(handle, this.sinceMark.added.get(handle) ?? created);
        return created;
    }

    public holds(ref: EntityRef): boolean {
        return this.byHandle.get(ref.handle) === ref;
    }

    public liveRefs(): IterableIterator<EntityRef> {
        return this.byHandle.values();
    }

    public pin(ref: EntityRef, key: EntityStableKey): void {
        const mutable = ref as MutableEntityRef;
        if (mutable.stable?.path !== key.path || mutable.stable.recordId !== key.recordId) mutable.stable = {path: key.path, recordId: key.recordId};
    }

    public rebind(ref: EntityRef, handle: Entity): void {
        const mutable = ref as MutableEntityRef;
        if (this.byHandle.get(mutable.handle) === mutable) this.byHandle.delete(mutable.handle);
        mutable.handle = handle;
        mutable.alive = true;
        this.byHandle.set(handle, mutable);
    }

    public markDead(ref: EntityRef): void {
        const mutable = ref as MutableEntityRef;
        if (this.byHandle.get(mutable.handle) === mutable) this.byHandle.delete(mutable.handle);
        mutable.alive = false;
    }

    public rebindHandles(remap: ReadonlyMap<Entity, Entity>): void {
        const moved: MutableEntityRef[] = [];
        for (const [from, to] of remap) {
            const ref = this.byHandle.get(from);
            if (ref === undefined) continue;
            this.byHandle.delete(from);
            ref.handle = to;
            ref.alive = true;
            moved.push(ref);
        }
        for (const ref of moved) this.byHandle.set(ref.handle, ref);
    }

    public remap(remap: ReadonlyMap<Entity, Entity>): void {
        this.sinceMark = noRefsYet();
        const alive = [...this.byHandle.values()];
        this.byHandle.clear();
        for (const ref of alive) {
            const handle = remap.get(ref.handle);
            if (handle === undefined) {
                ref.alive = false;
                continue;
            }
            ref.handle = handle;
            this.byHandle.set(handle, ref);
        }
    }

    public mark(): EntityRefsMark {
        this.sinceMark = this.sinceMark.next = noRefsYet();
        return {bound: new Map(this.byHandle), since: this.sinceMark};
    }

    public returnTo({bound, since}: EntityRefsMark): void {
        const refs = new Map(bound);
        for (let later: RefsSince | undefined = since; later !== undefined; later = later.next) {
            for (const [handle, ref] of later.added) if (!refs.has(handle)) refs.set(handle, ref);
        }
        for (const ref of this.byHandle.values()) ref.alive = false;
        this.byHandle.clear();
        for (const [handle, ref] of refs) this.rebind(ref, handle);
    }

    public clear(): void {
        this.byHandle.clear();
    }
}

export function handleOf(ref: EntityRef): Entity {
    if (!ref.alive) throw new DeadEntityRefError(ref.handle);
    return ref.handle;
}

export interface ListEntityShape {
    readonly element: EntityValueShape;
}

export interface StructEntityShape {
    readonly members: ReadonlyMap<string, EntityValueShape>;
}

export type EntityValueShape = boolean | ListEntityShape | StructEntityShape;

export const HOLDS_NO_ENTITIES: EntityValueShape = false;
export const IS_ENTITY: EntityValueShape = true;

export type EntityValueShapes = ReadonlyMap<string, EntityValueShape>;

export function entityValueShapeOf(type: EditorFieldTypeDescription): EntityValueShape {
    switch (type.kind) {
        case "entity":
            return IS_ENTITY;
        case "list": {
            const element = entityValueShapeOf(type.element);
            return element === HOLDS_NO_ENTITIES ? HOLDS_NO_ENTITIES : {element};
        }
        case "struct": {
            const members = new Map<string, EntityValueShape>();
            for (const field of type.fields) {
                const shape = entityValueShapeOf(field);
                if (shape !== HOLDS_NO_ENTITIES) members.set(field.key, shape);
            }
            return members.size === 0 ? HOLDS_NO_ENTITIES : {members};
        }
        default:
            return HOLDS_NO_ENTITIES;
    }
}

export type StoredValue =
    | {readonly kind: "json", readonly value: SceneJsonValue}
    | {readonly kind: "entity", readonly ref: EntityRef | null}
    | {readonly kind: "list", readonly items: readonly StoredValue[]}
    | {readonly kind: "struct", readonly value: SceneJsonObject, readonly members: StoredValues};

export type StoredValues = ReadonlyMap<string, StoredValue>;

function storedEntityOf(refs: EntityRefs, value: SceneJsonValue): StoredValue {
    if (typeof value === "number") return {kind: "entity", ref: refs.refOf(value as Entity)};
    if (value === null) return {kind: "entity", ref: null};
    return {kind: "json", value};
}

export function storedValueOf(refs: EntityRefs, value: SceneJsonValue, shape: EntityValueShape): StoredValue {
    if (typeof shape === "boolean") return shape === IS_ENTITY ? storedEntityOf(refs, value) : {kind: "json", value};
    if ("element" in shape) {
        return Array.isArray(value) ? {kind: "list", items: value.map(item => storedValueOf(refs, item, shape.element))} : {kind: "json", value};
    }
    if (!isSceneJsonObject(value)) return {kind: "json", value};
    const members = new Map<string, StoredValue>();
    for (const [key, memberShape] of shape.members) {
        const member = value[key];
        if (member !== undefined) members.set(key, storedValueOf(refs, member, memberShape));
    }
    return {kind: "struct", value, members};
}

export function entityRefsIn(stored: StoredValue): EntityRef[] {
    switch (stored.kind) {
        case "json":
            return [];
        case "entity":
            return stored.ref === null ? [] : [stored.ref];
        case "list":
            return stored.items.flatMap(entityRefsIn);
        case "struct":
            return [...stored.members.values()].flatMap(entityRefsIn);
    }
}

export type HandleOrNullOf = (ref: EntityRef) => Entity | null;

export function jsonOfStoredValue(stored: StoredValue, handleOrNullOf: HandleOrNullOf = handleOf): SceneJsonValue {
    switch (stored.kind) {
        case "json":
            return stored.value;
        case "entity":
            return stored.ref === null ? null : handleOrNullOf(stored.ref);
        case "list":
            return stored.items.map(item => jsonOfStoredValue(item, handleOrNullOf));
        case "struct":
            return {...stored.value, ...jsonOfStoredValues(stored.members, handleOrNullOf)};
    }
}

export function storedValuesOf(refs: EntityRefs, values: Readonly<Record<string, SceneJsonValue>>, shapes: EntityValueShapes): StoredValues {
    const stored = new Map<string, StoredValue>();
    for (const [key, value] of Object.entries(values)) stored.set(key, storedValueOf(refs, value, shapes.get(key) ?? HOLDS_NO_ENTITIES));
    return stored;
}

export function jsonOfStoredValues(values: StoredValues, handleOrNullOf: HandleOrNullOf = handleOf): SceneJsonObject {
    const json: SceneJsonObject = {};
    for (const [key, stored] of values) json[key] = jsonOfStoredValue(stored, handleOrNullOf);
    return json;
}

export function refsInStoredValue(stored: StoredValue): EntityRef[] {
    switch (stored.kind) {
        case "json":
            return [];
        case "entity":
            return stored.ref === null ? [] : [stored.ref];
        case "list":
            return stored.items.flatMap(refsInStoredValue);
        case "struct":
            return [...stored.members.values()].flatMap(refsInStoredValue);
    }
}

export type UndoDirection = "undo" | "redo";

export type UndoWrite =
    | {readonly kind: "field", readonly ref: EntityRef, readonly field: string}
    | {readonly kind: "needs", readonly ref: EntityRef}
    | {readonly kind: "create", readonly ref: EntityRef}
    | {readonly kind: "destroy", readonly ref: EntityRef}
    | {readonly kind: "resource", readonly field: string};

export function needsAll(refs: readonly EntityRef[]): UndoWrite[] {
    return refs.map(ref => ({kind: "needs", ref}));
}

export interface UndoGuard {
    allows(command: UndoCommand, direction: UndoDirection): Promise<boolean>;
}

export interface UndoContext {
    readonly client: EditorRequester;
    readonly refs: EntityRefs;
    readonly files: ProjectFileOperations;
    readonly undoGuard?: UndoGuard;
}

export interface UndoCommand {
    readonly label: string;

    undo(context: UndoContext): Promise<void>;

    redo(context: UndoContext): Promise<void>;

    writes?(direction: UndoDirection): readonly UndoWrite[];
}

export interface MergeableCommand extends UndoCommand {
    mergedWith(later: UndoCommand): UndoCommand | undefined;
}

function isMergeable(command: UndoCommand): command is MergeableCommand {
    return typeof (command as Partial<MergeableCommand>).mergedWith === "function";
}

function mergedPair(earlier: UndoCommand, later: UndoCommand): UndoCommand | undefined {
    return isMergeable(earlier) ? earlier.mergedWith(later) : undefined;
}

export interface FieldChange {
    readonly entity: Entity;
    readonly typeName: string;
    readonly key: string;
    readonly before: SceneJsonValue;
    readonly after: SceneJsonValue;
    readonly entityShape: EntityValueShape;
}

interface StoredFieldChange {
    readonly ref: EntityRef;
    readonly typeName: string;
    readonly key: string;
    readonly before: StoredValue;
    readonly after: StoredValue;
}

type ChangeSide = "before" | "after";

export const PARENT_TYPE_NAME = "Parent";

export class FieldsCommand implements MergeableCommand {
    public constructor(public readonly label: string, public readonly changes: readonly StoredFieldChange[]) {
    }

    public static record(refs: EntityRefs, label: string, changes: readonly FieldChange[]): FieldsCommand {
        return new FieldsCommand(label, changes.map(change => ({
            ref: refs.refOf(change.entity),
            typeName: change.typeName,
            key: change.key,
            before: storedValueOf(refs, change.before, change.entityShape),
            after: storedValueOf(refs, change.after, change.entityShape),
        })));
    }

    public undo(context: UndoContext): Promise<void> {
        return this.apply(context, "before");
    }

    public redo(context: UndoContext): Promise<void> {
        return this.apply(context, "after");
    }

    public merged(later: FieldsCommand): FieldsCommand {
        const changes = [...this.changes];
        for (const change of later.changes) {
            const index = changes.findIndex(existing => existing.ref === change.ref && existing.typeName === change.typeName && existing.key === change.key);
            if (index >= 0) changes[index] = {...changes[index], after: change.after};
            else changes.push(change);
        }
        return new FieldsCommand(this.label, changes);
    }

    public mergedWith(later: UndoCommand): UndoCommand | undefined {
        return later instanceof FieldsCommand ? this.merged(later) : undefined;
    }

    public writes(direction: UndoDirection): readonly UndoWrite[] {
        const side: ChangeSide = direction === "undo" ? "before" : "after";
        return this.changes.flatMap((change): UndoWrite[] => [
            {kind: "field", ref: change.ref, field: change.typeName === PARENT_TYPE_NAME ? PARENT_FIELD : componentField(change.typeName, change.key)},
            ...needsAll(refsInStoredValue(change[side])),
        ]);
    }

    private async apply(context: UndoContext, side: ChangeSide): Promise<void> {
        const batched: EditorFieldEdit[] = [];
        const separate: EditorFieldEdit[] = [];
        for (const change of this.changes) {
            const edit: EditorFieldEdit = {entity: handleOf(change.ref), typeName: change.typeName, key: change.key, value: jsonOfStoredValue(change[side])};
            (change.typeName === PARENT_TYPE_NAME ? separate : batched).push(edit);
        }
        if (batched.length > 0) await context.client.request({op: "setFields", edits: batched});
        for (const edit of separate) await context.client.request({op: "setField", ...edit});
    }
}

export class RenameCommand implements UndoCommand {
    public constructor(public readonly label: string, private readonly ref: EntityRef, private readonly before: string | null, private readonly after: string | null) {
    }

    public async undo(context: UndoContext): Promise<void> {
        await context.client.request({op: "renameEntity", entity: handleOf(this.ref), name: this.before});
    }

    public async redo(context: UndoContext): Promise<void> {
        await context.client.request({op: "renameEntity", entity: handleOf(this.ref), name: this.after});
    }

    public writes(): readonly UndoWrite[] {
        return [{kind: "field", ref: this.ref, field: NAME_FIELD}];
    }
}

export class EnabledCommand implements UndoCommand {
    public constructor(public readonly label: string, private readonly ref: EntityRef, private readonly before: boolean, private readonly after: boolean) {
    }

    public async undo(context: UndoContext): Promise<void> {
        await context.client.request({op: "setEnabled", entity: handleOf(this.ref), enabled: this.before});
    }

    public async redo(context: UndoContext): Promise<void> {
        await context.client.request({op: "setEnabled", entity: handleOf(this.ref), enabled: this.after});
    }

    public writes(): readonly UndoWrite[] {
        return [{kind: "field", ref: this.ref, field: ENABLED_FIELD}];
    }
}

export abstract class PresenceCommand implements UndoCommand {
    protected constructor(public readonly label: string, private readonly presentAfter: boolean) {
    }

    public undo(context: UndoContext): Promise<void> {
        return this.presentAfter ? this.remove(context) : this.add(context);
    }

    public redo(context: UndoContext): Promise<void> {
        return this.presentAfter ? this.add(context) : this.remove(context);
    }

    protected isAdding(direction: UndoDirection): boolean {
        return (direction === "redo") === this.presentAfter;
    }

    protected writesOfValues(direction: UndoDirection, presence: UndoWrite, values: StoredValues): readonly UndoWrite[] {
        return this.isAdding(direction) ? [presence, ...needsAll([...values.values()].flatMap(refsInStoredValue))] : [presence];
    }

    protected abstract add(context: UndoContext): Promise<void>;

    protected abstract remove(context: UndoContext): Promise<void>;
}

export class ComponentPresenceCommand extends PresenceCommand {
    public constructor(
        label: string,
        private readonly ref: EntityRef,
        private readonly typeName: string,
        private readonly values: StoredValues,
        presentAfter: boolean,
    ) {
        super(label, presentAfter);
    }

    public writes(direction: UndoDirection): readonly UndoWrite[] {
        return this.writesOfValues(direction, {kind: "field", ref: this.ref, field: this.typeName}, this.values);
    }

    protected async add(context: UndoContext): Promise<void> {
        await context.client.request({op: "addComponent", entity: handleOf(this.ref), typeName: this.typeName, values: jsonOfStoredValues(this.values)});
    }

    protected async remove(context: UndoContext): Promise<void> {
        await context.client.request({op: "removeComponent", entity: handleOf(this.ref), typeName: this.typeName});
    }
}

export interface StoredSiblingList {
    readonly parent: EntityRef | null;
    readonly children: readonly EntityRef[];
}

function storedSiblingLists(refs: EntityRefs, lists: ReadonlySiblingLists<Entity>): StoredSiblingList[] {
    return [...lists].map(([parent, children]) => ({
        parent: parent === null ? null : refs.refOf(parent),
        children: children.map(child => refs.refOf(child)),
    }));
}

function resolvedSiblingLists(lists: readonly StoredSiblingList[]): SiblingLists<Entity> {
    const resolved: SiblingLists<Entity> = new Map();
    for (const list of lists) {
        const key: SiblingKey<Entity> = list.parent === null ? null : handleOf(list.parent);
        resolved.set(key, list.children.filter(child => child.alive).map(handleOf));
    }
    return resolved;
}

export interface TransformChange {
    readonly entity: Entity;
    readonly before: TransformValues;
    readonly after: TransformValues;
}

interface StoredTransformChange {
    readonly ref: EntityRef;
    readonly before: TransformValues;
    readonly after: TransformValues;
}

export class SiblingOrderCommand implements UndoCommand {
    public constructor(
        public readonly label: string,
        private readonly before: readonly StoredSiblingList[],
        private readonly after: readonly StoredSiblingList[],
        private readonly moved: readonly EntityRef[],
        private readonly transforms: readonly StoredTransformChange[],
    ) {
    }

    public static record(refs: EntityRefs, label: string, plan: MovePlan<Entity>, transforms: readonly TransformChange[]): SiblingOrderCommand {
        return new SiblingOrderCommand(
            label,
            storedSiblingLists(refs, plan.before),
            storedSiblingLists(refs, plan.after),
            plan.moves.map(move => refs.refOf(move.entity)),
            transforms.map(({entity, before, after}) => ({ref: refs.refOf(entity), before, after})),
        );
    }

    public async undo(context: UndoContext): Promise<void> {
        await this.restore(context, this.after, this.before);
        for (const {ref, before} of this.transforms) if (ref.alive) await applyTransform(context.client, ref.handle, before);
    }

    public async redo(context: UndoContext): Promise<void> {
        await this.restore(context, this.before, this.after);
        for (const {ref, after} of this.transforms) if (ref.alive) await applyTransform(context.client, ref.handle, after);
    }

    public writes(direction: UndoDirection): readonly UndoWrite[] {
        const target = direction === "undo" ? this.before : this.after;
        const parents = target.flatMap(list => list.parent === null ? [] : [list.parent]);
        return [...this.moved.map((ref): UndoWrite => ({kind: "field", ref, field: PARENT_FIELD})), ...needsAll(parents)];
    }

    private async restore(context: UndoContext, current: readonly StoredSiblingList[], target: readonly StoredSiblingList[]): Promise<void> {
        for (const move of planRestore(resolvedSiblingLists(current), resolvedSiblingLists(target))) {
            await context.client.request({op: "setParent", entity: move.entity, parent: move.parent, siblingIndex: move.siblingIndex});
        }
    }
}

export class CompositeCommand implements UndoCommand {
    public constructor(public readonly label: string, public readonly commands: readonly UndoCommand[]) {
    }

    public async undo(context: UndoContext): Promise<void> {
        for (let i = this.commands.length - 1; i >= 0; i--) await this.commands[i].undo(context);
    }

    public async redo(context: UndoContext): Promise<void> {
        for (const command of this.commands) await command.redo(context);
    }

    public writes(direction: UndoDirection): readonly UndoWrite[] {
        return this.commands.flatMap(command => command.writes?.(direction) ?? []);
    }
}

export function mergeCommands(earlier: UndoCommand, later: UndoCommand): UndoCommand {
    const merged = mergedPair(earlier, later);
    if (merged !== undefined) return merged;
    const parts = earlier instanceof CompositeCommand ? [...earlier.commands] : [earlier];
    const mergedLast = mergedPair(parts[parts.length - 1], later);
    if (mergedLast !== undefined) parts[parts.length - 1] = mergedLast;
    else parts.push(later);
    return new CompositeCommand(earlier.label, parts);
}

export const MAX_UNDO_ENTRIES = 200;

interface UndoEntry {
    command: UndoCommand;
    coalesceKey: string | undefined;
    skipped: boolean;
}

export interface UndoHistory {
    readonly doneOldestFirst: readonly string[];
    readonly undoneNextFirst: readonly string[];
}

const INITIAL_DEPTH = 0;
const NOT_FOUND = -1;

export type HistoryPosition = object;

export interface HistoryMark {
    readonly done: readonly UndoEntry[];
    readonly undone: readonly UndoEntry[];
    readonly position: HistoryPosition;
    readonly latestOrNone: UndoCommand | undefined;
}

function changesScene(command: UndoCommand): boolean {
    return (command.writes?.("redo").length ?? 0) > 0;
}

export class StepNotPossibleError extends Error {
}

export class UndoStack {
    private readonly done: UndoEntry[] = [];
    private readonly undone: UndoEntry[] = [];
    private readonly listeners = new Set<() => void>();
    private oldestPosition: HistoryPosition = {};

    public constructor(private readonly context: UndoContext, private readonly limit: number = MAX_UNDO_ENTRIES) {
    }

    public get canUndo(): boolean {
        return this.done.length > 0;
    }

    public get canRedo(): boolean {
        return this.undone.length > 0;
    }

    public get undoLabel(): string | undefined {
        return this.done[this.done.length - 1]?.command.label;
    }

    public get redoLabel(): string | undefined {
        return this.undone[this.undone.length - 1]?.command.label;
    }

    public get depth(): number {
        return this.done.length;
    }

    public get position(): HistoryPosition {
        return this.done[this.done.length - 1]?.command ?? this.oldestPosition;
    }

    public get history(): UndoHistory {
        return {
            doneOldestFirst: this.done.map(entry => entry.command.label),
            undoneNextFirst: this.undone.map(entry => entry.command.label).reverse(),
        };
    }

    public async jumpTo(depth: number): Promise<void> {
        const target = Math.min(Math.max(depth, INITIAL_DEPTH), this.done.length + this.undone.length);
        while (this.done.length > target) {
            if (!(await this.undo())) return;
        }
        while (this.done.length < target) {
            if (!(await this.redo())) return;
        }
    }

    public push(command: UndoCommand, coalesceKey?: string): void {
        const top = this.done[this.done.length - 1];
        if (coalesceKey !== undefined && top !== undefined && top.coalesceKey === coalesceKey) {
            top.command = mergeCommands(top.command, command);
        } else {
            this.done.push({command, coalesceKey, skipped: false});
            for (const dropped of this.done.splice(0, this.done.length - this.limit)) this.oldestPosition = dropped.command;
        }
        this.undone.length = 0;
        this.changed();
    }

    public closeCoalescing(coalesceKey: string): void {
        const top = this.done[this.done.length - 1];
        if (top !== undefined && top.coalesceKey === coalesceKey) top.coalesceKey = undefined;
    }

    public async undo(): Promise<boolean> {
        const entry = this.done.pop();
        if (entry === undefined) return false;
        entry.coalesceKey = undefined;
        await this.step(entry, "undo", this.done);
        this.undone.push(entry);
        this.changed();
        return true;
    }

    public async redo(): Promise<boolean> {
        const entry = this.undone.pop();
        if (entry === undefined) return false;
        await this.step(entry, "redo", this.undone);
        this.done.push(entry);
        this.changed();
        return true;
    }

    public mark(): HistoryMark {
        return {done: [...this.done], undone: [...this.undone], position: this.position, latestOrNone: this.done[this.done.length - 1]?.command};
    }

    public returnTo(mark: HistoryMark): readonly UndoCommand[] {
        const doneBefore = new Set(this.done);
        const line = [...this.done, ...[...this.undone].reverse()], doneCount = this.done.length;
        const latest = mark.done[mark.done.length - 1], latestIndex = latest === undefined ? NOT_FOUND : line.indexOf(latest);
        const onSameLine = latest === undefined ? mark.position === this.oldestPosition : latestIndex !== NOT_FOUND;
        const done: UndoEntry[] = [], undone: UndoEntry[] = [];
        if (onSameLine) {
            line.forEach((entry, index) => {
                const inScene = changesScene(entry.command);
                const extended = inScene && entry === latest && entry.command !== mark.latestOrNone;
                if (extended && mark.latestOrNone !== undefined) done.push({command: mark.latestOrNone, coalesceKey: undefined, skipped: false});
                const applied = inScene ? index <= latestIndex && !extended : index < doneCount;
                (applied ? done : undone).push(entry);
            });
            undone.reverse();
        } else {
            done.push(...mark.done);
            undone.push(...mark.undone);
            if (latest === undefined) this.oldestPosition = mark.position;
        }
        this.done.splice(0, this.done.length, ...done);
        this.undone.splice(0, this.undone.length, ...undone);
        this.changed();
        return undone.filter(entry => doneBefore.has(entry)).map(entry => entry.command).reverse();
    }

    private async step(entry: UndoEntry, direction: UndoDirection, from: UndoEntry[]): Promise<void> {
        if (entry.skipped) {
            entry.skipped = false;
            return;
        }
        try {
            if (!(await this.allows(entry.command, direction))) {
                entry.skipped = true;
                return;
            }
            if (direction === "undo") await entry.command.undo(this.context);
            else await entry.command.redo(this.context);
        } catch (error) {
            if (error instanceof StepNotPossibleError) from.push(entry);
            this.changed();
            throw error;
        }
    }

    private async allows(command: UndoCommand, direction: UndoDirection): Promise<boolean> {
        const guard = this.context.undoGuard;
        return guard === undefined || await guard.allows(command, direction);
    }

    public get hasSceneSteps(): boolean {
        return [...this.done, ...this.undone].some(({command}) => changesScene(command));
    }

    public clearSceneSteps(): void {
        const done = this.done.filter(({command}) => !changesScene(command)), undone = this.undone.filter(({command}) => !changesScene(command));
        this.clear();
        this.done.push(...done);
        this.undone.push(...undone);
        this.changed();
    }

    public clear(): void {
        this.done.length = 0;
        this.undone.length = 0;
        this.oldestPosition = {};
        this.context.refs.clear();
        this.changed();
    }

    public onChange(listener: () => void): () => void {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
    }

    private changed(): void {
        for (const listener of this.listeners) listener();
    }
}
