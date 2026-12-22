import {Console} from "node:console";
import {createWriteStream, mkdirSync} from "node:fs";
import {Writable} from "node:stream";
import {format} from "node:util";
import {originalConsole} from "../../engine/debugging/originalConsole";

const LOG_FOLDER = "./logs/";
const CRASH_LOG_FOLDER = "./crash-logs/";
const LATEST_LOG_NAME = "latest";
const SORTABLE_LOCALE = "sv-SE";
const MILLISECOND_DIGITS = 3;

function openLogFile(folder: string, name: string, flags: "a" | "w"): Writable {
    mkdirSync(folder, {recursive: true});
    return createWriteStream(`${folder}${name}.log`, {flags});
}

function currentTimeFileName(): string {
    return new Date().toLocaleString(SORTABLE_LOCALE).replace(/[-:]/g, "").replace(" ", "-");
}

function currentTimestamp(): string {
    return new Date().toLocaleTimeString(SORTABLE_LOCALE, {hour: "2-digit", minute: "2-digit", second: "2-digit", fractionalSecondDigits: MILLISECOND_DIGITS});
}

function consoleWritingTo(openFiles: () => readonly Writable[]): Console {
    let files: readonly Writable[] | undefined;
    return new Console(new Writable({
        decodeStrings: false,
        write(text: string, _encoding, done) {
            files ??= openFiles();
            const line = `[${currentTimestamp()}] ${text}`;
            for (const file of files) file.write(line);
            done();
        },
    }));
}

const logs = consoleWritingTo(() => [openLogFile(LOG_FOLDER, currentTimeFileName(), "a"), openLogFile(LOG_FOLDER, LATEST_LOG_NAME, "w")]);
const crashLogs = consoleWritingTo(() => [openLogFile(CRASH_LOG_FOLDER, currentTimeFileName(), "a")]);

export const fileLogger: Console = Object.assign(Object.create(originalConsole), logs, {
    write: (...data: unknown[]) => logs.log(...data),
    warn: (...data: unknown[]) => logs.log(`[WARN] ${format(...data)}`),
    error(...data: unknown[]) {
        const line = `[ERROR] ${format(...data)}`;
        logs.log(line);
        crashLogs.log(line);
    },
});
