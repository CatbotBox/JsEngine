import {createSystems, World} from "../core";
import {HostCommands} from "../hostCommands/hostCommands";
import {HostWindow} from "../hostWindow/hostWindow";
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

const FIELD = "display.keepScreenOn";
const ON = true;
const OFF = false;
const SUPPORTED = true;
const SETTLE_FRAMES = 2;

class PhoneGame {
    public readonly world = new World({platform: new MemoryPlatform()});
    public readonly tuning: Tuning;
    private readonly player = new MemoryHostCommandPlayer();

    public constructor(saved: Readonly<Record<string, boolean>> = {}) {
        this.world.resources.getOrCreate(HostCommands).player = this.player;
        createSystems(this.world, [...HOST_WINDOW_SYSTEMS, ...GAME_SETTINGS_SYSTEMS]);
        this.tuning = startWithSettings(this.world, saved);
    }

    public get hostWindow(): HostWindow {
        return this.world.resources.get(HostWindow);
    }

    public report(keepScreenOn: boolean): this {
        this.world.resources.get(Input).enqueue({type: "screenState", keepScreenOn, keepScreenOnSupported: SUPPORTED, orientation: "any"});
        return this.settle();
    }

    public settle(): this {
        for (let frame = 0; frame < SETTLE_FRAMES; frame++) this.world.step();
        return this;
    }

    public get asked(): boolean[] {
        return this.player.played.filter(({channel, opcode}) => channel === HOST_WINDOW_CHANNEL_NAME && opcode === HOST_WINDOW_OPCODES.setKeepScreenOn).map(({fields}) => fields[0] === 1);
    }
}

describe("keeping the screen on", () => {
    test("is on by default and asks the page for nothing", () => {
        const game = new PhoneGame().settle().report(ON);
        expect([game.hostWindow.keepScreenOn, game.hostWindow.keepScreenOnSupported, game.asked]).toEqual([ON, SUPPORTED, []]);
    });

    test("sends only changes that game code makes while the game runs", () => {
        const game = new PhoneGame().settle().report(ON);
        for (const keepScreenOn of [ON, OFF, OFF, ON]) game.hostWindow.requestKeepScreenOn(keepScreenOn);
        expect(game.settle().asked).toEqual([OFF, ON]);
    });

    test("holds what game code asks before the page has answered", () => {
        const game = new PhoneGame();
        game.settle();
        game.hostWindow.requestKeepScreenOn(OFF);
        expect([game.hostWindow.keepScreenOn, game.asked]).toEqual([OFF, []]);
        expect(game.report(ON).asked).toEqual([OFF]);
    });

    test("follows the saved player setting over a page that starts the other way", () => {
        expect(new PhoneGame({[FIELD]: OFF}).settle().report(ON).asked).toEqual([OFF]);
        expect(new PhoneGame().settle().report(OFF).asked).toEqual([ON]);
    });

    test("saves a player's change, and a reset turns it back on", () => {
        const game = new PhoneGame().settle().report(ON);
        changeSetting(game.world, FIELD, OFF);
        expect([game.settle().asked, savedSettingsIn(game.world)[FIELD]]).toEqual([[OFF], OFF]);
        resetGameSettings(game.world);
        expect([game.settle().asked, game.tuning.display.keepScreenOn]).toEqual([[OFF, ON], ON]);
    });
});
