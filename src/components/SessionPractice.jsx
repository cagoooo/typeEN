import React, { useEffect, useRef, useState } from 'react';
import HandsHint from './HandsHint';
import { comparePractice } from '../utils/sessionPractice';

// Independent drill: no store writes, rewards, ranking, or persistence.
export default function SessionPractice({ letters, onExit }) {
    const [round, setRound] = useState(0);
    const [remaining, setRemaining] = useState(30);
    const [target, setTarget] = useState(letters[0]);
    const [done, setDone] = useState(false);
    const [results, setResults] = useState([[], []]);
    const data = useRef(null);

    useEffect(() => {
        const started = Date.now();
        const state = { started, index: 0, target: letters[0], deadline: started + 3000, results: [[], []], ended: false };
        data.current = state;
        setRemaining(30); setTarget(letters[0]); setDone(false); setResults([[], []]);
        const record = (hit, now) => {
            const half = now - started < 15000 ? 0 : 1;
            state.results[half].push({ letter: state.target, hit });
            state.index += 1;
            state.target = letters[state.index % letters.length];
            state.deadline = now + 3000;
            setTarget(state.target);
        };
        const tick = () => {
            const now = Date.now();
            if (now - started >= 30000) {
                state.ended = true;
                setRemaining(0); setResults(state.results.map(a => [...a])); setDone(true);
                return;
            }
            setRemaining(Math.ceil((30000 - (now - started)) / 1000));
            if (now >= state.deadline) record(false, now);
        };
        const key = e => {
            if (state.ended || e.repeat || e.isComposing || e.key === 'Process') return;
            const now = Date.now();
            if (now - started >= 30000) { tick(); return; }
            if (now >= state.deadline) { record(false, now); return; }
            if (e.key.toUpperCase() === state.target) record(true, now);
        };
        window.addEventListener('keydown', key);
        const timer = setInterval(tick, 100);
        return () => { state.ended = true; clearInterval(timer); window.removeEventListener('keydown', key); };
    }, [letters, round]);

    const [first, second] = results;
    const comparison = comparePractice(letters, first, second);
    const feedback = !comparison ? '你已經開始練習了！再練幾題，讓每個字母在前後兩段都多出現幾次，就能比較囉。' :
        comparison.second > comparison.first ? '後半段接對的比例提高了，繼續保持！' :
        comparison.second === comparison.first ? '前後兩段接對的比例一樣，穩穩練習！' : '後半段比較有挑戰，慢慢找鍵，再試一次！';
    return <div className="fixed inset-0 z-[160] overflow-y-auto bg-slate-950 p-5 text-center text-white font-sans">
        <h2 className="text-2xl font-bold">30 秒鍵盤補練</h2>
        <p className="mt-2">練習 {letters.join('、')}：看到字母就按鍵，每題有 3 秒。</p>
        <p className="text-sm text-slate-300">補練不計入成績、排行、獎勵或任務。</p>
        {!done ? <><p className="mt-5 text-xl">剩下 {remaining} 秒</p><p className="mt-4 text-7xl font-bold text-lime-300">{target}</p><HandsHint activeLetters={[{ char: target, yPos: 0 }]} /></> :
            <div className="mx-auto mt-6 max-w-md rounded-xl bg-slate-800 p-5">
                <p className="text-xl font-bold">{feedback}</p>
                <p className="mt-3 text-sm">{comparison ? `前 15 秒平均 ${Math.round(comparison.first * 100)}%；後 15 秒平均 ${Math.round(comparison.second * 100)}%。` : `前 15 秒完成 ${first.length} 題；後 15 秒完成 ${second.length} 題。`}</p>
                <p className="mt-2 text-sm text-slate-300">比較同一組字母的平均接對率，每個字母權重相同；時間到仍未完成的題目不計。</p>
                <button className="m-2 rounded-full bg-teal-600 px-5 py-2 font-bold" onClick={() => setRound(n => n + 1)}>同組再練 30 秒</button>
            </div>}
        <button className="mt-5 rounded-full bg-slate-600 px-5 py-2 font-bold" onClick={onExit}>回到結算</button>
    </div>;
}
