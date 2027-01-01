import type {TitleLogo} from "../../../demo/swarm/generated/resources";

const LETTER_GAP = " ";

export function fullLogoRow(logo: TitleLogo, row: number): string {
    return logo.letters.map(letter => letter.lines[row] ?? "").join(LETTER_GAP.repeat(logo.fullGapColumns)).trim();
}
