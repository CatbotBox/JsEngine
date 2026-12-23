import {createSystems, World} from "../core";
import {HostCommands} from "../hostCommands/hostCommands";
import {HOST_WINDOW_CHANNEL_NAME, HOST_WINDOW_OPCODES} from "../hostWindow/hostWindowCommands";
import {HOST_WINDOW_SYSTEMS} from "../hostWindow/hostWindowSystems";
import {Input} from "../input/input";
import {describe, expect, test} from "../testing/harness";
import {MemoryHostCommandPlayer} from "../testing/memoryHostCommandPlayer";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {changeSetting, resetGameSettings} from "./gameSettings";
import {GAME_SETTINGS_SYSTEMS} from "./gameSettingsSystems";
import {savedSettingsIn, startWithSettings} from "./settingsTestRig";
import type {Tuning} from "./settingsTestRig";

const FIELD = "display.fullscreen";
const FULLSCREEN = true;
const WINDOWED = false;
const BROWSER_PAGE = true;
const DESKTOP_WINDOW = false;
const FIXED = false;
const NOTHING_SAVED: boolean | undefined = undefined;
const SETTLE_FRAMES = 2;

class WindowedGame {
    public readonly world = new World({platform: new MemoryPlatform()});
    public readonly tuning: Tuning;
    private readonly player = new MemoryHostCommandPlayer();

    public constructor(private readonly needsPlayerAction: boolean, saved: boolean | undefined = NOTHING_SAVED) {
        this.world.resources.getOrCreate(HostCommands).player = this.player;
        createSystems(this.world, [...HOST_WINDOW_SYSTEMS, ...GAME_SETTINGS_SYSTEMS]);
        this.tuning = startWithSettings(this.world, saved === undefined ? {} : {[FIELD]: saved});
    }

    public report(fullscreen: boolean, fullscreenSwitchable: boolean = true): this {
        this.world.resources.get(Input).enqueue({type: "windowState", fullscreen, fullscreenSwitchable, fullscreenNeedsPlayerAction: this.needsPlayerAction});
        return this.settle();
    }

    public choose(fullscreen: boolean): this {
        changeSetting(this.world, FIELD, fullscreen);
        return this.settle();
    }

    public settle(): this {
        for (let frame = 0; frame < SETTLE_FRAMES; frame++) this.world.step();
        return this;
    }

    public get asked(): boolean[] {
        return this.player.played.filter(({channel, opcode}) => channel === HOST_WINDOW_CHANNEL_NAME && opcode === HOST_WINDOW_OPCODES.setFullscreen).map(({fields}) => fields[0] === 1);
    }

    public get shown(): [setting: boolean, saved: unknown] {
        return [this.tuning.display.fullscreen, savedSettingsIn(this.world)[FIELD]];
    }
}

describe("FullscreenSettingSystem", () => {
    test("a desktop window is asked for the saved state at launch, unless it has it already", () => {
        expect(new WindowedGame(DESKTOP_WINDOW).report(WINDOWED).report(WINDOWED).asked).toEqual([FULLSCREEN]);
        expect(new WindowedGame(DESKTOP_WINDOW, WINDOWED).report(FULLSCREEN).asked).toEqual([WINDOWED]);
        expect(new WindowedGame(DESKTOP_WINDOW, WINDOWED).report(WINDOWED).asked).toEqual([]);
    });

    test("a browser is asked for nothing at launch and shows the state it is in, whatever is saved", () => {
        for (const saved of [NOTHING_SAVED, FULLSCREEN, WINDOWED]) {
            for (const state of [WINDOWED, FULLSCREEN]) {
                const game = new WindowedGame(BROWSER_PAGE, saved).report(state);
                expect([game.asked, game.shown]).toEqual([[], [state, saved]]);
            }
        }
    });

    test("a browser is asked when the player changes the setting, and a refusal turns it back", () => {
        const game = new WindowedGame(BROWSER_PAGE).report(WINDOWED).choose(FULLSCREEN);
        expect([game.asked, game.shown]).toEqual([[FULLSCREEN], [FULLSCREEN, FULLSCREEN]]);
        expect(game.report(WINDOWED).shown).toEqual([WINDOWED, WINDOWED]);
        expect(game.choose(FULLSCREEN).report(FULLSCREEN).choose(WINDOWED).report(WINDOWED).asked).toEqual([FULLSCREEN, FULLSCREEN, WINDOWED]);
    });

    test("what the player does to the window itself is taken over without asking the host", () => {
        for (const kind of [BROWSER_PAGE, DESKTOP_WINDOW]) {
            const game = new WindowedGame(kind, WINDOWED).report(WINDOWED).report(FULLSCREEN);
            expect([game.asked, game.shown]).toEqual([[], [FULLSCREEN, FULLSCREEN]]);
        }
    });

    test("a reset asks a browser for nothing, and neither does one that can't switch", () => {
        const game = new WindowedGame(BROWSER_PAGE, FULLSCREEN).report(WINDOWED);
        resetGameSettings(game.world);
        expect([game.settle().asked, game.shown]).toEqual([[], [WINDOWED, undefined]]);
        const fixed = new WindowedGame(BROWSER_PAGE, FULLSCREEN).report(WINDOWED, FIXED).choose(FULLSCREEN);
        expect([fixed.asked, fixed.shown[0]]).toEqual([[], WINDOWED]);
    });
});
