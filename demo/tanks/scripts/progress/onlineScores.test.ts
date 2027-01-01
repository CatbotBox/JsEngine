import {World} from "@jsengine/engine/core";
import {NetworkServer, NetworkSettings} from "@jsengine/engine/network";
import {describe, expect, MemoryNetwork, MemoryPlatform, test} from "@jsengine/engine/testing";
import {TanksPhase, TanksState} from "../../generated/resources";
import {SoloRunWatch} from "./onlineScores";

const ANY_FREE_PORT = 0;
const NETWORK_SEED = 20261227;

class WatchedRuns {
    private readonly state = new TanksState();
    private readonly world = new World({platform: new MemoryPlatform()});
    private readonly watch = new SoloRunWatch();
    private readonly server = this.world.resources.insert(new NetworkServer());

    public play(...phases: readonly TanksPhase[]): boolean {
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
    test("a solo run counts through its stages to its end", () => {
        const runs = new WatchedRuns();
        expect(runs.play(TanksPhase.Title, TanksPhase.Starting, TanksPhase.Playing, TanksPhase.StageClear, TanksPhase.Starting, TanksPhase.Playing, TanksPhase.GameOver)).toBe(true);
        expect(runs.play(TanksPhase.Starting, TanksPhase.Playing, TanksPhase.StageClear, TanksPhase.Victory)).toBe(true);
    });

    test("a run that was in a session does not count on its later stages, and the next run does", () => {
        const runs = new WatchedRuns();
        runs.openSession();
        expect(runs.play(TanksPhase.Starting, TanksPhase.Playing)).toBe(false);
        runs.endSession();
        expect(runs.play(TanksPhase.StageClear, TanksPhase.Starting, TanksPhase.Playing, TanksPhase.GameOver)).toBe(false);
        expect(runs.play(TanksPhase.Starting, TanksPhase.Playing, TanksPhase.GameOver)).toBe(true);
    });

    test("a solo run that joins a session stops counting", () => {
        const runs = new WatchedRuns();
        expect(runs.play(TanksPhase.Playing)).toBe(true);
        runs.openSession();
        expect(runs.play(TanksPhase.Playing)).toBe(false);
        runs.endSession();
        expect(runs.play(TanksPhase.GameOver)).toBe(false);
    });
});
