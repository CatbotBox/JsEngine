import type {Stats} from "fs";
import {readFile, stat} from "fs/promises";
import {extname} from "path";
import {promisify} from "util";
import {brotliCompress, constants, gzip} from "zlib";
import type {SiteResponder} from "../../editor/desktop";
import {contentTypeOf} from "../../hosts/desktop";
import {FILE_VERSION_PARAMETER, OUTDATED_FILE_STATUS, OUTDATED_PAGE_TEXT} from "../../hosts/web/fileVersions";
import {fileVersionInBackground} from "../fileVersion";
import {bestAcceptedCoding, ContentCoding} from "./acceptedEncodings";
import {builtSiteResponder} from "./builtSiteResponder";
import type {SiteAnswering, SiteHeaders} from "./builtSiteResponder";

export const VersionedCaching = {
    Forever: "public, max-age=31536000, immutable",
    AskedAgain: "no-cache",
} as const;

export type VersionedCaching = typeof VersionedCaching[keyof typeof VersionedCaching];
export type Compress = (bytes: Uint8Array) => Promise<Uint8Array>;
export type Compressors = Readonly<Record<ContentCoding, Compress>>;

export interface SiteFilesOptions {
    readonly headers: SiteHeaders;
    readonly versionedCaching: VersionedCaching;
    readonly compressors?: Compressors;
}

const PLAIN_TEXT = "text/plain;charset=utf-8";
const NEVER_KEPT = "no-store";
const HTTP_NOT_MODIFIED = 304;
const BROTLI_QUALITY = 9;
const GZIP_LEVEL = 9;
const COMPRESSIBLE_SUFFIXES: ReadonlySet<string> = new Set([".js", ".json", ".html", ".css", ".webmanifest", ".map", ".wgsl", ".svg", ".obj", ".mtl", ".txt", ".wav", ".meshcache"]);
const MISSING_FILE_CODES: ReadonlySet<unknown> = new Set(["ENOENT", "ENOTDIR"]);
const VERSION_READING = "version";
const NOT_SMALLER = "notSmaller";
const ANY_TAG = "*";
const QUOTED_TAGS = /"[^"]*"/g;

const brotliCompressed = promisify(brotliCompress), gzipped = promisify(gzip);

const ZLIB_COMPRESSORS: Compressors = {
    [ContentCoding.Brotli]: bytes => brotliCompressed(bytes, {params: {[constants.BROTLI_PARAM_QUALITY]: BROTLI_QUALITY, [constants.BROTLI_PARAM_SIZE_HINT]: bytes.length}}),
    [ContentCoding.Gzip]: bytes => gzipped(bytes, {level: GZIP_LEVEL}),
};

class FileContent {
    public readonly compressed = new Map<ContentCoding, Uint8Array | typeof NOT_SMALLER>();

    public constructor(public readonly version: string) {
    }
}

class KnownFile {
    public contentOrNone: FileContent | undefined;
    private readonly running = new Map<string, Promise<void>>();
    private readonly size: number;
    private readonly modifiedMs: number;

    public constructor(public readonly path: string, {size, mtimeMs}: Stats, public earlierContentOrNone: FileContent | undefined) {
        this.size = size;
        this.modifiedMs = mtimeMs;
    }

    public isStill({size, mtimeMs}: Stats): boolean {
        return this.size === size && this.modifiedMs === mtimeMs;
    }

    public sharing(name: string, work: () => Promise<void>): Promise<void> {
        const running = this.running.get(name);
        if (running !== undefined) return running;
        const started = work().finally(() => this.running.delete(name));
        this.running.set(name, started);
        return started;
    }
}

function isCompressible(path: string): boolean {
    return COMPRESSIBLE_SUFFIXES.has(extname(path).toLowerCase());
}

function isMissingFile(error: unknown): boolean {
    return error instanceof Error && MISSING_FILE_CODES.has((error as NodeJS.ErrnoException).code);
}

function tagOf(version: string, coding?: ContentCoding): string {
    return coding === undefined ? `"${version}"` : `"${version}-${coding}"`;
}

function keptTag(ifNoneMatchOrNull: string | null, version: string, coding: ContentCoding | undefined): string | undefined {
    if (ifNoneMatchOrNull === null) return undefined;
    const tags = [tagOf(version, coding), tagOf(version), ...Object.values(ContentCoding).map(each => tagOf(version, each))];
    if (ifNoneMatchOrNull.trim() === ANY_TAG) return tags[0];
    const listed: readonly string[] = ifNoneMatchOrNull.match(QUOTED_TAGS) ?? [];
    return tags.find(tag => listed.includes(tag));
}

export class SiteFiles {
    private readonly files = new Map<string, KnownFile>();
    private readonly compressors: Compressors;
    private lastRead: Promise<void> = Promise.resolve();

    public constructor(private readonly options: SiteFilesOptions) {
        this.compressors = options.compressors ?? ZLIB_COMPRESSORS;
    }

    public async answer(path: string, request: Request): Promise<Response | undefined> {
        try {
            return await this.existingFileAnswer(path, request);
        } catch (error) {
            if (!isMissingFile(error)) throw error;
            this.files.delete(path);
            return undefined;
        }
    }

    private async existingFileAnswer(path: string, request: Request): Promise<Response> {
        const {file, content} = await this.knownFile(path), {version} = content;
        const askedVersion = new URL(request.url).searchParams.get(FILE_VERSION_PARAMETER);
        if (askedVersion !== null && askedVersion !== version) return new Response(OUTDATED_PAGE_TEXT, {status: OUTDATED_FILE_STATUS, headers: {...this.headersOf(path, NEVER_KEPT), "Content-Type": PLAIN_TEXT}});

        const asksForPart = request.headers.has("Range");
        const headers = this.headersOf(path, askedVersion === null || asksForPart ? VersionedCaching.AskedAgain : this.options.versionedCaching);
        const coding = isCompressible(path) && !asksForPart ? bestAcceptedCoding(request.headers.get("Accept-Encoding")) : undefined;
        const tag = keptTag(request.headers.get("If-None-Match"), version, coding);
        if (tag !== undefined) return new Response(null, {status: HTTP_NOT_MODIFIED, headers: {...headers, ETag: tag}});

        const typedHeaders = {...headers, "Content-Type": contentTypeOf(path)};
        const compressed = coding === undefined ? NOT_SMALLER : content.compressed.get(coding);
        if (coding !== undefined && compressed === undefined) {
            await file.sharing(coding, () => this.compress(file, content, coding));
            return await this.existingFileAnswer(path, request);
        }
        if (coding === undefined || compressed === undefined || compressed === NOT_SMALLER) return new Response(Bun.file(path), {headers: {...typedHeaders, ETag: tagOf(version)}});
        return new Response(compressed as Uint8Array<ArrayBuffer>, {headers: {...typedHeaders, "Content-Encoding": coding, ETag: tagOf(version, coding)}});
    }

    private headersOf(path: string, cacheControl: string): SiteHeaders {
        const shared = {...this.options.headers, "Cache-Control": cacheControl};
        return isCompressible(path) ? {...shared, Vary: "Accept-Encoding"} : shared;
    }

    private async knownFile(path: string): Promise<{readonly file: KnownFile, readonly content: FileContent}> {
        while (true) {
            const stats = await stat(path), known = this.files.get(path);
            const file = known?.isStill(stats) === true ? known : new KnownFile(path, stats, known?.contentOrNone ?? known?.earlierContentOrNone);
            this.files.set(path, file);
            if (file.contentOrNone !== undefined) return {file, content: file.contentOrNone};
            await file.sharing(VERSION_READING, () => this.readVersion(file));
        }
    }

    private readVersion(file: KnownFile): Promise<void> {
        const read = this.lastRead.then(async () => {
            const version = await fileVersionInBackground(await readFile(file.path)), earlier = file.earlierContentOrNone;
            file.earlierContentOrNone = undefined;
            file.contentOrNone = earlier?.version === version ? earlier : new FileContent(version);
        });
        this.lastRead = read.catch(() => undefined);
        return read;
    }

    private async compress(file: KnownFile, content: FileContent, coding: ContentCoding): Promise<void> {
        const bytes = await readFile(file.path);
        if (await fileVersionInBackground(bytes) !== content.version) {
            if (this.files.get(file.path) === file) this.files.delete(file.path);
            return;
        }
        const compressed = await this.compressors[coding](bytes);
        content.compressed.set(coding, compressed.length < bytes.length ? compressed : NOT_SMALLER);
    }
}

export function productionSiteResponder(dist: string, options: SiteFilesOptions, answering: Pick<SiteAnswering, "setHeaders" | "onlyFolder"> = {}): SiteResponder {
    const files = new SiteFiles(options);
    return builtSiteResponder(dist, options.headers, {
        ...answering,
        answerFile: (path, request) => files.answer(path, request),
        otherAnswers: {
            notFound: {"Cache-Control": NEVER_KEPT, "Content-Type": PLAIN_TEXT},
            folderRedirect: {"Cache-Control": VersionedCaching.AskedAgain},
        },
    });
}
