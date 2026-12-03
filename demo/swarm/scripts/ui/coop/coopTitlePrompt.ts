import type {World} from "@jsengine/engine/core";
import {NetworkClient} from "@jsengine/engine/network";
import {formatHudText} from "@jsengine/engine/ui";
import type {HudValues} from "@jsengine/engine/ui";
import type {SwarmConfig} from "../../../generated/config";

const NO_PROMPT = "";

export function withCoopPrompt(world: World, config: SwarmConfig, hints: HudValues): HudValues {
    const canJoin = world.resources.tryGet(NetworkClient) !== undefined;
    return {...hints, coopPrompt: canJoin ? formatHudText(config.coop.menu.titlePromptFormat, hints) : NO_PROMPT};
}
