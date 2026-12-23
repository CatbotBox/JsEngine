export function wrappedIndex(index: number, count: number): number {
    return ((index % count) + count) % count;
}
