import type {TanksConfig} from "../../generated/config";

const FIRST_PLAYER = 1;
const NO_TINTS = 0;

export function playerTintOf(config: TanksConfig, playerNumber: number): number {
    const tints = config.playerTints;
    return playerNumber < FIRST_PLAYER || tints.length === NO_TINTS ? config.botTint : tints[(playerNumber - FIRST_PLAYER) % tints.length];
}
