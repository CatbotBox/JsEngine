import {closeSync, lstatSync, openSync, readdirSync, readFileSync, readlinkSync, writeSync} from "fs";
import {join} from "path";
import {DIRECTORY_SUFFIX, ZipWriter} from "../../editor/project/zipArchive";
import type {DeflateRaw} from "../../editor/project/zipArchive";

const NO_BYTES = new Uint8Array(0);

function addTree(writer: ZipWriter, directory: string, archivePath: string): void {
    const directoryStat = lstatSync(directory);
    writer.add({path: archivePath + DIRECTORY_SUFFIX, bytes: NO_BYTES, modified: directoryStat.mtime, unixMode: directoryStat.mode});
    const names = readdirSync(directory).sort();
    for (const name of names) {
        const source = join(directory, name);
        const entryPath = `${archivePath}${DIRECTORY_SUFFIX}${name}`;
        const stat = lstatSync(source);
        if (stat.isDirectory()) addTree(writer, source, entryPath);
        else if (stat.isSymbolicLink()) writer.add({path: entryPath, bytes: new TextEncoder().encode(readlinkSync(source)), modified: stat.mtime, unixMode: stat.mode});
        else writer.add({path: entryPath, bytes: new Uint8Array(readFileSync(source)), modified: stat.mtime, unixMode: stat.mode});
    }
}

export function zipDirectory(sourceDirectory: string, outputPath: string, rootFolderName: string, deflateRaw: DeflateRaw): void {
    const descriptor = openSync(outputPath, "w");
    try {
        const writer = new ZipWriter(chunk => writeSync(descriptor, chunk), deflateRaw);
        addTree(writer, sourceDirectory, rootFolderName);
        writer.finish();
    } finally {
        closeSync(descriptor);
    }
}
