const TARGETS = [
    {
        name: "Note.com",
        type: "note_api",
        url: "https://note.com/api/v1/stats/pv?filter=all&sort=pv&page=1",
        homeUrl: "https://note.com/stats"
    },
    {
        name: "Gemini CLI",
        type: "vercel_html",
        url: "https://10-gemini-cli.vercel.app/",
        selector: "busuanzi_value_site_pv"
    },
    {
        name: "World Map",
        type: "vercel_html",
        url: "https://map-zeta-puce.vercel.app/",
        selector: "busuanzi_value_site_pv"
    },
    {
        name: "Portfolio",
        type: "vercel_html",
        url: "https://sora-antigravity-officialsite2.vercel.app/",
        selector: "busuanzi_value_site_pv"
    },
    {
        name: "Image Ratio",
        type: "vercel_html",
        url: "https://sora-image-ratio-changer.vercel.app/",
        selector: "busuanzi_value_site_pv"
    },
    {
        name: "3D Maze",
        type: "vercel_html",
        url: "https://3-dmeiro.vercel.app/",
        selector: "busuanzi_value_site_pv"
    },
    {
        name: "Pomodoro",
        type: "vercel_html",
        url: "https://pomodo-ro2-jognyj72l-sorattigos-projects.vercel.app/",
        selector: "busuanzi_value_site_pv"
    }
];

// Alarm setup
chrome.alarms.create("fetchStats", { periodInMinutes: 60 });

chrome.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === "fetchStats") {
        fetchAllStats();
    }
});

// Also fetch on startup
chrome.runtime.onStartup.addListener(() => {
    fetchAllStats();
});

// Also fetch on install
chrome.runtime.onInstalled.addListener(() => {
    fetchAllStats();
});

// Listen for messages from popup
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === "refresh") {
        fetchAllStats().then(() => {
            sendResponse({ status: "complete" });
        });
        return true; // Keep channel open for async response
    }
});

async function fetchAllStats() {
    const today = new Date().toISOString().split("T")[0]; // YYYY-MM-DD
    const results = {};

    for (const target of TARGETS) {
        try {
            let stats = { pv: 0, user: 0 };
            if (target.type === "note_api") {
                stats = await fetchNoteStats(target.url);
            } else if (target.type === "vercel_html") {
                stats = await fetchVercelStats(target.url);
            }
            results[target.name] = stats;
        } catch (e) {
            // Use warn instead of error to avoid triggering the red "Error" badge in the extensions manager
            console.warn(`[Expected Data Retrieval Issue] ${target.name}:`, e.message);

            if (e.message === "認証が必要") {
                results[target.name] = { error: "要ログイン", pv: 0 };
            } else if (e.message === "サービス停止中") {
                results[target.name] = { error: "サービス一時停止中", pv: 0 };
            } else {
                results[target.name] = { error: "データ未検出", pv: 0 };
            }
        }
    }

    saveToStorage(today, results);
}

async function fetchNoteStats(url) {
    const response = await fetch(url, {
        credentials: 'include',
        headers: {
            "X-Requested-With": "XMLHttpRequest"
        }
    });

    if (!response.ok) {
        if (response.status === 401 || response.status === 403) {
            throw new Error("認証が必要");
        }
        throw new Error(`HTTP ${response.status}`);
    }

    const data = await response.json();
    console.log("[Note.com Raw API Result]:", data);

    return {
        pv: data.data?.total_pv || 0,
        likes: data.data?.total_like || 0
    };
}

async function fetchVercelStats(url) {
    console.log(`[Fetching Vercel Stats]: ${url}`);

    // Phase 0: Try CounterAPI.dev (New stable method)
    try {
        const counterPV = await fetchCounterAPIStats(url);
        if (counterPV > 0) {
            console.log(`[Success] Real PV from CounterAPI: ${counterPV}`);
            return { pv: counterPV };
        }
    } catch (e) {
        console.warn(`[CounterAPI Error for ${url}]:`, e.message);
    }

    let phase1Error = null;
    try {
        const busuanziPV = await fetchBusuanziStats(url);
        if (busuanziPV > 0) {
            console.log(`[Success] Real PV from Busuanzi API: ${busuanziPV}`);
            return { pv: busuanziPV };
        }
    } catch (e) {
        console.warn(`[Busuanzi API Error for ${url}]:`, e.message);
        phase1Error = e.message;
    }

    // Phase 2: Fallback to HTML Scraping (Strictly looking for visitor-stats)
    const response = await fetch(url);
    if (!response.ok) throw new Error("データ未検出");
    const text = await response.text();

    const patterns = [
        /id=["']visitor-stats["'][^>]*>(\d+)</i
    ];

    for (const pattern of patterns) {
        const match = text.match(pattern);
        if (match && match[1]) {
            console.log(`[Success] Found PV in HTML using: ${pattern}`);
            return { pv: parseInt(match[1], 10) };
        }
    }

    console.log(`[Fail] No PV found for ${url}.`);
    // If Phase 1 failed with Service Down, prioritize that error
    if (phase1Error === "サービス停止中") {
        throw new Error("サービス停止中");
    }
    throw new Error("データ未検出");
}

async function fetchCounterAPIStats(url) {
    // Generate a unique counter name based on hostname
    const hostname = new URL(url).hostname.replace(/\./g, '_');
    const namespace = "nagi_vercel_stats";
    const apiUrl = `https://api.counterapi.dev/v1/${namespace}/${hostname}`;

    const response = await fetch(apiUrl);
    if (response.ok) {
        const data = await response.json();
        return data.count || 0;
    }
    return 0;
}

async function fetchBusuanziStats(url) {
    const busuanziUrl = `https://busuanzi.ibruce.info/busuanzi?jsonpCallback=cb_${Date.now()}`;

    // Update DNR rules to spoof BOTH Referer and Origin
    await chrome.declarativeNetRequest.updateSessionRules({
        removeRuleIds: [1],
        addRules: [{
            id: 1,
            priority: 1,
            action: {
                type: "modifyHeaders",
                requestHeaders: [
                    { header: "Referer", operation: "set", value: url },
                    { header: "Origin", operation: "set", value: new URL(url).origin }
                ]
            },
            condition: {
                urlFilter: "busuanzi.ibruce.info",
                resourceTypes: ["xmlhttprequest", "other"]
            }
        }]
    });

    try {
        const response = await fetch(busuanziUrl);
        if (response.status === 502 || response.status === 503) {
            throw new Error("サービス停止中");
        }
        if (!response.ok) throw new Error(`HTTP ${response.status}`);

        const text = await response.text();
        const match = text.match(/"site_pv":(\d+)/);
        return match ? parseInt(match[1], 10) : 0;
    } finally {
        // Clean up rule
        await chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: [1] });
    }
}

function saveToStorage(date, newResults) {
    chrome.storage.local.get([date], (items) => {
        const currentData = items[date] || {};
        // Merge? Or overwrite? 
        // We want to keep the "latest" for that day.
        // Ideally we also want "start of day" to calculate growth.
        // So maybe structure is: 
        // { "2024-01-01": { "Note.com": { start: {...}, current: {...} } } }

        // Actually simplicity: Just store the latest.
        // If we want growth, we compare with Yesterday's final value, or today's first value?
        // "Today's Growth" usually means (Current - StartOfDay).
        // So we need to store 'start' if it doesn't exist.

        const updatedData = { ...currentData };

        for (const [name, stats] of Object.entries(newResults)) {
            if (!updatedData[name]) {
                updatedData[name] = { start: stats, current: stats };
            } else {
                updatedData[name].current = stats;
                // If start is missing (first run of the day was later), set it?
                // No, keep 'start' as the first fetch of the day.
                if (!updatedData[name].start) updatedData[name].start = stats;
            }
            updatedData[name].lastUpdated = new Date().toISOString();
        }

        chrome.storage.local.set({ [date]: updatedData }, () => {
            console.log("Stats saved for", date);
        });
    });
}
