const FIRST_NUMBER = 0;

export class TileArea {
    public column = FIRST_NUMBER;
    public row = FIRST_NUMBER;
    public rows: string[] = [];
}

export function tileArea(rows: readonly string[], column = FIRST_NUMBER, row = FIRST_NUMBER): TileArea {
    return Object.assign(new TileArea(), {column, row, rows: [...rows]});
}
