import {
    UI_GPU_CLIP_LEFT_TOP_WORD,
    UI_GPU_CLIP_RIGHT_BOTTOM_WORD,
    UI_GPU_COLOR_WORD,
    UI_GPU_INSTANCE_WORDS,
    UI_GPU_RECT_LEFT_TOP_WORD,
    UI_GPU_RECT_RIGHT_BOTTOM_WORD,
} from "../ui/uiGpuInstances";
import type {UiGpuEdges} from "./uiGpuReferenceRaster";

export interface UiGpuInstanceWords {
    readonly words: Uint32Array;
    readonly count: number;
}

const HALVES_PER_WORD = 2;
const HIGH_HALF = 1;

function copied(words: Uint32Array, count: number): Uint32Array {
    return words.slice(0, count * UI_GPU_INSTANCE_WORDS);
}

function setEdges(words: Uint32Array, index: number, leftTopWord: number, rightBottomWord: number, edges: UiGpuEdges): void {
    const halves = new Int16Array(words.buffer, words.byteOffset, words.length * HALVES_PER_WORD);
    const leftTop = (index * UI_GPU_INSTANCE_WORDS + leftTopWord) * HALVES_PER_WORD;
    const rightBottom = (index * UI_GPU_INSTANCE_WORDS + rightBottomWord) * HALVES_PER_WORD;
    halves[leftTop] = edges.left;
    halves[leftTop + HIGH_HALF] = edges.top;
    halves[rightBottom] = edges.right;
    halves[rightBottom + HIGH_HALF] = edges.bottom;
}

export function withRect(words: Uint32Array, count: number, index: number, rect: UiGpuEdges): UiGpuInstanceWords {
    const changed = copied(words, count);
    setEdges(changed, index, UI_GPU_RECT_LEFT_TOP_WORD, UI_GPU_RECT_RIGHT_BOTTOM_WORD, rect);
    return {words: changed, count};
}

export function withClip(words: Uint32Array, count: number, index: number, clip: UiGpuEdges): UiGpuInstanceWords {
    const changed = copied(words, count);
    setEdges(changed, index, UI_GPU_CLIP_LEFT_TOP_WORD, UI_GPU_CLIP_RIGHT_BOTTOM_WORD, clip);
    return {words: changed, count};
}

export function withoutInstance(words: Uint32Array, count: number, index: number): UiGpuInstanceWords {
    const changed = copied(words, count);
    changed.copyWithin(index * UI_GPU_INSTANCE_WORDS, (index + 1) * UI_GPU_INSTANCE_WORDS);
    return {words: changed.subarray(0, (count - 1) * UI_GPU_INSTANCE_WORDS), count: count - 1};
}

export function withSwappedInstances(words: Uint32Array, count: number, first: number, second: number): UiGpuInstanceWords {
    const changed = copied(words, count);
    const firstWords = changed.slice(first * UI_GPU_INSTANCE_WORDS, (first + 1) * UI_GPU_INSTANCE_WORDS);
    changed.copyWithin(first * UI_GPU_INSTANCE_WORDS, second * UI_GPU_INSTANCE_WORDS, (second + 1) * UI_GPU_INSTANCE_WORDS);
    changed.set(firstWords, second * UI_GPU_INSTANCE_WORDS);
    return {words: changed, count};
}

export function withColor(words: Uint32Array, count: number, index: number, color: number): UiGpuInstanceWords {
    const changed = copied(words, count);
    changed[index * UI_GPU_INSTANCE_WORDS + UI_GPU_COLOR_WORD] = color;
    return {words: changed, count};
}
