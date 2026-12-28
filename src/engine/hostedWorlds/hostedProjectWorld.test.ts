import {beforeEach, describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {World} from "../core/world";
import type {PlatformSite} from "../platform/platform";
import {HostGlyphSource} from "../rendering/text/hostGlyphSource";
import {PixelFontGlyphSource} from "../rendering/text/pixelFontGlyphSource";
import {SaveData} from "../saveData";
import {HostedWorldClock} from "./hostedWorldClock";
import {hostedProjectWorld} from "./hostedProjectWorld";

const PATH = "data/note.txt";
const NOTE = "kept";
const ELAPSED_MS = 100;

let platform: MemoryPlatform;
let parent: World;

beforeEach(() => {
    platform = new MemoryPlatform({files: {[PATH]: NOTE}});
    parent = new World({platform});
});

describe("the world of a hosted project", () => {
    test("reads the parent's files and tells the time of its clock", () => {
        const clock = new HostedWorldClock(() => platform.now());
        const child = hostedProjectWorld(parent, {clock});
        expect(child.platform.files.readText(PATH)).toBe(NOTE);
        clock.pause();
        platform.advance(ELAPSED_MS);
        expect([child.platform.now(), hostedProjectWorld(parent).platform.now()]).toEqual([0, ELAPSED_MS]);
    });

    test("a quit asked for inside it neither ends it nor reaches the parent", () => {
        const child = hostedProjectWorld(parent);
        let exits = 0, stops = 0;
        platform.onExit(() => exits++);
        child.onStopped.add(() => stops++);
        child.requestQuit();
        child.step(ELAPSED_MS);
        child.platform.quit();
        expect([exits, stops, platform.quitCount, platform.quitRequestAnswers]).toEqual([0, 0, 0, []]);
    });

    test("the parent's exit, quit requests and reloads do not wait for it", () => {
        const {platform: own} = hostedProjectWorld(parent);
        expect([own.onQuitRequested, own.answerQuitRequest, own.confirmLeaving, own.holdQuitUntil, own.holdReloadUntil]).toEqual([undefined, undefined, undefined, undefined, undefined]);
        let exits = 0;
        own.onExit(() => exits++);
        platform.exit();
        expect(exits).toBe(0);
    });

    test("it has no site, though the parent has one", () => {
        const site: PlatformSite = {folderUrl: "https://games.example/marble/", request: () => Promise.reject(new Error("not asked"))};
        const onSite = new World({platform: new MemoryPlatform({site})});
        expect([onSite.platform.site === site, hostedProjectWorld(onSite).platform.site]).toEqual([true, undefined]);
    });

    test("it has no save data of the parent, and draws text with the parent's glyphs", () => {
        const glyphs = new PixelFontGlyphSource();
        parent.resources.insert(new HostGlyphSource(glyphs));
        parent.resources.insert(new SaveData());
        const child = hostedProjectWorld(parent);
        expect([child.resources.tryGet(SaveData), child.resources.tryGet(HostGlyphSource)?.source === glyphs]).toEqual([undefined, true]);
    });
});
