const INSERTION_SORT_MAX_COUNT = 16;
const HEAP_CHILDREN = 2;

function precedes(items: Int32Array, distances: Float64Array, a: number, b: number): boolean {
    return distances[a] < distances[b] || (distances[a] === distances[b] && items[a] < items[b]);
}

function swap(items: Int32Array, distances: Float64Array, a: number, b: number): void {
    const item = items[a], distance = distances[a];
    items[a] = items[b];
    distances[a] = distances[b];
    items[b] = item;
    distances[b] = distance;
}

function insertionSort(items: Int32Array, distances: Float64Array, count: number): void {
    for (let i = 1; i < count; i++) {
        const item = items[i], distance = distances[i];
        let j = i - 1;
        while (j >= 0 && (distances[j] > distance || (distances[j] === distance && items[j] > item))) {
            items[j + 1] = items[j];
            distances[j + 1] = distances[j];
            j--;
        }
        items[j + 1] = item;
        distances[j + 1] = distance;
    }
}

function siftDown(items: Int32Array, distances: Float64Array, start: number, end: number): void {
    let parent = start;
    for (;;) {
        let child = parent * HEAP_CHILDREN + 1;
        if (child >= end) return;
        if (child + 1 < end && precedes(items, distances, child, child + 1)) child++;
        if (!precedes(items, distances, parent, child)) return;
        swap(items, distances, parent, child);
        parent = child;
    }
}

function heapSort(items: Int32Array, distances: Float64Array, count: number): void {
    for (let start = (count >> 1) - 1; start >= 0; start--) siftDown(items, distances, start, count);
    for (let end = count - 1; end > 0; end--) {
        swap(items, distances, 0, end);
        siftDown(items, distances, 0, end);
    }
}

export function sortByDistanceThenItem(items: Int32Array, distances: Float64Array, count: number): void {
    if (count <= INSERTION_SORT_MAX_COUNT) insertionSort(items, distances, count);
    else heapSort(items, distances, count);
}
