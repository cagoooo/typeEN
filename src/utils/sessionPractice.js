// Compare each selected letter with equal weight, only when both halves have
// at least two completed exposures per letter. Unfinished targets are excluded.
export function comparePractice(letters, first, second) {
    if (!letters.length || !letters.every(letter =>
        first.filter(x => x.letter === letter).length >= 2 &&
        second.filter(x => x.letter === letter).length >= 2)) return null;
    const rate = list => letters.reduce((sum, letter) => {
        const items = list.filter(x => x.letter === letter);
        return sum + items.filter(x => x.hit).length / items.length;
    }, 0) / letters.length;
    return { first: rate(first), second: rate(second) };
}
