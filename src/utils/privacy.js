// 學生姓名去識別化：排行榜、公開分享頁只顯示遮罩後的名字
// 例：「30503江宸諒」→「305班 江O諒」、「王婕羽」→「王O羽」、「王明」→「王O」、「Chris」→「C***」、長名稱 →「國OO銷」
const CJK = /[㐀-鿿豈-﫿]/;

// 已經是遮罩格式（305班 江O諒、王O羽、王O、C***）就原樣回傳，避免重複遮罩
const MASKED = /^(\d{3}班 )?(?:[㐀-鿿豈-﫿](?:O+[㐀-鿿豈-﫿]?)?|[^\s]\*{1,3}|\d{3}班 ?同學)$/;

export const maskName = (raw, fallback = '特工') => {
    let s = String(raw || '').trim();
    if (!s) return fallback;
    // 已遮罩過的只把過長的 O 縮短（國OOOOOOOO銷 → 國OO銷）
    if (MASKED.test(s)) return s.replace(/O{3,}/g, 'OO');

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
        // 中間最多 2 個 O，避免看出名字長度（歐陽小明 → 歐OO明、很長的名稱 → 國OO銷）
        else masked = chars[0] + 'O'.repeat(Math.min(chars.length - 2, 2)) + chars[chars.length - 1];
    } else {
        // 英文或其他：留第一個字母
        masked = chars[0] + '*'.repeat(Math.min(Math.max(chars.length - 1, 1), 3));
    }
    return prefix + masked;
};
