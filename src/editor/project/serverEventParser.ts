export interface ServerEvent {
    readonly name: string;
    readonly data: string;
}

const DEFAULT_EVENT_NAME = "message";
const FIELD_SEPARATOR = ":";
const LINE_BREAK = /\r\n|\r|\n/;

export class ServerEventParser {
    private pendingText = "";
    private eventName = DEFAULT_EVENT_NAME;
    private dataLines: string[] = [];

    public push(text: string): ServerEvent[] {
        const lines = (this.pendingText + text).split(LINE_BREAK);
        this.pendingText = lines.pop() ?? "";
        const events: ServerEvent[] = [];
        for (const line of lines) {
            const event = this.line(line);
            if (event !== undefined) events.push(event);
        }
        return events;
    }

    private line(line: string): ServerEvent | undefined {
        if (line.length === 0) return this.dispatch();
        if (line.startsWith(FIELD_SEPARATOR)) return undefined;
        const separator = line.indexOf(FIELD_SEPARATOR);
        const field = separator < 0 ? line : line.slice(0, separator);
        let value = separator < 0 ? "" : line.slice(separator + 1);
        if (value.startsWith(" ")) value = value.slice(1);
        if (field === "event") this.eventName = value;
        else if (field === "data") this.dataLines.push(value);
        return undefined;
    }

    private dispatch(): ServerEvent | undefined {
        const event = this.dataLines.length === 0 ? undefined : {name: this.eventName, data: this.dataLines.join("\n")};
        this.eventName = DEFAULT_EVENT_NAME;
        this.dataLines = [];
        return event;
    }
}
