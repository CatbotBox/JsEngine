import {describe, expect, test} from "../../../engine/testing/harness";
import {Color} from "../../../engine/rendering/color";
import {SpriteImage} from "../../../engine/rendering/2d/spriteImage";
import {TextColor} from "../../../engine/rendering/textColor";
import type {UiDrawList} from "../../../engine/ui/node/uiDrawList";
import {RecordingWorldViewSource} from "../../../engine/testing/worldViewScene";
import {builtInstances, drawListOf, edges, FAR_AWAY_UNITS} from "../testing/uiGpuBuilding";
import {decodedRgbOf} from "../testing/uiGpuReferenceRaster";
import type {DecodedUiGpuInstance} from "../testing/uiGpuReferenceRaster";
import {bitmapWorldViewFrame, gpuWorldViewBuilder, gpuWorldViewPainting} from "../testing/uiGpuWorldViews";
import type {GpuWorldViewPainting} from "../testing/uiGpuWorldViews";
import {UI_GPU_TEXTURE_MAX_SIDE_PX} from "./uiGpuBatches";
import {UI_GPU_FILL, UI_GPU_IMAGE, UI_GPU_WORLD_VIEW} from "./uiGpuInstances";
import {UiGpuWorldViewTexture} from "./uiGpuWorldViewTextures";

const VIEW_PX = {width: 80, height: 64};
const VIEW_EDGES = edges(16, 16, 96, 80);
const FRAME_EDGES = edges(16, 16, 56, 48);
const UNSCALED = 1, DOUBLED = 2;

interface Framed {
    readonly source: RecordingWorldViewSource;
    readonly painting: GpuWorldViewPainting;
}

function framed(frame: unknown, pixelScale: number = UNSCALED): Framed {
    const source = new RecordingWorldViewSource();
    if (frame !== undefined) source.present(frame);
    return {source, painting: gpuWorldViewPainting(source, pixelScale)};
}

function paintView(list: UiDrawList, {painting}: Pick<Framed, "painting">): void {
    list.paint(2, 1, 10, 4, painting.painter);
}

function instancesOf(view: Pick<Framed, "painting">, clipUnits: readonly [number, number, number, number] = [0, 0, FAR_AWAY_UNITS, FAR_AWAY_UNITS]): DecodedUiGpuInstance[] {
    return builtInstances(drawListOf(list => {
        list.clipTo(...clipUnits);
        paintView(list, view);
    }), gpuWorldViewBuilder());
}

describe("UiGpuInstanceBuilder world views", () => {
    test("a world view with a frame is one opaque instance over the frame's extent times its pixel scale from the view's corner, clipped to what shows of it, sampling a texture of the bitmap's size", () => {
        const view = framed(bitmapWorldViewFrame(40, 32, 2)), [instance, ...others] = instancesOf(view);
        expect([others, instance.kind, instance.rect, instance.clip, instance.textureSize, decodedRgbOf(instance.color), instance.color.a]).toEqual([[], UI_GPU_WORLD_VIEW, FRAME_EDGES, FRAME_EDGES, {x: 80, y: 64}, Color.WHITE, 1]);
        expect([view.source.shown, view.source.framesShown]).toEqual([VIEW_PX, 1]);
        const scaled = framed(bitmapWorldViewFrame(40, 32), DOUBLED), [stretched] = instancesOf(scaled);
        expect([stretched.rect, stretched.textureSize, scaled.source.shown]).toEqual([VIEW_EDGES, {x: 40, y: 32}, {width: 40, height: 32}]);
    });

    test("the view's clip and its area narrow only the instance clip, the rect keeping the frame's extent so its texels stay put", () => {
        const [clipped] = instancesOf(framed(bitmapWorldViewFrame(40, 32)), [0, 0, 5, 2]), [cropped] = instancesOf(framed(bitmapWorldViewFrame(200, 100)));
        expect([clipped.rect, clipped.clip, cropped.rect, cropped.clip]).toEqual([FRAME_EDGES, edges(16, 16, 40, 32), edges(16, 16, 216, 116), VIEW_EDGES]);
    });

    test("a view outside its clip or with a bitmap too big for a texture adds nothing yet still shows its source and its frame, one without a bitmap or a source shows no frame", () => {
        const frame = bitmapWorldViewFrame(40, 32), hidden = framed(frame), huge = framed(bitmapWorldViewFrame(UI_GPU_TEXTURE_MAX_SIDE_PX + 1, 32));
        const blank = framed(undefined), pixels = framed({widthPx: 40, heightPx: 32, rgba: new Uint8Array(40 * 32)});
        const added = [instancesOf(hidden, [20, 0, FAR_AWAY_UNITS, FAR_AWAY_UNITS]), instancesOf(huge), instancesOf(blank), instancesOf(pixels), instancesOf({painting: gpuWorldViewPainting(undefined)})];
        expect(added).toEqual([[], [], [], [], []]);
        expect([hidden, huge, blank, pixels].map(({source}) => [source.shown, source.framesShown])).toEqual([[VIEW_PX, 1], [VIEW_PX, 1], [VIEW_PX, 0], [VIEW_PX, 0]]);
    });

    test("each world view starts a batch with its view and frame as the texture, keeps its place in the draw list, and what is drawn after it stays after it", () => {
        const first = framed(bitmapWorldViewFrame(40, 32)), second = framed(first.source.frame), image = SpriteImage.solid(2, 2, Color.hex("#336699")), builder = gpuWorldViewBuilder();
        const kinds = builtInstances(drawListOf(list => {
            list.fillRect(0, 0, 4, 1, TextColor.BLUE);
            list.image(0, 0, image, Color.WHITE, 1);
            paintView(list, first);
            list.fillRect(2, 1, 4, 1, TextColor.RED);
            list.image(2, 1, image, Color.WHITE, 1);
            paintView(list, second);
        }), builder).map(({kind}) => kind);
        expect(kinds).toEqual([UI_GPU_FILL, UI_GPU_IMAGE, UI_GPU_WORLD_VIEW, UI_GPU_FILL, UI_GPU_IMAGE, UI_GPU_WORLD_VIEW]);
        const batches = Array.from({length: builder.batches.count}, (_, batch) => {
            const texture = builder.batches.textureOf(batch);
            return [builder.batches.firstInstanceOf(batch), texture instanceof UiGpuWorldViewTexture ? texture.view : texture];
        });
        expect(batches).toEqual([[0, image], [2, first.painting.view], [4, image], [5, second.painting.view]]);
    });
});
