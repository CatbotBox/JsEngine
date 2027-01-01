import {crc32} from "./crc32";
import {
    CENTRAL_DIRECTORY_HEADER_BYTES,
    CENTRAL_DIRECTORY_SIGNATURE,
    END_OF_CENTRAL_DIRECTORY_BYTES,
    END_OF_CENTRAL_DIRECTORY_SIGNATURE,
    LOCAL_FILE_HEADER_BYTES,
    LOCAL_FILE_HEADER_SIGNATURE,
    METHOD_DEFLATED,
    METHOD_STORED,
    UNIX_FILE_TYPE_MASK,
    UNIX_MODE_SHIFT_BITS,
    UNIX_SYMBOLIC_LINK,
} from "./zipArchive";

export interface ZipLimits {
    readonly maxEntries: number;
    readonly maxUnpackedBytes: number;
    readonly maxFileBytes: number;
    readonly maxCompressionRatio: number;
    readonly ratioCheckedFromBytes: number;
}

export interface ZipListing {
    readonly path: string;
    readonly unpackedBytes: number;
    readonly isFolder: boolean;
    unpack(): Promise<Uint8Array<ArrayBuffer>>;
}

export class ZipProblem extends Error {
}

const LITTLE_ENDIAN = true;
const MAX_COMMENT_BYTES = 0xffff;
const ZIP64_MARK = 0xffffffff;
const FLAG_ENCRYPTED = 1;
const FOLDER_SUFFIX = "/";
const BYTES_PER_MEGABYTE = 1_000_000;
const DEFLATE_RAW: CompressionFormat = "deflate-raw";
const END_FIELDS = {entries: 10, directoryOffset: 16} as const;
const CENTRAL_FIELDS = {flags: 8, method: 10, crc: 16, packedBytes: 20, unpackedBytes: 24, nameBytes: 28, extraBytes: 30, commentBytes: 32, attributes: 38, localOffset: 42} as const;
const LOCAL_FIELDS = {nameBytes: 26, extraBytes: 28} as const;
const NOT_A_ZIP = "This is not a zip file, or it is damaged.";

function megabytes(bytes: number): string {
    return `${Math.round(bytes / BYTES_PER_MEGABYTE)} MB`;
}

function endOfDirectory(view: DataView): number {
    const last = view.byteLength - END_OF_CENTRAL_DIRECTORY_BYTES;
    for (let at = last; at >= 0 && at >= last - MAX_COMMENT_BYTES; at--) if (view.getUint32(at, LITTLE_ENDIAN) === END_OF_CENTRAL_DIRECTORY_SIGNATURE) return at;
    throw new ZipProblem(NOT_A_ZIP);
}

async function inflated(packed: Uint8Array<ArrayBuffer>, unpackedBytes: number, path: string): Promise<Uint8Array<ArrayBuffer>> {
    const unpacked = new Uint8Array(unpackedBytes), reader = new Blob([packed]).stream().pipeThrough(new DecompressionStream(DEFLATE_RAW)).getReader();
    let length = 0;
    for (;;) {
        const {done, value} = await reader.read().catch((): never => {
            throw new ZipProblem(`${path} in the zip is damaged.`);
        });
        if (done) break;
        if (length + value.length > unpackedBytes) {
            await reader.cancel().catch(() => undefined);
            throw new ZipProblem(`${path} in the zip is bigger than the zip says.`);
        }
        unpacked.set(value, length);
        length += value.length;
    }
    if (length !== unpackedBytes) throw new ZipProblem(`${path} in the zip is damaged.`);
    return unpacked;
}

class ZipReader {
    private readonly view: DataView;

    public constructor(private readonly bytes: Uint8Array<ArrayBuffer>, private readonly limits: ZipLimits) {
        this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    }

    public listing(): ZipListing[] {
        if (this.view.byteLength < END_OF_CENTRAL_DIRECTORY_BYTES) throw new ZipProblem(NOT_A_ZIP);
        const end = endOfDirectory(this.view), count = this.view.getUint16(end + END_FIELDS.entries, LITTLE_ENDIAN);
        if (count > this.limits.maxEntries) throw new ZipProblem(`The zip holds ${count} files and folders; at most ${this.limits.maxEntries} can be imported.`);
        const listed: ZipListing[] = [];
        let at = this.view.getUint32(end + END_FIELDS.directoryOffset, LITTLE_ENDIAN), unpackedBytes = 0;
        for (let index = 0; index < count; index++) {
            const entry = this.entryAt(at);
            listed.push(entry.listing);
            unpackedBytes += entry.listing.unpackedBytes;
            if (unpackedBytes > this.limits.maxUnpackedBytes) throw new ZipProblem(`The zip unpacks to more than ${megabytes(this.limits.maxUnpackedBytes)}, which is too much to import.`);
            at = entry.next;
        }
        return listed;
    }

    private entryAt(at: number): {readonly listing: ZipListing; readonly next: number} {
        const {view} = this;
        if (at + CENTRAL_DIRECTORY_HEADER_BYTES > view.byteLength || view.getUint32(at, LITTLE_ENDIAN) !== CENTRAL_DIRECTORY_SIGNATURE) throw new ZipProblem(NOT_A_ZIP);
        const short = (field: number) => view.getUint16(at + field, LITTLE_ENDIAN), long = (field: number) => view.getUint32(at + field, LITTLE_ENDIAN);
        const nameStart = at + CENTRAL_DIRECTORY_HEADER_BYTES, nameBytes = short(CENTRAL_FIELDS.nameBytes);
        const path = new TextDecoder().decode(this.part(nameStart, nameBytes));
        const packedBytes = long(CENTRAL_FIELDS.packedBytes), unpackedBytes = long(CENTRAL_FIELDS.unpackedBytes), method = short(CENTRAL_FIELDS.method), localOffset = long(CENTRAL_FIELDS.localOffset);
        if ((long(CENTRAL_FIELDS.attributes) >>> UNIX_MODE_SHIFT_BITS & UNIX_FILE_TYPE_MASK) === UNIX_SYMBOLIC_LINK) throw new ZipProblem(`${path} in the zip is a link. Put the file itself into the zip.`);
        if ((short(CENTRAL_FIELDS.flags) & FLAG_ENCRYPTED) !== 0) throw new ZipProblem("The zip has a password. Make one without a password.");
        if ([packedBytes, unpackedBytes, localOffset].includes(ZIP64_MARK)) throw new ZipProblem("The zip is too big to import.");
        if (method !== METHOD_STORED && method !== METHOD_DEFLATED) throw new ZipProblem(`${path} is packed in a way the editor cannot read. Make an ordinary zip.`);
        if (unpackedBytes > this.limits.maxFileBytes) throw new ZipProblem(`${path} in the zip is bigger than ${megabytes(this.limits.maxFileBytes)}.`);
        if (unpackedBytes > this.limits.ratioCheckedFromBytes && unpackedBytes > packedBytes * this.limits.maxCompressionRatio) throw new ZipProblem(`${path} in the zip grows suspiciously much when it is unpacked.`);
        return {
            listing: {path, unpackedBytes, isFolder: path.endsWith(FOLDER_SUFFIX), unpack: () => this.unpacked({path, localOffset, packedBytes, unpackedBytes, method, crc: long(CENTRAL_FIELDS.crc)})},
            next: nameStart + nameBytes + short(CENTRAL_FIELDS.extraBytes) + short(CENTRAL_FIELDS.commentBytes),
        };
    }

    private async unpacked(entry: {readonly path: string, readonly localOffset: number, readonly packedBytes: number, readonly unpackedBytes: number, readonly method: number, readonly crc: number}): Promise<Uint8Array<ArrayBuffer>> {
        const {view} = this, {path, localOffset, packedBytes, unpackedBytes, method, crc} = entry;
        if (localOffset + LOCAL_FILE_HEADER_BYTES > view.byteLength || view.getUint32(localOffset, LITTLE_ENDIAN) !== LOCAL_FILE_HEADER_SIGNATURE) throw new ZipProblem(NOT_A_ZIP);
        const start = localOffset + LOCAL_FILE_HEADER_BYTES + view.getUint16(localOffset + LOCAL_FIELDS.nameBytes, LITTLE_ENDIAN) + view.getUint16(localOffset + LOCAL_FIELDS.extraBytes, LITTLE_ENDIAN);
        const packed = this.part(start, packedBytes);
        if (method === METHOD_STORED && packedBytes !== unpackedBytes) throw new ZipProblem(`${path} in the zip is damaged.`);
        const bytes = method === METHOD_STORED ? packed.slice() : await inflated(packed, unpackedBytes, path);
        if (crc32(bytes) !== crc) throw new ZipProblem(`${path} in the zip is damaged.`);
        return bytes;
    }

    private part(start: number, length: number): Uint8Array<ArrayBuffer> {
        if (start + length > this.bytes.length) throw new ZipProblem(NOT_A_ZIP);
        return this.bytes.subarray(start, start + length);
    }
}

export function zipListing(bytes: Uint8Array<ArrayBuffer>, limits: ZipLimits): ZipListing[] {
    return new ZipReader(bytes, limits).listing();
}
