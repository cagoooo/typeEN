// 學生姓名去識別化：排行榜、公開分享頁只顯示遮罩後的名字
// 例：「30503江宸諒」→「305班 江O諒」、「王婕羽」→「王O羽」、「王明」→「王O」、「Chris」→「C***」
const CJK = /[㐀-鿿豈-﫿]/;

export const maskName = (raw, fallback = '特工') => {
    let s = String(raw || '').trim();
    if (!s) return fallback;

    // 開頭的學號（班級 3 碼＋座號 2 碼）：只留班級，座號拿掉
    let prefix = '';
    const m = s.match(/^(\d{3,})[\s\-_.]*(.*)$/);
    if (m) {
        const digits = m[1];
        prefix = digits.length === 5 ? `${digits.slice(0, 3)}班 ` : '';
        s = m[2].trim();
        if (!s) return prefix ? `${prefix.trim()}同學` : fallback;
    }

    const chars = Array.from(s);
    let masked;
    if (CJK.test(s)) {
        if (chars.length === 1) masked = chars[0];
        else if (chars.length === 2) masked = `${chars[0]}O`;
        else masked = chars[0] + 'O'.repeat(chars.length - 2) + chars[chars.length - 1];
    } else {
        // 英文或其他：留第一個字母
        masked = chars[0] + '*'.repeat(Math.min(Math.max(chars.length - 1, 1), 3));
    }
    return prefix + masked;
};
