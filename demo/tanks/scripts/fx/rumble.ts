import type {World} from "@jsengine/engine/core";
import {rumbleEveryPad} from "@jsengine/engine/input";
import type {PadRumble} from "@jsengine/engine/input";
import {TanksConfig} from "../../generated/resources";

export function rumbleWhereOn(world: World, rumble: PadRumble): void {
    if (world.resources.get(TanksConfig).feel.rumble) rumbleEveryPad(world, rumble);
}
