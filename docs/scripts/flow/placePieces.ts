export type FlowPiece =
    | {readonly kind: "text", readonly text: string, readonly widthOf: (text: string) => number}
    | {readonly kind: "box", readonly columns: number}
    | {readonly kind: "break"};

export interface PlacedPiece {
    readonly piece: number;
    readonly line: number;
    readonly x: number;
    columns: number;
    text: string;
}

export interface PlacedPieces {
    readonly placed: readonly PlacedPiece[];
    readonly lines: number;
}

export type LineBreaking = "atSpaces" | "atBreaksOnly";

interface Fragment {
    readonly piece: number;
    readonly text: string;
    readonly columns: number;
}

const GAPS = /([ \t\n]+)/;
const ONLY_GAP = /^[ \t\n]+$/;
const NO_TEXT = "";
const WIDTH_TOLERANCE_COLUMNS = 1e-3;

function widthOfAll(fragments: readonly Fragment[]): number {
    return fragments.reduce((total, {columns}) => total + columns, 0);
}

class PiecePlacing {
    private readonly _placed: PlacedPiece[] = [];
    private _word: Fragment[] = [];
    private _gap: Fragment[] = [];
    private _line = 0;
    private _x = 0;

    public constructor(private readonly pieces: readonly FlowPiece[], private readonly columns: number, private readonly breaking: LineBreaking) {
    }

    public place(): PlacedPieces {
        this.pieces.forEach((piece, index) => this.take(piece, index));
        this.endWord();
        return {placed: this._placed, lines: this._line + 1};
    }

    private take(piece: FlowPiece, index: number): void {
        if (piece.kind === "break") {
            this.endWord();
            this.startLine();
        } else if (piece.kind === "box") {
            this._word.push({piece: index, text: NO_TEXT, columns: piece.columns});
        } else if (this.breaking === "atBreaksOnly") {
            this._word.push({piece: index, text: piece.text, columns: piece.widthOf(piece.text)});
        } else {
            for (const text of piece.text.split(GAPS)) this.takeText(text, index, piece.widthOf);
        }
    }

    private takeText(text: string, piece: number, widthOf: (text: string) => number): void {
        if (text === NO_TEXT) return;
        if (!ONLY_GAP.test(text)) {
            this._word.push({piece, text, columns: widthOf(text)});
            return;
        }
        this.endWord();
        if (this._x > 0) this._gap.push({piece, text, columns: widthOf(text)});
    }

    private endWord(): void {
        const word = this._word;
        if (word.length === 0) return;
        this._word = [];
        const width = widthOfAll(word);
        if (this.breaking === "atSpaces" && this._x > 0 && this._x + widthOfAll(this._gap) + width > this.columns + WIDTH_TOLERANCE_COLUMNS) this.startLine();
        for (const fragment of this._gap) this.put(fragment);
        this._gap = [];
        const isTooLong = this.breaking === "atSpaces" && width > this.columns + WIDTH_TOLERANCE_COLUMNS;
        for (const fragment of word) {
            if (isTooLong) this.putBroken(fragment);
            else this.put(fragment);
        }
    }

    private putBroken(fragment: Fragment): void {
        const piece = this.pieces[fragment.piece];
        if (piece.kind !== "text") {
            if (this._x > 0 && this._x + fragment.columns > this.columns) this.startLine();
            this.put(fragment);
            return;
        }
        for (const text of fragment.text) {
            const columns = piece.widthOf(text);
            if (this._x > 0 && this._x + columns > this.columns + WIDTH_TOLERANCE_COLUMNS) this.startLine();
            this.put({piece: fragment.piece, text, columns});
        }
    }

    private put({piece, text, columns}: Fragment): void {
        const last = this._placed[this._placed.length - 1];
        if (last !== undefined && last.piece === piece && last.line === this._line) {
            last.text += text;
            last.columns += columns;
        } else {
            this._placed.push({piece, line: this._line, x: this._x, columns, text});
        }
        this._x += columns;
    }

    private startLine(): void {
        this._line++;
        this._x = 0;
        this._gap = [];
    }
}

export function placePieces(pieces: readonly FlowPiece[], columns: number, breaking: LineBreaking): PlacedPieces {
    return new PiecePlacing(pieces, columns, breaking).place();
}
