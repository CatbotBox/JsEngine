export const ItemId = {
    Scrap: "scrap",
    PipePiece: "pipePiece",
} as const;

export type ItemId = typeof ItemId[keyof typeof ItemId];
