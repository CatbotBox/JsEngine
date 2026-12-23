export const NOT_RANKED = -1;

const NOT_FOUND = -1;
const BEFORE = 0;

export function insertRanked<T>(list: T[], entry: T, order: (first: T, second: T) => number, keptCount: number): number {
    const below = list.findIndex(existing => order(entry, existing) < BEFORE), rank = below === NOT_FOUND ? list.length : below;
    if (rank >= keptCount) return NOT_RANKED;
    list.splice(rank, 0, entry);
    list.length = Math.min(list.length, keptCount);
    return rank;
}
