import {resizedSquare} from "../src/toolchain/build/squareImage";
import type {SquareImage} from "../src/toolchain/build/squareImage";
import type {IconDrawing} from "./appIconDrawing";

export function downsampledIcon(largePicture: () => SquareImage): IconDrawing {
    let drawnOrUndefined: SquareImage | undefined;
    return sizePx => resizedSquare(drawnOrUndefined ??= largePicture(), sizePx).rgba;
}
