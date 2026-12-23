const JSON_TOKEN = /"(?:[^"\\]|\\.)*"|[{}[\],:]|[^\s{}[\],:"]+/g;
const QUOTE = "\"";

interface JsonToken {
    readonly text: string;
    readonly start: number;
}

export interface JsonPlace {
    readonly start: number;
    readonly end: number;
    readonly children: ReadonlyMap<string, JsonPlace> | undefined;
}

class JsonWalk {
    private readonly _tokens: readonly JsonToken[];
    private _at = 0;

    public constructor(code: string) {
        this._tokens = [...code.matchAll(JSON_TOKEN)].map(match => ({text: match[0], start: match.index}));
    }

    public value(): JsonPlace | undefined {
        const token = this.next();
        if (token === undefined) return undefined;
        if (token.text === "{") return this.object(token.start);
        if (token.text === "[") return this.array(token.start);
        const quoteLength = token.text.startsWith(QUOTE) ? QUOTE.length : 0;
        return {start: token.start + quoteLength, end: token.start + token.text.length - quoteLength, children: undefined};
    }

    private object(start: number): JsonPlace {
        const children = new Map<string, JsonPlace>();
        while (this.hasMoreBefore("}")) {
            const key = this.next()!.text;
            this.skip(":");
            const value = this.value();
            if (value !== undefined) children.set(JSON.parse(key) as string, value);
            this.skip(",");
        }
        return {start, end: this.endOfLast(), children};
    }

    private array(start: number): JsonPlace {
        const children = new Map<string, JsonPlace>();
        while (this.hasMoreBefore("]")) {
            const value = this.value();
            if (value !== undefined) children.set(String(children.size), value);
            this.skip(",");
        }
        return {start, end: this.endOfLast(), children};
    }

    private hasMoreBefore(closer: string): boolean {
        if (this._at >= this._tokens.length) return false;
        return !this.skip(closer);
    }

    private skip(text: string): boolean {
        const isNext = this._tokens[this._at]?.text === text;
        if (isNext) this._at++;
        return isNext;
    }

    private next(): JsonToken | undefined {
        return this._tokens[this._at++];
    }

    private endOfLast(): number {
        const {start, text} = this._tokens[Math.min(this._at, this._tokens.length) - 1];
        return start + text.length;
    }
}

export function jsonPlaces(code: string): JsonPlace | undefined {
    return new JsonWalk(code).value();
}
