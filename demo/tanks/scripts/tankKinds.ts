import type {TankKind, TanksConfig} from "../generated/resources";
import type {Tank} from "./components";
import {TANKS_CONFIG_FILE} from "./session";

export function tankKindAt(config: TanksConfig, kind: number): TankKind {
    const found = config.tankKinds[kind];
    if (found === undefined) throw new Error(`TanksConfig.tankKinds has no entry ${kind}: add one in ${TANKS_CONFIG_FILE}`);
    return found;
}

export function equipKind(config: TanksConfig, tank: Tank, kind: number): void {
    tank.kind = kind;
    tank.hitPoints = tankKindAt(config, kind).hitPoints;
}
