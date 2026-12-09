import {System, Unchanged} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {InterpolatedGhost, PredictedSimulationGroup, PredictionTick} from "@jsengine/engine/network";
import {LocalPosition} from "@jsengine/engine/translation";
import {TanksConfig} from "../generated/config";
import {ArenaBlocks, NO_BLOCK} from "./arenaBlocks";
import {EXPIRED, isExpired, Shell} from "./components";
import {TankWeaponSystem} from "./tankWeaponSystem";

const FLIGHT_ROWS = {write: {shell: Shell, position: LocalPosition}};

export class ShellFlightSystem extends System {
    private _shells = this.createEntityQuery([Shell, LocalPosition], [InterpolatedGhost]);
    private _blocks!: ArenaBlocks;
    private _tick = 0;
    private _radiusUnits = 0;
    private _wallBounces = 0;

    protected override systemGroup() {
        return PredictedSimulationGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TankWeaponSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(TanksConfig);
        this.requireAnyForUpdate(this._shells);
        this._blocks = this.world.resources.getOrCreate(ArenaBlocks);
    }

    onUpdate(): void {
        const tuning = this.world.resources.get(TanksConfig).shell;
        this._tick = this.world.resources.get(PredictionTick).tick;
        this._radiusUnits = tuning.radiusUnits;
        this._wallBounces = tuning.wallBounces;
        this._shells.stream(FLIGHT_ROWS).consume(({shell, position}) => this.fly(shell, position));
    }

    private fly(shell: Shell, position: LocalPosition): typeof Unchanged | undefined {
        if (isExpired(shell)) return Unchanged;
        if (this._tick >= shell.expiryTick) {
            shell.expiryTick = EXPIRED;
            return undefined;
        }
        const blocks = this._blocks, radius = this._radiusUnits, x = position.x + shell.stepXUnits, y = position.y + shell.stepYUnits;
        if (blocks.blockOverlapping(x, y, radius, radius) === NO_BLOCK) {
            position.x = x;
            position.y = y;
            return undefined;
        }
        const blockedInX = blocks.blockOverlapping(x, position.y, radius, radius) !== NO_BLOCK;
        const blockedInY = blocks.blockOverlapping(position.x, y, radius, radius) !== NO_BLOCK;
        if (blockedInX || !blockedInY) shell.stepXUnits = -shell.stepXUnits;
        if (blockedInY || !blockedInX) shell.stepYUnits = -shell.stepYUnits;
        shell.wallHits++;
        if (shell.wallHits > this._wallBounces) shell.expiryTick = EXPIRED;
        return undefined;
    }
}
