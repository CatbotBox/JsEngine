import {World} from "@jsengine/engine/core";
import {NetworkServer, NetworkSettings} from "@jsengine/engine/network";
import {describe, expect, MemoryNetwork, MemoryPlatform, test} from "@jsengine/engine/testing";
import {SwarmPhase, SwarmState} from "../../generated/resources";
import {SoloRunWatch} from "./onlineScores";

const ANY_FREE_PORT = 0;
const NETWORK_SEED = 20261227;

class WatchedRuns {
    public readonly state = new SwarmState();
    private readonly world = new World({platform: new MemoryPlatform()});
    private readonly watch = new SoloRunWatch();
    private readonly server = this.world.resources.insert(new NetworkServer());

    public play(...phases: readonly SwarmPhase[]): boolean {
        for (const phase of phases) {
            this.state.phase = phase;
            this.watch.follow(this.world, this.state);
        }
        return this.watch.counts;
    }

    public openSession(): void {
        const network = new MemoryNetwork({seed: NETWORK_SEED});
        this.server.listen(network.serverTransport, ANY_FREE_PORT, new NetworkSettings(), network.now);
    }

    public endSession(): void {
        this.server.close();
    }
}

describe("runs that count for the online scores", () => {
    test("a solo run counts through its augment choices to its end", () => {
        expect(new WatchedRuns().play(SwarmPhase.Title, SwarmPhase.Starting, SwarmPhase.Playing, SwarmPhase.Choosing, SwarmPhase.Playing, SwarmPhase.GameOver)).toBe(true);
    });

    test("a run that was in a session does not count once the session is gone, and the next run does", () => {
        const runs = new WatchedRuns();
        runs.openSession();
        expect(runs.play(SwarmPhase.Starting, SwarmPhase.Playing)).toBe(false);
        runs.endSession();
        expect(runs.play(SwarmPhase.Playing, SwarmPhase.GameOver)).toBe(false);
        expect(runs.play(SwarmPhase.Starting, SwarmPhase.Playing, SwarmPhase.GameOver)).toBe(true);
    });

    test("a solo run that joins a session stops counting", () => {
        const runs = new WatchedRuns();
        expect(runs.play(SwarmPhase.Playing)).toBe(true);
        runs.openSession();
        expect(runs.play(SwarmPhase.Playing)).toBe(false);
        runs.endSession();
        expect(runs.play(SwarmPhase.GameOver)).toBe(false);
    });

    test("a custom run does not count, and the next run on the shipped settings does", () => {
        const runs = new WatchedRuns();
        runs.state.customRun = true;
        expect(runs.play(SwarmPhase.Playing, SwarmPhase.GameOver)).toBe(false);
        runs.state.customRun = false;
        expect(runs.play(SwarmPhase.Starting, SwarmPhase.Playing, SwarmPhase.GameOver)).toBe(true);
    });
});
