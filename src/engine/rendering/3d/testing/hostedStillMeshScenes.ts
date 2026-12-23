import {World} from "../../../core";
import type {Resource} from "../../../core";
import type {HostedPictureFrame} from "../../../hostedWorlds/hostedPictureFrames";
import {HostedWorldFrames} from "../../../hostedWorlds/hostedWorldFrames";
import type {HostedWorldViewSize} from "../../../hostedWorlds/hostedWorldFrames";
import {describe, expect, test} from "../../../testing/harness";
import {MemoryPlatform} from "../../../testing/memoryPlatform";
import {LocalPosition, LocalToWorld} from "../../../translation";
import {Camera} from "../../camera";
import {MeshScene} from "./meshScene";

const VIEW: HostedWorldViewSize = {width: 320, height: 200};
const OTHER_VIEW: HostedWorldViewSize = {width: 200, height: 160};
const SETTLE_STEPS = 3;
const STILL_STEPS = 10;
const NO_FRAMES = 0;

export interface HostedDrawing {
    readonly leastCells?: HostedWorldViewSize;
    readonly passSettings: () => Resource;
    readonly draw: (child: World, frames: HostedWorldFrames) => void;
}

interface HostedScene {
    readonly frames: HostedWorldFrames;
    newFramesIn(steps: number): number;
    shown(): readonly number[];
}

function shownScene({leastCells, passSettings, draw}: HostedDrawing): HostedScene {
    const child = new World({platform: new MemoryPlatform()}), frames = new HostedWorldFrames(leastCells);
    draw(child, frames);
    const camera = child.entityManager.createEntity("camera", [new Camera(), new LocalPosition(), new LocalToWorld()]);
    new MeshScene(child, camera, child.resources.insert(passSettings()));
    frames.show(VIEW.width, VIEW.height);
    const newFramesIn = (steps: number): number => {
        const before = frames.frameNumber;
        for (let step = 0; step < steps; step++) {
            child.step();
            frames.frameShown();
        }
        return frames.frameNumber - before;
    };
    newFramesIn(SETTLE_STEPS);
    const shown = (): readonly number[] => {
        const {bitmap: {width, height, rgba}, widthPx, heightPx} = frames.frame as HostedPictureFrame;
        return [widthPx, heightPx, Math.sign(width), Math.sign(height), Math.sign(rgba.length)];
    };
    return {frames, newFramesIn, shown};
}

const PICTURE_OF_THE_VIEW = [VIEW.width, VIEW.height, 1, 1, 1];
const PICTURE_OF_THE_OTHER_VIEW = [OTHER_VIEW.width, OTHER_VIEW.height, 1, 1, 1];

export function describeHostedStillMeshScenes(name: string, drawing: HostedDrawing): void {
    describe(name, () => {
        test("gives one picture", () => {
            const {frames, newFramesIn, shown} = shownScene(drawing);
            expect([frames.frameNumber, newFramesIn(STILL_STEPS), shown()]).toEqual([1, NO_FRAMES, PICTURE_OF_THE_VIEW]);
        });

        test("gives a new one for a view of another size, whether or not that changes the number of its cells or pixels", () => {
            for (const leastCells of [drawing.leastCells, {width: 40, height: 20}]) {
                const {frames, newFramesIn, shown} = shownScene({...drawing, leastCells});
                frames.show(OTHER_VIEW.width, OTHER_VIEW.height);
                expect([newFramesIn(SETTLE_STEPS), newFramesIn(STILL_STEPS), shown()]).toEqual([1, NO_FRAMES, PICTURE_OF_THE_OTHER_VIEW]);
            }
        });

        test("gives none while hidden, and a right one once it is shown again, at its old size or at another", () => {
            for (const [view, picture] of [[VIEW, PICTURE_OF_THE_VIEW], [OTHER_VIEW, PICTURE_OF_THE_OTHER_VIEW]] as const) {
                const {frames, newFramesIn, shown} = shownScene(drawing);
                frames.hide();
                expect(newFramesIn(STILL_STEPS)).toBe(NO_FRAMES);
                frames.show(view.width, view.height);
                newFramesIn(SETTLE_STEPS);
                expect([shown(), newFramesIn(STILL_STEPS)]).toEqual([picture, NO_FRAMES]);
            }
        });

        test("gives a new one once its picture is withdrawn, shown or hidden", () => {
            for (const hidden of [false, true]) {
                const {frames, newFramesIn, shown} = shownScene(drawing);
                if (hidden) frames.hide();
                newFramesIn(1);
                frames.withdraw();
                newFramesIn(1);
                frames.show(VIEW.width, VIEW.height);
                expect([newFramesIn(SETTLE_STEPS) <= 1, newFramesIn(STILL_STEPS), frames.frame !== undefined && shown()]).toEqual([true, NO_FRAMES, PICTURE_OF_THE_VIEW]);
            }
        });
    });
}
