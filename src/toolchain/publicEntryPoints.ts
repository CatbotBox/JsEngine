import {ENGINE_PACKAGES} from "./enginePackages";

export const ENTRY_POINT_BARREL_FILE = "index.ts";

const ENTRY_POINT_SEPARATOR = "/";
const CLOSEST_ENTRY_POINT_LIMIT = 3;

interface EntryPointMatch {
    readonly entryPoint: string;
    readonly sharedSegments: number;
    readonly segments: number;
}

export const PUBLIC_ENTRY_POINTS: readonly string[] = ENGINE_PACKAGES.flatMap(enginePackage => enginePackage.entryPoints);

export function isPublicEntryPoint(path: string): boolean {
    return PUBLIC_ENTRY_POINTS.includes(path);
}

export function entryPointSegments(entryPoint: string): string[] {
    return entryPoint.split(ENTRY_POINT_SEPARATOR);
}

function sharedLeadingSegments(a: readonly string[], b: readonly string[]): number {
    let shared = 0;
    while (shared < a.length && shared < b.length && a[shared] === b[shared]) shared++;
    return shared;
}

function byCloseness(a: EntryPointMatch, b: EntryPointMatch): number {
    return b.sharedSegments - a.sharedSegments || a.segments - b.segments || (a.entryPoint < b.entryPoint ? -1 : a.entryPoint > b.entryPoint ? 1 : 0);
}

export function closestPublicEntryPoints(path: string): string[] {
    const requested = entryPointSegments(path);
    const matches = PUBLIC_ENTRY_POINTS.map((entryPoint): EntryPointMatch => {
        const segments = entryPointSegments(entryPoint);
        return {entryPoint, sharedSegments: sharedLeadingSegments(requested, segments), segments: segments.length};
    }).sort(byCloseness);
    const closest = matches[0].sharedSegments;
    return matches.filter(match => match.sharedSegments === closest).slice(0, CLOSEST_ENTRY_POINT_LIMIT).map(match => match.entryPoint);
}
