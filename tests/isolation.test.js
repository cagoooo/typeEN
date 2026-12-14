import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright-core';
import { readFile } from 'node:fs/promises';

const base = 'http://127.0.0.1:5187/';
const chrome = process.env.CHROME_PATH || (process.platform === 'win32' ? 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe' : '/usr/bin/google-chrome');

test('warmup and session practice stay isolated from scores and leaderboard data', { timeout: 120000 }, async () => {
    const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', '5187', '--strictPort'], {
        env: { ...process.env, VITE_FIREBASE_API_KEY: 'synthetic-test-key', VITE_FIREBASE_AUTH_DOMAIN: 'example.invalid', VITE_FIREBASE_PROJECT_ID: 'synthetic-test', VITE_FIREBASE_APP_ID: '1:123:web:test' },
        stdio: 'ignore'
    });
    let browser;
    try {
        let ready = false;
        for (let i = 0; i < 100; i++) {
            try { if ((await fetch(base)).ok) { ready = true; break; } } catch {}
            await new Promise(resolve => setTimeout(resolve, 100));
        }
        assert.ok(ready, 'isolated test server did not start');
        browser = await chromium.launch({ executablePath: chrome, headless: true });
        const context = await browser.newContext({ viewport: { width: 375, height: 160 }, serviceWorkers: 'block' });

        await context.route('**/*', route => {
            const request = route.request();
            if (request.url().startsWith(base)) return route.continue();
            return route.abort();
        });
        const page = await context.newPage();
        await page.clock.install();
        await page.goto(base, { waitUntil: 'domcontentloaded' });
        const snapshot = () => page.evaluate(async () => {
            const { useGameStore } = await import('/src/store/gameStore.js');
            const s = useGameStore.getState();
            const fields = ['mode', 'health', 'combo', 'maxCombo', 'gameTime', 'completedCount', 'coins', 'totalCompleted', 'totalCoinsEarned', 'unlockedAchievements', 'campaignUnlocked', 'advancedClearCount', 'advancedSubsetUnlocked', 'missedLettersMap', 'dailyQuests', 'consumables'];
            return { state: Object.fromEntries(fields.map(k => [k, s[k]])), storage: Object.fromEntries(Object.entries(localStorage).filter(([k]) => k.startsWith('typeEN_'))) };
        });
        await page.getByRole('button', { name: '鍵盤暖身' }).click();
        const warmupBefore = await snapshot();
        await page.getByRole('button', { name: '開始暖身' }).click();
        await page.getByText('F／J 基準鍵', { exact: true }).waitFor();
        assert.match(await page.locator('body').innerText(), /已完成\s*0／4/);
        await page.keyboard.press('q');
        assert.match(await page.locator('body').innerText(), /已完成\s*0／4/);
        for (const key of 'fjfj') await page.keyboard.press(key);
        await page.getByText('中排練習', { exact: true }).waitFor();
        for (const key of 'asdfghjkl') await page.keyboard.press(key);
        await page.getByText('全鍵盤小挑戰', { exact: true }).waitFor();
        for (const key of 'qupzmn') await page.keyboard.press(key);
        await page.getByText('暖身完成！').waitFor();
        await page.getByRole('button', { name: '回首頁' }).click();
        assert.deepEqual(await snapshot(), warmupBefore);
        await page.getByRole('button', { name: '鍵盤暖身' }).click();
        await page.getByRole('button', { name: '開始暖身' }).click();
        await page.getByRole('button', { name: '跳到中排練習' }).click();
        await page.getByText('中排練習', { exact: true }).waitFor();
        await page.getByRole('button', { name: '跳到全鍵盤小挑戰' }).click();
        await page.getByText('全鍵盤小挑戰', { exact: true }).waitFor();
        await page.getByRole('button', { name: '結束暖身，回首頁' }).click();
        assert.deepEqual(await snapshot(), warmupBefore);

        await page.getByRole('button', { name: '初學者模式' }).click();
        await page.clock.runFor(35000);
        for (let i = 0; i < 15; i++) await page.keyboard.press('q');
        await page.getByRole('button', { name: '用這幾個鍵再練 30 秒' }).waitFor();
        await page.clock.runFor(2000);
        // Simulate a logged-in student only after the normal round ended.
        // Any accidental cloud update during practice is blocked and counted.
        await page.evaluate(async () => {
            const { useGameStore } = await import('/src/store/gameStore.js');
            useGameStore.setState({ userProfile: { uid: 'synthetic-user' } });
            localStorage.setItem('typeEN_stats', 'synthetic-leaderboard-sentinel');
        });
        const before = await snapshot();
        await page.getByRole('button', { name: '用這幾個鍵再練 30 秒' }).click();
        await page.clock.runFor(31000);
        await page.getByText(/再練幾題/).waitFor();
        await page.getByRole('button', { name: '同組再練 30 秒' }).click();
        await page.getByText(/剩下\s*30\s*秒/).waitFor();
        await page.getByRole('button', { name: '回到結算' }).click();
        assert.deepEqual(await snapshot(), before, 'practice changed scores, progression or local leaderboard data');
        // The drill is deliberately independent: it must not import the store or cloud services.
        const source = await readFile('src/components/SessionPractice.jsx', 'utf8');
        assert.doesNotMatch(source, /(?:gameStore|leaderboardService|userService|firebase)/i);
        await context.close();
    } finally {
        if (browser) await browser.close();
        server.kill();
    }
});
