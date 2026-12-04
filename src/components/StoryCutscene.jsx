import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useGameStore } from '../store/gameStore';
import { CAMPAIGN_LEVELS, READY_CHECKLIST } from '../utils/levels';

// 劇情過場：劇情（story）→ 資安小知識（intel）→ 打字前準備（ready）→ 開始遊戲
const SPEAKER = {
    '系統': { icon: '🖥️', color: 'text-amber-300', bar: 'border-amber-400/60' },
    '小鱻': { icon: '🐟', color: 'text-cyan-300', bar: 'border-cyan-400/60' },
    '阿凱老師': { icon: '👨‍🏫', color: 'text-emerald-300', bar: 'border-emerald-400/60' },
};
const speakerOf = (who) => SPEAKER[who] || { icon: '💬', color: 'text-gray-200', bar: 'border-gray-500/60' };

const PHASES = ['story', 'intel', 'ready'];
const PHASE_LABEL = { story: '任務劇情', intel: '資安小知識', ready: '打字前準備' };

const StoryCutscene = () => {
    const currentCampaignLevel = useGameStore((state) => state.currentCampaignLevel);
    const setGameState = useGameStore((state) => state.setGameState);
    const resetGame = useGameStore((state) => state.resetGame);

    const level = useMemo(() => CAMPAIGN_LEVELS.find(l => l.id === currentCampaignLevel) || null, [currentCampaignLevel]);
    const lines = level?.story || [];
    const levelNo = level ? CAMPAIGN_LEVELS.indexOf(level) + 1 : 0;

    const [phase, setPhase] = useState('story');
    const [lineIndex, setLineIndex] = useState(0);
    const [typed, setTyped] = useState(0); // 目前這句已打出的字數

    const startGame = useCallback(() => {
        resetGame();
        setGameState('PLAYING');
    }, [resetGame, setGameState]);

    // 沒有劇情資料就直接開始
    useEffect(() => {
        if (!level) startGame();
        setPhase('story');
        setLineIndex(0);
        setTyped(0);
    }, [level, startGame]);

    const currentText = lines[lineIndex]?.text || '';
    const isTyping = phase === 'story' && typed < Array.from(currentText).length;

    // 打字機效果：用字數切片，不會漏字
    useEffect(() => {
        if (!isTyping) return;
        const t = setTimeout(() => setTyped(n => n + 1), 38);
        return () => clearTimeout(t);
    }, [isTyping, typed]);

    const handleNext = useCallback(() => {
        if (phase === 'story') {
            if (isTyping) { setTyped(Array.from(currentText).length); return; }
            if (lineIndex < lines.length - 1) { setLineIndex(i => i + 1); setTyped(0); return; }
            setPhase('intel');
        } else if (phase === 'intel') {
            setPhase('ready');
        } else {
            startGame();
        }
    }, [phase, isTyping, currentText, lineIndex, lines.length, startGame]);

    // 空白鍵／Enter 前進
    useEffect(() => {
        const onKey = (e) => {
            if (e.key === ' ' || e.key === 'Enter') {
                e.preventDefault();
                if (!e.repeat) handleNext();
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [handleNext]);

    if (!level) return null;

    const nextLabel = phase === 'ready' ? '🚀 開始任務' : phase === 'intel' ? '我記住了，下一步' : (isTyping ? '顯示全文' : (lineIndex < lines.length - 1 ? '下一句' : '看資安小知識'));

    return (
        <div className="fixed inset-0 z-50 flex justify-center bg-gray-950 overflow-y-auto p-2 sm:p-8">
            {/* 掃描線背景 */}
            <div className="fixed inset-0 pointer-events-none bg-[linear-gradient(rgba(18,16,16,0)_50%,rgba(0,0,0,0.25)_50%)] bg-[length:100%_4px] opacity-60" aria-hidden="true"></div>

            <div className="relative z-10 w-full max-w-[min(1100px,94vw)] my-auto rounded-3xl border border-cyan-500/30 bg-gray-900/85 shadow-[0_0_40px_rgba(6,182,212,0.15)]">
                {/* 頁首：任務編號＋略過／關卡名稱／三段式步驟條 */}
                <div className="rounded-t-3xl px-4 sm:px-8 pt-4 pb-3 sm:pt-5 sm:pb-4 border-b border-cyan-500/20 bg-gray-950/60">
                    <div className="flex items-center justify-between gap-3">
                        <div className="text-cyan-400 text-sm sm:text-base font-bold tracking-wider">🛡️ 校園資安任務 {levelNo}／{CAMPAIGN_LEVELS.length}</div>
                        <button
                            onClick={startGame}
                            className="flex-shrink-0 whitespace-nowrap px-3 py-1 rounded-full text-sm text-gray-400 hover:text-white border border-gray-700 hover:border-gray-500 transition-colors"
                            title="略過說明，直接開始"
                        >
                            略過 ⏭
                        </button>
                    </div>
                    <h2 className="text-white text-[1.6rem] leading-tight sm:text-3xl font-bold mt-1.5">{level.name}</h2>
                    <ol className="mt-3 grid grid-cols-3 gap-2 sm:gap-3" aria-label="任務步驟">
                        {PHASES.map((p, i) => {
                            const cur = PHASES.indexOf(phase);
                            const state = i === cur ? 'now' : i < cur ? 'done' : 'todo';
                            return (
                                <li key={p} aria-current={state === 'now' ? 'step' : undefined}>
                                    <div className={`h-1.5 rounded-full transition-colors ${state === 'now' ? 'bg-cyan-400 shadow-[0_0_8px_rgba(34,211,238,0.7)]' : state === 'done' ? 'bg-cyan-700' : 'bg-gray-700'}`} />
                                    <div className={`mt-1.5 whitespace-nowrap text-xs sm:text-sm font-bold ${state === 'now' ? 'text-cyan-200' : state === 'done' ? 'text-cyan-600' : 'text-gray-500'}`}>
                                        {state === 'done' ? '✓' : i + 1} {PHASE_LABEL[p]}
                                    </div>
                                </li>
                            );
                        })}
                    </ol>
                </div>

                <div className="px-4 sm:px-8 py-5 sm:py-8 min-h-[300px] sm:min-h-[340px]">
                    {/* 1. 劇情對話 */}
                    {phase === 'story' && (
                        <div className="space-y-4 cursor-pointer" onClick={handleNext}>
                            {lines.slice(0, lineIndex + 1).map((line, i) => {
                                const sp = speakerOf(line.who);
                                const isCurrent = i === lineIndex;
                                const text = isCurrent ? Array.from(line.text).slice(0, typed).join('') : line.text;
                                return (
                                    <div key={i} className={`flex items-start gap-3 sm:gap-4 transition-opacity ${isCurrent ? 'opacity-100' : 'opacity-55'}`}>
                                        <div className="flex-shrink-0 w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-gray-800 border border-gray-700 flex items-center justify-center text-2xl sm:text-3xl" aria-hidden="true">{sp.icon}</div>
                                        <div className={`flex-1 min-w-0 border-l-4 ${sp.bar} pl-4`}>
                                            <div className={`font-bold text-base sm:text-lg ${sp.color}`}>{line.who}</div>
                                            <p className="text-gray-100 text-lg sm:text-xl leading-relaxed">
                                                {text}
                                                {isCurrent && isTyping && <span className="inline-block w-2 h-5 ml-1 align-middle bg-cyan-400 animate-pulse" />}
                                            </p>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}

                    {/* 2. 資安小知識 */}
                    {phase === 'intel' && (
                        <div className="animate-in fade-in duration-300">
                            <div className="flex items-center gap-3 mb-5">
                                <span className="text-4xl" aria-hidden="true">💡</span>
                                <h3 className="text-2xl sm:text-3xl font-bold text-yellow-300">{level.intel.title}</h3>
                            </div>
                            <ul className="grid gap-3 md:grid-cols-3">
                                {level.intel.points.map((pt, i) => (
                                    <li key={i} className="rounded-2xl border border-yellow-500/25 bg-yellow-500/5 p-4 sm:p-5">
                                        <div className="text-yellow-400 font-bold text-lg mb-1">重點 {i + 1}</div>
                                        <p className="text-gray-100 text-lg leading-relaxed">{pt}</p>
                                    </li>
                                ))}
                            </ul>
                            <div className="mt-6 rounded-2xl border-2 border-cyan-400/50 bg-cyan-500/10 px-5 py-4 text-center">
                                <span className="text-cyan-300 font-bold text-lg mr-2">🐟 小鱻口訣</span>
                                <span className="text-white font-bold text-xl sm:text-2xl">「{level.intel.motto}」</span>
                            </div>
                        </div>
                    )}

                    {/* 3. 打字前準備 */}
                    {phase === 'ready' && (
                        <div className="animate-in fade-in duration-300 grid gap-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] items-start">
                            <div>
                                <h3 className="text-2xl sm:text-3xl font-bold text-emerald-300 mb-4">⌨️ 開始前，先做好準備</h3>
                                <ul className="space-y-3">
                                    {READY_CHECKLIST.map((item, i) => (
                                        <li key={i} className="flex items-start gap-3 rounded-2xl border border-emerald-500/25 bg-emerald-500/5 px-4 py-3">
                                            <span className="text-2xl leading-none mt-0.5" aria-hidden="true">{item.icon}</span>
                                            <span className="text-gray-100 text-lg leading-relaxed">{item.text}</span>
                                        </li>
                                    ))}
                                </ul>
                            </div>
                            <div className="rounded-2xl border-2 border-pink-500/40 bg-pink-500/10 p-5 sm:p-6 text-center">
                                <div className="text-pink-300 font-bold text-lg">🎯 本關目標</div>
                                <div className="text-white font-bold text-2xl sm:text-3xl mt-2 leading-snug">{level.objectiveText}</div>
                                <div className="mt-4 text-gray-300 text-base">
                                    記住口訣：<span className="text-cyan-300 font-bold">「{level.intel.motto}」</span>
                                </div>
                                <div className="mt-5 flex justify-center gap-2" aria-hidden="true">
                                    {['F', 'J'].map(k => (
                                        <span key={k} className="w-14 h-14 rounded-xl border-2 border-emerald-400 bg-gray-950 text-emerald-300 text-2xl font-bold flex items-center justify-center shadow-[0_0_12px_rgba(16,185,129,0.4)]">
                                            {k}<span className="sr-only">鍵</span>
                                        </span>
                                    ))}
                                </div>
                                <div className="text-gray-400 text-sm mt-2">兩手食指放在 F、J 上</div>
                            </div>
                        </div>
                    )}
                </div>

                {/* 頁尾：下一步 */}
                <div className="rounded-b-3xl sticky bottom-0 z-10 flex items-center justify-between gap-3 px-4 sm:px-8 py-3 sm:py-4 border-t border-cyan-500/20 bg-gray-950/95 backdrop-blur">
                    <span className="hidden sm:inline text-gray-400 text-sm sm:text-base">按 <kbd className="px-2 py-0.5 rounded bg-gray-800 border border-gray-600 text-gray-200">空白鍵</kbd> 或點按鈕繼續</span>
                    <button
                        onClick={handleNext}
                        className={`w-full sm:w-auto px-6 sm:px-8 py-3 rounded-full font-bold text-lg sm:text-xl text-white transition-all hover:scale-105 active:scale-95 ${phase === 'ready' ? 'bg-emerald-600 hover:bg-emerald-500 shadow-[0_0_24px_rgba(16,185,129,0.5)]' : 'bg-cyan-600 hover:bg-cyan-500'}`}
                    >
                        {nextLabel}
                    </button>
                </div>
            </div>
        </div>
    );
};

export default StoryCutscene;
