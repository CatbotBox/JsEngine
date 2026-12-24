import {beforeEach, describe, expect, test} from "../../engine/testing/harness";
import type {Entity} from "../../engine/core";
import type {SceneJsonValue} from "../../engine/scene";
import {planMoves, siblingListsOf} from "../../engine/ui/tree/hierarchyDrop";
import type {EditorFieldTypeDescription, EditorRecordId, EditorRequest, EditorResultOf, InstantiateEntitiesRequest} from "../editorProtocol";
import {
    ComponentPresenceCommand,
    DeadEntityRefError,
    entityValueShapeOf,
    EntityRefs,
    FieldsCommand,
    HOLDS_NO_ENTITIES,
    IS_ENTITY,
    jsonOfStoredValue,
    RenameCommand,
    SiblingOrderCommand,
    StepNotPossibleError,
    storedValueOf,
    storedValuesOf,
    UndoStack,
} from "./undoStack";
import {ExistenceCommand, recordSubtree} from "./existenceCommand";
import type {ProjectFileOperations} from "./fileUndo";
import type {EditorRequester, EntityValueShapes, FieldChange, UndoCommand, UndoContext, UndoDirection, UndoGuard} from "./undoStack";

const FIRST_NEW_HANDLE = 100;
const UNUSED_FILES = {} as ProjectFileOperations;
const ENTITY = 1 as Entity;
const OTHER = 2 as Entity;
const NO_ENTITY_SHAPES: EntityValueShapes = new Map();
const PATROL_TYPE: EditorFieldTypeDescription = {
    kind: "struct",
    typeName: "Patrol",
    fields: [
        {key: "stops", kind: "list", element: {kind: "entity", nullable: true}, elementDefault: null},
        {key: "speed", kind: "number"},
        {key: "leader", kind: "entity", nullable: true},
    ],
};

class FakeWorld implements EditorRequester {
    public readonly requests: string[] = [];
    public readonly fields = new Map<string, SceneJsonValue>();
    public readonly live = new Set<Entity>([ENTITY, OTHER]);
    public readonly instantiateRequests: InstantiateEntitiesRequest[] = [];
    public instantiatedRecordIds: readonly EditorRecordId[] | undefined;
    private nextHandle = FIRST_NEW_HANDLE;

    public request<R extends EditorRequest>(request: R): Promise<EditorResultOf<R>> {
        return Promise.resolve(this.perform(request) as EditorResultOf<R>);
    }

    private perform(request: EditorRequest): unknown {
        switch (request.op) {
            case "setFields":
                for (const edit of request.edits) this.set(edit.entity, `${edit.typeName}.${edit.key}`, edit.value);
                this.requests.push(`setFields ${request.edits.map(edit => `${edit.entity}:${edit.typeName}.${edit.key}=${JSON.stringify(edit.value)}`).join(" ")}`);
                return {values: []};
            case "renameEntity":
                this.set(request.entity, "@name", request.name);
                this.requests.push(`rename ${request.entity} ${request.name}`);
                return {};
            case "addComponent":
                this.requests.push(`add ${request.entity} ${request.typeName} ${JSON.stringify(request.values)}`);
                return {};
            case "removeComponent":
                this.requests.push(`remove ${request.entity} ${request.typeName}`);
                return {};
            case "destroyEntity":
                this.requireLive(request.entity);
                this.live.delete(request.entity);
                this.requests.push(`destroy ${request.entity}`);
                return {destroyed: [request.entity]};
            case "instantiateEntities": {
                this.instantiateRequests.push(request);
                const count = (JSON.parse(request.documentText) as {entities: unknown[]}).entities.length;
                const entities = Array.from({length: count}, () => this.nextHandle++ as Entity);
                for (const entity of entities) this.live.add(entity);
                this.requests.push(`instantiate ${entities.join(",")} under ${request.parent} at ${request.siblingIndex}`);
                const recordIds = this.instantiatedRecordIds ?? request.recordIds ?? entities.map(() => null);
                return {roots: [entities[0]], entities, recordIds, report: {}};
            }
            case "setParent":
                this.requests.push(`setParent ${request.entity} ${request.parent} ${request.siblingIndex}`);
                return {};
            default:
                throw new Error(`The fake world does not handle ${request.op}`);
        }
    }

    private set(entity: Entity, path: string, value: SceneJsonValue): void {
        this.requireLive(entity);
        this.fields.set(`${entity}/${path}`, value);
    }

    private requireLive(entity: Entity): void {
        if (!this.live.has(entity)) throw new Error(`No entity ${entity}`);
    }
}

function change(entity: Entity, before: SceneJsonValue, after: SceneJsonValue, key = "xyz"): FieldChange {
    return {entity, typeName: "LocalPosition", key, before, after, entityShape: HOLDS_NO_ENTITIES};
}

describe("undo stack", () => {
    let world: FakeWorld;
    let refs: EntityRefs;
    let stack: UndoStack;

    beforeEach(() => {
        world = new FakeWorld();
        refs = new EntityRefs();
        const context: UndoContext = {client: world, refs, files: UNUSED_FILES};
        stack = new UndoStack(context);
    });

    test("a step the guard refuses is skipped both ways, keeps its place in the history and asks the guard again next time", async () => {
        const refused = new Set<UndoDirection>();
        const asked: string[] = [];
        const guard: UndoGuard = {
            allows: async (command, direction) => {
                asked.push(`${direction} ${JSON.stringify(command.writes?.(direction) ?? [])}`);
                return !refused.has(direction);
            },
        };
        const guarded = new UndoStack({client: world, refs, files: UNUSED_FILES, undoGuard: guard});
        guarded.push(new RenameCommand("Rename", refs.refOf(ENTITY), "Door", "Gate"));
        refused.add("undo");
        expect(await guarded.undo()).toBe(true);
        expect([world.requests, guarded.canUndo, guarded.canRedo]).toEqual([[], false, true]);
        expect(await guarded.redo()).toBe(true);
        expect([world.requests, asked.length]).toEqual([[], 1]);
        refused.clear();
        await guarded.undo();
        expect(world.requests).toEqual(["rename 1 Door"]);
        refused.add("redo");
        await guarded.redo();
        await guarded.undo();
        expect(world.requests).toEqual(["rename 1 Door"]);
        expect(asked).toEqual([`undo [{"kind":"field","ref":{"handle":1,"alive":true},"field":"@name"}]`, ...asked.slice(1)]);
    });

    test("writes name what each step changes and needs, by direction", () => {
        const subtree = recordSubtree(refs, {root: ENTITY, entitiesInCreationOrder: [ENTITY], recordIds: [4], documentText: "{}", parent: OTHER, siblingIndex: 0});
        const created = new ExistenceCommand("Create", [subtree], true);
        expect(created.writes("undo").map(write => write.kind)).toEqual(["destroy"]);
        expect(created.writes("redo").map(write => write.kind)).toEqual(["create", "needs"]);
        const move = FieldsCommand.record(refs, "Move", [change(ENTITY, [0, 0, 0], [1, 2, 3])]);
        expect(move.writes("undo")).toEqual([{kind: "field", ref: refs.refOf(ENTITY), field: "LocalPosition.xyz"}]);
        const target = FieldsCommand.record(refs, "Target", [{entity: ENTITY, typeName: "Follow", key: "target", before: OTHER, after: null, entityShape: IS_ENTITY}]);
        expect(target.writes("undo").map(write => write.kind)).toEqual(["field", "needs"]);
        expect(target.writes("redo").map(write => write.kind)).toEqual(["field"]);
    });

    test("a field change undoes to its old value and redoes to its new one", async () => {
        stack.push(FieldsCommand.record(refs, "Move", [change(ENTITY, [0, 0, 0], [1, 2, 3])]));
        expect(stack.canUndo).toBe(true);
        expect(await stack.undo()).toBe(true);
        expect(world.fields.get("1/LocalPosition.xyz")).toEqual([0, 0, 0]);
        expect(stack.canRedo).toBe(true);
        await stack.redo();
        expect(world.fields.get("1/LocalPosition.xyz")).toEqual([1, 2, 3]);
        expect(await stack.redo()).toBe(false);
    });

    test("pushes with the same coalesce key merge into one entry that keeps the first old value", async () => {
        stack.push(FieldsCommand.record(refs, "Scrub", [change(ENTITY, 0, 1, "x")]), "scrub:1");
        stack.push(FieldsCommand.record(refs, "Scrub", [change(ENTITY, 1, 2, "x")]), "scrub:1");
        stack.push(FieldsCommand.record(refs, "Scrub", [change(OTHER, 5, 6, "x")]), "scrub:1");
        expect(stack.depth).toBe(1);
        await stack.undo();
        expect(world.fields.get("1/LocalPosition.x")).toBe(0);
        expect(world.fields.get("2/LocalPosition.x")).toBe(5);
        await stack.redo();
        expect(world.fields.get("1/LocalPosition.x")).toBe(2);
    });

    test("closing a coalesce key starts a new entry for the next gesture, and a push clears redo", async () => {
        stack.push(FieldsCommand.record(refs, "Drag", [change(ENTITY, 0, 1, "x")]), "drag:1");
        stack.closeCoalescing("drag:1");
        stack.push(FieldsCommand.record(refs, "Drag", [change(ENTITY, 1, 2, "x")]), "drag:1");
        expect(stack.depth).toBe(2);
        await stack.undo();
        expect(stack.canRedo).toBe(true);
        stack.push(new RenameCommand("Rename", refs.refOf(ENTITY), null, "Ship"));
        expect(stack.canRedo).toBe(false);
    });

    test("undoing a destroy instantiates new handles that every older entry follows", async () => {
        stack.push(FieldsCommand.record(refs, "Move", [change(ENTITY, [0, 0, 0], [5, 5, 5])]));
        const documentText = JSON.stringify({entities: [{}]});
        const subtree = recordSubtree(refs, {root: ENTITY, entitiesInCreationOrder: [ENTITY], documentText, parent: null, siblingIndex: 3});
        await world.request({op: "destroyEntity", entity: ENTITY});
        stack.push(new ExistenceCommand("Delete", [subtree], false));
        refs.markDead(subtree.root);

        await stack.undo();
        expect(world.requests[world.requests.length - 1]).toBe("instantiate 100 under null at 3");
        await stack.undo();
        expect(world.fields.get("100/LocalPosition.xyz")).toEqual([0, 0, 0]);
        await stack.redo();
        await stack.redo();
        expect(world.requests[world.requests.length - 1]).toBe("destroy 100");
        expect(world.live.has(100 as Entity)).toBe(false);
    });

    test("undoing a destroy asks for the subtree's record ids back and pairs references by record id", async () => {
        const documentText = JSON.stringify({entities: [{}, {}]});
        const subtree = recordSubtree(refs, {root: ENTITY, entitiesInCreationOrder: [ENTITY, OTHER], recordIds: [4, 9], documentText, parent: null, siblingIndex: 0});
        stack.push(FieldsCommand.record(refs, "Move", [change(OTHER, 0, 1, "x")]));
        await world.request({op: "destroyEntity", entity: ENTITY});
        await world.request({op: "destroyEntity", entity: OTHER});
        stack.push(new ExistenceCommand("Delete", [subtree], false));
        refs.markDead(subtree.root);
        refs.markDead(subtree.entities[1]);
        world.instantiatedRecordIds = [9, 4];

        await stack.undo();
        expect(world.instantiateRequests[0].recordIds).toEqual([4, 9]);
        expect(subtree.entities.map(ref => ref.handle)).toEqual([101 as Entity, 100 as Entity]);
        await stack.undo();
        expect(world.fields.get("100/LocalPosition.x")).toBe(0);
    });

    test("a recreated entity whose record id was not kept falls back to its position in the document", async () => {
        const documentText = JSON.stringify({entities: [{}, {}]});
        const subtree = recordSubtree(refs, {root: ENTITY, entitiesInCreationOrder: [ENTITY, OTHER], recordIds: [4, 9], documentText, parent: null, siblingIndex: 0});
        await world.request({op: "destroyEntity", entity: ENTITY});
        await world.request({op: "destroyEntity", entity: OTHER});
        stack.push(new ExistenceCommand("Delete", [subtree], false));
        refs.markDead(subtree.root);
        refs.markDead(subtree.entities[1]);
        world.instantiatedRecordIds = [4, 12];

        await stack.undo();
        expect(subtree.entities.map(ref => ref.handle)).toEqual([100 as Entity, 101 as Entity]);
        expect(subtree.entities.every(ref => ref.alive)).toBe(true);
    });

    test("a remap after a session swap moves live references and kills the rest", async () => {
        stack.push(FieldsCommand.record(refs, "Move", [change(OTHER, 0, 1, "x")]));
        stack.push(FieldsCommand.record(refs, "Move", [change(ENTITY, 0, 1, "x")]));
        world.live.add(7 as Entity);
        refs.remap(new Map([[ENTITY, 7 as Entity]]));
        await stack.undo();
        expect(world.fields.get("7/LocalPosition.x")).toBe(0);
        let failure: unknown;
        try {
            await stack.undo();
        } catch (error) {
            failure = error;
        }
        expect(failure).toBeInstanceOf(DeadEntityRefError);
        expect(stack.canUndo).toBe(false);
        expect(stack.canRedo).toBe(true);
    });

    test("entity-valued fields store references, so they follow remaps too", async () => {
        stack.push(FieldsCommand.record(refs, "Target", [{entity: ENTITY, typeName: "Follow", key: "target", before: OTHER, after: null, entityShape: IS_ENTITY}]));
        world.live.add(8 as Entity);
        world.live.add(9 as Entity);
        refs.remap(new Map([[ENTITY, 8 as Entity], [OTHER, 9 as Entity]]));
        await stack.undo();
        expect(world.fields.get("8/Follow.target")).toBe(9);
    });

    test("entity references nested in lists and structs are stored as references and follow remaps", async () => {
        const shape = entityValueShapeOf(PATROL_TYPE);
        expect(entityValueShapeOf({kind: "list", element: {kind: "number"}, elementDefault: 0})).toBe(HOLDS_NO_ENTITIES);
        const before = {stops: [OTHER, null, ENTITY], speed: 2, leader: OTHER};
        const stored = storedValueOf(refs, before, shape);
        expect(jsonOfStoredValue(stored)).toEqual(before);
        world.live.add(8 as Entity);
        world.live.add(9 as Entity);
        refs.remap(new Map([[ENTITY, 8 as Entity], [OTHER, 9 as Entity]]));
        expect(jsonOfStoredValue(stored)).toEqual({stops: [9, null, 8], speed: 2, leader: 9});
        const list = storedValueOf(refs, [{stops: [9], speed: 1, leader: null}], {element: shape});
        refs.remap(new Map([[8 as Entity, 8 as Entity], [9 as Entity, 4 as Entity]]));
        expect(jsonOfStoredValue(list)).toEqual([{stops: [4], speed: 1, leader: null}]);
    });

    test("removing a component undoes by adding it back with its values", async () => {
        const values = storedValuesOf(refs, {tint: "#ff0000", opacity: 0.5}, NO_ENTITY_SHAPES);
        stack.push(new ComponentPresenceCommand("Remove Sprite", refs.refOf(ENTITY), "Sprite", values, false));
        await stack.undo();
        expect(world.requests).toEqual([`add 1 Sprite {"tint":"#ff0000","opacity":0.5}`]);
        await stack.redo();
        expect(world.requests[1]).toBe("remove 1 Sprite");
    });

    test("a reorder undoes by restoring the old sibling lists", async () => {
        const A = 11 as Entity, B = 12 as Entity, C = 13 as Entity;
        const lists = siblingListsOf([{entity: A, parent: null, siblingIndex: 0}, {entity: B, parent: null, siblingIndex: 1}, {entity: C, parent: null, siblingIndex: 2}]);
        const plan = planMoves(lists, [A], {parent: null, before: null});
        stack.push(SiblingOrderCommand.record(refs, "Reorder", plan, []));
        await stack.undo();
        expect(world.requests).toEqual(["setParent 11 null 0"]);
        await stack.redo();
        expect(world.requests[1]).toBe("setParent 12 null 0");
    });

    test("the history lists done labels oldest first and undone labels next redo first", async () => {
        for (const name of ["A", "B", "C"]) stack.push(new RenameCommand(`Rename ${name}`, refs.refOf(ENTITY), null, name));
        expect(stack.history).toEqual({doneOldestFirst: ["Rename A", "Rename B", "Rename C"], undoneNextFirst: []});
        await stack.undo();
        await stack.undo();
        expect(stack.history).toEqual({doneOldestFirst: ["Rename A"], undoneNextFirst: ["Rename B", "Rename C"]});
    });

    test("jumping to a depth undoes or redoes one step at a time and clamps to the history", async () => {
        for (const name of ["A", "B", "C"]) stack.push(new RenameCommand(`Rename ${name}`, refs.refOf(ENTITY), null, name));
        let notifications = 0;
        stack.onChange(() => notifications++);
        await stack.jumpTo(0);
        expect(world.requests).toEqual(["rename 1 null", "rename 1 null", "rename 1 null"]);
        expect(stack.depth).toBe(0);
        expect(notifications).toBe(3);
        await stack.jumpTo(2);
        expect(world.requests.slice(3)).toEqual(["rename 1 A", "rename 1 B"]);
        expect(stack.history).toEqual({doneOldestFirst: ["Rename A", "Rename B"], undoneNextFirst: ["Rename C"]});
        await stack.jumpTo(99);
        expect(stack.depth).toBe(3);
        await stack.jumpTo(-1);
        expect(stack.depth).toBe(0);
    });

    test("a jump stops at the first failing step and rethrows, keeping what already ran", async () => {
        const failure = new Error("cannot undo");
        const failing: UndoCommand = {
            label: "Broken",
            undo: () => Promise.reject(failure),
            redo: () => Promise.resolve(),
        };
        stack.push(new RenameCommand("Rename A", refs.refOf(ENTITY), null, "A"));
        stack.push(failing);
        stack.push(new RenameCommand("Rename C", refs.refOf(ENTITY), "A", "C"));
        let notifications = 0;
        stack.onChange(() => notifications++);
        let thrown: unknown;
        try {
            await stack.jumpTo(0);
        } catch (error) {
            thrown = error;
        }
        expect(thrown).toBe(failure);
        expect(world.requests).toEqual(["rename 1 A"]);
        expect(stack.history).toEqual({doneOldestFirst: ["Rename A"], undoneNextFirst: ["Rename C"]});
        expect(notifications).toBe(2);
    });

    describe("going back to a mark", () => {
        const labels = (): [readonly string[], readonly string[]] => [stack.history.doneOldestFirst, stack.history.undoneNextFirst];
        const move = (label: string, before: number, after: number): UndoCommand => FieldsCommand.record(refs, label, [change(ENTITY, before, after, "x")]);
        const fileStep = (label: string): UndoCommand => ({label, undo: () => Promise.resolve(), redo: () => Promise.resolve()});

        test("the steps made since become the next redo steps, without running them", async () => {
            stack.push(move("A", 0, 1));
            const mark = stack.mark();
            stack.push(move("B", 1, 2));
            stack.push(move("C", 2, 3));
            expect(stack.returnTo(mark).map(command => command.label)).toEqual(["B", "C"]);
            expect([labels(), world.requests]).toEqual([[["A"], ["B", "C"]], []]);
            await stack.redo();
            expect([labels(), world.fields.get("1/LocalPosition.x")]).toEqual([[["A", "B"], ["C"]], 2]);
        });

        test("steps undone since are done again, without running them", async () => {
            stack.push(move("A", 0, 1));
            stack.push(move("B", 1, 2));
            const mark = stack.mark();
            await stack.jumpTo(0);
            world.requests.length = 0;
            expect([stack.returnTo(mark), labels(), world.requests]).toEqual([[], [["A", "B"], []], []]);
        });

        test("a step that grew since keeps the part it had, and redo brings the rest", async () => {
            stack.push(move("Drag", 0, 1), "drag");
            const mark = stack.mark();
            stack.push(move("Drag", 1, 5), "drag");
            expect([stack.returnTo(mark).length, labels()]).toEqual([1, [["Drag"], ["Drag"]]]);
            await stack.redo();
            expect(world.fields.get("1/LocalPosition.x")).toBe(5);
            await stack.jumpTo(0);
            expect(world.fields.get("1/LocalPosition.x")).toBe(0);
        });

        test("steps that only change files stay as they are", async () => {
            stack.push(fileStep("Undone file"));
            stack.push(move("A", 0, 1));
            const mark = stack.mark();
            await stack.jumpTo(0);
            stack.returnTo(mark);
            expect(labels()).toEqual([["A"], ["Undone file"]]);
            stack.push(move("B", 1, 2));
            stack.push(fileStep("New file"));
            expect(stack.returnTo(mark).map(command => command.label)).toEqual(["B"]);
            expect(labels()).toEqual([["A", "New file"], ["B"]]);
        });

        test("a history that went another way since, or was cleared, is the one of the mark again", async () => {
            const empty = stack.mark();
            stack.push(move("A", 0, 1));
            stack.push(move("B", 1, 2));
            await stack.undo();
            const mark = stack.mark(), position = stack.position;
            await stack.undo();
            stack.push(move("Other", 0, 9));
            stack.returnTo(mark);
            expect([labels(), stack.position === position]).toEqual([[["A"], ["B"]], true]);
            stack.clear();
            stack.push(move("Later", 0, 1));
            stack.returnTo(empty);
            expect(labels()).toEqual([[], []]);
            stack.push(move("C", 0, 1));
            stack.returnTo(empty);
            expect(labels()).toEqual([[], ["C"]]);
        });

        test("references live and die as they did at the mark", () => {
            const kept = refs.refOf(ENTITY), deleted = refs.refOf(OTHER), mark = refs.mark();
            refs.markDead(deleted);
            refs.rebind(kept, 8 as Entity);
            const again = refs.refOf(ENTITY);
            refs.returnTo(mark);
            expect([kept.alive, kept.handle, deleted.alive, deleted.handle, again.alive]).toEqual([true, ENTITY, true, OTHER, false]);
            expect([refs.refOf(ENTITY) === kept, refs.refOf(OTHER) === deleted, refs.size]).toEqual([true, true, 2]);
        });

        test("references made in another world since are not taken for entities of the mark", () => {
            const mark = refs.mark();
            refs.remap(new Map());
            const elsewhere = refs.refOf(ENTITY);
            refs.returnTo(mark);
            expect([elsewhere.alive, refs.size]).toEqual([false, 0]);
        });

        test("a reference made since names the entity it was made for, also after that one was deleted and its handle was given out again", () => {
            const mark = refs.mark(), deleted = refs.refOf(ENTITY);
            refs.markDead(deleted);
            refs.mark();
            const reused = refs.refOf(ENTITY), other = refs.refOf(OTHER);
            refs.rebind(other, 9 as Entity);
            refs.returnTo(mark);
            expect([deleted.alive, deleted.handle, reused.alive, other.alive, other.handle]).toEqual([true, ENTITY, false, true, OTHER]);
        });
    });

    test("a step that says it is not possible now stays where it is and can be tried again; one that fails otherwise is dropped", async () => {
        let problem: Error | undefined = new StepNotPossibleError("save first");
        const step = async (): Promise<void> => {
            if (problem !== undefined) throw problem;
        };
        const tried = async (direction: "undo" | "redo"): Promise<unknown> => [await stack[direction]().catch(error => (error as Error).message), stack.canUndo, stack.canRedo];
        stack.push({label: "Rename", undo: step, redo: step});
        expect(await tried("undo")).toEqual(["save first", true, false]);
        problem = undefined;
        expect(await tried("undo")).toEqual([true, false, true]);
        problem = new StepNotPossibleError("save first");
        expect(await tried("redo")).toEqual(["save first", false, true]);
        problem = new Error("broken");
        expect(await tried("redo")).toEqual(["broken", false, false]);
    });

    test("clearing the scene's steps keeps those that only change files, on both sides", async () => {
        const nothing = async (): Promise<void> => undefined, fileStep = (label: string): UndoCommand => ({label, undo: nothing, redo: nothing});
        const sceneStep = (label: string): UndoCommand => new RenameCommand(label, refs.refOf(ENTITY), "Door", label);
        expect(stack.hasSceneSteps).toBe(false);
        for (const each of [fileStep("file 1"), sceneStep("scene 1"), fileStep("file 2"), sceneStep("scene 2"), fileStep("file 3")]) stack.push(each);
        await stack.undo();
        await stack.undo();
        expect(stack.hasSceneSteps).toBe(true);
        stack.clearSceneSteps();
        expect([stack.hasSceneSteps, stack.undoLabel, stack.depth, stack.redoLabel]).toEqual([false, "file 2", 2, "file 3"]);
        await stack.redo();
        expect([stack.undoLabel, stack.canRedo]).toEqual(["file 3", false]);
    });

    test("the oldest entries are dropped past the limit", () => {
        const small = new UndoStack({client: world, refs, files: UNUSED_FILES}, 2);
        for (let i = 0; i < 5; i++) small.push(new RenameCommand(`Rename ${i}`, refs.refOf(ENTITY), null, `name ${i}`));
        expect(small.depth).toBe(2);
        expect(small.undoLabel).toBe("Rename 4");
    });
});
