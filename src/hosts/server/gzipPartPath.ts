const GZIP_PART_SUFFIX = ".gz.part";

export function gzipPartPath(path: string, part: number): string {
    return `${path}${GZIP_PART_SUFFIX}${part}`;
}
