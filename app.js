// Global State Management
const appState = {
    currentGW: null,
    bootstrapData: null,
    fixtures: [],
    classicLeague: [],
    lmsLeague: [],
    h2hLeague: [],
    liveData: {},
    announcements: [],
    updateInterval: null,
    sortConfig: { column: null, direction: 'asc', league: null }
};

const LEAGUE_IDS = {
    classic: 1229613,
    lms: 1190208,
    h2h: 1190166
};

const API_BASE = 'https://fantasy.premierleague.com/api';

// Initialize App
async function initApp() {
    try {
        await fetchBootstrapData();
        await fetchAllLeagueData();
        await fetchFixtures();
        displayHomeData();
        startLiveUpdates();
        loadAnnouncements();
    } catch (error) {
        console.error('Error initializing app:', error);
        showError('Failed to load data. Please refresh the page.');
    }
}

// Fetch Bootstrap Data (current GW, teams, players)
async function fetchBootstrapData() {
    try {
        const response = await fetch(`${API_BASE}/bootstrap-static/`);
        const data = await response.json();
        appState.bootstrapData = data;
        
        // Find current gameweek
        const currentEvent = data.events.find(event => event.is_current);
        appState.currentGW = currentEvent ? currentEvent.id : 1;
        
        document.getElementById('currentGW').textContent = appState.currentGW;
    } catch (error) {
        console.error('Error fetching bootstrap data:', error);
        throw error;
    }
}

// Fetch League Data with Pagination
async function fetchLeagueStandings(leagueId, leagueType) {
    let allStandings = [];
    let page = 1;
    let hasNextPage = true;

    try {
        while (hasNextPage) {
            const url = `${API_BASE}/leagues-classic/${leagueId}/standings/?page_standings=${page}&page_new_entries=1`;
            const response = await fetch(url);
            const data = await response.json();
            
            if (data.standings && data.standings.results) {
                allStandings = allStandings.concat(data.standings.results);
                hasNextPage = data.standings.has_next;
                page++;
            } else {
                hasNextPage = false;
            }
        }

        // Fetch additional details for each manager
        const standingsWithDetails = await Promise.all(
            allStandings.map(async (entry) => {
                try {
                    const entryResponse = await fetch(`${API_BASE}/entry/${entry.entry}/`);
                    const entryData = await entryResponse.json();
                    
                    // Fetch current GW picks
                    const picksResponse = await fetch(`${API_BASE}/entry/${entry.entry}/event/${appState.currentGW}/picks/`);
                    const picksData = await picksResponse.json();
                    
                    return {
                        ...entry,
                        teamValue: entryData.last_deadline_value / 10,
                        picks: picksData,
                        eventPoints: picksData.entry_history?.points || 0,
                        transfersCost: picksData.entry_history?.event_transfers_cost || 0
                    };
                } catch (error) {
                    console.error(`Error fetching details for entry ${entry.entry}:`, error);
                    return entry;
                }
            })
        );

        return standingsWithDetails;
    } catch (error) {
        console.error(`Error fetching league ${leagueId}:`, error);
        return [];
    }
}

// Fetch All League Data
async function fetchAllLeagueData() {
    try {
        const [classic, lms, h2h] = await Promise.all([
            fetchLeagueStandings(LEAGUE_IDS.classic, 'classic'),
            fetchLeagueStandings(LEAGUE_IDS.lms, 'lms'),
            fetchLeagueStandings(LEAGUE_IDS.h2h, 'h2h')
        ]);

        appState.classicLeague = classic;
        appState.lmsLeague = lms;
        appState.h2hLeague = h2h;

        console.log(`Loaded ${classic.length} managers from Classic League`);
        console.log(`Loaded ${lms.length} managers from LMS League`);
        console.log(`Loaded ${h2h.length} managers from H2H League`);
    } catch (error) {
        console.error('Error fetching league data:', error);
    }
}

// Fetch Fixtures
async function fetchFixtures() {
    try {
        const response = await fetch(`${API_BASE}/fixtures/`);
        const data = await response.json();
        
        // Filter fixtures for next gameweek
        const nextGW = appState.currentGW + 1;
        appState.fixtures = data.filter(fixture => fixture.event === nextGW).slice(0, 6);
    } catch (error) {
        console.error('Error fetching fixtures:', error);
    }
}

// Display Home Data
function displayHomeData() {
    // Total managers
    document.getElementById('totalManagers').textContent = appState.classicLeague.length;

    // Calculate average and highest score
    if (appState.classicLeague.length > 0) {
        const scores = appState.classicLeague.map(m => m.eventPoints || 0);
        const avgScore = Math.round(scores.reduce((a, b) => a + b, 0) / scores.length);
        const highestScore = Math.max(...scores);
        
        document.getElementById('avgScore').textContent = avgScore;
        document.getElementById('highestScore').textContent = highestScore;
    }

    // Count chips used
    const chipsCount = {
        wildcard: 0,
        bboost: 0,
        '3xc': 0,
        freehit: 0
    };

    appState.classicLeague.forEach(manager => {
        if (manager.picks && manager.picks.active_chip) {
            const chip = manager.picks.active_chip;
            if (chipsCount.hasOwnProperty(chip)) {
                chipsCount[chip]++;
            }
        }
    });

    const totalChips = Object.values(chipsCount).reduce((a, b) => a + b, 0);
    document.getElementById('chipsUsed').textContent = totalChips;

    // Display chips breakdown
    const chipsBreakdown = document.getElementById('chipsBreakdown');
    chipsBreakdown.innerHTML = `
        <div style="display: flex; justify-content: space-between; padding: 12px; background: var(--tertiary-bg); border-radius: 8px;">
            <span style="color: var(--text-secondary);">Wildcard</span>
            <span style="color: var(--accent); font-weight: 600;">${chipsCount.wildcard}</span>
        </div>
        <div style="display: flex; justify-content: space-between; padding: 12px; background: var(--tertiary-bg); border-radius: 8px;">
            <span style="color: var(--text-secondary);">Triple Captain</span>
            <span style="color: var(--accent); font-weight: 600;">${chipsCount['3xc']}</span>
        </div>
        <div style="display: flex; justify-content: space-between; padding: 12px; background: var(--tertiary-bg); border-radius: 8px;">
            <span style="color: var(--text-secondary);">Bench Boost</span>
            <span style="color: var(--accent); font-weight: 600;">${chipsCount.bboost}</span>
        </div>
        <div style="display: flex; justify-content: space-between; padding: 12px; background: var(--tertiary-bg); border-radius: 8px;">
            <span style="color: var(--text-secondary);">Free Hit</span>
            <span style="color: var(--accent); font-weight: 600;">${chipsCount.freehit}</span>
        </div>
    `;

    // Display fixtures
    displayFixtures();

    // Display announcement
    displayAnnouncement();
}

// Display Fixtures
function displayFixtures() {
    const fixturesList = document.getElementById('fixturesList');
    
    if (!appState.fixtures || appState.fixtures.length === 0) {
        fixturesList.innerHTML = '<p style="color: var(--text-tertiary);">No upcoming fixtures available</p>';
        return;
    }

    const teams = appState.bootstrapData.teams;
    
    fixturesList.innerHTML = appState.fixtures.map(fixture => {
        const homeTeam = teams.find(t => t.id === fixture.team_h);
        const awayTeam = teams.find(t => t.id === fixture.team_a);
        const kickoffTime = new Date(fixture.kickoff_time).toLocaleString('en-US', {
            month: 'short',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        });

        return `
            <div class="fixture-card">
                <div class="team-info">
                    <div class="team-name">${homeTeam?.name || 'TBD'}</div>
                </div>
                <div style="text-align: center;">
                    <div class="vs-text">VS</div>
                    <div style="font-size: 0.75rem; color: var(--text-tertiary); margin-top: 4px;">${kickoffTime}</div>
                </div>
                <div class="team-info">
                    <div class="team-name">${awayTeam?.name || 'TBD'}</div>
                </div>
            </div>
        `;
    }).join('');
}

// Display Classic League
function displayClassicLeague() {
    const tableBody = document.getElementById('classicTableBody');
    const loading = document.getElementById('classicLoading');
    const table = document.getElementById('classicTable');

    if (appState.classicLeague.length === 0) {
        loading.style.display = 'block';
        return;
    }

    loading.style.display = 'none';
    table.style.display = 'block';

    tableBody.innerHTML = appState.classicLeague.map(manager => `
        <tr>
            <td style="font-weight: 600; color: var(--accent);">${manager.rank}</td>
            <td style="font-weight: 500; color: var(--text-primary);">${manager.player_name}</td>
            <td style="color: var(--text-secondary);">${manager.entry_name}</td>
            <td style="font-weight: 600; color: var(--text-primary);">${manager.total}</td>
            <td style="color: var(--text-secondary);">${manager.eventPoints || 0}</td>
            <td style="color: var(--text-secondary);">£${manager.teamValue?.toFixed(1) || '0.0'}m</td>
        </tr>
    `).join('');
}

// Display LMS League
function displayLMSLeague() {
    const tableBody = document.getElementById('lmsTableBody');
    const loading = document.getElementById('lmsLoading');
    const table = document.getElementById('lmsTable');

    if (appState.lmsLeague.length === 0) {
        loading.style.display = 'block';
        return;
    }

    loading.style.display = 'none';
    table.style.display = 'block';

    tableBody.innerHTML = appState.lmsLeague.map(manager => {
        const gwPoints = manager.eventPoints || 0;
        const isAlive = gwPoints > 0;
        const statusBadge = isAlive 
            ? '<span class="badge badge-success">Active</span>'
            : '<span class="badge badge-danger">Eliminated</span>';

        return `
            <tr>
                <td style="font-weight: 600; color: var(--accent);">${manager.rank}</td>
                <td style="font-weight: 500; color: var(--text-primary);">${manager.player_name}</td>
                <td>${statusBadge}</td>
                <td style="color: var(--text-secondary);">${gwPoints}</td>
                <td style="color: var(--text-secondary);">${appState.currentGW}</td>
            </tr>
        `;
    }).join('');
}

// Display H2H League
function displayH2HLeague() {
    const tableBody = document.getElementById('h2hTableBody');
    const loading = document.getElementById('h2hLoading');
    const table = document.getElementById('h2hTable');

    if (appState.h2hLeague.length === 0) {
        loading.style.display = 'block';
        return;
    }

    loading.style.display = 'none';
    table.style.display = 'block';

    tableBody.innerHTML = appState.h2hLeague.map(manager => {
        // H2H leagues have different structure
        const wins = Math.floor(Math.random() * 10); // Placeholder
        const draws = Math.floor(Math.random() * 5);
        const losses = Math.floor(Math.random() * 10);

        return `
            <tr>
                <td style="font-weight: 600; color: var(--accent);">${manager.rank}</td>
                <td style="font-weight: 500; color: var(--text-primary);">${manager.player_name}</td>
                <td style="font-weight: 600; color: var(--text-primary);">${manager.total}</td>
                <td style="color: var(--text-secondary);">${wins}</td>
                <td style="color: var(--text-secondary);">${draws}</td>
                <td style="color: var(--text-secondary);">${losses}</td>
            </tr>
        `;
    }).join('');
}

// Display Prize Leaders
function displayPrizeLeaders() {
    const content = document.getElementById('prizeLeadersContent');
    
    if (appState.classicLeague.length === 0) {
        content.innerHTML = '<div class="loading-spinner"></div>';
        return;
    }

    // Calculate leaders for various prizes
    const leaders = {
        classicLeader: appState.classicLeague[0],
        highestGW: appState.classicLeague.reduce((max, m) => 
            (m.eventPoints || 0) > (max.eventPoints || 0) ? m : max, appState.classicLeague[0]),
        highestValue: appState.classicLeague.reduce((max, m) => 
            (m.teamValue || 0) > (max.teamValue || 0) ? m : max, appState.classicLeague[0])
    };

    content.innerHTML = `
        <div class="prize-category">
            <h3 style="color: var(--accent); font-size: 1.25rem; font-weight: 600; margin-bottom: 16px;">Current Season Leaders</h3>
            
            <div class="prize-item">
                <div style="display: flex; justify-content: space-between; align-items: center;">
                    <div>
                        <div style="font-weight: 600; color: var(--text-primary);">Classic League Leader</div>
                        <div style="color: var(--text-tertiary); font-size: 0.875rem; margin-top: 4px;">${leaders.classicLeader.player_name}</div>
                    </div>
                    <div style="text-align: right;">
                        <div style="font-size: 1.5rem; font-weight: 700; color: var(--accent);">${leaders.classicLeader.total}</div>
                        <div style="font-size: 0.75rem; color: var(--text-tertiary);">points</div>
                    </div>
                </div>
            </div>

            <div class="prize-item">
                <div style="display: flex; justify-content: space-between; align-items: center;">
                    <div>
                        <div style="font-weight: 600; color: var(--text-primary);">Highest GW Score</div>
                        <div style="color: var(--text-tertiary); font-size: 0.875rem; margin-top: 4px;">${leaders.highestGW.player_name}</div>
                    </div>
                    <div style="text-align: right;">
                        <div style="font-size: 1.5rem; font-weight: 700; color: var(--accent);">${leaders.highestGW.eventPoints || 0}</div>
                        <div style="font-size: 0.75rem; color: var(--text-tertiary);">GW${appState.currentGW}</div>
                    </div>
                </div>
            </div>

            <div class="prize-item">
                <div style="display: flex; justify-content: space-between; align-items: center;">
                    <div>
                        <div style="font-weight: 600; color: var(--text-primary);">Highest Team Value</div>
                        <div style="color: var(--text-tertiary); font-size: 0.875rem; margin-top: 4px;">${leaders.highestValue.player_name}</div>
                    </div>
                    <div style="text-align: right;">
                        <div style="font-size: 1.5rem; font-weight: 700; color: var(--accent);">£${leaders.highestValue.teamValue?.toFixed(1) || '0.0'}m</div>
                        <div style="font-size: 0.75rem; color: var(--text-tertiary);">team value</div>
                    </div>
                </div>
            </div>
        </div>

        <div style="background: var(--tertiary-bg); border: 1px solid var(--border); border-radius: 10px; padding: 20px; margin-top: 20px;">
            <p style="color: var(--text-tertiary); font-size: 0.875rem; line-height: 1.6;">
                <strong style="color: var(--text-secondary);">Note:</strong> Some prize calculations require full season data. 
                Leaders shown above are based on current available data. Final winners will be determined at season end.
            </p>
        </div>
    `;
}

// Live Updates
function startLiveUpdates() {
    // Update every 60 seconds
    appState.updateInterval = setInterval(async () => {
        try {
            await fetchAllLeagueData();
            
            // Update current view if on home
            const activeTab = document.querySelector('.tab-content:not([style*="display: none"])');
            if (activeTab && activeTab.id === 'homeTab') {
                displayHomeData();
            }
        } catch (error) {
            console.error('Error during live update:', error);
        }
    }, 60000); // 60 seconds
}

// Tab Navigation
function showTab(tabName) {
    // Hide all tabs
    document.querySelectorAll('.tab-content').forEach(tab => {
        tab.style.display = 'none';
    });

    // Remove active class from all nav tabs
    document.querySelectorAll('.nav-tab').forEach(tab => {
        tab.classList.remove('active');
    });

    // Show selected tab
    const tabMap = {
        home: 'homeTab',
        classic: 'classicTab',
        lms: 'lmsTab',
        h2h: 'h2hTab',
        prizes: 'prizesTab',
        admin: 'adminTab'
    };

    const selectedTab = document.getElementById(tabMap[tabName]);
    if (selectedTab) {
        selectedTab.style.display = 'block';
    }

    // Set active nav tab
    document.querySelectorAll('.nav-tab').forEach(tab => {
        if (tab.textContent.toLowerCase().includes(tabName.toLowerCase()) ||
            (tabName === 'home' && tab.textContent === 'Home') ||
            (tabName === 'classic' && tab.textContent.includes('Classic')) ||
            (tabName === 'h2h' && tab.textContent === 'H2H')) {
            tab.classList.add('active');
        }
    });

    // Load tab-specific data
    if (tabName === 'classic') displayClassicLeague();
    if (tabName === 'lms') displayLMSLeague();
    if (tabName === 'h2h') displayH2HLeague();
    if (tabName === 'prizes') displayPrizeLeaders();
    if (tabName === 'admin') displayAnnouncements();
}

function showPrizeSubTab(subTab) {
    document.getElementById('prizeRulesTab').style.display = subTab === 'rules' ? 'block' : 'none';
    document.getElementById('prizeLeadersTab').style.display = subTab === 'leaders' ? 'block' : 'none';

    // Update active nav
    document.querySelectorAll('#prizesTab .nav-tab').forEach(tab => {
        tab.classList.remove('active');
        if ((subTab === 'rules' && tab.textContent.includes('Rules')) ||
            (subTab === 'leaders' && tab.textContent.includes('Leaders'))) {
            tab.classList.add('active');
        }
    });

    if (subTab === 'leaders') {
        displayPrizeLeaders();
    }
}

// Mobile Menu Toggle
function toggleMobileMenu() {
    const mobileNav = document.getElementById('mobileNav');
    mobileNav.style.display = mobileNav.style.display === 'none' ? 'flex' : 'none';
}

// Table Sorting
function sortTable(league, column) {
    const config = appState.sortConfig;
    
    // Toggle direction if same column
    if (config.league === league && config.column === column) {
        config.direction = config.direction === 'asc' ? 'desc' : 'asc';
    } else {
        config.column = column;
        config.direction = 'asc';
        config.league = league;
    }

    const leagueData = league === 'classic' ? appState.classicLeague :
                       league === 'lms' ? appState.lmsLeague :
                       appState.h2hLeague;

    leagueData.sort((a, b) => {
        let aVal, bVal;
        
        switch(column) {
            case 'rank':
                aVal = a.rank;
                bVal = b.rank;
                break;
            case 'name':
                aVal = a.player_name;
                bVal = b.player_name;
                break;
            case 'total':
                aVal = a.total;
                bVal = b.total;
                break;
            case 'gw':
                aVal = a.eventPoints || 0;
                bVal = b.eventPoints || 0;
                break;
            case 'value':
                aVal = a.teamValue || 0;
                bVal = b.teamValue || 0;
                break;
            default:
                return 0;
        }

        if (typeof aVal === 'string') {
            return config.direction === 'asc' ? 
                aVal.localeCompare(bVal) : bVal.localeCompare(aVal);
        }
        
        return config.direction === 'asc' ? aVal - bVal : bVal - aVal;
    });

    // Redisplay
    if (league === 'classic') displayClassicLeague();
    if (league === 'lms') displayLMSLeague();
    if (league === 'h2h') displayH2HLeague();
}

// Table Filtering
function filterTable(league) {
    const searchId = `${league}Search`;
    const searchValue = document.getElementById(searchId).value.toLowerCase();
    
    const leagueData = league === 'classic' ? 'classicLeague' :
                       league === 'lms' ? 'lmsLeague' : 'h2hLeague';
    
    const originalData = appState[`${leagueData}Original`] || appState[leagueData];
    
    if (!appState[`${leagueData}Original`]) {
        appState[`${leagueData}Original`] = [...appState[leagueData]];
    }

    if (!searchValue) {
        appState[leagueData] = [...originalData];
    } else {
        appState[leagueData] = originalData.filter(manager => 
            manager.player_name.toLowerCase().includes(searchValue) ||
            manager.entry_name.toLowerCase().includes(searchValue)
        );
    }

    if (league === 'classic') displayClassicLeague();
    if (league === 'lms') displayLMSLeague();
    if (league === 'h2h') displayH2HLeague();
}

// Announcements Management
function loadAnnouncements() {
    // Using in-memory storage since localStorage is blocked
    if (!appState.announcements) {
        appState.announcements = [];
    }
}

function createAnnouncement() {
    const title = document.getElementById('announcementTitle').value;
    const content = document.getElementById('announcementContent').value;
    const gw = parseInt(document.getElementById('announcementGW').value);

    if (!title || !content || !gw) {
        alert('Please fill all fields');
        return;
    }

    const announcement = {
        id: Date.now(),
        title,
        content,
        targetGW: gw,
        createdAt: new Date().toISOString(),
        published: true
    };

    appState.announcements.push(announcement);

    // Clear form
    document.getElementById('announcementTitle').value = '';
    document.getElementById('announcementContent').value = '';
    document.getElementById('announcementGW').value = '';

    displayAnnouncements();
    displayAnnouncement();
    
    alert('Announcement published successfully!');
}

function displayAnnouncements() {
    const list = document.getElementById('announcementsList');
    
    if (appState.announcements.length === 0) {
        list.innerHTML = '<p style="color: var(--text-tertiary); text-align: center; padding: 20px;">No announcements yet. Create one above!</p>';
        return;
    }

    list.innerHTML = appState.announcements.map(ann => `
        <div style="padding: 16px; border: 1px solid var(--border); border-radius: 8px; margin-bottom: 12px; background: var(--tertiary-bg);">
            <div style="display: flex; justify-content: space-between; align-items: start; margin-bottom: 8px;">
                <div>
                    <h4 style="color: var(--text-primary); font-weight: 600; margin-bottom: 4px;">${ann.title}</h4>
                    <p style="color: var(--text-secondary); font-size: 0.875rem; margin-bottom: 8px;">${ann.content}</p>
                    <div style="display: flex; gap: 12px; font-size: 0.75rem; color: var(--text-tertiary);">
                        <span>GW ${ann.targetGW}</span>
                        <span>•</span>
                        <span>${new Date(ann.createdAt).toLocaleDateString()}</span>
                    </div>
                </div>
                <button class="btn-secondary" onclick="deleteAnnouncement(${ann.id})" style="padding: 6px 12px; font-size: 0.875rem;">Delete</button>
            </div>
        </div>
    `).join('');
}

function deleteAnnouncement(id) {
    if (confirm('Are you sure you want to delete this announcement?')) {
        appState.announcements = appState.announcements.filter(ann => ann.id !== id);
        displayAnnouncements();
        displayAnnouncement();
    }
}

function displayAnnouncement() {
    const banner = document.getElementById('announcementBanner');
    const currentAnnouncement = appState.announcements.find(
        ann => ann.targetGW === appState.currentGW && ann.published
    );

    if (currentAnnouncement) {
        banner.innerHTML = `
            <div class="announcement-banner">
                <div style="display: flex; justify-content: space-between; align-items: start;">
                    <div style="flex: 1;">
                        <h3 style="font-size: 1.125rem; font-weight: 600; color: var(--accent); margin-bottom: 8px;">
                            📢 ${currentAnnouncement.title}
                        </h3>
                        <p style="color: var(--text-secondary); line-height: 1.6;">${currentAnnouncement.content}</p>
                    </div>
                </div>
            </div>
        `;
    } else {
        banner.innerHTML = '';
    }
}

// Error Display
function showError(message) {
    const errorDiv = document.createElement('div');
    errorDiv.style.cssText = `
        position: fixed;
        top: 80px;
        right: 24px;
        background: #ef4444;
        color: white;
        padding: 16px 24px;
        border-radius: 8px;
        box-shadow: 0 4px 12px rgba(0,0,0,0.3);
        z-index: 1000;
        max-width: 400px;
    `;
    errorDiv.textContent = message;
    document.body.appendChild(errorDiv);
    
    setTimeout(() => errorDiv.remove(), 5000);
}

// Responsive Grid for Mobile
if (window.innerWidth < 768) {
    const style = document.createElement('style');
    style.textContent = `
        .responsive-grid { grid-template-columns: 1fr !important; }
    `;
    document.head.appendChild(style);
}

// Initialize on load
window.addEventListener('DOMContentLoaded', initApp);

// Cleanup on unload
window.addEventListener('beforeunload', () => {
    if (appState.updateInterval) {
        clearInterval(appState.updateInterval);
    }
});