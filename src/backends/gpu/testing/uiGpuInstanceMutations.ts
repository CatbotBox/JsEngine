import {
    UI_GPU_CLIP_LEFT_TOP_WORD,
    UI_GPU_CLIP_RIGHT_BOTTOM_WORD,
    UI_GPU_COLOR_WORD,
    UI_GPU_INSTANCE_WORDS,
    UI_GPU_RECT_LEFT_TOP_WORD,
    UI_GPU_RECT_RIGHT_BOTTOM_WORD,
} from "../ui/uiGpuInstances";
import type {UiGpuEdges, UiGpuInstanceWords} from "./uiGpuReferenceRaster";

const HALVES_PER_WORD = 2;
const HIGH_HALF = 1;
const NEXT = 1;

function copied(instances: UiGpuInstanceWords): Uint32Array {
    return instances.words.slice(0, instances.count * UI_GPU_INSTANCE_WORDS);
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

export function withRect(instances: UiGpuInstanceWords, index: number, rect: UiGpuEdges): UiGpuInstanceWords {
    const changed = copied(instances);
    setEdges(changed, index, UI_GPU_RECT_LEFT_TOP_WORD, UI_GPU_RECT_RIGHT_BOTTOM_WORD, rect);
    return {...instances, words: changed};
}

export function withClip(instances: UiGpuInstanceWords, index: number, clip: UiGpuEdges): UiGpuInstanceWords {
    const changed = copied(instances);
    setEdges(changed, index, UI_GPU_CLIP_LEFT_TOP_WORD, UI_GPU_CLIP_RIGHT_BOTTOM_WORD, clip);
    return {...instances, words: changed};
}

export function withoutInstance(instances: UiGpuInstanceWords, index: number): UiGpuInstanceWords {
    const changed = copied(instances), count = instances.count - NEXT;
    changed.copyWithin(index * UI_GPU_INSTANCE_WORDS, (index + NEXT) * UI_GPU_INSTANCE_WORDS);
    const textures = instances.textures.filter((_, at) => at !== index);
    return {words: changed.subarray(0, count * UI_GPU_INSTANCE_WORDS), count, textures};
}

export function withSwappedInstances(instances: UiGpuInstanceWords, first: number, second: number): UiGpuInstanceWords {
    const changed = copied(instances);
    const firstWords = changed.slice(first * UI_GPU_INSTANCE_WORDS, (first + NEXT) * UI_GPU_INSTANCE_WORDS);
    changed.copyWithin(first * UI_GPU_INSTANCE_WORDS, second * UI_GPU_INSTANCE_WORDS, (second + NEXT) * UI_GPU_INSTANCE_WORDS);
    changed.set(firstWords, second * UI_GPU_INSTANCE_WORDS);
    const textures = [...instances.textures];
    [textures[first], textures[second]] = [textures[second], textures[first]];
    return {words: changed, count: instances.count, textures};
}

export function withColor(instances: UiGpuInstanceWords, index: number, color: number): UiGpuInstanceWords {
    const changed = copied(instances);
    changed[index * UI_GPU_INSTANCE_WORDS + UI_GPU_COLOR_WORD] = color;
    return {...instances, words: changed};
}
