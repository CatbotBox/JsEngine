import {System, SystemCtor} from "./system";
import {AverageStat} from "../datatypes";
import {SystemGroup} from "./systemGroup";
import {World} from "./world";
import type {ResimulatedSystem, WorldOptions} from "./world";
import {RootSystemGroup} from "./rootSystemGroup";
import {QuitSystemGroup} from "./quitSystemGroup";
import {BeforeTranslationSystemGroup} from "./beforeTranslationSystemGroup";
import {InputSystem} from "../input/inputSystem";
import type {RerunSystem} from "./rerunSystem";

const PERF_STAT_WINDOW_FRAMES = 60;
const RUNNING_MARK = "";
const DISABLED_MARK = "⏸";
const IDLE_MARK = "idle";
const RERUN_MARK = "↻";
const NO_RERUN_DEPTH = 0;

export interface SystemErrorHandler {
    systemFailed(system: System, error: unknown): void;
    systemRecovered(system: System): void;
}

export type UpdatingSystemWatcher = (systemOrNone: System | undefined) => void;

export function systemFailure(systemName: string, cause: unknown): Error {
    const failure = new Error(`error while running system: ${systemName} Error: ${cause}`, {cause});
    const causeStack = cause instanceof Error ? cause.stack : undefined;
    if (causeStack === undefined) return failure;
    const causeHeadline = String(cause);
    const causeFrames = causeStack.startsWith(causeHeadline) ? causeStack.slice(causeHeadline.length) : `
${causeStack}`;
    failure.stack = String(failure) + causeFrames;
    return failure;
}

function runStateMark(system: System, parentMark: string): string {
    if (parentMark === DISABLED_MARK || !system.enabled) return DISABLED_MARK;
    if (parentMark === IDLE_MARK || !system.requirementsMet) return IDLE_MARK;
    return RUNNING_MARK;
}

export function isRerunSystem(system: System): system is RerunSystem {
    return "rerunOf" in system;
}

export function updateOrderLabel(system: System): string {
    return isRerunSystem(system) ? `${RERUN_MARK} ${system.rerunOf().name}` : system.constructor.name;
}

export class DebugWorld extends World {

    public systemErrorHandler: SystemErrorHandler | undefined;
    public updatingSystemWatcher: UpdatingSystemWatcher | undefined;
    private _systemPerfStat?: Map<System, AverageStat>;
    private _rerunDepth = NO_RERUN_DEPTH;
    private _updatingSystem: System | undefined = undefined;
    private _resimulatingGroup: SystemGroup | undefined = undefined;

    constructor(options: WorldOptions) {
        super(options);
        this._rootSystemGroup.destroy();
        this._rootSystemGroup = this.createSystem(RootSystemGroup);
        this.ensureSystemExists(BeforeTranslationSystemGroup)
        this.ensureSystemExists(InputSystem)
    }

    public override getOrCreateSystem<T extends System>(systemClass: SystemCtor<T>): T {
        const existing = this.tryGetSystem(systemClass)
        if (existing !== undefined) return existing as T;
        return this.createSystem(systemClass);
    }

    public override createSystem<T extends System>(systemClass: SystemCtor<T>): T {
        const existing = this._systems.get(systemClass);
        if (existing !== undefined) throw new Error("System already exists");
        const systemInstance = new systemClass();
        const statTracker = new AverageStat(PERF_STAT_WINDOW_FRAMES)
        if (!this._systemPerfStat) this._systemPerfStat = new Map<System, AverageStat>()
        const world = this;
        const onUpdate = systemInstance.onUpdate;
        const reruns = isRerunSystem(systemInstance);
        const resimulates = systemInstance instanceof SystemGroup && systemInstance.resimulatesTicks();
        let failing = false;
        systemInstance.onUpdate = function (): void {
            const startMs = performance.now();
            const timed = world._rerunDepth === NO_RERUN_DEPTH;
            if (reruns) world._rerunDepth++;
            const outerSystem = world._updatingSystem, outerResimulatingGroup = world._resimulatingGroup;
            world._updatingSystem = systemInstance;
            world.updatingSystemWatcher?.(systemInstance);
            if (resimulates && outerResimulatingGroup === undefined) world._resimulatingGroup = systemInstance;
            try {
                onUpdate.call(systemInstance);
            } catch (error) {
                if (timed) statTracker.add(performance.now() - startMs);
                if (world.tryGetSystem(QuitSystemGroup)?.updating === true) throw error;
                failing = true;
                world.handleSystemError(systemInstance, error);
                return;
            } finally {
                if (reruns) world._rerunDepth--;
                world._updatingSystem = outerSystem;
                world.updatingSystemWatcher?.(outerSystem);
                world._resimulatingGroup = outerResimulatingGroup;
            }
            if (timed) statTracker.add(performance.now() - startMs);
            if (!failing) return;
            failing = false;
            world.systemErrorHandler?.systemRecovered(systemInstance);
        };

        this._systemPerfStat.set(systemInstance, statTracker)
        systemInstance.world = this;
        this._systems.set(systemClass, systemInstance);
        systemInstance.create();
        return systemInstance;
    }

    public override removeSystem<T extends System>(systemClass: SystemCtor<T>): void {
        const removed = this.tryGetSystem(systemClass);
        super.removeSystem(systemClass);
        if (removed !== undefined) this._systemPerfStat?.delete(removed);
    }

    public override resimulatedSystemUpdating(): ResimulatedSystem | undefined {
        const group = this._resimulatingGroup, system = this._updatingSystem;
        return group === undefined || system === undefined ? undefined : {system, group};
    }

    public systemAverageMs(system: System): number | undefined {
        return this._systemPerfStat?.get(system)?.getAvg();
    }

    private handleSystemError(system: System, error: unknown): void {
        const handler = this.systemErrorHandler;
        if (handler !== undefined) {
            handler.systemFailed(system, error);
            return;
        }
        const failure = systemFailure(system.constructor.name, error);
        this.stop(failure);
        console.error(failure);
    }

    public logSystemUpdateOrder() {
        let archetypes = 0, occupied = 0, disabled = 0;
        for (const archetype of this.archetypes.values()) {
            archetypes++;
            if (archetype.entityCountIncludingDisabled > 0) occupied++;
            disabled += archetype.entityCountIncludingDisabled - archetype.enabledEntityCount;
        }
        console.log(
            `entities: ${this.enabledEntityCount} enabled` +
            (disabled > 0 ? ` (+${disabled} disabled)` : "") +
            ` | archetypes: ${occupied} occupied / ${archetypes} total` +
            ` | tick budget: ${this.loopTiming.tickDeltaMs.toFixed(2)}ms`
        );
        this.logGroupTree(this._rootSystemGroup, RUNNING_MARK);
    }

    private logGroupTree(systemGroup: SystemGroup, parentMark: string) {
        const timing = this.systemAverageMs(systemGroup);
        const timingString = timing === undefined ? "[-]" : `[${timing.toFixed(2)}ms]`;
        const groupMark = runStateMark(systemGroup, parentMark);
        console.group("SystemGroup", systemGroup.constructor.name, groupMark, timingString);
        for (const system of systemGroup.systems) {
            if (system instanceof SystemGroup) {
                this.logGroupTree(system, groupMark)
            } else {
                const timing = this.systemAverageMs(system);
                const timingString = timing === undefined ? "[-]" : `[${timing.toFixed(2)}ms]`;
                console.log("System", updateOrderLabel(system), runStateMark(system, groupMark), timingString);
            }
        }
        console.groupEnd();
    }
}