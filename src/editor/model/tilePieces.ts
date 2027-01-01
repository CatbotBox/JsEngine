export const MOST_RUNS_PER_STROKE = 400_000;
export const MOST_RUNS_PER_OPERATION = 20_000;

export function piecesOf<T>(runs: readonly T[], mostPerPiece: number = MOST_RUNS_PER_OPERATION): readonly (readonly T[])[] {
    if (runs.length <= mostPerPiece) return [runs];
    return Array.from({length: Math.ceil(runs.length / mostPerPiece)}, (_, piece) => runs.slice(piece * mostPerPiece, (piece + 1) * mostPerPiece));
}
