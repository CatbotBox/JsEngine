export class MarkdownError extends Error {
    public constructor(public readonly line: number, public readonly problem: string) {
        super(`line ${line}: ${problem}`);
        this.name = "MarkdownError";
    }
}
