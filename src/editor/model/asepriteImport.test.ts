import {describe, expect, test} from "../../engine/testing/harness";
import {SPRITE_ANIMATION_FILE_FORMAT} from "../../engine/animation";
import type {ProjectEntry} from "../project/projectFileSystem";
import {
    asepriteImportProblem,
    asepriteWarningText,
    importAsepriteAnimation,
    importedAsepriteText,
    isAsepriteImportCandidate,
    NOT_IMPORTABLE_AS_ASEPRITE_REASON,
    notAsepriteSheetText,
} from "./asepriteImport";
import type {AsepriteImportServices} from "./asepriteImport";
import type {EditorNoticeLevel} from "./editorSession";
import type {ProjectFileOperations} from "./fileUndo";
import {EntityRefs} from "./undoStack";
import type {EditorRequester, UndoCommand, UndoContext} from "./undoStack";

const JSON_PATH = "art/hero.json";
const SHEET_PATH = "art/hero.pattern.json";
const ANIMATION_PATH = "art/hero.spriteanim.json";
const OLD_ANIMATION_TEXT = "{\"old\": true}";
const FRAME_SIZE = 2;
const FRAME_MS = 100;
const REPEATED_TIMES = 2;
const NO_WORLD = {} as EditorRequester;
const CONFIRMS_REPLACE = true;
const CANCELS_REPLACE = false;

interface Notice {
    readonly level: EditorNoticeLevel;
    readonly text: string;
}

class MemoryFiles implements ProjectFileOperations {
    public readonly files = new Map<string, string>();

    public async list(): Promise<readonly ProjectEntry[]> {
        return [...this.files].map(([path, text]): ProjectEntry => ({path, kind: "file", size: text.length, mtimeMs: 0}));
    }

    public async read(path: string): Promise<Uint8Array> {
        return new TextEncoder().encode(this.text(path));
    }

    public text(path: string): string {
        const text = this.files.get(path);
        if (text === undefined) throw new Error(`no file ${path}`);
        return text;
    }

    public async write(path: string, contents: Uint8Array | string): Promise<void> {
        this.files.set(path, typeof contents === "string" ? contents : new TextDecoder().decode(contents));
    }

    public async remove(path: string): Promise<void> {
        if (!this.files.delete(path)) throw new Error(`no file ${path}`);
    }

    public async rename(from: string, to: string): Promise<void> {
        await this.write(to, this.text(from));
        await this.remove(from);
    }

    public async makeDirectory(): Promise<void> {
    }
}

interface FakeImport {
    readonly files: MemoryFiles;
    readonly notices: Notice[];
    readonly recorded: UndoCommand[];
    readonly asked: string[];
    readonly services: AsepriteImportServices;
    readonly context: UndoContext;
}

function asepriteText(frameTags: readonly object[]): string {
    const frame = (index: number): object => ({
        frame: {x: index * FRAME_SIZE, y: 0, w: FRAME_SIZE, h: FRAME_SIZE},
        rotated: false,
        trimmed: false,
        spriteSourceSize: {x: 0, y: 0, w: FRAME_SIZE, h: FRAME_SIZE},
        sourceSize: {w: FRAME_SIZE, h: FRAME_SIZE},
        duration: FRAME_MS,
    });
    return JSON.stringify({frames: [frame(0), frame(1)], meta: {app: "https://www.aseprite.org/", image: "hero.pattern.json", frameTags}});
}

const WALK_TEXT = asepriteText([{name: "walk", from: 0, to: 1, direction: "forward"}]);
const REPEATING_TEXT = asepriteText([{name: "walk", from: 0, to: 1, direction: "forward", repeat: String(REPEATED_TIMES)}]);

function fakeImport(jsonText: string, replaceAnswer: boolean = CONFIRMS_REPLACE): FakeImport {
    const files = new MemoryFiles();
    files.files.set(JSON_PATH, jsonText);
    files.files.set(SHEET_PATH, "{}");
    const notices: Notice[] = [];
    const recorded: UndoCommand[] = [];
    const asked: string[] = [];
    const services: AsepriteImportServices = {
        files,
        readText: async path => files.text(path),
        run: async work => {
            try {
                return await work();
            } catch (error) {
                notices.push({level: "error", text: error instanceof Error ? error.message : String(error)});
                return undefined;
            }
        },
        confirmOverwrite: async path => {
            asked.push(path);
            return replaceAnswer;
        },
        record: command => void recorded.push(command),
        notice: (level, text) => void notices.push({level, text}),
    };
    return {files, notices, recorded, asked, services, context: {client: NO_WORLD, refs: new EntityRefs(), files}};
}

describe("Import Aseprite Animation", () => {
    test("is offered for .json files of no other kind only", () => {
        expect(isAsepriteImportCandidate(JSON_PATH)).toBe(true);
        expect(isAsepriteImportCandidate("art/HERO.JSON")).toBe(true);
        expect(asepriteImportProblem(JSON_PATH)).toBe(undefined);
        for (const path of [ANIMATION_PATH, SHEET_PATH, "scenes/main.scene.json", "assets/tuning.asset.json", "art/hero.png", "notes.txt"]) {
            expect(isAsepriteImportCandidate(path)).toBe(false);
            expect(asepriteImportProblem(path)).toBe(NOT_IMPORTABLE_AS_ASEPRITE_REASON);
        }
    });

    test("writes the converted animation next to the JSON as one undoable step", async () => {
        const fake = fakeImport(WALK_TEXT);
        expect(await importAsepriteAnimation(fake.services, JSON_PATH)).toBe(ANIMATION_PATH);
        const written = JSON.parse(fake.files.text(ANIMATION_PATH));
        expect(written.format).toBe(SPRITE_ANIMATION_FILE_FORMAT);
        expect(written.source.sheet).toBe(SHEET_PATH);
        expect(written.clips).toEqual([{name: "walk", frames: [0, 1], frameMs: FRAME_MS, loop: "Loop"}]);
        expect(fake.asked).toEqual([]);
        expect(fake.notices).toEqual([{level: "info", text: importedAsepriteText(JSON_PATH, ANIMATION_PATH, 0)}]);
        expect(fake.recorded.length).toBe(1);
        await fake.recorded[0].undo(fake.context);
        expect(fake.files.files.has(ANIMATION_PATH)).toBe(false);
        await fake.recorded[0].redo(fake.context);
        expect(JSON.parse(fake.files.text(ANIMATION_PATH))).toEqual(written);
    });

    test("a JSON that is not an Aseprite sheet is reported and nothing is written", async () => {
        for (const text of [JSON.stringify({frames: [], meta: {app: "TexturePacker", image: "hero.png"}}), "{\"frames\": ["]) {
            const fake = fakeImport(text);
            expect(await importAsepriteAnimation(fake.services, JSON_PATH)).toBe(undefined);
            expect(fake.notices).toEqual([{level: "warn", text: notAsepriteSheetText(JSON_PATH)}]);
            expect(fake.files.files.has(ANIMATION_PATH)).toBe(false);
            expect(fake.recorded).toEqual([]);
        }
    });

    test("a sheet the converter rejects reports its error and writes nothing", async () => {
        const fake = fakeImport(asepriteText([{name: "walk", from: 0, to: 1, direction: "sideways"}]));
        expect(await importAsepriteAnimation(fake.services, JSON_PATH)).toBe(undefined);
        expect(fake.notices.map(notice => notice.level)).toEqual(["error"]);
        expect(fake.notices[0].text.includes("direction")).toBe(true);
        expect(fake.files.files.has(ANIMATION_PATH)).toBe(false);
    });

    test("an existing animation is replaced only after confirming, and undo brings the old file back", async () => {
        const fake = fakeImport(WALK_TEXT);
        fake.files.files.set(ANIMATION_PATH, OLD_ANIMATION_TEXT);
        expect(await importAsepriteAnimation(fake.services, JSON_PATH)).toBe(ANIMATION_PATH);
        expect(fake.asked).toEqual([ANIMATION_PATH]);
        const imported = fake.files.text(ANIMATION_PATH);
        expect(JSON.parse(imported).format).toBe(SPRITE_ANIMATION_FILE_FORMAT);
        await fake.recorded[0].undo(fake.context);
        expect(fake.files.text(ANIMATION_PATH)).toBe(OLD_ANIMATION_TEXT);
        await fake.recorded[0].redo(fake.context);
        expect(fake.files.text(ANIMATION_PATH)).toBe(imported);
    });

    test("cancelling the replace leaves the existing animation alone", async () => {
        const fake = fakeImport(WALK_TEXT, CANCELS_REPLACE);
        fake.files.files.set(ANIMATION_PATH, OLD_ANIMATION_TEXT);
        expect(await importAsepriteAnimation(fake.services, JSON_PATH)).toBe(undefined);
        expect(fake.asked).toEqual([ANIMATION_PATH]);
        expect(fake.files.text(ANIMATION_PATH)).toBe(OLD_ANIMATION_TEXT);
        expect(fake.recorded).toEqual([]);
        expect(fake.notices).toEqual([]);
    });

    test("the converter's warnings are reported one by one, and the summary is a warning that counts them", async () => {
        const fake = fakeImport(REPEATING_TEXT);
        expect(await importAsepriteAnimation(fake.services, JSON_PATH)).toBe(ANIMATION_PATH);
        expect(fake.notices.length).toBe(2);
        expect(fake.notices[0].level).toBe("warn");
        expect(fake.notices[0].text.startsWith(asepriteWarningText(JSON_PATH, ""))).toBe(true);
        expect(fake.notices[0].text.includes(`repeats ${REPEATED_TIMES} times`)).toBe(true);
        expect(fake.notices[1]).toEqual({level: "warn", text: importedAsepriteText(JSON_PATH, ANIMATION_PATH, 1)});
    });
});
