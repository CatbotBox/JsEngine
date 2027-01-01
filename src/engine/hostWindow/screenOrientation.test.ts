import {createSystems, World} from "../core";
import {HostCommandReader} from "../hostCommands/hostCommandReader";
import {HostCommands} from "../hostCommands/hostCommands";
import {Input} from "../input/input";
import type {GameOrientation} from "../project/gameOrientation";
import {describe, expect, test} from "../testing/harness";
import {MemoryHostCommandPlayer} from "../testing/memoryHostCommandPlayer";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {HostWindow} from "./hostWindow";
import {readHostWindowCommand} from "./hostWindowCommandDecoding";
import {HOST_WINDOW_SYSTEMS} from "./hostWindowSystems";

const SETTLE_FRAMES = 2;
const KEPT_ON = true;

function game() {
    const world = new World({platform: new MemoryPlatform()}), player = new MemoryHostCommandPlayer();
    world.resources.getOrCreate(HostCommands).player = player;
    createSystems(world, [...HOST_WINDOW_SYSTEMS]);
    const settle = () => {
        for (let frame = 0; frame < SETTLE_FRAMES; frame++) world.step();
    };
    const report = (orientation: GameOrientation) => {
        world.resources.get(Input).enqueue({type: "screenState", keepScreenOn: KEPT_ON, keepScreenOnSupported: KEPT_ON, orientation});
        settle();
    };
    const asked = (): GameOrientation[] => {
        const reader = new HostCommandReader(), orientations: GameOrientation[] = [];
        for (const batch of player.batches) {
            reader.reset(batch);
            while (reader.next()) {
                const command = readHostWindowCommand(reader);
                if (command.kind === "setOrientation") orientations.push(command.orientation);
            }
        }
        return orientations;
    };
    settle();
    return {hostWindow: world.resources.get(HostWindow), settle, report, asked};
}

describe("HostWindow orientation", () => {
    test("reads the project's orientation from the page and sends only changes", () => {
        const {hostWindow, settle, report, asked} = game();
        report("landscape");
        expect(hostWindow.orientation).toBe("landscape");
        for (const orientation of ["landscape", "portrait", "portrait", "any"] as const) hostWindow.requestOrientation(orientation);
        settle();
        expect([asked(), hostWindow.orientation]).toEqual([["portrait", "any"], "any"]);
    });

    test("holds what game code asks before the page has answered", () => {
        const {hostWindow, report, asked} = game();
        hostWindow.requestOrientation("portrait");
        expect([hostWindow.orientation, asked()]).toEqual(["portrait", []]);
        report("landscape");
        expect(asked()).toEqual(["portrait"]);
    });
});
