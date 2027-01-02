import {jsonRecordOf} from "../online/jsonRecord";
import {onlinePath} from "../online/onlineAddress";

export const WORLD_FOLDER = "world";
export const WORLD_PLAY_FOLDER = "play";

const WORLD_VERSION = /^[a-z0-9]{1,64}$/;

export interface LastingWorldOffer {
    readonly version: string;
    readonly isOpen: boolean;
    readonly isFull: boolean;
}

export function lastingWorldPath(game: string): string {
    return onlinePath(game, WORLD_FOLDER);
}

export function lastingWorldPlayPath(game: string): string {
    return onlinePath(game, WORLD_FOLDER, WORLD_PLAY_FOLDER);
}

export function lastingWorldOfferFrom(data: unknown): LastingWorldOffer | undefined {
    const offer = jsonRecordOf(data), version = offer?.version, isOpen = offer?.isOpen, isFull = offer?.isFull;
    return typeof version === "string" && WORLD_VERSION.test(version) && typeof isOpen === "boolean" && typeof isFull === "boolean" ? {version, isOpen, isFull} : undefined;
}
