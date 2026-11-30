const INSERTION_SORT_MAX_COUNT = 32;
const HEAP_CHILDREN = 2;

function insertionSort(values: Int32Array, count: number): void {
    for (let i = 1; i < count; i++) {
        const value = values[i];
        let j = i - 1;
        while (j >= 0 && values[j] > value) {
            values[j + 1] = values[j];
            j--;
        }
        values[j + 1] = value;
    }
}

function siftDown(values: Int32Array, start: number, end: number): void {
    let parent = start;
    for (;;) {
        let child = parent * HEAP_CHILDREN + 1;
        if (child >= end) return;
        if (child + 1 < end && values[child] < values[child + 1]) child++;
        if (values[parent] >= values[child]) return;
        const value = values[parent];
        values[parent] = values[child];
        values[child] = value;
        parent = child;
    }
}

function heapSort(values: Int32Array, count: number): void {
    for (let start = (count >> 1) - 1; start >= 0; start--) siftDown(values, start, count);
    for (let end = count - 1; end > 0; end--) {
        const value = values[0];
        values[0] = values[end];
        values[end] = value;
        siftDown(values, 0, end);
    }
}

export function sortAscending(values: Int32Array, count: number): void {
    if (count <= INSERTION_SORT_MAX_COUNT) insertionSort(values, count);
    else heapSort(values, count);
}
