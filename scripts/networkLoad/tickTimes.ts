import {EntityCommandBufferSystem, NetworkRoles, Resource, System} from "../../src/engine/core";
import type {SystemCtor} from "../../src/engine/core";
import {GcSystem} from "../../src/engine/core/gcSystem";
import {HostCommandPlaybackGroup} from "../../src/engine/hostCommands";
import {GhostSendSystem, NetworkServerSystem} from "../../src/engine/network";

const NOT_STARTED_MS = 0;

export function wallClockMs(): number {
    return performance.timeOrigin + performance.now();
}

export class TickTimes extends Resource {
    public readonly startedAtMs: [tick: number, startedAtMs: number][] = [];
    public readonly durationsMs: number[] = [];
    private tickStartedAtMs = NOT_STARTED_MS;

    public start(tick: number): void {
        this.tickStartedAtMs = wallClockMs();
        this.startedAtMs.push([tick, this.tickStartedAtMs]);
    }

    public end(): void {
        this.durationsMs.push(wallClockMs() - this.tickStartedAtMs);
    }

    public clear(): void {
        this.startedAtMs.length = 0;
        this.durationsMs.length = 0;
    }
}

export class TickStartSystem extends System {
    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    public override updateBefore(): readonly SystemCtor<System>[] {
        return [NetworkServerSystem];
    }

    public onUpdate(): void {
        this.world.resources.getOrCreate(TickTimes).start(this.world.time.tickCount);
    }
}

export class TickEndSystem extends System {
    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    public override updateAfter(): readonly SystemCtor<System>[] {
        return [GcSystem, GhostSendSystem];
    }

    public override updateBefore(): readonly SystemCtor<System>[] {
        return [HostCommandPlaybackGroup, EntityCommandBufferSystem];
    }

    public onUpdate(): void {
        this.world.resources.getOrCreate(TickTimes).end();
    }
}
