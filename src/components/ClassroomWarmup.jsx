import React, { useEffect, useState } from 'react';
import HandsHint from './HandsHint';

const STAGES = [
    { title: 'F／J 基準鍵', instruction: '摸摸 F、J 的凸點，左右食指放上去。按完讓手指回家。', letters: 'FJ', end: 60 },
    { title: '中排練習', instruction: '跟著亮起的手指慢慢按，按完回到 F、J。', letters: 'ASDFGHJKL', end: 180 },
    { title: '全鍵盤小挑戰', instruction: '找到畫面上的字母，按完讓手指回到基準鍵。', letters: 'QWERTYUIOPASDFGHJKLZXCVBNM', end: 300 },
];

export default function ClassroomWarmup({ onExit }) {
    const [started, setStarted] = useState(false);
    const [startedAt, setStartedAt] = useState(null);
    const [elapsed, setElapsed] = useState(0);
    const [position, setPosition] = useState(0);
    const stage = STAGES.find(item => elapsed < item.end);
    const target = stage ? stage.letters[position % stage.letters.length] : null;

    useEffect(() => {
        if (!started || !stage) return;
        const timer = setInterval(() => setElapsed(Math.min(300, Math.floor((Date.now() - startedAt) / 1000))), 250);
        return () => clearInterval(timer);
    }, [started, startedAt, Boolean(stage)]);
    useEffect(() => {
        if (!started || !target) return;
        const key = e => {
            if (e.repeat || e.isComposing || e.key === 'Process') return;
            if (e.key.toUpperCase() === target) setPosition(n => n + 1);
        };
        window.addEventListener('keydown', key);
        return () => window.removeEventListener('keydown', key);
    }, [started, target]);

    return <div className="fixed inset-0 z-[160] overflow-y-auto bg-slate-950 px-4 py-5 text-center text-white font-sans">
        <h2 className="text-2xl font-bold">五分鐘鍵盤暖身</h2>
        {!started ? <div className="mx-auto mt-5 max-w-lg rounded-2xl bg-slate-800 p-5 text-left">
            <p>準備好鍵盤，切換英文輸入法，坐正並放鬆雙手。</p>
            <ol className="mt-3 list-decimal space-y-2 pl-5"><li>1 分鐘：F／J 基準鍵</li><li>2 分鐘：中排練習</li><li>2 分鐘：全鍵盤小挑戰</li></ol>
            <p className="mt-3 text-sm text-slate-300">暖身不計成績、排行、獎勵或任務；可以隨時結束。</p>
            <button className="mt-4 rounded-full bg-teal-600 px-5 py-2 font-bold" onClick={() => { setStartedAt(Date.now()); setStarted(true); }}>開始暖身</button>
        </div> : stage ? <>
            <p className="mt-3 text-sm text-slate-300">第 {STAGES.indexOf(stage) + 1}／3 階段 · 全程剩下 {Math.floor((300-elapsed)/60)}:{String((300-elapsed)%60).padStart(2,'0')}</p>
            <h3 className="mt-3 text-xl font-bold text-teal-300">{stage.title}</h3>
            <p className="mx-auto mt-2 max-w-md">{stage.instruction}</p>
            <p className="mt-4 text-sm">請按這個鍵</p><p className="text-6xl font-bold text-lime-300">{target}</p>
            <HandsHint activeLetters={[{char: target, yPos: 0}]} />
        </> : <div className="mx-auto mt-6 max-w-md rounded-xl bg-slate-800 p-5"><h3 className="text-xl font-bold">暖身完成！</h3><p className="mt-2">雙手已經準備好了，回首頁選喜歡的遊戲吧！</p></div>}
        <button className="relative z-20 mt-5 rounded-full bg-slate-600 px-5 py-2 font-bold" onClick={onExit}>{stage && started ? '結束暖身，回首頁' : '回首頁'}</button>
    </div>;
}
