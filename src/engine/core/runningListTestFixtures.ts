import {MemoryPlatform} from "../testing/memoryPlatform";
import {World} from "./world";
import {Component} from "./component";
import type {ComponentCtor} from "./component";
import type {EntityManager} from "./entityManager";
import {Resource} from "./resource";
import {System} from "./system";
import type {SystemCtor} from "./system";
import {SystemGroup} from "./systemGroup";
import {RootSystemGroup} from "./rootSystemGroup";

export const FRAME_MS = 16;

export class Position extends Component {
}

export class Velocity extends Component {
}

export class Marker extends Component {
}

export class Lens extends Component {
}

export type Types = readonly ComponentCtor<Component>[];
export type GroupCtor = SystemCtor<SystemGroup>;

type Systems = readonly SystemCtor<System>[];

const NO_SYSTEMS: Systems = [];

export interface ProbeOptions {
    readonly group?: () => GroupCtor;
    readonly after?: () => Systems;
    readonly before?: () => Systems;
    readonly any?: readonly Types[];
    readonly all?: readonly Types[];
    readonly run?: (world: World) => void;
}

export function requireFromOptions(options: ProbeOptions, requireAny: (types: Types) => void, requireAllOf: (types: Types) => void): void {
    for (const types of options.any ?? []) requireAny(types);
    for (const types of options.all ?? []) requireAllOf(types);
}

export function systemsAfter(options: ProbeOptions): Systems {
    return options.after?.() ?? NO_SYSTEMS;
}

export function systemsBefore(options: ProbeOptions): Systems {
    return options.before?.() ?? NO_SYSTEMS;
}

export function rootProbe(log: string[], name: string, options: ProbeOptions = {}): SystemCtor<System> {
    return class extends System {
        override systemGroup(): GroupCtor {
            return RootSystemGroup;
        }

        override updateAfter(): Systems {
            return systemsAfter(options);
        }

        override updateBefore(): Systems {
            return systemsBefore(options);
        }

        protected override onCreate(): void {
            requireFromOptions(options, types => this.requireAnyForUpdate(types), types => this.requireAllForUpdate(types));
        }

        onUpdate(): void {
            log.push(name);
            options.run?.(this.world);
        }
    };
}

export function rootProbeGroup(log: string[], name: string, options: ProbeOptions = {}): GroupCtor {
    return class extends SystemGroup {
        override systemGroup(): GroupCtor {
            return RootSystemGroup;
        }

        override updateAfter(): Systems {
            return systemsAfter(options);
        }

        override updateBefore(): Systems {
            return systemsBefore(options);
        }

        protected override onCreate(): void {
            requireFromOptions(options, types => this.requireAnyForUpdate(types), types => this.requireAllForUpdate(types));
        }

        override onUpdate(): void {
            log.push(name);
            super.onUpdate();
        }
    };
}

export function probe(log: string[], name: string, options: ProbeOptions = {}): SystemCtor<System> {
    return class extends System {
        override systemGroup(): GroupCtor | undefined {
            return options.group?.();
        }

        override updateAfter(): Systems {
            return systemsAfter(options);
        }

        override updateBefore(): Systems {
            return systemsBefore(options);
        }

        protected override onCreate(): void {
            requireFromOptions(options, types => this.requireAnyForUpdate(types), types => this.requireAllForUpdate(types));
        }

        onUpdate(): void {
            log.push(name);
            options.run?.(this.world);
        }
    };
}

export function probeGroup(log: string[], name: string, options: ProbeOptions = {}): GroupCtor {
    return class extends SystemGroup {
        override systemGroup(): GroupCtor | undefined {
            return options.group?.();
        }

        override updateAfter(): Systems {
            return systemsAfter(options);
        }

        override updateBefore(): Systems {
            return systemsBefore(options);
        }

        protected override onCreate(): void {
            requireFromOptions(options, types => this.requireAnyForUpdate(types), types => this.requireAllForUpdate(types));
        }

        override onUpdate(): void {
            log.push(name);
            super.onUpdate();
        }
    };
}

export class Setup extends Resource {
}

export interface LoggedWorld {
    readonly world: World;
    readonly em: EntityManager;
    readonly log: string[];

    stepLog(): string[];

    simulationLog(): string[];
}

function logDuring(log: string[], advance: () => void): string[] {
    log.length = 0;
    advance();
    return [...log];
}

export function loggedWorld(): LoggedWorld {
    const world = new World({platform: new MemoryPlatform()});
    const log: string[] = [];
    return {
        world,
        em: world.entityManager,
        log,
        stepLog: () => logDuring(log, () => world.step(FRAME_MS)),
        simulationLog: () => logDuring(log, () => world.stepSimulation(FRAME_MS)),
    };
}
