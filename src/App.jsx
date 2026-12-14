import ClassroomWarmup from './components/ClassroomWarmup';
import SessionPractice from './components/SessionPractice';
import React, { useState, useEffect, useRef } from 'react';
import GameArea from './components/GameArea';
import Leaderboard from './components/Leaderboard';
import { useGameStore } from './store/gameStore';
import { Trophy, LogIn, LogOut, User as UserIcon, Award, ShoppingCart, Share2, Users, Fingerprint, Music, CircleDollarSign } from 'lucide-react';
import { subscribeToAuth, loginWithGoogle, logout, getUserProfile, syncStatsToCloud, syncAchievementsToCloud, upgradeToTeacher, joinClassUser, ensureUserDocument, incrementUserEffort, syncEconomyToCloud, getClassRecommendation } from './utils/userService';
import { getUserRank, invalidateLeaderboardCache } from './utils/leaderboardService';
import DailyBonusModal from './components/DailyBonusModal';
import DailyQuestsPanel from './components/DailyQuestsPanel';
import AchievementToast from './components/AchievementToast';
import AchievementDashboard from './components/AchievementDashboard';
import Shop from './components/Shop';
import TeacherDashboard from './components/TeacherDashboard';
import JoinClassModal from './components/JoinClassModal';
import SharedProfile from './components/SharedProfile';
import SharePreview from './components/SharePreview';
import ResultShareCard from './components/ResultShareCard';
import CampaignMap from './components/CampaignMap';
import StoryCutscene from './components/StoryCutscene';
import AdvancedModePicker from './components/AdvancedModePicker';
import { CAMPAIGN_LEVELS } from './utils/levels';
import { BGM_CHOICES, APPEARANCE_ITEMS, PRACTICE_SUBSETS } from './utils/constants';
import { encryptData, decryptData } from './utils/crypto';
import SiteFooter from './components/SiteFooter';

function App() {
    // Use individual selectors to prevent re-rendering every time the gameTime ticks
    const gameState = useGameStore(state => state.gameState);
    const setGameState = useGameStore(state => state.setGameState);
    const setMode = useGameStore(state => state.setMode);
    const resetGame = useGameStore(state => state.resetGame);

    const [gameResult, setGameResult] = useState(null);
    const [practiceLetters, setPracticeLetters] = useState(null);
    const [showLeaderboard, setShowLeaderboard] = useState(false);
    const [showAchievements, setShowAchievements] = useState(false);
    const [showShop, setShowShop] = useState(false);
    const [showTeacherDashboard, setShowTeacherDashboard] = useState(false);
    const [showJoinClassModal, setShowJoinClassModal] = useState(false);
    const [sharedUid, setSharedUid] = useState(null);
    const [showSharePreview, setShowSharePreview] = useState(false);
    const [toastMsg, setToastMsg] = useState(null);

    const showToast = (msg) => {
        setToastMsg(msg);
        setTimeout(() => setToastMsg(null), 3000);
    };

    const handleLogin = async () => {
        try {
            const loggedInUser = await loginWithGoogle();
            if (!loggedInUser) return; // App 內建瀏覽器已提醒，視為取消，不顯示登入成功
            showToast('登入成功！');
        } catch (error) {
            console.error("Login Error:", error);
            showToast('登入失敗或已取消');
        }
    };

    const handleLogout = async () => {
        try {
            await logout();
            showToast('已成功登出');
        } catch (error) {
            console.error("Logout Error:", error);
            showToast('登出失敗');
        }
    };
    // --- Teacher Long Press Logic ---
    const pressTimerRef = useRef(null);
    const [isTeacherPressing, setIsTeacherPressing] = useState(false);

    // Custom Modal States
    const [showTeacherPrompt, setShowTeacherPrompt] = useState(false);
    const [teacherCodeInput, setTeacherCodeInput] = useState('');
    const [showResultShare, setShowResultShare] = useState(false);

    const startTeacherPress = () => {
        if (!userProfile || userProfile.role === 'teacher') return;

        setIsTeacherPressing(true);

        // Trigger after exactly 3000ms
        pressTimerRef.current = setTimeout(() => {
            setIsTeacherPressing(false);
            triggerTeacherUpgrade();
        }, 3000);
    };

    const clearTeacherPress = () => {
        if (pressTimerRef.current) {
        }
        setIsTeacherPressing(false);
        if (pressTimerRef.current) {
            clearTimeout(pressTimerRef.current);
            pressTimerRef.current = null;
        }
    };

    const triggerTeacherUpgrade = () => {
        setTeacherCodeInput('');
        setShowTeacherPrompt(true);
    };

    const submitTeacherUpgrade = async () => {
        if (!teacherCodeInput.trim()) return;

        const success = await upgradeToTeacher(userProfile.uid, teacherCodeInput);
        if (success) {
            showToast('✅ 密碼正確！已為您開通導師專屬權限！');
            const updatedProfile = await getUserProfile(userProfile.uid);
            setUserProfile(updatedProfile);
            setShowTeacherPrompt(false);
        } else {
            showToast('❌ 驗證失敗，權限代碼錯誤。');
            setTeacherCodeInput('');
        }
    };

    const [bestStats, setBestStats] = useState({
        beginnerTime: 999, beginnerCombo: 0,
        advancedTime: 999, advancedCombo: 0,
        normalTime: 999, normalCombo: 0,
        endlessTime: 0, endlessCombo: 0,
        wordTime: 999, wordCombo: 0
    });

    const [showAdvancedPicker, setShowAdvancedPicker] = useState(false);

    // 0.6 — Class recommendation banner: { classId, className, mode, subsetId } | null
    // (the useEffect that populates this lives below `userProfile` to avoid TDZ)
    const [classRec, setClassRec] = useState(null);

    const handleStatsReset = () => {
        localStorage.removeItem('typeEN_stats');
        setBestStats({
            beginnerTime: 999, beginnerCombo: 0,
            advancedTime: 999, advancedCombo: 0,
            normalTime: 999, normalCombo: 0,
            endlessTime: 0, endlessCombo: 0,
            wordTime: 999, wordCombo: 0
        });
    };

    const userProfile = useGameStore(state => state.userProfile);
    const setUserProfile = useGameStore(state => state.setUserProfile);
    const equippedBgm = useGameStore(state => state.equippedBgm);
    const setEquippedBgm = useGameStore(state => state.setEquippedBgm);

    // 0.6 — Fetch the first non-empty recommendation across all joined classes once we have a profile.
    // Placed AFTER `userProfile` declaration to avoid a TDZ ReferenceError in the dep array.
    useEffect(() => {
        let cancelled = false;
        const run = async () => {
            const cls = userProfile?.joinedClasses || [];
            if (cls.length === 0) {
                setClassRec(null);
                return;
            }
            for (const classId of cls) {
                const rec = await getClassRecommendation(classId);
                if (cancelled) return;
                if (rec && rec.mode) {
                    setClassRec(rec);
                    return;
                }
            }
            setClassRec(null);
        };
        run();
        return () => { cancelled = true; };
    }, [userProfile?.uid, userProfile?.joinedClasses?.length]);

    // Initial auth listener
    useEffect(() => {
        const unsubscribe = subscribeToAuth(async (user) => {
            if (user) {
                // User is signed in - fetch latest profile from Firestore
                const profile = await getUserProfile(user.uid);
                // If Firestore profile exists, use it; otherwise keep cached until ensureUserDocument finishes
                if (profile) {
                    setUserProfile(profile);
                }
                useGameStore.getState().setAuthInitialized(true);

                // Ensure document exists (first-time login)
                await ensureUserDocument(user);

                // Re-fetch after ensuring document exists (in case it was just created)
                if (!profile) {
                    const freshProfile = await getUserProfile(user.uid);
                    setUserProfile(freshProfile);
                }

                // Check if there's a pending class code
                const pendingClassCode = sessionStorage.getItem('pendingClassCode');
                if (pendingClassCode) {
                    const result = await joinClassUser(user.uid, pendingClassCode);
                    if (result.success) {
                        showToast(result.message);
                        const updatedProfile = await getUserProfile(user.uid);
                        setUserProfile(updatedProfile);
                    } else {
                        showToast(result.message);
                    }
                    sessionStorage.removeItem('pendingClassCode');
                }

                // Sync local stats to cloud
                const savedLocal = localStorage.getItem('typeEN_stats');
                if (savedLocal) {
                    const localStats = decryptData(savedLocal);
                    if (localStats) {
                        const mergedStats = await syncStatsToCloud(user.uid, localStats);
                        if (mergedStats) {
                            setBestStats(mergedStats);
                            localStorage.setItem('typeEN_stats', encryptData(mergedStats));
                        }
                    }
                } else if (profile?.stats) {
                    setBestStats(profile.stats);
                    localStorage.setItem('typeEN_stats', encryptData(profile.stats));
                }

                // Load achievements
                if (profile?.achievements) {
                    useGameStore.getState().setUnlockedAchievements(profile.achievements);
                }

                // Load economy data (streak, quests)
                if (profile?.streak || profile?.dailyQuests) {
                    useGameStore.setState(state => ({
                        streak: profile.streak || state.streak,
                        dailyQuests: profile.dailyQuests || state.dailyQuests
                    }));
                }

                // Check daily login
                useGameStore.getState().checkDailyLogin();

                // Sync back to cloud just in case local had more recent streak data (e.g. guest joined)
                const stateAfterLogin = useGameStore.getState();
                syncEconomyToCloud(user.uid, {
                    streak: stateAfterLogin.streak,
                    dailyQuests: stateAfterLogin.dailyQuests
                });
            } else {
                // User is not signed in (or signed out)
                // Firebase Auth with browserLocalPersistence fires null only when truly signed out
                setUserProfile(null);
                useGameStore.getState().setUnlockedAchievements([]);
                useGameStore.getState().setAuthInitialized(true);

                // If NOT signed in but has pending code, prompt user
                const pendingClassCode = sessionStorage.getItem('pendingClassCode');
                if (pendingClassCode) {
                    showToast(`🔍偵測到班級代碼 ${pendingClassCode}，請點擊螢幕右上角登入以自動加入班級。`);
                }
            }
        });

        return () => unsubscribe();
    }, [setUserProfile]);

    const dailyQuests = useGameStore(state => state.dailyQuests);
    const streak = useGameStore(state => state.streak);

    // Sync dailyQuests and streak to cloud when they change (if logged in)
    useEffect(() => {
        if (userProfile?.uid) {
            syncEconomyToCloud(userProfile.uid, {
                streak,
                dailyQuests
            });
        }
    }, [dailyQuests, streak, userProfile?.uid]);

    useEffect(() => {
        // Check URL for shared profile
        const urlParams = new URLSearchParams(window.location.search);
        const uidParam = urlParams.get('uid');
        if (uidParam) {
            setSharedUid(uidParam);
            useGameStore.getState().setGameState('SHARED_PROFILE');
        }

        // Check URL for class code
        const classCodeParam = urlParams.get('classCode');
        if (classCodeParam) {
            sessionStorage.setItem('pendingClassCode', classCodeParam);
            // Clean URL gracefully
            const newUrl = window.location.pathname;
            window.history.replaceState({}, '', newUrl);
        }

        // Load high scores from local storage
        const saved = localStorage.getItem('typeEN_stats');
        if (saved) {
            const parsed = decryptData(saved);
            if (parsed) setBestStats(parsed);
        }
    }, []);

    const startGame = (mode, opts = {}) => {
        setPracticeLetters(null);
        setMode(mode);
        // ADVANCED can scope to a letter subset (row / finger group); other modes
        // always run on the full alphabet — clear any leftover subset from a prior run.
        if (mode === 'ADVANCED') {
            useGameStore.getState().setPracticeSubset(opts.subset || null, opts.subsetId || null);
        } else {
            useGameStore.getState().setPracticeSubset(null, null);
        }
        resetGame();
        setGameState('PLAYING');
        setGameResult(null);
    };


    const handleGameEnd = React.useCallback(async (isWin, extraData = {}) => {
        const state = useGameStore.getState();

        // Calculate earned coins first to include in result
        let earnedCoins = 0;
        const currentHour = new Date().getHours();
        const isFeverTime = currentHour === 16; // 16:00 - 17:00

        if (isWin || state.mode === 'ENDLESS') {
            earnedCoins = Math.floor(state.maxCombo / 2) + Math.floor(state.completedCount / 5);
            if (state.mode === 'ENDLESS') earnedCoins += Math.floor(state.gameTime / 10);

            // Fever Time 2x Bonus
            if (isFeverTime) earnedCoins *= 2;

            // Phase 6: Coin Booster
            if (state.activeBoosters && state.activeBoosters.endTime > Date.now()) {
                earnedCoins *= (state.activeBoosters.coinMultiplier || 1);
                // Consume booster after use
                useGameStore.setState({ activeBoosters: null });
            }

            if (earnedCoins > 0) {
                const currentCoins = state.coins || 0;
                state.setCoins(currentCoins + earnedCoins);
            }
        }

        // Update Daily Quests Progress
        state.updateQuestProgress('COMPLETED_GAME', 1, { mode: state.mode });
        state.updateQuestProgress('MAX_COMBO', state.maxCombo);

        // For accuracy, we need to pass the accuracy value. 
        // Assuming extraData.accuracy exists, else we calculate it roughly or skip.
        // Let's assume GameArea sends it now or we use 100% if isWin and no missed.
        const accuracy = extraData.accuracy || (isWin && Object.keys(extraData.missedLetters || {}).length === 0 ? 100 : 0);
        state.updateQuestProgress('ACCURACY', accuracy);

        const result = {
            isWin,
            time: state.gameTime,
            completed: state.completedCount,
            maxCombo: state.maxCombo,
            earnedCoins,
            missedLetters: extraData.missedLetters || {}
        };

        setGameResult(result);
        setGameState('END');

        // Trigger achievements check
        const unlocked = state.checkAchievements();

        // Fetch rank asynchronously and compare
        const modeKey = state.mode ? state.mode.toLowerCase() : 'normal';
        const previousBestRank = bestStats[`${modeKey}Rank`] || 999;
        const rank = await getUserRank(state.mode, state.gameTime);

        let rankChange = 0;
        let isNewBestRank = false;

        if (rank) {
            if (previousBestRank === 999 || rank < previousBestRank) {
                rankChange = previousBestRank === 999 ? 0 : previousBestRank - rank;
                isNewBestRank = true;
                // Note: we will update statsToSync later in the mode-specific blocks
            }
        }

        setGameResult(prev => ({
            ...prev,
            currentRank: rank,
            rankChange: rankChange,
            isNewBestRank: isNewBestRank
        }));

        // Save achievements to user profile if user is logged in
        if (unlocked.length > 0) {
            const currentUser = useGameStore.getState().userProfile;
            if (currentUser && currentUser.uid) {
                syncAchievementsToCloud(currentUser.uid, state.unlockedAchievements);
            }
        }

        let statsToSync = { ...bestStats };

        if (state.mode === 'BEGINNER') {
            let improved = false;
            // Time only updates when the player actually clears (isWin)
            if (result.isWin && result.time < (bestStats.beginnerTime || 999)) {
                statsToSync.beginnerTime = result.time;
                improved = true;
            }
            // Combo / completed count should be persisted even on a failed run so the
            // leaderboard can reflect progress for players who haven't fully cleared yet.
            if (result.maxCombo > (bestStats.beginnerCombo || 0)) {
                statsToSync.beginnerCombo = result.maxCombo;
                improved = true;
            }
            if (result.completed > (bestStats.beginnerCompleted || 0)) {
                statsToSync.beginnerCompleted = result.completed;
                improved = true;
            }
            if (improved) {
                if (isNewBestRank && result.isWin) statsToSync.beginnerRank = rank;
                setBestStats(statsToSync);
                localStorage.setItem('typeEN_stats', encryptData(statsToSync));
            }
        } else if (state.mode === 'NORMAL') {
            let improved = false;
            if (result.isWin && result.time < bestStats.normalTime) {
                statsToSync.normalTime = result.time;
                improved = true;
            }
            if (result.maxCombo > bestStats.normalCombo) {
                statsToSync.normalCombo = result.maxCombo;
                improved = true;
            }
            if (result.completed > (bestStats.normalCompleted || 0)) {
                statsToSync.normalCompleted = result.completed;
                improved = true;
            }
            if (improved) {
                if (isNewBestRank && result.isWin) statsToSync.normalRank = rank;
                setBestStats(statsToSync);
                localStorage.setItem('typeEN_stats', encryptData(statsToSync));
            }
        } else if (state.mode === 'ADVANCED') {
            // Always merge per-letter miss data into the cumulative map (used by
            // 0.3 personalized recommendation regardless of subset).
            state.mergeMissedLetters(extraData.missedLetters || {});

            const sub = state.practiceSubset;
            const subId = state.practiceSubsetId;
            const isFullRun = !sub || sub.length === 0;

            // Record the run summary so checkAchievements (called next tick) sees it.
            // "perfect" = full keyboard win without using the first-miss forgive.
            if (result.isWin) {
                state.recordAdvancedClear({
                    perfect: isFullRun && !extraData.firstMissUsed && Object.keys(extraData.missedLetters || {}).length === 0,
                    isFullKeyboard: isFullRun,
                    subsetId: subId
                });
                // 0.2 unlock the next step in the row ladder
                const UNLOCK_CHAIN = { home: 'top', top: 'bottom', bottom: 'index' };
                if (subId && UNLOCK_CHAIN[subId]) {
                    state.unlockAdvancedSubset(UNLOCK_CHAIN[subId]);
                }
            }

            // Only full-alphabet runs are eligible for the leaderboard; row/finger
            // drills are pure practice and don't update stats.
            if (isFullRun) {
                let improved = false;
                if (result.isWin && result.time < (bestStats.advancedTime || 999)) {
                    statsToSync.advancedTime = result.time;
                    improved = true;
                }
                if (result.maxCombo > (bestStats.advancedCombo || 0)) {
                    statsToSync.advancedCombo = result.maxCombo;
                    improved = true;
                }
                if (result.completed > (bestStats.advancedCompleted || 0)) {
                    statsToSync.advancedCompleted = result.completed;
                    improved = true;
                }
                if (improved) {
                    if (isNewBestRank && result.isWin) statsToSync.advancedRank = rank;
                    setBestStats(statsToSync);
                    localStorage.setItem('typeEN_stats', encryptData(statsToSync));
                }
            }
        } else if (state.mode === 'ENDLESS') {
            let improved = false;
            // Endless tracks MAX time survived
            if (result.time > bestStats.endlessTime) {
                statsToSync.endlessTime = result.time;
                statsToSync.endlessCompleted = result.completed;
                improved = true;
            }
            if (result.maxCombo > bestStats.endlessCombo) {
                statsToSync.endlessCombo = result.maxCombo;
                improved = true;
            }
            if (result.completed > (bestStats.endlessCompleted || 0)) {
                statsToSync.endlessCompleted = result.completed;
                improved = true;
            }
            if (improved) {
                if (isNewBestRank) statsToSync.endlessRank = rank;
                setBestStats(statsToSync);
                localStorage.setItem('typeEN_stats', encryptData(statsToSync));
            }
        } else if (state.mode === 'WORD') {
            let improved = false;
            if (result.isWin && result.time < (bestStats.wordTime || 999)) {
                statsToSync.wordTime = result.time;
                improved = true;
            }
            if (result.maxCombo > (bestStats.wordCombo || 0)) {
                statsToSync.wordCombo = result.maxCombo;
                improved = true;
            }
            if (result.completed > (bestStats.wordCompleted || 0)) {
                statsToSync.wordCompleted = result.completed;
                improved = true;
            }
            if (improved) {
                if (isNewBestRank && result.isWin) statsToSync.wordRank = rank;
                setBestStats(statsToSync);
                localStorage.setItem('typeEN_stats', encryptData(statsToSync));
            }
        } else if (state.mode === 'CAMPAIGN' && result.isWin) {
            const currentIdx = CAMPAIGN_LEVELS.findIndex(l => l.id === state.currentCampaignLevel);
            if (currentIdx !== -1 && currentIdx < CAMPAIGN_LEVELS.length - 1) {
                const nextLevelId = CAMPAIGN_LEVELS[currentIdx + 1].id;
                if (!state.campaignUnlocked.includes(nextLevelId)) {
                    state.setCampaignProgress([...state.campaignUnlocked, nextLevelId]);
                }
            }
        }

        // Sync to cloud if logged in (for updated stats or new coins)
        const currentUser = useGameStore.getState().userProfile;
        if (currentUser && currentUser.uid) {
            // Push updated stats
            const stateNow = useGameStore.getState();
            const mergedStats = await syncStatsToCloud(currentUser.uid, statsToSync);
            if (mergedStats) {
                setBestStats(mergedStats);
                localStorage.setItem('typeEN_stats', encryptData(mergedStats));
            }
            // The leaderboard might now be stale for this player's tab — drop the
            // cached copy so the next open pulls fresh data.
            invalidateLeaderboardCache(state.mode);
            // Log effort (play count and time)
            incrementUserEffort(currentUser.uid, result.time || 0);

            // Update coins directly 
            if (earnedCoins > 0) {
                import('firebase/firestore').then(({ doc, updateDoc }) => {
                    import('./utils/firebase').then(({ db }) => {
                        const userRef = doc(db, 'users', currentUser.uid);
                        updateDoc(userRef, { coins: stateNow.coins }).catch(e => console.error("Error updating coins", e));
                    });
                });
            }

            // Sync economy data (streak, quests)
            syncEconomyToCloud(currentUser.uid, {
                streak: stateNow.streak,
                dailyQuests: stateNow.dailyQuests
            });
        }
    }, [bestStats, setGameState]);

    return (
        <div className="w-full min-h-screen bg-gray-950 flex flex-col items-center font-sans overflow-x-hidden overflow-y-auto selection:bg-indigo-500/30">
            {/* CRT Overlay Effects */}
            <div className="crt-vignette"></div>
            <div className="crt-overlay"></div>
            <AchievementToast />
            <DailyBonusModal />

            {/* Campaign Map */}
            {gameState === 'CAMPAIGN_MAP' && <CampaignMap />}

            {/* Story Cutscene */}
            {gameState === 'STORY' && <StoryCutscene />}

            {/* Start Screen */}
            {gameState === 'START' && (
                <div className="min-h-screen w-full z-10 flex flex-col items-center justify-start bg-gray-900/90 backdrop-blur-sm py-5 sm:py-12 px-3 sm:px-6">
                    <div className="relative text-center p-4 sm:p-6 md:p-10 rounded-3xl border border-indigo-500/30 shadow-[0_0_50px_rgba(99,102,241,0.2)] bg-gray-950/80 z-10 w-full max-w-4xl lg:max-w-[min(1440px,94vw)] lg:p-12 lg:grid lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:gap-12 lg:items-center">
                        {/* 桌機左欄：標題、登入、模式按鈕 */}
                        <div className="min-w-0">
                        <h1 className="text-5xl md:text-7xl font-bold text-transparent bg-clip-text bg-gradient-to-r from-indigo-400 via-purple-400 to-pink-400 mb-6 lg:mb-8 lg:text-7xl xl:text-8xl 2xl:text-[6.5rem] font-['Press_Start_2P'] drop-shadow-[0_0_15px_rgba(168,85,247,0.5)] leading-tight">
                            NEON<br />TYPER
                        </h1>
                        <p className="text-xl lg:text-2xl lg:leading-relaxed text-gray-300 mb-6 lg:mb-8 max-w-md lg:max-w-xl mx-auto">
                            在霓虹字母落到底部前，使用正確的手指按下對應的英文字母鍵！
                        </p>

                        {/* User Profile Bar (Centered) */}
                        <div className="flex justify-center mb-8 z-20">
                            {userProfile ? (
                                <div className="flex items-center gap-4 bg-gray-950/80 p-3 rounded-full border border-indigo-500/30 shadow-[0_0_15px_rgba(99,102,241,0.2)] backdrop-blur-md relative overflow-hidden group/profile">
                                    {/* Long Press Progress Bar (CSS Animated) */}
                                    <div
                                        className={`absolute bottom-0 left-0 h-1 bg-gradient-to-r from-emerald-400 to-cyan-400 pointer-events-none transition-all ease-linear ${isTeacherPressing ? 'w-full duration-[3000ms]' : 'w-0 duration-[100ms]'
                                            }`}
                                    />
                                    <div
                                        className="flex items-center gap-3 pl-2 cursor-pointer select-none touch-none hover:bg-white/5 rounded-full transition-colors pr-2 py-1 -ml-2 -my-1"
                                        onMouseDown={startTeacherPress}
                                        onMouseUp={clearTeacherPress}
                                        onMouseLeave={clearTeacherPress}
                                        onTouchStart={startTeacherPress}
                                        onTouchEnd={clearTeacherPress}
                                        onTouchCancel={clearTeacherPress}
                                        onContextMenu={(e) => {
                                            if (isTeacherPressing) e.preventDefault();
                                        }}
                                        title={userProfile.role === 'teacher' ? '導師權限已開通' : '長按 3 秒解鎖隱藏功能'}
                                    >
                                        <div className={`relative flex items-center justify-center w-12 h-12 rounded-full overflow-hidden ${userProfile.appearance?.border && userProfile.appearance.border !== 'none' ? `border-${userProfile.appearance.border}` : 'border border-indigo-400'}`}>
                                            {userProfile.photoURL ? (
                                                <img src={userProfile.photoURL} alt="User avatar" draggable="false" className="w-full h-full object-cover select-none" />
                                            ) : (
                                                <div className="w-full h-full bg-indigo-900 flex items-center justify-center">
                                                    <span className="text-2xl">
                                                        {APPEARANCE_ITEMS.avatars.find(a => a.id === (userProfile.appearance?.avatar || 'default'))?.icon || '👤'}
                                                    </span>
                                                </div>
                                            )}
                                        </div>
                                        <div className="flex flex-col pr-2 hidden sm:flex text-left relative group">
                                            {userProfile.appearance?.title && (
                                                <span className="text-[10px] text-fuchsia-400 font-bold tracking-tighter -mb-1 opacity-80">
                                                    《{userProfile.appearance.title}》
                                                </span>
                                            )}
                                            <span className="text-white font-bold text-sm transition-colors flex items-center gap-1 group-hover:text-indigo-300">
                                                {userProfile.displayName || '特工'}
                                                {userProfile.role === 'teacher' && <span className="text-[10px] text-emerald-400 border border-emerald-500/50 bg-emerald-500/20 px-1 rounded ml-1">導師</span>}
                                            </span>
                                            <div className="flex items-center gap-1 text-xs font-['Orbitron'] text-yellow-400">
                                                <span>🪙 {userProfile.coins || 0}</span>
                                            </div>
                                        </div>
                                    </div>
                                    <div className="flex gap-2">
                                        {userProfile.role === 'teacher' && (
                                            <button
                                                onClick={() => setShowTeacherDashboard(true)}
                                                className="p-2 bg-emerald-500/20 hover:bg-emerald-500/40 text-emerald-400 rounded-full transition-colors"
                                                title="開啟導師專區"
                                            >
                                                <Users className="w-5 h-5" />
                                            </button>
                                        )}
                                        <button
                                            onClick={() => setShowJoinClassModal(true)}
                                            className="p-2 bg-yellow-500/20 hover:bg-yellow-500/40 text-yellow-500 rounded-full transition-colors"
                                            title="加入班級"
                                        >
                                            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 7a2 2 0 012 2m4 0a6 6 0 01-7.743 5.743L11 17H9v2H7v2H4a1 1 0 01-1-1v-2.586a1 1 0 01.293-.707l5.964-5.964A6 6 0 1121 9z" />
                                            </svg>
                                        </button>
                                        <button
                                            onClick={() => setShowSharePreview(true)}
                                            className="p-2 bg-indigo-500/20 hover:bg-indigo-500/40 text-indigo-400 rounded-full transition-colors"
                                            title="分享我的成績"
                                        >
                                            <Share2 className="w-5 h-5" />
                                        </button>
                                        <button
                                            onClick={handleLogout}
                                            className="p-2 bg-red-500/20 hover:bg-red-500/40 text-red-400 rounded-full transition-colors"
                                            title="登出"
                                        >
                                            <LogOut className="w-5 h-5" />
                                        </button>
                                    </div>
                                </div>
                            ) : (
                                <button
                                    onClick={handleLogin}
                                    className="flex items-center gap-2 px-6 py-3 lg:px-8 lg:py-4 lg:text-xl bg-white hover:bg-gray-100 text-gray-900 font-bold rounded-full shadow-[0_0_20px_rgba(255,255,255,0.2)] transition-all hover:scale-105"
                                >
                                    <svg className="w-5 h-5" viewBox="0 0 24 24">
                                        <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                                        <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                                        <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
                                        <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
                                        <path fill="none" d="M1 1h22v22H1z" />
                                    </svg>
                                    登入同步紀錄
                                </button>
                            )}


                        </div>

                        {/* BGM Selector */}
                        <div className="flex justify-center items-center mb-8">
                            <div className="flex items-center gap-2 bg-gray-950/60 py-2 px-4 rounded-full border border-pink-500/30 shadow-[0_0_15px_rgba(236,72,153,0.15)] hover:border-pink-500/60 transition-colors">
                                <Music className="w-5 h-5 text-pink-400" />
                                <select
                                    value={equippedBgm}
                                    onChange={(e) => setEquippedBgm(e.target.value)}
                                    className="bg-transparent text-pink-300 font-bold outline-none cursor-pointer text-sm md:text-base lg:text-lg appearance-none pr-2"
                                >
                                    {BGM_CHOICES.map(bgm => (
                                        <option key={bgm.id} value={bgm.id} className="bg-gray-900 text-pink-300">{bgm.name}</option>
                                    ))}
                                </select>
                            </div>
                        </div>

                        {/* 0.6 — Class teacher's weekly recommendation banner */}
                        {classRec && classRec.mode && (() => {
                            const labelOf = {
                                BEGINNER: '初學者模式',
                                ADVANCED: '進階模式',
                                NORMAL: '一般模式',
                                WORD: '單字挑戰',
                                ENDLESS: '無盡生存'
                            }[classRec.mode] || classRec.mode;
                            const subsetMeta = classRec.subsetId ? PRACTICE_SUBSETS.find(p => p.id === classRec.subsetId) : null;
                            const onLaunch = () => {
                                if (classRec.mode === 'ADVANCED') {
                                    if (subsetMeta) {
                                        startGame('ADVANCED', { subset: subsetMeta.letters, subsetId: subsetMeta.id });
                                    } else {
                                        setShowAdvancedPicker(true);
                                    }
                                } else {
                                    startGame(classRec.mode);
                                }
                            };
                            return (
                                <div className="max-w-2xl mx-auto mb-4 px-4 py-3 rounded-xl border border-teal-400/40 bg-gradient-to-r from-teal-500/15 to-cyan-500/10 flex items-center justify-between gap-3 shadow-[0_0_20px_rgba(20,184,166,0.15)]">
                                    <div className="text-sm text-teal-100 font-sans min-w-0">
                                        <span className="font-bold mr-1">📣 {classRec.className} 老師本週推薦：</span>
                                        <span className="text-white font-bold">{labelOf}</span>
                                        {subsetMeta && <span className="text-teal-200">（{subsetMeta.label}）</span>}
                                    </div>
                                    <button
                                        onClick={onLaunch}
                                        className="px-3 py-1.5 bg-teal-600 hover:bg-teal-500 text-white text-sm font-bold rounded-full whitespace-nowrap"
                                    >
                                        立即開始
                                    </button>
                                </div>
                            );
                        })()}

                        <div className="grid grid-cols-2 md:grid-cols-3 gap-3 sm:gap-4 max-w-2xl mx-auto lg:grid-cols-2 xl:grid-cols-3 lg:max-w-none">
                            <button
                                onClick={() => setGameState('WARMUP')}
                                className="col-span-2 md:col-span-3 lg:col-span-2 xl:col-span-3 w-full rounded-2xl border border-teal-400 bg-teal-950 px-4 py-3 font-bold text-teal-100 hover:bg-teal-800"
                            >
                                五分鐘鍵盤暖身
                            </button>
                            <button
                                onClick={() => setGameState('CAMPAIGN_MAP')}
                                className="px-3 sm:px-8 py-3.5 sm:py-3 bg-cyan-600 hover:bg-cyan-500 text-white font-bold rounded-2xl text-lg sm:text-xl transition-all duration-300 hover:scale-105 hover:shadow-[0_0_30px_rgba(6,182,212,0.6)] active:scale-95 tracking-wider w-full lg:py-5 lg:text-2xl lg:rounded-2xl"
                            >
                                劇情戰役
                            </button>
                            <button
                                onClick={() => startGame('BEGINNER')}
                                className="px-3 sm:px-8 py-3.5 sm:py-3 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-2xl text-lg sm:text-xl transition-all duration-300 hover:scale-105 hover:shadow-[0_0_30px_rgba(16,185,129,0.6)] active:scale-95 tracking-wider w-full lg:py-5 lg:text-2xl lg:rounded-2xl"
                            >
                                初學者模式
                            </button>
                            <button
                                onClick={() => setShowAdvancedPicker(true)}
                                className="px-3 sm:px-8 py-3.5 sm:py-3 bg-teal-600 hover:bg-teal-500 text-white font-bold rounded-2xl text-lg sm:text-xl transition-all duration-300 hover:scale-105 hover:shadow-[0_0_30px_rgba(20,184,166,0.6)] active:scale-95 tracking-wider w-full lg:py-5 lg:text-2xl lg:rounded-2xl"
                            >
                                進階模式
                            </button>
                            <button
                                onClick={() => startGame('NORMAL')}
                                className="px-3 sm:px-8 py-3.5 sm:py-3 bg-indigo-600 hover:bg-indigo-500 text-white font-bold rounded-2xl text-lg sm:text-xl transition-all duration-300 hover:scale-105 hover:shadow-[0_0_30px_rgba(99,102,241,0.6)] active:scale-95 tracking-wider w-full lg:py-5 lg:text-2xl lg:rounded-2xl"
                            >
                                一般模式
                            </button>
                            <button
                                onClick={() => startGame('ENDLESS')}
                                className="px-3 sm:px-8 py-3.5 sm:py-3 bg-purple-600 hover:bg-purple-500 text-white font-bold rounded-2xl text-lg sm:text-xl transition-all duration-300 hover:scale-105 hover:shadow-[0_0_30px_rgba(168,85,247,0.6)] active:scale-95 tracking-wider w-full lg:py-5 lg:text-2xl lg:rounded-2xl"
                            >
                                無盡生存
                            </button>
                            <button
                                onClick={() => startGame('WORD')}
                                className="px-3 sm:px-8 py-3.5 sm:py-3 bg-yellow-600 hover:bg-yellow-500 text-white font-bold rounded-2xl text-lg sm:text-xl transition-all duration-300 hover:scale-105 hover:shadow-[0_0_30px_rgba(234,179,8,0.6)] active:scale-95 tracking-wider w-full lg:py-5 lg:text-2xl lg:rounded-2xl"
                            >
                                單字挑戰
                            </button>
                        </div>
                        </div>

                        {/* 桌機右欄：排行榜／成就／商城、最佳紀錄、每日任務 */}
                        <div className="min-w-0">
                        <div className="mt-8 lg:mt-0 flex justify-center gap-4 flex-wrap lg:grid lg:grid-cols-1 lg:gap-3">
                            <button
                                onClick={() => setShowLeaderboard(true)}
                                className="flex items-center gap-2 px-6 py-2 lg:py-3 lg:text-xl lg:justify-center border-2 border-yellow-500/50 bg-yellow-500/10 hover:bg-yellow-500/20 text-yellow-400 font-bold rounded-full text-lg transition-all duration-300 hover:scale-105 shadow-[0_0_15px_rgba(250,204,21,0.2)] hover:shadow-[0_0_25px_rgba(250,204,21,0.5)] cursor-pointer"
                            >
                                <Trophy className="w-5 h-5" /> 全球英雄榜 (Leaderboard)
                            </button>
                            <button
                                onClick={() => setShowAchievements(true)}
                                className="flex items-center gap-2 px-6 py-2 lg:py-3 lg:text-xl lg:justify-center border-2 border-indigo-500/50 bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-400 font-bold rounded-full text-lg transition-all duration-300 hover:scale-105 shadow-[0_0_15px_rgba(99,102,241,0.2)] hover:shadow-[0_0_25px_rgba(99,102,241,0.5)] cursor-pointer"
                            >
                                <Award className="w-5 h-5" /> 成就大廳 (Achievements)
                            </button>
                            <button
                                onClick={() => setShowShop(true)}
                                className="flex items-center gap-2 px-6 py-2 lg:py-3 lg:text-xl lg:justify-center border-2 border-fuchsia-500/50 bg-fuchsia-500/10 hover:bg-fuchsia-500/20 text-fuchsia-400 font-bold rounded-full text-lg transition-all duration-300 hover:scale-105 shadow-[0_0_15px_rgba(217,70,239,0.2)] hover:shadow-[0_0_25px_rgba(217,70,239,0.5)] cursor-pointer"
                            >
                                <ShoppingCart className="w-5 h-5" /> 霓虹商城 (Shop)
                            </button>
                        </div>
                        <div className="mt-8 pt-6 border-t border-gray-800 text-gray-400 grid grid-cols-2 gap-6 lg:gap-3 text-sm lg:text-lg text-center">
                            <div className="flex flex-col items-center gap-2 lg:rounded-2xl lg:border lg:border-gray-800 lg:bg-gray-900/60 lg:py-4">
                                <span className="text-emerald-400 font-bold">[初學者]</span>
                                <div className="space-x-3">
                                    <span>🏆 <span className="text-emerald-300 font-bold">{(!bestStats.beginnerTime || bestStats.beginnerTime === 999) ? '--' : `${bestStats.beginnerTime} s`}</span></span>
                                    <span>🔥 <span className="text-orange-400 font-bold">{bestStats.beginnerCombo || 0}</span></span>
                                </div>
                            </div>
                            <div className="flex flex-col items-center gap-2 lg:rounded-2xl lg:border lg:border-gray-800 lg:bg-gray-900/60 lg:py-4">
                                <span className="text-indigo-400 font-bold">[一般模式]</span>
                                <div className="space-x-3">
                                    <span>🏆 <span className="text-indigo-300 font-bold">{bestStats.normalTime === 999 ? '--' : `${bestStats.normalTime} s`}</span></span>
                                    <span>🔥 <span className="text-orange-400 font-bold">{bestStats.normalCombo}</span></span>
                                </div>
                            </div>
                            <div className="flex flex-col items-center gap-2 lg:rounded-2xl lg:border lg:border-gray-800 lg:bg-gray-900/60 lg:py-4">
                                <span className="text-purple-400 font-bold">[無盡生存]</span>
                                <div className="space-x-3">
                                    <span>🏆 存活 <span className="text-purple-300 font-bold">{bestStats.endlessTime}s</span></span>
                                    <span>🔥 <span className="text-orange-400 font-bold">{bestStats.endlessCombo}</span></span>
                                </div>
                            </div>
                            <div className="flex flex-col items-center gap-2 lg:rounded-2xl lg:border lg:border-gray-800 lg:bg-gray-900/60 lg:py-4">
                                <span className="text-yellow-400 font-bold">[單字挑戰]</span>
                                <div className="space-x-3">
                                    <span>🏆 <span className="text-yellow-300 font-bold">{(!bestStats.wordTime || bestStats.wordTime === 999) ? '--' : `${bestStats.wordTime} s`}</span></span>
                                    <span>🔥 <span className="text-orange-400 font-bold">{bestStats.wordCombo || 0}</span></span>
                                </div>
                            </div>
                        </div>

                        {/* Daily Quests Section */}
                        <div className="mt-8 w-full max-w-lg mx-auto mb-10 lg:max-w-none lg:mt-6 lg:mb-0">
                            <DailyQuestsPanel />
                        </div>
                        </div>
                    </div>

                    {/* v1.3.1: 網站頁尾（作者署名連阿凱老師教育科技創新專區） */}
                    <SiteFooter />
                </div>
            )}

            {gameState === 'WARMUP' && <ClassroomWarmup onExit={() => setGameState('START')} />}

            {/* Game Engine */}
            {gameState === 'PLAYING' && (
                <div className="fixed inset-0 z-40 bg-gray-950">
                    <GameArea onGameEnd={handleGameEnd} />
                </div>
            )}

            {gameState === 'PRACTICE' && practiceLetters && (
                <SessionPractice letters={practiceLetters} onExit={() => { setPracticeLetters(null); setGameState('END'); }} />
            )}

            {/* End Screen */}
            {gameState === 'END' && gameResult && (
                <div className="fixed inset-0 z-50 flex flex-col items-center overflow-y-auto bg-gray-900/90 backdrop-blur-sm">
                    <div className="relative w-full max-w-2xl text-center p-4 sm:p-10 rounded-3xl border border-white/20 shadow-[0_0_50px_rgba(255,255,255,0.1)] bg-gray-950/80 z-10">
                        {(() => {
                            const letters = Object.entries(gameResult.missedLetters || {})
                                .filter(([letter, count]) => /^[A-Z]$/.test(letter) && count > 0)
                                .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
                                .slice(0, 3).map(([letter]) => letter);
                            return <div className="mb-5 rounded-xl bg-teal-950 p-4 text-left text-white">
                                <p className="font-bold">本局最常漏接的字母</p>
                                {letters.length ? <><p className="text-2xl tracking-widest">{letters.join('　')}</p>
                                    <p className="text-sm">只計算掉落的英文字母，不包含按錯的鍵。</p>
                                    <button className="mt-2 rounded-full bg-teal-600 px-4 py-2 font-bold" onClick={() => { setPracticeLetters(letters); setGameState('PRACTICE'); }}>用這幾個鍵再練 30 秒</button></> :
                                    <p>{Object.keys(gameResult.missedLetters || {}).length ? '這局的資料不足以列出英文字母。' : '這局沒有記錄到英文字母漏接。'}</p>}
                            </div>;
                        })()}
                        {gameResult.isWin ? (
                            <h2 className="text-4xl md:text-5xl font-bold text-green-400 mb-8 drop-shadow-[0_0_15px_rgba(74,222,128,0.5)] leading-relaxed tracking-wider">
                                闖關成功！
                            </h2>
                        ) : (
                            <h2 className="text-4xl md:text-5xl font-bold text-red-500 mb-8 drop-shadow-[0_0_15px_rgba(239,68,68,0.5)] leading-relaxed tracking-wider">
                                遊戲結束
                            </h2>
                        )}

                        {/* 進階模式練習範圍：提醒只有全鍵盤會上英雄榜 */}
                        {useGameStore.getState().mode === 'ADVANCED' && (useGameStore.getState().practiceSubset || []).length > 0 && (() => {
                            const sid = useGameStore.getState().practiceSubsetId;
                            const label = PRACTICE_SUBSETS.find(p => p.id === sid)?.label || '弱點補強';
                            return (
                                <div className="mb-6 max-w-xl mx-auto rounded-2xl border border-yellow-400/40 bg-yellow-500/10 px-5 py-4 text-left">
                                    <p className="text-yellow-200 text-base md:text-lg leading-relaxed">
                                        這次是「<span className="font-bold">{label}</span>」練習，成績<span className="font-bold">不會</span>登上英雄榜。練熟了，就挑戰 26 個字母的全鍵盤吧！
                                    </p>
                                    <button
                                        onClick={() => startGame('ADVANCED')}
                                        className="mt-3 px-5 py-2 bg-yellow-500 hover:bg-yellow-400 text-gray-900 font-bold rounded-full transition-all hover:scale-105 active:scale-95"
                                    >
                                        🏆 挑戰進階・全鍵盤（上英雄榜）
                                    </button>
                                </div>
                            );
                        })()}

                        {/* 劇情戰役：任務回報（資安重點複習） */}
                        {useGameStore.getState().mode === 'CAMPAIGN' && (() => {
                            const lv = CAMPAIGN_LEVELS.find(l => l.id === useGameStore.getState().currentCampaignLevel);
                            if (!lv || !lv.intel) return null;
                            return (
                                <div className="mb-6 max-w-xl mx-auto text-left rounded-2xl border border-cyan-400/40 bg-cyan-500/10 px-5 py-4">
                                    <div className="text-cyan-300 font-bold text-lg mb-2">🐟 小鱻的任務回報</div>
                                    {gameResult.isWin ? (
                                        (lv.debrief || []).map((t, i) => <p key={i} className="text-gray-100 text-base md:text-lg leading-relaxed">{t}</p>)
                                    ) : (
                                        <p className="text-gray-100 text-base md:text-lg leading-relaxed">差一點點！手指放回 F、J，再挑戰一次。別忘了口訣：<span className="text-cyan-300 font-bold">「{lv.intel.motto}」</span></p>
                                    )}
                                </div>
                            );
                        })()}

                        <div className="bg-gray-800/50 backdrop-blur-sm border border-fuchsia-500/20 rounded-3xl p-8 mb-8">
                            <div className="text-xl text-gray-300 mb-8 space-y-4 font-['Orbitron']">
                                <div className="flex justify-between items-center border-b border-gray-700/50 pb-2">
                                    <span>完成進度:</span>
                                    <span className="text-white font-bold">{gameResult.completed} {(() => {
                                        const m = useGameStore.getState().mode;
                                        if (m === 'ENDLESS') return '';
                                        if (m === 'WORD') return '/ 10';
                                        if (m === 'ADVANCED') {
                                            const sub = useGameStore.getState().practiceSubset;
                                            return `/ ${(sub && sub.length > 0) ? sub.length : 26}`;
                                        }
                                        return '/ 26';
                                    })()}</span>
                                </div>

                                {gameResult.isWin && (
                                    <div className="flex justify-between items-center border-b border-gray-700/50 pb-2">
                                        <span>通關時間:</span>
                                        <span className="text-white font-bold">{gameResult.time} 秒</span>
                                    </div>
                                )}

                                <div className="flex justify-between items-center border-b border-gray-700/50 pb-2">
                                    <span>最高連擊:</span>
                                    <span className="text-orange-400 font-bold">{gameResult.maxCombo}</span>
                                </div>

                                {gameResult.earnedCoins > 0 && (
                                    <div className="flex justify-between items-center py-4 px-6 bg-yellow-400/10 border-2 border-yellow-400/50 rounded-2xl animate-pulse shadow-[0_0_20px_rgba(250,204,21,0.2)]">
                                        <span className="text-yellow-400 font-bold text-2xl flex items-center gap-2">
                                            <CircleDollarSign className="w-8 h-8 text-yellow-400" />
                                            獎勵金幣:
                                        </span>
                                        <span className="text-yellow-400 font-black text-4xl drop-shadow-[0_0_10px_rgba(250,204,21,0.5)]">
                                            +{gameResult.earnedCoins}
                                        </span>
                                    </div>
                                )}

                                {gameResult.currentRank && (
                                    <div className="flex flex-col gap-2 pt-4 border-t border-gray-700/50 mt-4">
                                        <div className="flex justify-between items-center">
                                            <span className="text-emerald-400 font-bold text-lg">目前排行:</span>
                                            <span className="text-emerald-400 font-bold text-2xl">第 {gameResult.currentRank} 名</span>
                                        </div>
                                        {gameResult.isNewBestRank && (
                                            <div className="flex justify-center items-center gap-2 py-2 px-4 bg-emerald-500/20 border border-emerald-500/50 rounded-full animate-bounce mt-2">
                                                <Trophy className="w-5 h-5 text-yellow-400" />
                                                <span className="text-emerald-300 font-black text-lg">
                                                    {gameResult.rankChange > 0 ? `排名上升了 ${gameResult.rankChange} 名！` : '創下新紀錄！'}
                                                </span>
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>
                        </div>

                        {useGameStore.getState().mode === 'BEGINNER' && gameResult.isWin && (
                            <div className="mt-6 mb-8 text-left bg-slate-800/80 p-6 rounded-xl border border-slate-600 shadow-inner">
                                <h3 className="text-emerald-400 font-bold text-xl mb-4 font-sans border-b border-slate-600 pb-2">🎯 專屬初學者建議</h3>
                                {Object.keys(gameResult.missedLetters || {}).length > 0 ? (
                                    <div className="space-y-3 font-sans text-gray-300 text-sm md:text-base leading-relaxed">
                                        <p><span className="text-emerald-300 font-bold">1. 找尋按鍵：</span> 某些字母似乎花了比較多時間找，下次可以先在鍵盤上確認好它的位置再按喔！</p>
                                        <p><span className="text-emerald-300 font-bold">2. 指法建議：</span> 盡量使用正確的指法，不要只用一根手指頭按（一指神功），可以參考遊戲下方的虛擬鍵盤提示！</p>
                                        <p className="pt-2"><span className="text-emerald-300 font-bold">3. 錯過的字母：</span> 這次漏掉比較多次的字母有：<br />
                                            <span className="text-red-400 font-bold text-lg inline-block mt-1 tracking-wide">
                                                {Object.entries(gameResult.missedLetters)
                                                    .sort((a, b) => b[1] - a[1])
                                                    .slice(0, 3)
                                                    .map(([char, count]) => `${char} (${count}次)`)
                                                    .join(', ')}
                                            </span>
                                        </p>
                                    </div>
                                ) : (
                                    <div className="space-y-3 font-sans text-gray-300 text-sm md:text-base leading-relaxed">
                                        <p className="text-lg"><span className="text-yellow-400 font-bold">🌟 完美通關！</span> 你一個字母都沒有漏掉，找按鍵的速度非常快！</p>
                                        <p>下一步挑戰「<span className="text-teal-300 font-bold">進階模式・全鍵盤</span>」：26 個字母全部出現，<span className="text-yellow-300 font-bold">通關就能登上全球英雄榜</span>！</p>
                                        <div className="mt-3 flex flex-wrap gap-2">
                                            <button
                                                onClick={() => startGame('ADVANCED')}
                                                className="inline-flex items-center gap-2 px-5 py-2 bg-teal-600 hover:bg-teal-500 text-white font-bold rounded-full text-sm md:text-base transition-all hover:scale-105 hover:shadow-[0_0_20px_rgba(20,184,166,0.5)] active:scale-95"
                                            >
                                                🏆 挑戰進階・全鍵盤
                                            </button>
                                            <button
                                                onClick={() => { const h = PRACTICE_SUBSETS.find(p => p.id === 'home'); if (h) startGame('ADVANCED', { subset: h.letters, subsetId: 'home' }); }}
                                                className="inline-flex items-center gap-2 px-4 py-2 border border-teal-500/50 text-teal-200 hover:bg-teal-500/10 font-bold rounded-full text-sm md:text-base transition-colors"
                                            >
                                                先練中排熱身
                                            </button>
                                        </div>
                                    </div>
                                )}
                            </div>
                        )}
                        {/* 0.1 — When the player wins BEGINNER with mostly clean play (combo 20+),
                             surface a softer prompt even if there were a few misses. */}
                        {useGameStore.getState().mode === 'BEGINNER'
                            && gameResult.isWin
                            && Object.keys(gameResult.missedLetters || {}).length > 0 && (
                            <div className="mt-4 mb-6 px-5 py-3 bg-teal-500/10 border border-teal-500/40 rounded-xl text-sm md:text-base font-sans flex flex-wrap items-center justify-between gap-3">
                                <span className="text-teal-200 text-left">{gameResult.maxCombo >= 20 ? '手感不錯！' : '通關了！'}下一步挑戰「進階・全鍵盤」，通關就能上英雄榜。</span>
                                <div className="flex gap-2">
                                    <button
                                        onClick={() => startGame('ADVANCED')}
                                        className="px-4 py-1.5 bg-teal-600 hover:bg-teal-500 text-white font-bold rounded-full whitespace-nowrap"
                                    >
                                        🏆 挑戰全鍵盤
                                    </button>
                                    <button
                                        onClick={() => { const h = PRACTICE_SUBSETS.find(p => p.id === 'home'); if (h) startGame('ADVANCED', { subset: h.letters, subsetId: 'home' }); }}
                                        className="px-3 py-1.5 border border-teal-500/50 text-teal-200 hover:bg-teal-500/10 rounded-full whitespace-nowrap"
                                    >
                                        先練中排
                                    </button>
                                </div>
                            </div>
                        )}

                        <div className="flex flex-wrap gap-4 justify-center mt-6">
                            {useGameStore.getState().mode === 'CAMPAIGN' ? (
                                <button
                                    onClick={() => setGameState('CAMPAIGN_MAP')}
                                    className="px-8 py-4 bg-cyan-600 hover:bg-cyan-500 text-white font-bold rounded-full text-xl transition-all duration-300 hover:scale-105 hover:shadow-[0_0_30px_rgba(6,182,212,0.6)] active:scale-95 tracking-wider"
                                >
                                    戰役中心 (Map)
                                </button>
                            ) : (
                                <>
                                    <button
                                        onClick={() => {
                                            const m = useGameStore.getState().mode;
                                            const sub = useGameStore.getState().practiceSubset;
                                            const subId = useGameStore.getState().practiceSubsetId;
                                            startGame(m, m === 'ADVANCED' ? { subset: sub, subsetId: subId } : {});
                                        }}
                                        className="px-8 py-4 bg-purple-600 hover:bg-purple-500 text-white font-bold rounded-full text-xl transition-all duration-300 hover:scale-105 hover:shadow-[0_0_30px_rgba(168,85,247,0.6)] active:scale-95 tracking-wider"
                                    >
                                        再玩一次
                                    </button>
                                    <button
                                        onClick={() => setShowLeaderboard(true)}
                                        className="px-8 py-4 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-full text-xl transition-all duration-300 hover:scale-105 hover:shadow-[0_0_30px_rgba(16,185,129,0.6)] active:scale-95 tracking-wider"
                                    >
                                        全球排行榜
                                    </button>
                                    <button
                                        onClick={() => setGameState('START')}
                                        className="px-8 py-4 bg-gray-600 hover:bg-gray-500 text-white font-bold rounded-full text-xl transition-all duration-300 hover:scale-105 hover:shadow-[0_0_30px_rgba(156,163,175,0.6)] active:scale-95 tracking-wider"
                                    >
                                        回主選單
                                    </button>
                                </>
                            )}
                        </div>

                        <div className="flex justify-center mt-6">
                            <button
                                onClick={() => setShowResultShare(true)}
                                className="flex items-center gap-2 px-6 py-3 bg-fuchsia-600/20 hover:bg-fuchsia-600/40 border-2 border-fuchsia-500/50 text-fuchsia-400 font-bold rounded-full text-lg transition-all duration-300 hover:scale-105 shadow-[0_0_15px_rgba(217,70,239,0.2)] hover:shadow-[0_0_25px_rgba(217,70,239,0.5)] active:scale-95 tracking-wider"
                            >
                                <Share2 className="w-5 h-5" /> 產生專屬戰報
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Leaderboard Modal */}
            {showLeaderboard && (
                <Leaderboard
                    onClose={() => setShowLeaderboard(false)}
                    onStartMode={(mode) => {
                        setShowLeaderboard(false);
                        startGame(mode);
                    }}
                />
            )}

            {/* Achievements Modal */}
            {showAchievements && (
                <AchievementDashboard onClose={() => setShowAchievements(false)} />
            )}

            {/* Shop Modal */}
            {showShop && (
                <Shop onClose={() => setShowShop(false)} />
            )}

            {/* Teacher Dashboard */}
            {showTeacherDashboard && userProfile && (
                <TeacherDashboard
                    userProfile={userProfile}
                    onClose={() => setShowTeacherDashboard(false)}
                    onStatsReset={handleStatsReset}
                />
            )}

            {/* Join Class Modal */}
            {showJoinClassModal && userProfile && (
                <JoinClassModal
                    userProfile={userProfile}
                    onClose={() => setShowJoinClassModal(false)}
                    onJoinSuccess={async (msg) => {
                        showToast(msg);
                        const updated = await getUserProfile(userProfile.uid);
                        setUserProfile(updated);
                    }}
                />
            )}

            {/* Share Preview Modal */}
            {showSharePreview && userProfile && (
                <SharePreview
                    profile={userProfile}
                    onClose={() => setShowSharePreview(false)}
                    onShare={() => {
                        const shareUrl = `${window.location.origin}${window.location.pathname}?uid=${userProfile.uid}`;
                        navigator.clipboard.writeText(shareUrl).then(() => {
                            setShowSharePreview(false);
                            showToast('個人成績網址已複製到剪貼簿！📋');
                        });
                    }}
                />
            )}

            {/* Result Share Card Modal */}
            {showResultShare && gameResult && (
                <ResultShareCard
                    result={gameResult}
                    profile={userProfile}
                    mode={useGameStore.getState().mode}
                    onClose={() => setShowResultShare(false)}
                />
            )}

            {/* Shared Profile View */}
            {gameState === 'SHARED_PROFILE' && sharedUid && (
                <SharedProfile
                    uid={sharedUid}
                    onBack={() => {
                        window.history.pushState({}, '', window.location.pathname);
                        setSharedUid(null);
                        setGameState('START');
                    }}
                />
            )}

            {/* Toast Notification */}
            {toastMsg && (
                <div className="fixed top-20 left-0 w-full flex justify-center z-[100] pointer-events-none">
                    <div className="animate-bounce">
                        <div className="bg-indigo-600/90 text-white px-6 py-3 rounded-full shadow-[0_0_20px_rgba(99,102,241,0.6)] backdrop-blur-md border border-indigo-400 font-sans font-bold whitespace-nowrap flex items-center gap-2">
                            ✨ {toastMsg}
                        </div>
                    </div>
                </div>
            )}

            {/* Advanced Mode — Practice Subset Picker */}
            {showAdvancedPicker && (
                <AdvancedModePicker
                    onPick={(s) => {
                        setShowAdvancedPicker(false);
                        startGame('ADVANCED', { subset: s.letters, subsetId: s.id });
                    }}
                    onClose={() => setShowAdvancedPicker(false)}
                    onLockedHint={(s) => showToast(`🔒 「${s.label}」尚未解鎖，先完成前一階段練習！`)}
                />
            )}

            {/* Custom Teacher Upgrade Prompt Modal */}
            {showTeacherPrompt && (
                <div className="fixed inset-0 z-[150] flex items-center justify-center p-4 bg-gray-950/80 backdrop-blur-md">
                    <div className="bg-gray-900 border border-emerald-500/30 rounded-2xl shadow-[0_0_40px_rgba(16,185,129,0.2)] p-6 max-w-sm w-full animate-in fade-in zoom-in duration-300">
                        <div className="flex justify-center mb-4">
                            <div className="p-3 bg-emerald-500/20 rounded-full border border-emerald-500/50">
                                <Fingerprint className="w-8 h-8 text-emerald-400" />
                            </div>
                        </div>
                        <h3 className="text-xl font-bold text-transparent bg-clip-text bg-gradient-to-r from-emerald-400 to-teal-400 text-center mb-2">
                            發現隱藏入口！
                        </h3>
                        <p className="text-gray-400 text-sm text-center mb-6">
                            請輸入導師認證密碼開啟權限。<br />(非教練或導師請按取消)
                        </p>

                        <input
                            type="password"
                            autoFocus
                            value={teacherCodeInput}
                            onChange={(e) => setTeacherCodeInput(e.target.value)}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter') submitTeacherUpgrade();
                                if (e.key === 'Escape') setShowTeacherPrompt(false);
                            }}
                            placeholder="請輸入密碼..."
                            className="w-full bg-gray-950 border border-emerald-500/30 rounded-lg px-4 py-3 text-emerald-300 font-mono text-center focus:outline-none focus:border-emerald-400 focus:ring-1 focus:ring-emerald-400/50 mb-6 transition-all"
                        />

                        <div className="flex gap-3">
                            <button
                                onClick={() => setShowTeacherPrompt(false)}
                                className="flex-1 px-4 py-2 rounded-lg bg-gray-800 text-gray-300 font-bold hover:bg-gray-700 transition-colors"
                            >
                                取消
                            </button>
                            <button
                                onClick={submitTeacherUpgrade}
                                className="flex-1 px-4 py-2 rounded-lg bg-emerald-600 text-white font-bold hover:bg-emerald-500 shadow-[0_0_15px_rgba(16,185,129,0.4)] transition-all active:scale-95"
                            >
                                驗證
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}

export default App;
