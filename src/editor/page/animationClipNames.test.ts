import {describe, expect, test} from "../../engine/testing/harness";
import {SPRITE_ANIMATION_FILE_FORMAT, SPRITE_ANIMATION_FILE_VERSION, TEXT_ANIMATION_FILE_FORMAT, TEXT_ANIMATION_FILE_VERSION} from "../../engine/animation";
import type {ProjectFileChange, ProjectFileSystem} from "../project/projectFileSystem";
import {AnimationClipNames} from "./animationClipNames";

const SPRITE_PATH = "sprites/coin.spriteanim.json";
const TEXT_PATH = "text/flag.textanim.json";
const BROKEN_PATH = "sprites/broken.spriteanim.json";
const MISSING_PATH = "sprites/missing.spriteanim.json";
const OTHER_PATH = "sprites/coin.pattern.json";

function clip(name: string): object {
    return {name, frames: [0], frameMs: 100, loop: "Loop"};
}

function spriteAnimationText(names: readonly string[]): string {
    return JSON.stringify({format: SPRITE_ANIMATION_FILE_FORMAT, version: SPRITE_ANIMATION_FILE_VERSION, source: {sheet: OTHER_PATH, frameWidth: 1, frameHeight: 1}, clips: names.map(clip)});
}

function textAnimationText(names: readonly string[]): string {
    return JSON.stringify({format: TEXT_ANIMATION_FILE_FORMAT, version: TEXT_ANIMATION_FILE_VERSION, frames: [["*"]], clips: names.map(clip)});
}

class FakeFiles {
    public readonly texts = new Map<string, string>();
    public readonly reads: string[] = [];
    public readonly listeners = new Set<(change: ProjectFileChange) => void>();

    public get files(): ProjectFileSystem {
        return {
            readText: (path: string) => {
                this.reads.push(path);
                const text = this.texts.get(path);
                return text === undefined ? Promise.reject(new Error(`no file ${path}`)) : Promise.resolve(text);
            },
            onChange: (listener: (change: ProjectFileChange) => void) => {
                this.listeners.add(listener);
                return () => void this.listeners.delete(listener);
            },
        } as unknown as ProjectFileSystem;
    }

    public change(...paths: string[]): void {
        for (const listener of [...this.listeners]) listener({paths});
    }
}

function clipNamesOver(fake: FakeFiles): AnimationClipNames {
    const files = fake.files;
    return new AnimationClipNames(() => files);
}

describe("animation clip names", () => {
    test("reads the clip names of sprite and text animation files in file order", async () => {
        const fake = new FakeFiles();
        fake.texts.set(SPRITE_PATH, spriteAnimationText(["run", "idle", "jump"]));
        fake.texts.set(TEXT_PATH, textAnimationText(["wave", "rest"]));
        const names = clipNamesOver(fake);
        expect(await names.names(SPRITE_PATH)).toEqual(["run", "idle", "jump"]);
        expect(await names.names(TEXT_PATH)).toEqual(["wave", "rest"]);
    });

    test("caches by normalised path, so a second query does not read the file again", async () => {
        const fake = new FakeFiles();
        fake.texts.set(SPRITE_PATH, spriteAnimationText(["idle"]));
        const names = clipNamesOver(fake);
        await names.names(SPRITE_PATH);
        expect(await names.names(`./${SPRITE_PATH}`)).toEqual(["idle"]);
        expect(fake.reads).toEqual([SPRITE_PATH]);
    });

    test("a change to a cached path drops it, tells the listeners and reads the new names", async () => {
        const fake = new FakeFiles();
        fake.texts.set(SPRITE_PATH, spriteAnimationText(["idle"]));
        const names = clipNamesOver(fake);
        const changed: (readonly string[])[] = [];
        names.onChanged(paths => changed.push(paths));
        await names.names(SPRITE_PATH);
        fake.change(TEXT_PATH);
        expect(changed).toEqual([]);
        fake.texts.set(SPRITE_PATH, spriteAnimationText(["idle", "run"]));
        fake.change(SPRITE_PATH, TEXT_PATH);
        expect(changed).toEqual([[SPRITE_PATH]]);
        expect(await names.names(SPRITE_PATH)).toEqual(["idle", "run"]);
        expect(fake.reads).toEqual([SPRITE_PATH, SPRITE_PATH]);
    });

    test("a file that is missing, does not parse or is not an animation gives undefined", async () => {
        const fake = new FakeFiles();
        fake.texts.set(BROKEN_PATH, "{\"format\": \"something else\"}");
        fake.texts.set(OTHER_PATH, "{}");
        const names = clipNamesOver(fake);
        expect(await names.names(BROKEN_PATH)).toBeUndefined();
        expect(await names.names(MISSING_PATH)).toBeUndefined();
        expect(await names.names(OTHER_PATH)).toBeUndefined();
        fake.texts.set(MISSING_PATH, spriteAnimationText(["idle"]));
        fake.change(MISSING_PATH);
        expect(await names.names(MISSING_PATH)).toEqual(["idle"]);
    });

    test("moves its subscription and drops its cache when the session's files change, and dispose unsubscribes", async () => {
        const first = new FakeFiles();
        const second = new FakeFiles();
        first.texts.set(SPRITE_PATH, spriteAnimationText(["idle"]));
        second.texts.set(SPRITE_PATH, spriteAnimationText(["walk"]));
        let current = first.files;
        const names = new AnimationClipNames(() => current);
        expect(await names.names(SPRITE_PATH)).toEqual(["idle"]);
        expect([first.listeners.size, second.listeners.size]).toEqual([1, 0]);
        current = second.files;
        expect(await names.names(SPRITE_PATH)).toEqual(["walk"]);
        expect([first.listeners.size, second.listeners.size]).toEqual([0, 1]);
        names.dispose();
        expect(second.listeners.size).toBe(0);
    });
});
