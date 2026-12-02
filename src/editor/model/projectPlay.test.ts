import {describe, expect, test} from "../../engine/testing/harness";
import {FakeProjectWorldSession} from "./fakeProjectWorldSession";
import {ProjectPlay} from "./projectPlay";
import {PROJECT_WORLD_NOT_RUNNING} from "./projectPlayWorld";

const STOPPED_REASON = "World stopped: boom. Load a scene to reset it.";
const PROJECT_WORLD_BACKEND = "pixels";

interface Played {
    readonly world: FakeProjectWorldSession;
    readonly play: ProjectPlay;
    readonly reports: string[];
}

function played(): Played {
    const world = new FakeProjectWorldSession(PROJECT_WORLD_BACKEND);
    const reports: string[] = [];
    return {world, reports, play: new ProjectPlay(world, (level, text) => reports.push(`${level}: ${text}`))};
}

describe("ProjectPlay (the editor app's Play, Pause, Step and Stop over the project's world)", () => {
    test("Play asks the world for play mode and becomes Stop; Stop asks for edit mode, which restores the edited scene in the world", async () => {
        const {world, play} = played();
        expect([play.mode, play.playLabel, play.stateText]).toEqual(["edit", "Play", "Editing"]);
        await play.togglePlay();
        expect([play.mode, play.playLabel, play.stateText]).toEqual(["play", "Stop", "Playing (tick 0)"]);
        await play.togglePlay();
        expect(world.requests).toEqual([{op: "setMode", mode: "play"}, {op: "setMode", mode: "edit"}]);
        expect(play.mode).toBe("edit");
    });

    test("Pause flips between paused and playing, and Step runs one tick and leaves the world paused", async () => {
        const {world, play} = played();
        await play.togglePause();
        expect(play.mode).toBe("paused");
        await play.togglePause();
        expect(play.mode).toBe("play");
        await play.step();
        await play.step();
        expect([play.mode, play.gameplayTicks, play.stateText]).toEqual(["paused", 2, "Paused (tick 2)"]);
        expect(world.requests.map(request => request.op)).toEqual(["setMode", "setMode", "step", "step"]);
    });

    test("commands queue behind each other, each deciding its target from the mode when it was given, like the DOM editor", async () => {
        const {world, play} = played();
        void play.togglePlay();
        await play.togglePlay();
        expect(world.requests).toEqual([{op: "setMode", mode: "play"}, {op: "setMode", mode: "play"}]);
    });

    test("without a running world every command is disabled with the reason and nothing is requested", async () => {
        const {world, play} = played();
        world.running = false;
        expect([play.playProblem, play.pauseProblem, play.stepProblem, play.stateText]).toEqual([PROJECT_WORLD_NOT_RUNNING, PROJECT_WORLD_NOT_RUNNING, PROJECT_WORLD_NOT_RUNNING, PROJECT_WORLD_NOT_RUNNING]);
        await play.togglePlay();
        await play.step();
        expect(world.requests).toEqual([]);
    });

    test("a stopped world blocks Play from edit mode, Pause and Step until a new world starts", async () => {
        const {world, play} = played();
        play.receive({kind: "worldStopped", error: "boom"});
        expect([play.playProblem, play.pauseProblem, play.stepProblem]).toEqual([STOPPED_REASON, STOPPED_REASON, STOPPED_REASON]);
        expect(play.stateText).toBe("World stopped: boom");
        await play.togglePlay();
        expect(world.requests).toEqual([]);
        play.worldChanged("started");
        expect(play.playProblem).toBeUndefined();
    });

    test("mode changes the world announces are followed, a reload keeps the mode and a new world starts in edit mode", () => {
        const {play} = played();
        play.receive({kind: "modeChanged", mode: "play", gameplayTicks: 7});
        expect([play.mode, play.gameplayTicks]).toEqual(["play", 7]);
        play.worldChanged("reloaded");
        expect(play.mode).toBe("play");
        play.worldChanged("stopped");
        expect([play.mode, play.gameplayTicks]).toEqual(["edit", 0]);
    });

    test("a failing request is reported as an error and later commands still run", async () => {
        const {world, play, reports} = played();
        world.failing = true;
        await play.togglePlay();
        expect(reports).toEqual(["error: setMode failed"]);
        expect(play.mode).toBe("edit");
        world.failing = false;
        await play.togglePlay();
        expect(play.mode).toBe("play");
    });
});
