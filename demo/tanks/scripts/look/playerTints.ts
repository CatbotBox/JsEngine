import type {TanksConfig} from "../../generated/resources";
import type {Color} from "@jsengine/engine/rendering";
import {NO_PLAYER} from "../components";

const FIRST_PLAYER = 1;
const NO_TINTS = 0;

export function playerTintOf(config: TanksConfig, playerNumber: number): Color {
    const tints = config.playerTints;
    return playerNumber < FIRST_PLAYER || tints.length === NO_TINTS ? config.botTint : tints[(playerNumber - FIRST_PLAYER) % tints.length];
}

export function tankTintOf(config: TanksConfig, playerNumber: number, botStyle: number): Color {
    if (playerNumber !== NO_PLAYER) return playerTintOf(config, playerNumber);
    return config.bot.styles[botStyle]?.tint ?? config.botTint;
}
