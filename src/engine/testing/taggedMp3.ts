export enum FrameSizes {
    Plain = 3,
    Safe = 4,
}

export const MPEG_1_AT_44100_HZ: readonly number[] = [0xff, 0xfb, 0x90, 0x00];
export const MPEG_1_AT_48000_HZ: readonly number[] = [0xff, 0xfb, 0x94, 0x00];

const UTF_8 = 3;
const SAFE_BITS = 7;
const PLAIN_BITS = 8;
const SIZE_SHIFTS: readonly number[] = [3, 2, 1, 0];

function asciiOf(text: string): readonly number[] {
    return [...new TextEncoder().encode(text)];
}

function sizeBytes(size: number, bits: number): readonly number[] {
    return SIZE_SHIFTS.map(place => size >> place * bits & (1 << bits) - 1);
}

export function taggedMp3(texts: Readonly<Record<string, string>>, sizes: FrameSizes, audio: readonly number[] = MPEG_1_AT_44100_HZ): Uint8Array {
    const frames = Object.entries(texts).flatMap(([name, text]) => {
        const content = [UTF_8, ...asciiOf(`${name}\0${text}`)];
        return [...asciiOf("TXXX"), ...sizeBytes(content.length, sizes === FrameSizes.Safe ? SAFE_BITS : PLAIN_BITS), 0, 0, ...content];
    });
    return new Uint8Array([...asciiOf("ID3"), sizes, 0, 0, ...sizeBytes(frames.length, SAFE_BITS), ...frames, ...audio]);
}
