export function selectLodLevel(lods: readonly {readonly triangleCount: number}[], projectedWidth: number, projectedHeight: number, trianglesPerSample: number, bias = 0): number {
    const last = lods.length - 1;
    if (last <= 0) return 0;
    const budget = trianglesPerSample * projectedWidth * projectedHeight;
    let level = last;
    for (let i = 0; i <= last; i++) {
        if (lods[i].triangleCount <= budget) {
            level = i;
            break;
        }
    }
    level += Math.trunc(bias);
    return level < 0 ? 0 : level > last ? last : level;
}
