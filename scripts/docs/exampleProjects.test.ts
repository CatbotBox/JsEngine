import {describe, expect, test} from "../../src/engine/testing/harness";
import {World} from "../../src/engine/core";
import {HostedProject, hostedProjectWorld, HostedProjects, installHostedProjects} from "../../src/engine/hostedWorlds";
import type {HostedProjectTable, HostedWorldBackend} from "../../src/engine/hostedWorlds";
import {MS_PER_SECOND} from "../../src/engine/math";
import {MemoryPlatform} from "../../src/engine/testing/memoryPlatform";
import {sceneEntitiesInCreationOrder} from "../../src/engine/scene";
import {nodePlatform} from "../../src/hosts/terminal";
import {generatedCellsHostedProjects} from "../../docs/generated/projects.cells";
import {generatedPixelsHostedProjects} from "../../docs/generated/projects.pixels";
import {hostedProjectPathsOf} from "../../src/toolchain/project";
import {everyPage, readDocsContent, withInnerBlocks} from "./docsPages";
import type {DocsContent} from "./docsPages";
import {DOCS_FOLDER} from "./docsFiles";
import {exampleMarkerOf} from "./pageMarkers";

const TICKS_PER_SECOND = 60;
const TICK_MS = MS_PER_SECOND / TICKS_PER_SECOND;
const RUN_TICKS = 60;
const RUN_TIMEOUT_MS = 60_000;
const TABLES: readonly HostedProjectTable[] = [generatedCellsHostedProjects, generatedPixelsHostedProjects];

function documentationWorld(hostedProjects: HostedProjectTable): World {
    const {files, inflate} = nodePlatform();
    const world = new World({platform: new MemoryPlatform({fileSource: files, inflate})});
    installHostedProjects(world, hostedProjectPathsOf(DOCS_FOLDER), {directory: DOCS_FOLDER, hostedProjects});
    return world;
}

function shownExamples(content: DocsContent): string[] {
    const shown = everyPage(content).flatMap(page => withInnerBlocks(page.blocks)).flatMap(block => {
        const marker = block.kind === "comment" ? exampleMarkerOf(block.text) : undefined;
        return marker === undefined ? [] : [marker.folder];
    });
    return [...new Set(shown)].sort();
}

describe("the examples in the documentation", () => {
    test("the project of the documentation can run exactly the examples its pages show", () => {
        const content = readDocsContent();
        expect([...hostedProjectPathsOf(content.menu.docsFolder)].sort()).toEqual(shownExamples(content));
    });

    for (const table of TABLES) {
        test(`every example starts in a world of its own inside the documentation on ${table.backend}`, async () => {
            const parent = documentationWorld(table);
            const projects = parent.resources.get(HostedProjects);
            for (const path of projects.paths) {
                const backend: HostedWorldBackend = await projects.backendsOf(path)[table.backend]!();
                const child = hostedProjectWorld(parent);
                await backend.start!(child);
                for (let tick = 0; tick < RUN_TICKS; tick++) child.step(TICK_MS);
                expect([child.resources.get(HostedProject).path, backend.passes.length > 0, sceneEntitiesInCreationOrder(child).length > 0]).toEqual([path, true, true]);
            }
            expect(sceneEntitiesInCreationOrder(parent)).toEqual([]);
        }, RUN_TIMEOUT_MS);
    }
});
