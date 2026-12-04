import { auth, db, googleProvider } from './firebase';
import { signInWithPopup, signOut, onAuthStateChanged } from 'firebase/auth';
import { maskName } from './privacy';
import { doc, getDoc, setDoc, updateDoc, deleteField, serverTimestamp, collection, addDoc, query, where, getDocs, orderBy, arrayUnion, increment, writeBatch } from 'firebase/firestore';

const USERS_COLLECTION = 'users';
const CLASSES_COLLECTION = 'classes';

// 信箱、完整姓名、Google 照片等個資不放在公開的 users/{uid}（排行榜會整份讀取），
// 改放在 users/{uid}/private/profile，只有本人與老師讀得到；公開資料只存遮罩後的姓名（例：305班 江O諒）。
const privateProfileRef = (uid) => doc(db, USERS_COLLECTION, uid, 'private', 'profile');

const savePrivateProfile = async (user) => {
    try {
        await setDoc(privateProfileRef(user.uid), {
            email: user.email || null,
            displayName: user.displayName || null,
            photoURL: user.photoURL || null,
            updatedAt: serverTimestamp()
        }, { merge: true });
    } catch (e) {
        // 不影響登入流程，下次登入會再寫一次
        console.warn('Save private profile failed:', e?.message || e);
    }
};

// Monitor auth state
export const subscribeToAuth = (callback) => {
    return onAuthStateChanged(auth, (user) => {
        // 同網域的 typeTC 會用匿名登入，登入狀態存在同一個瀏覽器儲存區，
        // typeEN 會「看到」這個匿名身分。typeEN 只接受 Google 登入，匿名一律當成未登入，
        // 避免替無名帳號建檔、成績存進找不回來的帳號。
        callback(user && !user.isAnonymous ? user : null);
    });
};

// Login with Google
export const loginWithGoogle = async () => {
    // App 內建瀏覽器（LINE／FB 等）：Google 禁止在此登入（403 disallowed_useragent）。
    // 頁首防護會自動跳轉／引導；使用者按「先不登入，繼續瀏覽」後又按登入時，在這裡再提醒一次，不開登入視窗。
    if (/FBAN|FBAV|FB_IAB|Instagram|Messenger|MicroMessenger|KAKAOTALK|\bLine\//i.test(navigator.userAgent || '')) {
        try { window.alert('您目前在 App 內建瀏覽器（LINE／FB 等）中，Google 基於安全政策禁止在此登入。\n\n請點右上／右下角「⋯」→ 選「用預設瀏覽器開啟」後再登入。'); } catch (e) { }
        return null;
    }
    try {
        const result = await signInWithPopup(auth, googleProvider);
        const user = result.user;

        // Ensure user document exists in Firestore
        await ensureUserDocument(user);

        return user;
    } catch (error) {
        console.error("Error during Google Sign In:", error);
        throw error;
    }
};

// Logout
export const logout = async () => {
    try {
        await signOut(auth);
    } catch (error) {
        console.error("Error during sign out:", error);
        throw error;
    }
};

// Create or update user document upon login
export const ensureUserDocument = async (user) => {
    const userRef = doc(db, USERS_COLLECTION, user.uid);
    const userSnap = await getDoc(userRef);

    if (!userSnap.exists()) {
        // Create initial user profile
        await setDoc(userRef, {
            uid: user.uid,
            displayName: maskName(user.displayName),
            coins: 0,
            achievements: [],
            joinedClasses: [],
            createdAt: serverTimestamp(),
            lastLogin: serverTimestamp(),
            stats: {
                beginnerTime: 999,
                beginnerCombo: 0,
                beginnerCompleted: 0,
                advancedTime: 999,
                advancedCombo: 0,
                advancedCompleted: 0,
                normalTime: 999,
                normalCombo: 0,
                normalCompleted: 0,
                endlessTime: 0,
                endlessCombo: 0,
                endlessCompleted: 0,
                wordTime: 999,
                wordCombo: 0,
                wordCompleted: 0,
                playCount: 0,
                totalPlayTime: 0
            },
            streak: { count: 0, lastDate: null },
            dailyQuests: { date: null, tasks: [] },
            consumables: { shield: 0, timeFreeze: 0, booster: 0 },
            appearance: { avatar: 'default', border: 'none', title: '新手打字員' },
            unlockedAvatars: ['default'],
            unlockedBorders: ['none'],
            unlockedTitles: ['新手打字員'],
            unlockedItems: []

        });
    } else {
        // Update last login
        await updateDoc(userRef, {
            lastLogin: serverTimestamp(),
            displayName: maskName(user.displayName), // 公開資料只存遮罩姓名
            photoURL: deleteField() // 照片改存私人區
        });
    }
    await savePrivateProfile(user);
};

// Fetch user profile data
export const getUserProfile = async (uid) => {
    if (!uid) return null;
    const userRef = doc(db, USERS_COLLECTION, uid);
    const userSnap = await getDoc(userRef);
    if (!userSnap.exists()) return null;
    const data = userSnap.data();
    // 讀自己的資料時，從私人區補回完整姓名與照片（別人的資料只會拿到遮罩姓名）
    if (auth.currentUser && auth.currentUser.uid === uid) {
        try {
            const p = await getDoc(privateProfileRef(uid));
            const priv = p.exists() ? p.data() : {};
            data.displayName = priv.displayName || auth.currentUser.displayName || data.displayName;
            data.photoURL = priv.photoURL || auth.currentUser.photoURL || null;
        } catch (e) {
            data.displayName = auth.currentUser.displayName || data.displayName;
            data.photoURL = auth.currentUser.photoURL || null;
        }
    }
    return data;
};

// Sync local stats to Firestore (merging best scores)
export const syncStatsToCloud = async (uid, localStats) => {
    if (!uid) return;
    const userRef = doc(db, USERS_COLLECTION, uid);
    const userSnap = await getDoc(userRef);

    if (userSnap.exists()) {
        const userData = userSnap.data();
        const cloudStats = userData.stats || {};
        const needsHardReset = userData.needsHardReset || false;

        // If a hard reset was triggered by a teacher/admin, ignore local stats
        if (needsHardReset) {
            console.log("Hard reset detected for user", uid, ". Overwriting local stats with cloud defaults.");
            // Reset the flag and return cloud stats (which are already reset)
            await updateDoc(userRef, {
                needsHardReset: false,
                lastSyncedAt: serverTimestamp()
            });
            return cloudStats;
        }

        // Merge logic: keep the best records
        const mergedStats = {
            ...cloudStats, // keep properties like playCount and totalPlayTime unaffected by this blind merge
            beginnerTime: Math.min(localStats.beginnerTime || 999, cloudStats.beginnerTime || 999),
            advancedTime: Math.min(localStats.advancedTime || 999, cloudStats.advancedTime || 999),
            normalTime: Math.min(localStats.normalTime || 999, cloudStats.normalTime || 999),
            wordTime: Math.min(localStats.wordTime || 999, cloudStats.wordTime || 999),
            endlessTime: Math.max(localStats.endlessTime || 0, cloudStats.endlessTime || 0),

            beginnerCombo: Math.max(localStats.beginnerCombo || 0, cloudStats.beginnerCombo || 0),
            advancedCombo: Math.max(localStats.advancedCombo || 0, cloudStats.advancedCombo || 0),
            normalCombo: Math.max(localStats.normalCombo || 0, cloudStats.normalCombo || 0),
            wordCombo: Math.max(localStats.wordCombo || 0, cloudStats.wordCombo || 0),
            endlessCombo: Math.max(localStats.endlessCombo || 0, cloudStats.endlessCombo || 0),

            beginnerCompleted: Math.max(localStats.beginnerCompleted || 0, cloudStats.beginnerCompleted || 0),
            advancedCompleted: Math.max(localStats.advancedCompleted || 0, cloudStats.advancedCompleted || 0),
            normalCompleted: Math.max(localStats.normalCompleted || 0, cloudStats.normalCompleted || 0),
            wordCompleted: Math.max(localStats.wordCompleted || 0, cloudStats.wordCompleted || 0),
            endlessCompleted: Math.max(localStats.endlessCompleted || 0, cloudStats.endlessCompleted || 0),
        };

        await updateDoc(userRef, {
            stats: mergedStats,
            lastSyncedAt: serverTimestamp()
        });

        return mergedStats;
    }
};

// Increment user effort (play count and total playtime)
export const incrementUserEffort = async (uid, playTimeSeconds) => {
    if (!uid) return;
    try {
        const userRef = doc(db, USERS_COLLECTION, uid);
        await updateDoc(userRef, {
            "stats.playCount": increment(1),
            "stats.totalPlayTime": increment(playTimeSeconds || 0)
        });
    } catch (e) {
        console.error("Failed to increment user effort", e);
    }
};

// Update specific stats (e.g. adding coins)
export const updateUserCoins = async (uid, amountToAdd) => {
    if (!uid) return;
    const userRef = doc(db, USERS_COLLECTION, uid);
    const userSnap = await getDoc(userRef);

    if (userSnap.exists()) {
        const currentCoins = userSnap.data().coins || 0;
        await updateDoc(userRef, {
            coins: currentCoins + amountToAdd
        });
        return currentCoins + amountToAdd;
    }
    return 0;
};

// Sync unlocked achievements to Firestore
export const syncAchievementsToCloud = async (uid, newAchievementsList) => {
    if (!uid) return;
    const userRef = doc(db, USERS_COLLECTION, uid);
    const userSnap = await getDoc(userRef);

    if (userSnap.exists()) {
        const currentCloud = userSnap.data().achievements || [];
        // Merge arrays uniquely
        const merged = Array.from(new Set([...currentCloud, ...newAchievementsList]));

        await updateDoc(userRef, {
            achievements: merged,
            lastSyncedAt: serverTimestamp()
        });

        return merged;
    }
    return newAchievementsList;
};

// Sync shop items to Firestore
export const syncShopToCloud = async (uid, shopData) => {
    if (!uid) return;
    const userRef = doc(db, USERS_COLLECTION, uid);

    // shopData = { unlockedItems, equippedBackground, equippedEffect, coins (optional to update here) }
    await updateDoc(userRef, {
        ...shopData,
        lastSyncedAt: serverTimestamp()
    });
};

// Sync economy data (streak, quests) to Firestore
export const syncEconomyToCloud = async (uid, economyData) => {
    if (!uid) return;
    const userRef = doc(db, USERS_COLLECTION, uid);

    // economyData = { streak, dailyQuests, consumables, appearance, unlockedAvatars, ... }
    await updateDoc(userRef, {
        ...economyData,
        lastSyncedAt: serverTimestamp()
    });
};

// Upgrade user to teacher role
// 導師代碼不再打包進前端：代碼存在只有安全規則讀得到的 typeen_config/teacher，
// 這裡把輸入的代碼寫進本人的 private/teacherClaim，並在同一批次申請 role，
// 由 Firestore 安全規則比對代碼是否正確；錯誤時整批被拒絕。
export const upgradeToTeacher = async (uid, secretInput) => {
    if (!uid || !secretInput || !secretInput.trim()) return false;
    try {
        const batch = writeBatch(db);
        batch.set(doc(db, USERS_COLLECTION, uid, 'private', 'teacherClaim'), {
            code: secretInput.trim(),
            requestedAt: serverTimestamp()
        });
        batch.update(doc(db, USERS_COLLECTION, uid), { role: 'teacher' });
        await batch.commit();
        return true;
    } catch (e) {
        console.warn('Teacher upgrade rejected:', e?.code || e);
        return false;
    }
};

// ================= CLASSS & TEACHER APIS =================

// Create a new class
export const createClass = async (teacherUid, className) => {
    if (!teacherUid || !className.trim()) return null;
    try {
        // Generate 6-char random code
        const code = Math.random().toString(36).substring(2, 8).toUpperCase();
        const newClassRef = await addDoc(collection(db, CLASSES_COLLECTION), {
            name: className.trim(),
            code,
            teacherUid,
            createdAt: serverTimestamp()
        });
        return { id: newClassRef.id, name: className.trim(), code };
    } catch (e) {
        console.error("Error creating class:", e);
        return null;
    }
};

// Get classes created by teacher
export const getTeacherClasses = async (teacherUid) => {
    if (!teacherUid) return [];
    try {
        const q = query(
            collection(db, CLASSES_COLLECTION),
            where("teacherUid", "==", teacherUid),
            orderBy("createdAt", "desc")
        );
        const snapshot = await getDocs(q);
        return snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
    } catch (e) {
        console.error("Error fetching classes:", e);
        return [];
    }
};

// 0.6 — Teacher sets the "weekly featured mode" for a class.
// `mode` is one of: null | 'BEGINNER' | 'ADVANCED' | 'NORMAL' | 'ENDLESS' | 'WORD'
// `subsetId` only matters when mode === 'ADVANCED' (one of PRACTICE_SUBSETS ids).
export const setClassRecommendation = async (classId, { mode, subsetId } = {}) => {
    if (!classId) return false;
    try {
        const ref = doc(db, CLASSES_COLLECTION, classId);
        await updateDoc(ref, {
            recommendedMode: mode || null,
            recommendedSubsetId: subsetId || null,
            recommendationUpdatedAt: serverTimestamp()
        });
        return true;
    } catch (e) {
        console.error("Error setting class recommendation:", e);
        return false;
    }
};

// 0.6 — Pull the active recommendation for a single class (used by student banner).
export const getClassRecommendation = async (classId) => {
    if (!classId) return null;
    try {
        const ref = doc(db, CLASSES_COLLECTION, classId);
        const snap = await getDoc(ref);
        if (!snap.exists()) return null;
        const d = snap.data();
        if (!d.recommendedMode) return null;
        return {
            classId,
            className: d.name,
            mode: d.recommendedMode,
            subsetId: d.recommendedSubsetId || null,
            updatedAt: d.recommendationUpdatedAt || null
        };
    } catch (e) {
        console.error("Error fetching class recommendation:", e);
        return null;
    }
};

// Get students in a class
export const getClassStudents = async (classId) => {
    if (!classId) return [];
    try {
        const q = query(
            collection(db, USERS_COLLECTION),
            where("joinedClasses", "array-contains", classId)
        );
        const snapshot = await getDocs(q);
        const students = snapshot.docs.map(d => ({ uid: d.id, ...d.data() }));
        // 信箱放在各學生的 private/profile，老師才讀得到
        await Promise.all(students.map(async (s) => {
            try {
                const p = await getDoc(privateProfileRef(s.uid));
                if (p.exists()) {
                    const priv = p.data();
                    s.email = priv.email || '';
                    if (priv.displayName) s.displayName = priv.displayName; // 導師看完整姓名
                    if (priv.photoURL) s.photoURL = priv.photoURL;
                }
            } catch (e) { /* 讀不到就不顯示信箱 */ }
        }));
        return students;
    } catch (e) {
        console.error("Error fetching students:", e);
        return [];
    }
};

// Join a class by code (Student action)
export const joinClassUser = async (uid, code) => {
    if (!uid || !code.trim()) return { success: false, message: "無效代碼" };
    try {
        const q = query(
            collection(db, CLASSES_COLLECTION),
            where("code", "==", code.trim().toUpperCase())
        );
        const snapshot = await getDocs(q);
        if (snapshot.empty) {
            return { success: false, message: "找不到該班級代碼" };
        }

        const classDoc = snapshot.docs[0];
        const classId = classDoc.id;
        const classData = classDoc.data();

        const userRef = doc(db, USERS_COLLECTION, uid);
        await updateDoc(userRef, {
            joinedClasses: arrayUnion(classId)
        });

        return { success: true, message: `成功加入 ${classData.name}！`, className: classData.name };
    } catch (e) {
        console.error("Error joining class:", e);
        return { success: false, message: "加入失敗，發生錯誤" };
    }
};
// Remove a student from a class (Teacher action)
export const removeStudentFromClass = async (studentUid, classId) => {
    if (!studentUid || !classId) return false;
    try {
        const userRef = doc(db, USERS_COLLECTION, studentUid);
        const userSnap = await getDoc(userRef);
        if (userSnap.exists()) {
            const joinedClasses = userSnap.data().joinedClasses || [];
            // Remove specific classId from the array
            const updatedClasses = joinedClasses.filter(id => id !== classId);

            await updateDoc(userRef, {
                joinedClasses: updatedClasses
            });
            return true;
        }
        return false;
    } catch (e) {
        console.error("Error removing student from class:", e);
        return false;
    }
};

// Reset a user's stats to initial state (Teacher action - Removes from Leaderboard)
export const resetUserStats = async (uid) => {
    if (!uid) return false;
    try {
        const userRef = doc(db, USERS_COLLECTION, uid);
        const defaultStats = {
            beginnerTime: 999,
            beginnerCombo: 0,
            beginnerCompleted: 0,
            advancedTime: 999,
            advancedCombo: 0,
            advancedCompleted: 0,
            normalTime: 999,
            normalCombo: 0,
            normalCompleted: 0,
            wordTime: 999,
            wordCombo: 0,
            wordCompleted: 0,
            endlessTime: 0,
            endlessCombo: 0,
            endlessCompleted: 0,
            playCount: 0,
            totalPlayTime: 0,
            totalWords: 0,
            totalGames: 0
        };

        await updateDoc(userRef, {
            stats: defaultStats,
            needsHardReset: true, // Flag to force client to overwrite local storage on next sync
            lastSyncedAt: serverTimestamp()
        });
        return true;
    } catch (e) {
        console.error("Error resetting user stats:", e);
        return false;
    }
};
