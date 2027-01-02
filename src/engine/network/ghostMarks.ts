const WORD_SHIFT = 5;
const LAST_BIT_OF_WORD = 31;
const NO_BITS = 0;
const LOWEST_BIT = 1;
const ALL_BITS = -1;
const GROWTH_FACTOR = 2;
const NO_WORDS = 0;

export const NO_MARK = -1;

export class GhostMarks {
    private words = new Int32Array(NO_WORDS);
    private wordCount = NO_WORDS;

    public clear(ghostCount: number): void {
        const needed = (ghostCount + LAST_BIT_OF_WORD) >>> WORD_SHIFT;
        if (needed > this.words.length) this.words = new Int32Array(needed * GROWTH_FACTOR);
        else this.words.fill(NO_BITS, 0, needed);
        this.wordCount = needed;
    }

    public mark(index: number): void {
        this.words[index >>> WORD_SHIFT] |= LOWEST_BIT << index;
    }

    public firstFrom(index: number): number {
        const words = this.words, wordCount = this.wordCount;
        let word = index >>> WORD_SHIFT;
        if (word >= wordCount) return NO_MARK;
        let bits = words[word] & (ALL_BITS << index);
        while (bits === NO_BITS) {
            if (++word === wordCount) return NO_MARK;
            bits = words[word];
        }
        return (word << WORD_SHIFT) + LAST_BIT_OF_WORD - Math.clz32(bits & -bits);
    }
}
