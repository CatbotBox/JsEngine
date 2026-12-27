import type {PictureCanvas} from "./pictureCanvas";
import {emptyMedalIcon, gemIcon, lockIcon, medalIcon} from "./iconPictures";
import {wordmark} from "./wordmarkPicture";

const PICTURES_DIRECTORY = "demo/marble/sprites/ui";
const WORDMARK_WIDTHS_PX: readonly number[] = [288, 480, 720];
const SMALL_ICON_PX: readonly number[] = [16, 26, 38];
const LARGE_MEDAL_PX: readonly number[] = [72, 108, 150, 208];
const MEDAL_PX: readonly number[] = [...SMALL_ICON_PX, ...LARGE_MEDAL_PX];

function write(name: string, sizes: readonly number[], draw: (size: number) => PictureCanvas): void {
    for (const size of sizes) {
        const picture = draw(size), file = `${PICTURES_DIRECTORY}/${name}${picture.widthPx}.png`;
        console.log(`wrote ${file} (${picture.widthPx}x${picture.heightPx}, ${picture.write(file)} bytes)`);
    }
}

write("wordmark", WORDMARK_WIDTHS_PX, wordmark);
write("medal", MEDAL_PX, medalIcon);
write("emptyMedal", MEDAL_PX, emptyMedalIcon);
write("gem", SMALL_ICON_PX, gemIcon);
write("lock", SMALL_ICON_PX, lockIcon);
