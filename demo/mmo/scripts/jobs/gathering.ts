import type {Gathered} from "./jobComponents";

export const GatheredItem = {
    Scrap: "scrap",
    PipePiece: "pipePieces",
} as const;

export type GatheredItem = typeof GatheredItem[keyof typeof GatheredItem];

export function giveGathered(gathered: Gathered, item: GatheredItem, count: number): void {
    gathered[item] += count;
}
