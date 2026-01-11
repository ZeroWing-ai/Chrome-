document.addEventListener('DOMContentLoaded', () => {
    loadStats();
    document.getElementById('refreshBtn').addEventListener('click', manualRefresh);
});

async function loadStats() {
    const today = new Date().toISOString().split("T")[0];
    const container = document.getElementById('stats-container');

    // Get stats from storage
    chrome.storage.local.get([today], (items) => {
        const data = items[today];


        container.innerHTML = ''; // Clear loading state

        if (!data) {
            container.innerHTML = '<p style="text-align:center; color:#6b7280; font-size:0.875rem;">No data for today yet.</p>';
            return;
        }

        const keys = Object.keys(data).sort();

        keys.forEach(name => {
            const item = data[name];
            const current = item.current || {};
            const start = item.start || {};

            const pvCurrent = current.pv || 0;
            const pvStart = start.pv || 0;
            const diff = pvCurrent - pvStart;

            let growthClass = "text-gray";
            let diffSign = "";
            if (diff > 0) {
                growthClass = "text-green";
                diffSign = "+";
            } else if (diff < 0) {
                growthClass = "text-red";
            }

            const card = document.createElement('div');
            card.className = "card";

            let statusHtml = "";
            if (current.error) {
                statusHtml = `<div class="error-badge">${current.error}</div>`;
            } else {
                let likesHtml = "";
                if (current.likes !== undefined && name === "Note.com") {
                    likesHtml = `
                        <div style="margin-top: 8px; border-top: 0.5px solid rgba(0,0,0,0.05); padding-top: 8px; display: flex; justify-content: space-between; align-items: center;">
                            <span class="stat-label" style="margin:0;">合計スキ数</span>
                            <span style="font-size:15px; font-weight:600; color:#ff2d55;">❤️ ${current.likes.toLocaleString()}</span>
                        </div>
                    `;
                }

                statusHtml = `
                    <div class="stat-row">
                        <div>
                            <p class="stat-label">合計PV</p>
                            <p class="stat-value">${pvCurrent.toLocaleString()}</p>
                        </div>
                        <div style="text-align: right;">
                             <p class="stat-label">今日</p>
                             <p class="stat-sub-value ${growthClass}">${diffSign}${diff.toLocaleString()}</p>
                        </div>
                    </div>
                    ${likesHtml}
                `;
            }

            card.innerHTML = `
                <div class="card-header">
                    <span>${name}</span>
                </div>
                ${statusHtml}
            `;
            container.appendChild(card);

            if (item.lastUpdated) {
                const date = new Date(item.lastUpdated);
                document.getElementById('status').innerText = `Last updated: ${date.toLocaleTimeString()}`;
            }
        });
    });
}

function manualRefresh() {
    const btn = document.getElementById('refreshBtn');
    btn.classList.add('spinning');

    chrome.runtime.sendMessage({ action: "refresh" }, (response) => {
        setTimeout(() => {
            loadStats();
            btn.classList.remove('spinning');
        }, 1000);
    });
}
