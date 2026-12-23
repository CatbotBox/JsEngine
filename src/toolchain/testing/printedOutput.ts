const LINE_BREAK = "\n";

export class PrintedOutput {
    private readonly originalWrite = process.stdout.write;
    private written = "";

    public constructor() {
        process.stdout.write = ((chunk: string | Uint8Array) => {
            this.written += String(chunk);
            return true;
        }) as typeof process.stdout.write;
    }

    public lines(): string[] {
        return this.written.split(LINE_BREAK).filter(line => line.length > 0);
    }

    public json(): unknown {
        return JSON.parse(this.written);
    }

    public clear(): void {
        this.written = "";
    }

    public restore(): void {
        process.stdout.write = this.originalWrite;
    }
}
