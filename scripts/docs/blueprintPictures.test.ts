import {existsSync, readdirSync, readFileSync} from "fs";
import {join} from "path";
import {afterAll, describe, expect, test} from "../../src/engine/testing/harness";
import {decodePng} from "../../src/engine/assets/image/png";
import {parseBlueprintFile} from "../../src/engine/blueprints/blueprintFile";
import {nodePlatform} from "../../src/hosts/terminal";
import {BLUEPRINT_EXAMPLE, BLUEPRINT_PICTURES, blueprintPictureFile, BLUEPRINTS_FOLDER, drawBlueprintPictures} from "./blueprintPictures";
import {DOCS_FOLDER, stopExampleWorlds} from "./exampleRun";

const REDRAW_COMMAND = "bun scripts/docs/drawPictures.ts blueprints";
const BLUEPRINT_SUFFIX = ".blueprint.json";
const DRAW_TIMEOUT_MS = 60_000;

describe("the pictures of blueprints in the documentation", () => {
    afterAll(stopExampleWorlds);

    test("every node of the example stands in exactly one picture", () => {
        const folder = join(DOCS_FOLDER, BLUEPRINT_EXAMPLE, BLUEPRINTS_FOLDER);
        const inFiles = readdirSync(folder).flatMap(file => parseBlueprintFile(readFileSync(join(folder, file), "utf8"), file).nodes.map(({id}) => `${file.slice(0, -BLUEPRINT_SUFFIX.length)} ${id}`));
        const inPictures = BLUEPRINT_PICTURES.flatMap(({blueprint, nodes}) => nodes.map(id => `${blueprint} ${id}`));
        expect(inPictures.sort()).toEqual(inFiles.sort());
    });

    test(`they look as the editor draws the blueprints now; otherwise run ${REDRAW_COMMAND}`, async () => {
        const {inflate} = nodePlatform(), outdated = (await drawBlueprintPictures()).filter(({picture, widthPx, heightPx, rgba}) => {
            const file = blueprintPictureFile(picture);
            if (!existsSync(file)) return true;
            const kept = decodePng(readFileSync(file), {inflate});
            return kept.width !== widthPx || kept.height !== heightPx || Buffer.compare(kept.rgba, rgba) !== 0;
        });
        expect(outdated.map(({picture}) => picture.name)).toEqual([]);
    }, DRAW_TIMEOUT_MS);
});
