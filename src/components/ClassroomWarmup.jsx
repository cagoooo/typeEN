import React, { useEffect, useState } from 'react';
import HandsHint from './HandsHint';

const STAGES = [
    { title: 'F／J 基準鍵', instruction: '摸摸 F、J 的凸點，左右食指放上去。按完讓手指回家。', letters: 'FJFJ' },
    { title: '中排練習', instruction: '跟著亮起的手指慢慢按，按完回到 F、J。', letters: 'ASDFGHJKL' },
    { title: '全鍵盤小挑戰', instruction: '找到上排和下排的字母，按完讓手指回到基準鍵。', letters: 'QUPZMN' },
];

export default function ClassroomWarmup({ onExit }) {
    const [started, setStarted] = useState(false);
    const [stageIndex, setStageIndex] = useState(0);
    const [position, setPosition] = useState(0);
    const stage = STAGES[stageIndex];
    const target = stage?.letters[position];
    const nextStage = () => { setStageIndex(n => n + 1); setPosition(0); };

    useEffect(() => {
        if (!started || !target) return;
        const key = e => {
            if (e.repeat || e.isComposing || e.key === 'Process') return;
            if (e.key.toUpperCase() !== target) return;
            if (position + 1 >= stage.letters.length) nextStage();
            else setPosition(n => n + 1);
        };
        window.addEventListener('keydown', key);
        return () => window.removeEventListener('keydown', key);
    }, [started, target, position, stage]);

    return <div className="fixed inset-0 z-[160] overflow-y-auto bg-slate-950 px-4 py-5 text-center text-white font-sans">
        <h2 className="text-2xl font-bold">鍵盤暖身</h2>
        {!started ? <div className="mx-auto mt-5 max-w-lg rounded-2xl bg-slate-800 p-5 text-left">
            <p>準備好鍵盤，切換英文輸入法，坐正並放鬆雙手。</p>
            <ol className="mt-3 list-decimal space-y-2 pl-5"><li>F／J 基準鍵：4 個鍵</li><li>中排練習：9 個鍵</li><li>全鍵盤小挑戰：6 個鍵</li></ol>
            <p className="mt-3">按完就進入下一階段，不用等倒數。也可以自行跳過。</p>
            <p className="mt-3 text-sm text-slate-300">暖身不計成績、排行、獎勵或任務；可以隨時結束。</p>
            <button className="mt-4 rounded-full bg-teal-600 px-5 py-2 font-bold" onClick={() => setStarted(true)}>開始暖身</button>
        </div> : stage ? <>
            <p className="mt-3 text-sm text-slate-300">第 {stageIndex + 1}／3 階段 · 已完成 {position}／{stage.letters.length} 個鍵</p>
            <h3 className="mt-3 text-xl font-bold text-teal-300">{stage.title}</h3>
            <p className="mx-auto mt-2 max-w-md">{stage.instruction}</p>
            <p className="mt-4 text-sm">請按這個鍵</p><p className="text-6xl font-bold text-lime-300">{target}</p>
            <p className="mt-2 text-sm text-teal-200">再按對 {stage.letters.length - position} 個鍵{stageIndex < 2 ? '就進入下一階段' : '就完成暖身'}！</p>
            <HandsHint activeLetters={[{char: target, yPos: 0}]} />
            <button className="relative z-20 mx-2 mt-4 rounded-full bg-teal-600 px-5 py-2 font-bold" onClick={nextStage}>{stageIndex < 2 ? `跳到${STAGES[stageIndex + 1].title}` : '結束這個挑戰'}</button>
        </> : <div className="mx-auto mt-6 max-w-md rounded-xl bg-slate-800 p-5"><h3 className="text-xl font-bold">暖身完成！</h3><p className="mt-2">雙手已經準備好了，回首頁選喜歡的遊戲吧！</p></div>}
        <button className="relative z-20 mt-5 rounded-full bg-slate-600 px-5 py-2 font-bold" onClick={onExit}>{stage && started ? '結束暖身，回首頁' : '回首頁'}</button>
    </div>;
}
