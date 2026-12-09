import {describe, expect, test} from "../testing/harness";
import {createSystems, NetworkRoles, System} from "../core";
import type {Entity, SystemCtor} from "../core";
import {LocalPosition} from "../translation/localPosition";
import {TranslationSystemGroup} from "../translation/translationSystemGroup";
import type {MemoryNetworkConditions} from "../testing/memoryNetwork";
import {ghostPositionsIn, ReplicationRig, spawnPrefab} from "../testing/replicationRig";
import {HOPPER_PREFAB_PATH} from "../testing/replicationPrefabs";
import {GhostSendSystem} from "./ghostSendSystem";
import {GhostTeleport} from "./ghostTeleport";

const CONDITIONS: MemoryNetworkConditions = {oneWayLatencyMs: 50, jitterMs: 0, lossFraction: 0, retransmitDelayMs: 0};
const SPAWN_TICK = 10;
const JUMP_TICK = 40;
const END_TICK = 90;
const STEP_X_UNITS = 0.25;
const JUMP_X_UNITS = 100;
const SLIDE_MARGIN_UNITS = 2;

abstract class HopperScript extends System {
    private readonly hoppers = this.createEntityQuery([GhostTeleport, LocalPosition]);
    private hopper: Entity | undefined;
    protected abstract readonly countsTeleport: boolean;

    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [GhostSendSystem];
    }

    public onUpdate(): void {
        const tick = this.world.time.tickCount;
        if (tick === SPAWN_TICK) this.hopper = spawnPrefab(this.world, HOPPER_PREFAB_PATH).root;
        if (this.hopper === undefined || tick <= SPAWN_TICK) return;
        this.hoppers.stream({write: {teleport: GhostTeleport, position: LocalPosition}}).consume(({teleport, position}) => {
            if (tick !== JUMP_TICK) {
                position.x += STEP_X_UNITS;
                return;
            }
            position.x += JUMP_X_UNITS;
            if (this.countsTeleport) teleport.count++;
        });
    }
}

class TeleportingHopperScript extends HopperScript {
    protected readonly countsTeleport = true;
}

class SlidingHopperScript extends HopperScript {
    protected readonly countsTeleport = false;
}

function clientXsDuringRun(script: SystemCtor<HopperScript>): number[] {
    const rig = new ReplicationRig(CONDITIONS);
    createSystems(rig.server.world, [script], NetworkRoles.Server);
    const client = rig.addClient();
    const xs: number[] = [];
    while (rig.server.world.time.tickCount < END_TICK) {
        rig.tick();
        for (const ghost of ghostPositionsIn(client.world)) xs.push(ghost.x);
    }
    return xs;
}

function slidingXs(xs: readonly number[]): number[] {
    const beforeJump = (JUMP_TICK - SPAWN_TICK) * STEP_X_UNITS;
    return xs.filter(x => x > beforeJump + SLIDE_MARGIN_UNITS && x < beforeJump + JUMP_X_UNITS - SLIDE_MARGIN_UNITS);
}

describe("GhostTeleport", () => {
    test("an interpolated ghost slides across a jump its server did not count as a teleport", () => {
        expect(slidingXs(clientXsDuringRun(SlidingHopperScript)).length > 0).toBe(true);
    });

    test("an interpolated ghost jumps without sliding when its teleport count changes", () => {
        const xs = clientXsDuringRun(TeleportingHopperScript);
        expect(xs.some(x => x >= (JUMP_TICK - SPAWN_TICK) * STEP_X_UNITS + JUMP_X_UNITS)).toBe(true);
        expect(slidingXs(xs)).toEqual([]);
    });
});
