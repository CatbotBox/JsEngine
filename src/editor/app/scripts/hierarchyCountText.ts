export const HIERARCHY_CAPTION = "Hierarchy";

export function hierarchyCountText(entityCount: number): string {
    return entityCount === 1 ? "1 entity" : `${entityCount} entities`;
}

export function hierarchyCaptionText(entityCount: number): string {
    return `${HIERARCHY_CAPTION} (${entityCount})`.toUpperCase();
}
