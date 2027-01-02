import {LoadGameName} from "./loadGame";
import type {LoadGame} from "./loadGame";

const GAMES: Readonly<Record<LoadGameName, () => Promise<LoadGame>>> = {
    [LoadGameName.Plain]: async () => (await import("./plainGame")).PLAIN_GAME,
    [LoadGameName.Underworks]: async () => (await import("../underworks/load/underworksGame")).UNDERWORKS_GAME,
};

export function loadGameOf(name: LoadGameName): Promise<LoadGame> {
    return GAMES[name]();
}
