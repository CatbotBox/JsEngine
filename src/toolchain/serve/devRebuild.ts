import {existsSync} from "fs";
import {join} from "path";
import {watchFolder} from "../../hosts/desktop";
import type {ServerSentEventChannel} from "../../hosts/desktop";
import {errorText} from "../../engine/debugging/errorText";
import {SPRITE_ANIMATION_FILE_SUFFIX} from "../../engine/animation/spriteAnimationFile";
import {TEXT_FILE_SUFFIXES} from "../../engine/assets/textFile";
import {FONT_FILE_SUFFIXES} from "../../engine/assets/fontFile";
import {EASE_CURVE_FILE_SUFFIX} from "../../engine/animation/easeCurveFile";
import {SPRITE_PATTERN_FILE_SUFFIX} from "../../engine/rendering/2d/spritePatternFile";
import {SPRITE_IMAGE_SIDECAR_SUFFIX} from "../../engine/rendering/2d/spriteImageSidecar";
import {AUDIO_CLIP_SIDECAR_SUFFIX} from "../../engine/audio/audioClipSidecar";
import {BLUEPRINT_FILE_SUFFIX} from "../../engine/blueprints/blueprintFile";
import {isWebProjectDataFile} from "../build/webDistFiles";
import {isInside} from "../generate/projectSources";
import {WGSL_MODULE_SUFFIX} from "../generate/wgslModules";
import {hostedProjectPathsOf, projectBelow} from "../project";
import {GENERATED_FOLDER} from "../projectLayout";
import {CLI_ENTRY, REPO_ROOT, repoRelative, slashed} from "../repoPaths";
import {classifyDevChanges, devPageEventOf, servedProjectFolders} from "./devChanges";
import type {DevSiteGenerator} from "./devSiteGenerator";

const WATCHED_REPO_DIRECTORIES: readonly string[] = ["src", "demo"];
const REBUILD_DEBOUNCE_MS = 300;
const IGNORED_CHANGE_MARKERS: readonly string[] = [".jsengine", "node_modules"];
const IGNORED_CHANGE_FOLDERS: readonly string[] = [GENERATED_FOLDER];
const PATH_SEPARATOR = "/";
const REBUILT_EXTENSIONS: readonly string[] = [".ts", ".tsx", ".js", ".mjs", ".html", ".css", ".obj", ".mtl", ".png", ".jpg", ".jpeg", ".ppm", SPRITE_IMAGE_SIDECAR_SUFFIX, SPRITE_PATTERN_FILE_SUFFIX, SPRITE_ANIMATION_FILE_SUFFIX, ".wav", ".mp3", ".ogg", ".opus", AUDIO_CLIP_SIDECAR_SUFFIX, EASE_CURVE_FILE_SUFFIX, BLUEPRINT_FILE_SUFFIX, ...TEXT_FILE_SUFFIXES, ...FONT_FILE_SUFFIXES];
const WEB_BUILD_ARGUMENTS: readonly string[] = ["build", "--target", "web"];
const PROD_FLAG = "--prod";
const PROJECT_FLAG = "--project";
const NO_GENERATE_FLAG = "--no-generate";

export function buildArguments(prod: boolean, project: string | undefined, regenerated: boolean): string[] {
    return [process.execPath, CLI_ENTRY, ...WEB_BUILD_ARGUMENTS, ...(prod ? [PROD_FLAG] : []), ...(project === undefined ? [] : [PROJECT_FLAG, project]), ...(regenerated ? [NO_GENERATE_FLAG] : [])];
}

export function watchedDirectories(project: string | undefined): string[] {
    const repoDirectories = WATCHED_REPO_DIRECTORIES.map(directory => join(REPO_ROOT, directory));
    if (project === undefined || repoDirectories.some(directory => isInside(directory, project))) return repoDirectories;
    return [...repoDirectories, project];
}

export function watchedLabel(directory: string): string {
    return isInside(REPO_ROOT, directory) ? repoRelative(directory) : slashed(directory);
}

function hasIgnoredMarker(filename: string): boolean {
    const lower = slashed(filename).toLowerCase();
    return IGNORED_CHANGE_MARKERS.some(marker => lower.includes(marker));
}

export function isIgnoredChange(filename: string): boolean {
    const lower = slashed(filename).toLowerCase();
    if (hasIgnoredMarker(lower)) return true;
    const folders = lower.split(PATH_SEPARATOR).slice(0, -1);
    if (folders.some(folder => IGNORED_CHANGE_FOLDERS.includes(folder))) return true;
    if (lower.endsWith(WGSL_MODULE_SUFFIX)) return true;
    return !REBUILT_EXTENSIONS.some(extension => lower.endsWith(extension)) && !isWebProjectDataFile(lower);
}

function listedProjects(project: string): readonly string[] | undefined {
    try {
        return hostedProjectPathsOf(project);
    } catch {
        return undefined;
    }
}

export function isInUnlistedProject(watched: string, filename: string, project: string | undefined): boolean {
    if (project === undefined || watched !== project) return false;
    const below = projectBelow(project, join(project, filename));
    return below !== undefined && listedProjects(project)?.includes(below) === false;
}

export function watchAndRebuild(events: ServerSentEventChannel, prod: boolean, dist: string, project: string | undefined, siteGenerator: DevSiteGenerator): void {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let building = false;
    let buildAgain = false;
    const changedFiles = new Set<string>();
    const rebuild = async (): Promise<void> => {
        if (building) {
            buildAgain = true;
            return;
        }
        building = true;
        const builtChanges = [...changedFiles];
        changedFiles.clear();
        const started = performance.now();
        const regenerated = siteGenerator.regenerate(false);
        const child = Bun.spawn(buildArguments(prod, project, regenerated), {cwd: REPO_ROOT, stdout: "pipe", stderr: "pipe"});
        const [stdout, stderr, exitCode] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited]);
        building = false;
        if (exitCode === 0) {
            const pageEvent = devPageEventOf(classifyDevChanges(builtChanges, servedProjectFolders(project)));
            console.log(`rebuilt ${repoRelative(dist)} in ${Math.round(performance.now() - started)} ms; ${pageEvent.action} on ${events.subscriberCount} page(s)`);
            events.send(pageEvent.event, pageEvent.data);
        } else {
            for (const file of builtChanges) changedFiles.add(file);
            console.error(`dev rebuild failed (exit ${exitCode}):\n${stdout}${stderr}`);
        }
        if (buildAgain) {
            buildAgain = false;
            void rebuild();
        }
    };
    for (const watched of watchedDirectories(project)) {
        if (!existsSync(watched)) continue;
        watchFolder(watched, {
            depth: "tree",
            skipsFolder: hasIgnoredMarker,
            changed: path => {
                if (path === undefined || isIgnoredChange(path) || isInUnlistedProject(watched, path, project)) return;
                changedFiles.add(join(watched, path));
                if (timer !== undefined) clearTimeout(timer);
                timer = setTimeout(() => {
                    timer = undefined;
                    void rebuild();
                }, REBUILD_DEBOUNCE_MS);
            },
            failed: error => console.warn(`Stopped watching ${watchedLabel(watched)}: ${errorText(error)}`),
        });
    }
}
