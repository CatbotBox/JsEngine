import {describe, expect, test} from "../../engine/testing/harness";
import type {Entity} from "../../engine/core";
import type {EditorRequest, EditorResultOf} from "../editorProtocol";
import type {ProjectEntry} from "../project/projectFileSystem";
import {FileContentsCommand} from "./fileUndo";
import type {ProjectFileOperations} from "./fileUndo";
import {DataAssetContentsCommand, ResourceFieldCommand, ResourcePresenceCommand} from "./resourceUndo";
import {EntityRefs, HOLDS_NO_ENTITIES, IS_ENTITY, storedValuesOf, UndoStack} from "./undoStack";
import type {EditorRequester, UndoContext} from "./undoStack";

const TUNING = "Tuning";
const TUNING_PATH = "assets/tuning.asset.json";
const GESTURE = "scrub";
const LEADER = 7 as Entity;
const RECREATED_LEADER = 12 as Entity;
const NO_FILE_OPERATIONS = {} as ProjectFileOperations;

class RecordingWorld implements EditorRequester {
    public readonly requests: string[] = [];

    public request<R extends EditorRequest>(request: R): Promise<EditorResultOf<R>> {
        switch (request.op) {
            case "setResourceField":
                this.requests.push(`set ${request.typeName}.${request.key}=${JSON.stringify(request.value)}`);
                break;
            case "addResource":
                this.requests.push(`add ${request.typeName} ${JSON.stringify(request.fields)}`);
                break;
            case "removeResource":
                this.requests.push(`remove ${request.typeName}`);
                break;
            case "reloadDataAsset":
                this.requests.push(`reload ${request.path}`);
                break;
            default:
                throw new Error(`unexpected ${request.op}`);
        }
        return Promise.resolve({} as EditorResultOf<R>);
    }
}

class OneFile implements ProjectFileOperations {
    public constructor(public contents: Uint8Array) {
    }

    public async list(): Promise<readonly ProjectEntry[]> {
        return [{path: TUNING_PATH, kind: "file", size: this.contents.length, mtimeMs: 0}];
    }

    public async read(): Promise<Uint8Array> {
        return this.contents;
    }

    public async write(_path: string, contents: Uint8Array | string): Promise<void> {
        this.contents = typeof contents === "string" ? new TextEncoder().encode(contents) : contents;
    }

    public remove(): Promise<void> {
        throw new Error("not used");
    }

    public rename(): Promise<void> {
        throw new Error("not used");
    }

    public makeDirectory(): Promise<void> {
        throw new Error("not used");
    }
}

function contextOf(world: RecordingWorld, files: ProjectFileOperations = NO_FILE_OPERATIONS): UndoContext {
    return {client: world, refs: new EntityRefs(), files};
}

function bytes(text: string): Uint8Array {
    return new TextEncoder().encode(text);
}

function textOf(contents: Uint8Array): string {
    return new TextDecoder().decode(contents);
}

describe("resource undo", () => {
    test("a resource field edit undoes and redoes through setResourceField", async () => {
        const world = new RecordingWorld();
        const context = contextOf(world);
        const stack = new UndoStack(context);
        stack.push(ResourceFieldCommand.record(context.refs, "Edit Tuning.speed", {typeName: TUNING, key: "speed", before: 1, after: 3, entityShape: HOLDS_NO_ENTITIES}));
        await stack.undo();
        await stack.redo();
        expect(world.requests).toEqual(["set Tuning.speed=1", "set Tuning.speed=3"]);
    });

    test("edits of the same field in one gesture merge into one step from the first value to the last", async () => {
        const world = new RecordingWorld();
        const context = contextOf(world);
        const stack = new UndoStack(context);
        for (const [before, after] of [[1, 2], [2, 3], [3, 4]]) {
            stack.push(ResourceFieldCommand.record(context.refs, "Edit Tuning.speed", {typeName: TUNING, key: "speed", before, after, entityShape: HOLDS_NO_ENTITIES}), GESTURE);
        }
        stack.push(ResourceFieldCommand.record(context.refs, "Edit Tuning.gain", {typeName: TUNING, key: "gain", before: 0, after: 1, entityShape: HOLDS_NO_ENTITIES}), GESTURE);
        expect(stack.depth).toBe(1);
        await stack.undo();
        expect(world.requests).toEqual(["set Tuning.gain=0", "set Tuning.speed=1"]);
    });

    test("entity values follow their entity when it is re-created", async () => {
        const world = new RecordingWorld();
        const context = contextOf(world);
        const command = ResourceFieldCommand.record(context.refs, "Edit Score.leader", {typeName: "Score", key: "leader", before: LEADER, after: null, entityShape: IS_ENTITY});
        context.refs.rebind(context.refs.refOf(LEADER), RECREATED_LEADER);
        await command.undo(context);
        expect(world.requests).toEqual([`set Score.leader=${RECREATED_LEADER}`]);
    });

    test("adding and removing a resource undo into each other, re-adding the stored fields", async () => {
        const world = new RecordingWorld();
        const context = contextOf(world);
        const fields = storedValuesOf(context.refs, {speed: 2}, new Map());
        const added = new ResourcePresenceCommand("Add Tuning", TUNING, fields, true);
        const removed = new ResourcePresenceCommand("Remove Tuning", TUNING, fields, false);
        await added.undo(context);
        await added.redo(context);
        await removed.undo(context);
        await removed.redo(context);
        expect(world.requests).toEqual(["remove Tuning", "add Tuning {\"speed\":2}", "add Tuning {\"speed\":2}", "remove Tuning"]);
    });

    test("a data asset edit restores the file and reloads the asset, and one gesture merges into one file change", async () => {
        const world = new RecordingWorld();
        const files = new OneFile(bytes("three"));
        const context = contextOf(world, files);
        const stack = new UndoStack(context);
        stack.push(new DataAssetContentsCommand(new FileContentsCommand("Edit Tuning.speed", TUNING_PATH, bytes("one"), bytes("two"))), GESTURE);
        stack.push(new DataAssetContentsCommand(new FileContentsCommand("Edit Tuning.speed", TUNING_PATH, bytes("two"), bytes("three"))), GESTURE);
        expect(stack.depth).toBe(1);
        await stack.undo();
        expect(textOf(files.contents)).toBe("one");
        await stack.redo();
        expect(textOf(files.contents)).toBe("three");
        expect(world.requests).toEqual([`reload ${TUNING_PATH}`, `reload ${TUNING_PATH}`]);
    });
});
