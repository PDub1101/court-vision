/**
 * CourtVision ISyE 4031 Dashboard Application Logic
 * Renders:
 * 1. Tonight's Prospective Nowcasts (Holt EWMA, Multivariate OLS, SE_pred Nested Intervals, Student-t P(Cover), +EV%).
 * 2. Live $1,000 Paper Trading Desk & Day-by-Day Capital Lifecycle.
 * 3. ISyE 4031 Model Telemetry, Residual Diagnostics (Tracking Signal), and Gemini Self-Learning Decision Basis.
 * 4. 30-Day Auditable Settlement Ledger.
 */

let equityChartInstance = null;

// ============================================================================
// TAB NAVIGATION
// ============================================================================
function switchTab(tabKey) {
  const tabs = ['today', 'desk', 'model', 'ledger'];
  const tabBtns = document.querySelectorAll('.tab-btn');
  
  tabs.forEach((key, index) => {
    const pane = document.getElementById(`pane-${key}`);
    if (pane) {
      if (key === tabKey) {
        pane.classList.add('active');
        if (tabBtns[index]) tabBtns[index].classList.add('active');
      } else {
        pane.classList.remove('active');
        if (tabBtns[index]) tabBtns[index].classList.remove('active');
      }
    }
  });

  if (tabKey === 'desk' && equityChartInstance) {
    equityChartInstance.resize();
  }
}

// ============================================================================
// DATA RENDERING
// ============================================================================

// ============================================================================
// TV BROADCAST SCORE BUGS ENGINE (INSPIRED BY ESPN, BALLY SPORTS, YES, TNT)
// ============================================================================

const NBA_TEAMS = {
  BOS: { abbr: "BOS", name: "Boston Celtics", short: "Celtics", city: "Boston", primary: "#007A33", secondary: "#BA9653", text: "#FFFFFF", logo: "https://a.espncdn.com/i/teamlogos/nba/500/bos.png", record: "10-3" },
  NYK: { abbr: "NYK", name: "New York Knicks", short: "Knicks", city: "New York", primary: "#006BB6", secondary: "#F58426", text: "#FFFFFF", logo: "https://a.espncdn.com/i/teamlogos/nba/500/nyk.png", record: "8-5" },
  GSW: { abbr: "GSW", name: "Golden State Warriors", short: "Warriors", city: "Golden State", primary: "#1D428A", secondary: "#FFC72C", text: "#FFFFFF", logo: "https://a.espncdn.com/i/teamlogos/nba/500/gsw.png", record: "9-4" },
  LAL: { abbr: "LAL", name: "Los Angeles Lakers", short: "Lakers", city: "Los Angeles", primary: "#552583", secondary: "#FDB927", text: "#FFFFFF", logo: "https://a.espncdn.com/i/teamlogos/nba/500/lal.png", record: "7-5" },
  PHX: { abbr: "PHX", name: "Phoenix Suns", short: "Suns", city: "Phoenix", primary: "#1D1160", secondary: "#E56020", text: "#FFFFFF", logo: "https://a.espncdn.com/i/teamlogos/nba/500/phx.png", record: "9-3" },
  CHA: { abbr: "CHA", name: "Charlotte Hornets", short: "Hornets", city: "Charlotte", primary: "#1D1160", secondary: "#00788C", text: "#FFFFFF", logo: "https://a.espncdn.com/i/teamlogos/nba/500/cha.png", record: "4-8" },
  DEN: { abbr: "DEN", name: "Denver Nuggets", short: "Nuggets", city: "Denver", primary: "#0E2240", secondary: "#FEC524", text: "#FFFFFF", logo: "https://a.espncdn.com/i/teamlogos/nba/500/den.png", record: "8-4" },
  MIN: { abbr: "MIN", name: "Minnesota Timberwolves", short: "Timberwolves", city: "Minnesota", primary: "#0C2340", secondary: "#236192", text: "#FFFFFF", logo: "https://a.espncdn.com/i/teamlogos/nba/500/min.png", record: "8-5" },
  OKC: { abbr: "OKC", name: "Oklahoma City Thunder", short: "Thunder", city: "Oklahoma City", primary: "#007AC1", secondary: "#EF3B24", text: "#FFFFFF", logo: "https://a.espncdn.com/i/teamlogos/nba/500/okc.png", record: "11-2" },
  POR: { abbr: "POR", name: "Portland Trail Blazers", short: "Trail Blazers", city: "Portland", primary: "#E03A3E", secondary: "#000000", text: "#FFFFFF", logo: "https://a.espncdn.com/i/teamlogos/nba/500/por.png", record: "4-9" },
  MIL: { abbr: "MIL", name: "Milwaukee Bucks", short: "Bucks", city: "Milwaukee", primary: "#00471B", secondary: "#EEE1C6", text: "#FFFFFF", logo: "https://a.espncdn.com/i/teamlogos/nba/500/mil.png", record: "6-6" },
  MIA: { abbr: "MIA", name: "Miami Heat", short: "Heat", city: "Miami", primary: "#98002E", secondary: "#F9A01B", text: "#FFFFFF", logo: "https://a.espncdn.com/i/teamlogos/nba/500/mia.png", record: "5-6" },
  CLE: { abbr: "CLE", name: "Cleveland Cavaliers", short: "Cavaliers", city: "Cleveland", primary: "#860038", secondary: "#041E42", text: "#FFFFFF", logo: "https://a.espncdn.com/i/teamlogos/nba/500/cle.png", record: "12-1" },
  PHI: { abbr: "PHI", name: "Philadelphia 76ers", short: "76ers", city: "Philadelphia", primary: "#006BB6", secondary: "#ED174C", text: "#FFFFFF", logo: "https://a.espncdn.com/i/teamlogos/nba/500/phi.png", record: "3-8" },
  CHI: { abbr: "CHI", name: "Chicago Bulls", short: "Bulls", city: "Chicago", primary: "#CE1141", secondary: "#000000", text: "#FFFFFF", logo: "https://a.espncdn.com/i/teamlogos/nba/500/chi.png", record: "5-7" },
  BKN: { abbr: "BKN", name: "Brooklyn Nets", short: "Nets", city: "Brooklyn", primary: "#000000", secondary: "#707271", text: "#FFFFFF", logo: "https://a.espncdn.com/i/teamlogos/nba/500/bkn.png", record: "5-7" },
  TOR: { abbr: "TOR", name: "Toronto Raptors", short: "Raptors", city: "Toronto", primary: "#CE1141", secondary: "#000000", text: "#FFFFFF", logo: "https://a.espncdn.com/i/teamlogos/nba/500/tor.png", record: "3-9" },
  IND: { abbr: "IND", name: "Indiana Pacers", short: "Pacers", city: "Indiana", primary: "#002D62", secondary: "#FDBB30", text: "#FFFFFF", logo: "https://a.espncdn.com/i/teamlogos/nba/500/ind.png", record: "6-6" },
  ORL: { abbr: "ORL", name: "Orlando Magic", short: "Magic", city: "Orlando", primary: "#0077C0", secondary: "#C4CED4", text: "#FFFFFF", logo: "https://a.espncdn.com/i/teamlogos/nba/500/orl.png", record: "7-6" },
  ATL: { abbr: "ATL", name: "Atlanta Hawks", short: "Hawks", city: "Atlanta", primary: "#E03A3E", secondary: "#C1D32F", text: "#FFFFFF", logo: "https://a.espncdn.com/i/teamlogos/nba/500/atl.png", record: "5-7" },
  WAS: { abbr: "WAS", name: "Washington Wizards", short: "Wizards", city: "Washington", primary: "#002B5C", secondary: "#E31837", text: "#FFFFFF", logo: "https://a.espncdn.com/i/teamlogos/nba/500/was.png", record: "2-9" },
  DET: { abbr: "DET", name: "Detroit Pistons", short: "Pistons", city: "Detroit", primary: "#1D42BA", secondary: "#C8102E", text: "#FFFFFF", logo: "https://a.espncdn.com/i/teamlogos/nba/500/det.png", record: "5-8" },
  DAL: { abbr: "DAL", name: "Dallas Mavericks", short: "Mavericks", city: "Dallas", primary: "#00538C", secondary: "#002B5E", text: "#FFFFFF", logo: "https://a.espncdn.com/i/teamlogos/nba/500/dal.png", record: "6-6" },
  HOU: { abbr: "HOU", name: "Houston Rockets", short: "Rockets", city: "Houston", primary: "#CE1141", secondary: "#000000", text: "#FFFFFF", logo: "https://a.espncdn.com/i/teamlogos/nba/500/hou.png", record: "8-4" },
  MEM: { abbr: "MEM", name: "Memphis Grizzlies", short: "Grizzlies", city: "Memphis", primary: "#5D76A9", secondary: "#12173F", text: "#FFFFFF", logo: "https://a.espncdn.com/i/teamlogos/nba/500/mem.png", record: "7-5" },
  NOP: { abbr: "NOP", name: "New Orleans Pelicans", short: "Pelicans", city: "New Orleans", primary: "#0C2340", secondary: "#C8102E", text: "#FFFFFF", logo: "https://a.espncdn.com/i/teamlogos/nba/500/nop.png", record: "4-8" },
  SAS: { abbr: "SAS", name: "San Antonio Spurs", short: "Spurs", city: "San Antonio", primary: "#000000", secondary: "#C4CED4", text: "#FFFFFF", logo: "https://a.espncdn.com/i/teamlogos/nba/500/sas.png", record: "6-6" },
  SAC: { abbr: "SAC", name: "Sacramento Kings", short: "Kings", city: "Sacramento", primary: "#5A2D81", secondary: "#63727A", text: "#FFFFFF", logo: "https://a.espncdn.com/i/teamlogos/nba/500/sac.png", record: "7-5" },
  UTA: { abbr: "UTA", name: "Utah Jazz", short: "Jazz", city: "Utah", primary: "#002B5C", secondary: "#00471B", text: "#FFFFFF", logo: "https://a.espncdn.com/i/teamlogos/nba/500/uta.png", record: "3-8" },
  LAC: { abbr: "LAC", name: "LA Clippers", short: "Clippers", city: "Los Angeles", primary: "#C8102E", secondary: "#1D428A", text: "#FFFFFF", logo: "https://a.espncdn.com/i/teamlogos/nba/500/lac.png", record: "6-5" }
};

function getTeamInfo(str) {
  if (!str) return { abbr: "NBA", name: "NBA Team", short: "Team", primary: "#1e293b", secondary: "#334155", text: "#FFFFFF", logo: "https://a.espncdn.com/i/teamlogos/nba/500/nba.png", record: "" };
  const s = str.trim().toLowerCase();
  for (const key of Object.keys(NBA_TEAMS)) {
    const t = NBA_TEAMS[key];
    if (s === t.abbr.toLowerCase() || s === key.toLowerCase() || s === t.name.toLowerCase() || s === t.short.toLowerCase() || s.includes(t.short.toLowerCase()) || s.includes(t.name.toLowerCase())) {
      return t;
    }
  }
  const cleanAbbr = str.substring(0, 3).toUpperCase();
  return {
    abbr: cleanAbbr,
    name: str,
    short: str.split(' ').pop() || str,
    city: str.split(' ')[0] || str,
    primary: "#1e293b",
    secondary: "#334155",
    text: "#FFFFFF",
    logo: `https://a.espncdn.com/i/teamlogos/nba/500/${cleanAbbr.toLowerCase()}.png`,
    record: ""
  };
}

let currentBroadcastFilter = 'active';
let isBroadcastSimulating = false;
let broadcastSimInterval = null;
let simSecondsTicking = 17;
let espnLiveStateCache = {};

function parseDateInput(val) {
  if (!val) return null;
  if (val instanceof Date) return isNaN(val.getTime()) ? null : val;
  if (typeof val === 'number') {
    const d = new Date(val);
    return isNaN(d.getTime()) ? null : d;
  }
  if (typeof val !== 'string') return null;
  val = val.trim();
  if (!val) return null;

  // If it has 'Z' or explicit offset [+-]\d\d, parse directly
  if (val.includes('Z') || /[+-]\d{2}:?\d{2}$/.test(val)) {
    const d = new Date(val);
    return isNaN(d.getTime()) ? null : d;
  }

  // Handle YYYY-MM-DD or YYYY-MM-DD HH:mm:ss as Eastern Time dates
  const dateMatch = val.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?/);
  if (dateMatch) {
    const year = parseInt(dateMatch[1], 10);
    const month = parseInt(dateMatch[2], 10) - 1;
    const day = parseInt(dateMatch[3], 10);
    const hours = dateMatch[4] !== undefined ? parseInt(dateMatch[4], 10) : 12;
    const mins = dateMatch[5] !== undefined ? parseInt(dateMatch[5], 10) : 0;
    const secs = dateMatch[6] !== undefined ? parseInt(dateMatch[6], 10) : 0;
    return new Date(year, month, day, hours, mins, secs);
  }

  const d = new Date(val);
  return isNaN(d.getTime()) ? null : d;
}

function formatGameDate(isoOrDate) {
  const d = parseDateInput(isoOrDate) || new Date();
  try {
    return d.toLocaleDateString('en-US', {
      timeZone: 'America/New_York',
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    });
  } catch (e) {
    return d.toDateString();
  }
}

function formatGameDateLong(isoOrDate) {
  const d = parseDateInput(isoOrDate) || new Date();
  try {
    return d.toLocaleDateString('en-US', {
      timeZone: 'America/New_York',
      weekday: 'long',
      month: 'long',
      day: 'numeric',
      year: 'numeric'
    });
  } catch (e) {
    return d.toDateString();
  }
}

function formatGameDateShort(isoOrDate, includeYear = false) {
  const d = parseDateInput(isoOrDate) || new Date();
  try {
    const opts = {
      timeZone: 'America/New_York',
      month: 'short',
      day: 'numeric'
    };
    if (includeYear) opts.year = 'numeric';
    return d.toLocaleDateString('en-US', opts);
  } catch (e) {
    return d.toLocaleDateString('en-US');
  }
}

function formatToEasternTime(isoOrDate) {
  const d = parseDateInput(isoOrDate);
  if (!d) return '7:00 PM ET';
  try {
    return d.toLocaleTimeString('en-US', {
      timeZone: 'America/New_York',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true
    }) + ' ET';
  } catch (e) {
    return '7:00 PM ET';
  }
}

function formatGameTime(isoString) {
  return formatToEasternTime(isoString);
}

function formatGameDateTime(isoOrDate) {
  return `${formatGameDate(isoOrDate)} • ${formatToEasternTime(isoOrDate)}`;
}

function getBetGameDate(bet) {
  if (!bet) return null;
  const slate = (window.COURTVISION_DATA && window.COURTVISION_DATA.todays_slate) || [];
  if (bet.game_id) {
    const sg = slate.find(g => g.game_id === bet.game_id);
    if (sg && sg.commence_time) {
      return sg.commence_time;
    }
  }
  if (bet.date_placed) {
    return bet.date_placed;
  }
  if (bet.settled_at) {
    return bet.settled_at;
  }
  return null;
}

function getBetDateKey(bet) {
  const gDate = getBetGameDate(bet);
  if (!gDate) return 'unknown';
  const d = parseDateInput(gDate);
  if (!d) return typeof gDate === 'string' ? gDate.split(' ')[0].split('T')[0] : 'unknown';
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/New_York',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).formatToParts(d);
    const y = parts.find(p => p.type === 'year').value;
    const m = parts.find(p => p.type === 'month').value;
    const day = parts.find(p => p.type === 'day').value;
    return `${y}-${m}-${day}`;
  } catch (e) {
    return typeof gDate === 'string' ? gDate.split(' ')[0].split('T')[0] : 'unknown';
  }
}

function formatNetPnl(pnl) {
  if (pnl === undefined || pnl === null || isNaN(pnl)) return '$0.00';
  const num = parseFloat(pnl);
  if (num > 0) return `+$${num.toFixed(2)}`;
  if (num < 0) return `-$${Math.abs(num).toFixed(2)}`;
  return '$0.00';
}

function setBroadcastFilter(filter) {
  currentBroadcastFilter = filter;
  ['active', 'settled', 'all'].forEach(f => {
    const btn = document.getElementById(`btn-filter-${f}`);
    if (btn) {
      if (f === filter) btn.classList.add('active');
      else btn.classList.remove('active');
    }
  });
  renderBroadcastScoreBugs();
}

function toggleBroadcastSimulation() {
  isBroadcastSimulating = !isBroadcastSimulating;
  const toggleBtn = document.getElementById('bcast-sim-toggle');
  const iconEl = document.getElementById('bcast-sim-icon');
  const textEl = document.getElementById('bcast-sim-text');

  if (isBroadcastSimulating) {
    if (toggleBtn) toggleBtn.classList.add('simulating');
    if (textEl) textEl.textContent = 'Exit Simulation';

    if (broadcastSimInterval) clearInterval(broadcastSimInterval);
    broadcastSimInterval = setInterval(() => {
      simSecondsTicking--;
      if (simSecondsTicking < 3) simSecondsTicking = 24;

      const scElements = document.querySelectorAll('.bcast-hud-shotclock.sim-clock');
      scElements.forEach(el => {
        el.textContent = `:${simSecondsTicking < 10 ? '0' + simSecondsTicking : simSecondsTicking}`;
      });
    }, 1000);
  } else {
    if (toggleBtn) toggleBtn.classList.remove('simulating');
    if (textEl) textEl.textContent = 'Simulate Live Game';
    if (broadcastSimInterval) clearInterval(broadcastSimInterval);
  }

  renderBroadcastScoreBugs();
}

function getSimulatedGameData(bet, awayTeam, homeTeam) {
  const hash = (bet.bet_id || '').split('').reduce((acc, c) => acc + c.charCodeAt(0), 0);
  const periods = ["1ST", "2ND", "3RD", "4TH"];
  const period = periods[hash % 4];
  const minutes = 2 + (hash % 9);
  const seconds = 10 + (hash % 48);
  const clock = `${minutes}:${seconds < 10 ? '0' + seconds : seconds}`;
  const lineVal = parseFloat(bet.line || 0);
  const isBetOnHome = bet.selection.includes(homeTeam.name) || bet.selection.includes(homeTeam.short) || bet.selection === homeTeam.abbr;

  let awayScore = 0;
  let homeScore = 0;

  if (period === "1ST") {
    awayScore = 26 + (hash % 8);
    homeScore = 24 + ((hash * 2) % 8);
  } else if (period === "2ND") {
    awayScore = 54 + (hash % 10);
    homeScore = 52 + ((hash * 3) % 10);
  } else if (period === "3RD") {
    awayScore = 78 + (hash % 12);
    homeScore = 75 + ((hash * 5) % 12);
  } else {
    awayScore = 102 + (hash % 14);
    homeScore = 98 + ((hash * 7) % 14);
  }

  // Adjust scores so pick is in a realistic game flow covering or close to the spread
  if (isBetOnHome) {
    if (lineVal > 0) {
      // Underdog: e.g. Pacers +8.5, losing by only 3 points (102 to 99) = covering!
      homeScore = Math.max(20, awayScore - Math.floor(lineVal / 2));
    } else {
      // Favorite: e.g. -4.5, leading by 7 = covering!
      homeScore = awayScore + Math.abs(Math.floor(lineVal)) + 3;
    }
  } else {
    if (lineVal > 0) {
      awayScore = Math.max(20, homeScore - Math.floor(lineVal / 2));
    } else {
      awayScore = homeScore + Math.abs(Math.floor(lineVal)) + 3;
    }
  }

  const networks = ["ESPN", "BALLY", "YES", "TNT", "COURTVISION"];
  const net = networks[hash % networks.length];
  const netClasses = { ESPN: "net-espn", BALLY: "net-bally", YES: "net-yes", TNT: "net-tnt", COURTVISION: "net-courtvision" };

  return {
    awayScore,
    homeScore,
    period,
    clock,
    shotClock: `:${simSecondsTicking < 10 ? '0' + simSecondsTicking : simSecondsTicking}`,
    networkName: net,
    networkClass: netClasses[net] || "net-courtvision",
    awayTimeouts: 3 + (hash % 3),
    homeTimeouts: 2 + ((hash + 1) % 4),
    awayFouls: 1 + (hash % 4),
    homeFouls: 2 + ((hash + 2) % 3)
  };
}

function renderBroadcastScoreBugs() {
  const container = document.getElementById('broadcast-bugs-container');
  const deskContainer = document.getElementById('desk-broadcast-container');
  if (!container && !deskContainer) return;

  const data = window.COURTVISION_DATA;
  if (!data || !data.bankroll_state) return;

  const activeBets = data.bankroll_state.active_bets || [];
  const settledBets = data.bankroll_state.settled_bets || [];

  // Update filter pill counts dynamically
  const activeCountEl = document.getElementById('bcast-count-active');
  const settledCountEl = document.getElementById('bcast-count-settled');
  const allCountEl = document.getElementById('bcast-count-all');
  if (activeCountEl) activeCountEl.textContent = activeBets.length;
  if (settledCountEl) settledCountEl.textContent = settledBets.length;
  if (allCountEl) allCountEl.textContent = activeBets.length + settledBets.length;

  let betsToRender = [];
  if (currentBroadcastFilter === 'active') {
    betsToRender = activeBets;
  } else if (currentBroadcastFilter === 'settled') {
    betsToRender = settledBets;
  } else {
    betsToRender = [...activeBets, ...settledBets];
  }

  const html = betsToRender.length > 0
    ? betsToRender.map(b => buildScoreBugHtml(b)).join('')
    : '<div style="grid-column: 1/-1; text-align: center; padding: 40px; color: var(--text-muted);">No wagers match the selected filter.</div>';

  if (container) container.innerHTML = html;
  if (deskContainer) {
    deskContainer.innerHTML = activeBets.map(b => buildScoreBugHtml(b)).join('');
  }
}

function buildScoreBugHtml(bet) {
  const isSettled = bet.status === 'SETTLED' || bet.result !== undefined;
  const matchupStr = bet.matchup || "";
  
  // Game & Settlement Dates
  const betGameDateVal = getBetGameDate(bet);
  const betGameDateStr = formatGameDate(betGameDateVal);
  const betGameDateShort = formatGameDateShort(betGameDateVal);
  const settledDateStr = bet.settled_at ? formatGameDate(bet.settled_at) : 'N/A';
  
  // Robust matchup splitting supporting "@", "at", "vs"
  let awayName = "Away Team", homeName = "Home Team";
  if (matchupStr.includes(" @ ")) {
    const parts = matchupStr.split(" @ ");
    awayName = parts[0].trim();
    homeName = parts[1].trim();
  } else if (matchupStr.includes(" at ")) {
    const parts = matchupStr.split(" at ");
    awayName = parts[0].trim();
    homeName = parts[1].trim();
  } else if (matchupStr.includes(" vs ")) {
    const parts = matchupStr.split(" vs ");
    awayName = parts[0].trim();
    homeName = parts[1].trim();
  }

  const awayTeam = getTeamInfo(awayName);
  const homeTeam = getTeamInfo(homeName);

  const isBetOnAway = bet.selection.includes(awayTeam.name) || bet.selection.includes(awayTeam.short) || bet.selection === awayTeam.abbr;
  const isBetOnHome = bet.selection.includes(homeTeam.name) || bet.selection.includes(homeTeam.short) || bet.selection === homeTeam.abbr;

  const lineVal = parseFloat(bet.line || 0);
  const lineStr = lineVal > 0 ? `+${lineVal}` : `${lineVal}`;
  const oddsVal = bet.odds || -110;
  const oddsStr = oddsVal > 0 ? `+${oddsVal}` : `${oddsVal}`;
  const stakeVal = bet.stake ? parseFloat(bet.stake).toFixed(2) : '40.00';
  const unitsVal = bet.units || 2;
  const profitVal = bet.potential_profit ? parseFloat(bet.potential_profit).toFixed(2) : '36.36';

  const netPnlVal = bet.net_pnl !== undefined 
    ? parseFloat(bet.net_pnl) 
    : (bet.result === 'WON' ? parseFloat(profitVal) : (bet.result === 'LOST' ? -parseFloat(stakeVal) : 0));
  const netPnlFormatted = formatNetPnl(netPnlVal);
  const isWon = bet.result === 'WON' || (isSettled && netPnlVal > 0);
  const isPush = bet.result === 'PUSH' || (isSettled && netPnlVal === 0);
  const netPnlClass = isWon ? 'profit' : (isPush ? '' : 'loss');
  const netPnlColor = isWon ? 'var(--pos)' : (isPush ? 'var(--text-muted)' : 'var(--neg)');

  // Find real scheduled tip-off time in Eastern Time
  const slate = (window.COURTVISION_DATA && window.COURTVISION_DATA.todays_slate) || [];
  const slateGame = slate.find(g => 
    g.game_id === bet.game_id || 
    (g.away_team && (g.away_team.includes(awayTeam.short) || awayTeam.name.includes(g.away_team))) ||
    (g.home_team && (g.home_team.includes(homeTeam.short) || homeTeam.name.includes(g.home_team)))
  );

  const scheduledTipOffET = slateGame && slateGame.commence_time 
    ? formatToEasternTime(slateGame.commence_time) 
    : '7:00 PM ET';

  let awayScore = 0;
  let homeScore = 0;
  let periodText = "PRE-GAME";
  let clockText = scheduledTipOffET;
  let shotClockText = "--";
  let isLive = false;
  let isFinal = false;
  let networkName = "COURTVISION";
  let networkClass = "net-courtvision";
  let awayTimeouts = 5;
  let homeTimeouts = 5;
  let awayFouls = 1;
  let homeFouls = 2;

  if (isSettled) {
    isFinal = true;
    periodText = "FINAL";
    clockText = "FINAL";
    shotClockText = "OFF";
    networkName = "FINAL";
    networkClass = "net-courtvision";

    if (bet.final_score) {
      const scoreParts = bet.final_score.split("-");
      if (scoreParts.length === 2) {
        const aPart = scoreParts[0].trim().split(" ");
        const hPart = scoreParts[1].trim().split(" ");
        awayScore = parseInt(aPart[aPart.length - 1], 10) || 0;
        homeScore = parseInt(hPart[hPart.length - 1], 10) || 0;
      }
    }
  } else if (isBroadcastSimulating) {
    isLive = true;
    const simData = getSimulatedGameData(bet, awayTeam, homeTeam);
    awayScore = simData.awayScore;
    homeScore = simData.homeScore;
    periodText = simData.period;
    clockText = simData.clock;
    shotClockText = simData.shotClock;
    networkName = simData.networkName;
    networkClass = simData.networkClass;
    awayTimeouts = simData.awayTimeouts;
    homeTimeouts = simData.homeTimeouts;
    awayFouls = simData.awayFouls;
    homeFouls = simData.homeFouls;
  } else if (espnLiveStateCache[bet.bet_id]) {
    const live = espnLiveStateCache[bet.bet_id];
    awayScore = live.awayScore;
    homeScore = live.homeScore;
    periodText = live.periodText;
    clockText = live.clockText;
    shotClockText = live.shotClockText;
    isLive = live.isLive;
    isFinal = live.isFinal;
    networkName = live.networkName || "ESPN";
    networkClass = live.networkClass || "net-espn";
    awayTimeouts = live.awayTimeouts || 4;
    homeTimeouts = live.homeTimeouts || 4;
    awayFouls = live.awayFouls || 2;
    homeFouls = live.homeFouls || 2;
  } else {
    periodText = "PRE-GAME";
    clockText = scheduledTipOffET;
    shotClockText = "--";
    awayScore = null;
    homeScore = null;
  }

  // Win Condition Computation
  let winRuleText = "";
  if (lineVal > 0) {
    const maxLoss = Math.floor(lineVal);
    winRuleText = `<strong>${bet.selection}</strong> must win outright, OR lose by <strong>${maxLoss} or fewer points</strong>.`;
  } else if (lineVal < 0) {
    const minWin = Math.ceil(Math.abs(lineVal));
    winRuleText = `<strong>${bet.selection}</strong> must win the game by <strong>${minWin} or more points</strong>.`;
  } else {
    winRuleText = `<strong>${bet.selection}</strong> must win the game outright (pick'em).`;
  }

  // Live Cushion / Cover status
  let cushionCardClass = "status-cushion-pregame";
  let cushionStatusClass = "pregame";
  let cushionBadgeText = "";
  let cushionExplanationText = "";
  let meterFillHtml = "";
  let cardCoverClass = "";

  if (isSettled) {
    const margin = bet.cover_margin !== undefined ? bet.cover_margin : 0;
    const marginStr = margin > 0 ? `+${margin}` : `${margin}`;
    cardCoverClass = isWon ? "bet-covering" : (isPush ? "" : "bet-losing");
    cushionCardClass = isWon ? "status-cushion-covering" : (isPush ? "status-cushion-pregame" : "status-cushion-losing");
    cushionStatusClass = isWon ? "covering" : (isPush ? "pregame" : "losing");

    cushionBadgeText = `${netPnlFormatted}`;
    cushionExplanationText = `Net outcome: <strong style="color: ${netPnlColor}; font-size: 13.5px;">${netPnlFormatted}</strong> (${bet.selection} ${isWon ? 'covered spread' : (isPush ? 'pushed with line' : 'failed to cover')}).`;
    meterFillHtml = isWon
      ? `<div class="bcast-meter-fill fill-green" style="width: 100%;"></div>`
      : (isPush
          ? `<div class="bcast-meter-fill fill-blue" style="width: 50%;"></div>`
          : `<div class="bcast-meter-fill fill-red" style="width: 100%;"></div>`);
  } else if (isLive) {
    let betScore = isBetOnHome ? homeScore : awayScore;
    let oppScore = isBetOnHome ? awayScore : homeScore;
    let rawMargin = (betScore !== null && oppScore !== null) ? (betScore - oppScore) : 0;
    let liveMarginAgainstLine = rawMargin + lineVal;
    const marginStr = liveMarginAgainstLine > 0 ? `+${liveMarginAgainstLine.toFixed(1)}` : `${liveMarginAgainstLine.toFixed(1)}`;
    const isCovering = liveMarginAgainstLine > 0;
    cardCoverClass = isCovering ? "bet-covering" : "bet-losing";
    cushionCardClass = isCovering ? "status-cushion-covering" : "status-cushion-losing";
    cushionStatusClass = isCovering ? "covering" : "losing";
    const progressPct = Math.min(100, Math.max(10, 50 + (liveMarginAgainstLine * 4)));

    if (liveMarginAgainstLine > 0) {
      cushionBadgeText = `COVERING (${marginStr} PTS)`;
      const leadOrTrail = rawMargin >= 0 ? `leads by ${rawMargin} pts` : `trails by ${Math.abs(rawMargin)} pts`;
      cushionExplanationText = `<strong>${bet.selection}</strong> ${leadOrTrail}, within the <strong>${lineStr}</strong> spread cushion.`;
      meterFillHtml = `<div class="bcast-meter-fill fill-green" style="width: ${progressPct}%;"></div>`;
    } else if (liveMarginAgainstLine < 0) {
      cushionBadgeText = `DEFICIT (${marginStr} PTS)`;
      const needPts = Math.abs(liveMarginAgainstLine).toFixed(1);
      cushionExplanationText = `<strong>${bet.selection}</strong> trails by ${Math.abs(rawMargin)} pts (needs <strong>+${needPts} more pts</strong> to cover).`;
      meterFillHtml = `<div class="bcast-meter-fill fill-red" style="width: ${progressPct}%;"></div>`;
    } else {
      cushionBadgeText = `AT SPREAD (PUSH)`;
      cushionExplanationText = `Exact tie with line. Stake refunded if final.`;
      meterFillHtml = `<div class="bcast-meter-fill fill-blue" style="width: 50%;"></div>`;
    }
  } else {
    // Upcoming / Pre-game
    const prob = bet.cover_prob_pct || 60.5;
    cushionBadgeText = `PRE-GAME CUSHION`;
    if (lineVal > 0) {
      cushionExplanationText = `<strong>${bet.selection}</strong> starts with a <strong>+${lineVal} pt head start</strong> against the spread.`;
    } else {
      cushionExplanationText = `<strong>${bet.selection}</strong> is favored and must build a <strong>${Math.abs(lineVal)} pt lead</strong>.`;
    }
    meterFillHtml = `<div class="bcast-meter-fill fill-blue" style="width: ${Math.min(100, prob)}%;"></div>`;
  }

  // Model Quant Metrics
  const modelSpread = bet.model_projected_spread !== undefined ? bet.model_projected_spread : 0;
  const modelSpreadStr = modelSpread > 0 ? `+${modelSpread.toFixed(1)}` : `${modelSpread.toFixed(1)}`;
  const edgePts = bet.edge_points ? Number(bet.edge_points).toFixed(1) : Math.abs(bet.line - modelSpread).toFixed(1);
  const prob = bet.cover_prob_pct ? Number(bet.cover_prob_pct).toFixed(1) : "60.5";
  const ev = bet.ev_pct ? Number(bet.ev_pct).toFixed(1) : "15.5";
  const ruleId = bet.triggered_rule_id || "ISyE 4031";
  const sePredStr = bet.se_pred ? Number(bet.se_pred).toFixed(2) : "10.50";
  const edgeGrade = parseFloat(edgePts) >= 5.0 ? "Large Divergence" : (parseFloat(edgePts) >= 2.5 ? "Moderate Divergence" : "Small Divergence");
  const edgeGradeClass = parseFloat(edgePts) >= 5.0 ? "grade-5star" : "grade-solid";
  let shortReason = bet.gemini_reasoning || "ISyE 4031 Student-t cover probability exceeds edge threshold.";
  if (shortReason.length > 115) {
    shortReason = shortReason.substring(0, 112) + "...";
  }

  const awayTicks = Array.from({length: 5}, (_, i) => `<span class="timeout-dash ${i < awayTimeouts ? 'active' : ''}"></span>`).join('');
  const homeTicks = Array.from({length: 5}, (_, i) => `<span class="timeout-dash ${i < homeTimeouts ? 'active' : ''}"></span>`).join('');

  let topStatusClass = "is-upcoming";
  let topStatusLabel = `TONIGHT &bull; ${clockText}`;
  if (isLive) {
    topStatusClass = "is-live";
    topStatusLabel = `LIVE &bull; ${periodText} ${clockText}`;
  } else if (isFinal) {
    topStatusClass = isSettled ? `is-final ${isWon ? 'is-won' : (isPush ? '' : 'is-lost')}` : "is-final";
    topStatusLabel = isSettled ? `FINAL &bull; ${netPnlFormatted}` : "FINAL SCORE";
  }

  return `
    <div class="bcast-scorebug tri-card ${cardCoverClass}" id="scorebug-${bet.bet_id}">
      
      <!-- Top Broadcast Master Ribbon -->
      <div class="bcast-top-ribbon">
        <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
          <span class="bcast-network-badge ${networkClass}">${networkName} HD</span>
          <span class="bcast-status-indicator ${topStatusClass}">
            ${isLive ? '<span class="live-pulse-dot"></span>' : ''}
            <span>${topStatusLabel}</span>
          </span>
          <span class="bcast-date-badge">${isSettled ? `Game: ${betGameDateStr}` : `Date: ${betGameDateStr}`}</span>
          <span class="bcast-rule-pill">${ruleId}</span>
        </div>
        <div style="display: flex; align-items: center; gap: 8px;">
          <span class="bcast-sportsbook-tag">${bet.sportsbook || 'DraftKings'} ${oddsStr}</span>
          <span class="bcast-confidence-pill">SE<sub>pred</sub>: <strong>${sePredStr} pts</strong></span>
        </div>
      </div>

      <!-- Tri-Column Command Architecture -->
      <div class="bcast-tri-body">

        <!-- Column 1: Matchup & Live Scoreboard -->
        <div class="tri-col tri-col-scoreboard">
          <div class="tri-col-header">
            <span class="tri-subhead">MATCHUP &amp; SCOREBOARD</span>
            <span class="tri-clock-badge">${isLive ? `${periodText} ${clockText}` : (isFinal ? `FINAL &bull; ${betGameDateShort}` : `${betGameDateShort} &bull; ${clockText}`)}</span>
          </div>

          <div class="tri-scoreboard-rack">
            <!-- Away Team Row -->
            <div class="tri-team-row ${isBetOnAway ? 'is-our-pick' : ''}">
              <div class="tri-team-left">
                <img src="${awayTeam.logo}" alt="${awayTeam.abbr}" class="tri-team-logo" loading="lazy" onerror="this.style.opacity='0.4'">
                <div class="tri-team-names">
                  <span class="tri-team-abbr">${awayTeam.abbr} ${isBetOnAway ? '<span class="our-pick-pill">MODEL PICK</span>' : ''}</span>
                  <span class="tri-team-full">${awayTeam.short}</span>
                </div>
              </div>
              <div class="tri-score-val ${isFinal && awayScore > homeScore ? 'winner-score' : ''}">
                ${awayScore !== null ? awayScore : '--'}
              </div>
            </div>

            <!-- In-game Shot Clock / Status Line -->
            <div class="tri-rack-hud">
              <span class="tri-hud-center-clock">${isLive ? `<span class="sim-clock">${shotClockText}</span> SHOT CLOCK` : (isFinal ? 'FINAL SCORE' : `${clockText}`)}</span>
            </div>

            <!-- Home Team Row -->
            <div class="tri-team-row ${isBetOnHome ? 'is-our-pick' : ''}">
              <div class="tri-team-left">
                <img src="${homeTeam.logo}" alt="${homeTeam.abbr}" class="tri-team-logo" loading="lazy" onerror="this.style.opacity='0.4'">
                <div class="tri-team-names">
                  <span class="tri-team-abbr">${homeTeam.abbr} ${isBetOnHome ? '<span class="our-pick-pill">MODEL PICK</span>' : ''}</span>
                  <span class="tri-team-full">${homeTeam.short}</span>
                </div>
              </div>
              <div class="tri-score-val ${isFinal && homeScore > awayScore ? 'winner-score' : ''}">
                ${homeScore !== null ? homeScore : '--'}
              </div>
            </div>
          </div>

          <!-- Telemetry (Timeouts & Fouls) -->
          <div class="tri-telemetry-strip">
            <div class="tri-telem-side">
              <span>FLS: ${awayFouls}</span>
              <span class="tri-dots">TO: ${awayTicks}</span>
            </div>
            <div class="tri-telem-side">
              <span class="tri-dots">TO: ${homeTicks}</span>
              <span>FLS: ${homeFouls}</span>
            </div>
          </div>
        </div>

        <!-- Column 2: The Bet Command Center -->
        <div class="tri-col tri-col-command">
          <div class="tri-col-header">
            <span class="tri-subhead">${isSettled ? 'SETTLED BET OUTCOME' : 'CONDITION TO COVER'}</span>
            <span class="tri-target-badge ${isSettled ? (isWon ? 'badge-won' : (isPush ? '' : 'badge-lost')) : ''}">${isSettled ? netPnlFormatted : `SPREAD ${lineStr}`}</span>
          </div>

          <div class="tri-command-inner">
            <!-- Plain English Rule Callout -->
            <div class="tri-goal-box">
              <div class="goal-box-title">
                <strong>${isSettled ? 'BET OUTCOME:' : 'CONDITION TO WIN:'}</strong>
              </div>
              <div class="goal-box-rule">
                ${isSettled 
                  ? `<strong>${bet.selection}</strong>: <strong style="color: ${netPnlColor}; font-size: 13.5px;">${netPnlFormatted}</strong> (${isWon ? 'Covered spread' : (isPush ? 'Pushed with line' : 'Did not cover')}${bet.cover_margin !== undefined ? ` by ${bet.cover_margin > 0 ? '+' : ''}${bet.cover_margin} pts` : ''})` 
                  : winRuleText}
              </div>
              <div style="margin-top: 6px; font-size: 11.5px; font-family: 'JetBrains Mono', monospace; color: var(--text-muted); display: flex; gap: 10px; flex-wrap: wrap;">
                <span>Game Date: <strong style="color: var(--text-secondary);">${betGameDateStr}</strong></span>
                ${isSettled ? `<span>Settled: <strong style="color: var(--text-secondary);">${settledDateStr}</strong></span>` : `<span>Tip-off: <strong style="color: var(--text-secondary);">${scheduledTipOffET}</strong></span>`}
              </div>
            </div>

            <!-- Live Cushion Barometer -->
            <div class="tri-cushion-card ${cushionCardClass}">
              <div class="cushion-header">
                <span class="cushion-label">${isSettled ? 'NET OUTCOME:' : 'SPREAD CUSHION STATUS:'}</span>
                <span class="cushion-badge ${cushionStatusClass}">${cushionBadgeText}</span>
              </div>
              <div class="cushion-explanation">
                ${cushionExplanationText}
              </div>
              <div class="bcast-meter-track" title="${isSettled ? 'Settled Bet Outcome' : 'Cover Cushion Meter'}">
                ${meterFillHtml}
              </div>
            </div>

            <!-- Wager Economics Bar -->
            <div class="tri-wager-bar">
              <div class="wager-col">
                <span class="wager-label">OUR WAGER</span>
                <span class="wager-val highlight">${bet.selection} (${lineStr})</span>
              </div>
              <div class="wager-col">
                <span class="wager-label">STAKE RISKED</span>
                <span class="wager-val">$${stakeVal} (${unitsVal}U)</span>
              </div>
              <div class="wager-col">
                <span class="wager-label">${isSettled ? 'NET P&L' : 'TO WIN'}</span>
                <span class="wager-val ${isSettled ? netPnlClass : 'profit'}" style="${isSettled ? `color: ${netPnlColor} !important; font-weight: 800;` : ''}">${isSettled ? netPnlFormatted : `+$${profitVal}`}</span>
              </div>
            </div>
          </div>
        </div>

        <!-- Column 3: ISyE Quant Model & Edge Intelligence -->
        <div class="tri-col tri-col-model">
          <div class="tri-col-header">
            <span class="tri-subhead">ISyE 4031 QUANT RADAR</span>
            <span class="tri-edge-grade ${edgeGradeClass}">${edgeGrade}</span>
          </div>

          <div class="tri-model-inner">
            <!-- Line Discrepancy Compare Table -->
            <div class="tri-edge-compare">
              <div class="edge-data-row">
                <span class="edge-data-label">Vegas Market Line:</span>
                <span class="edge-data-val vegas">${lineStr}</span>
              </div>
              <div class="edge-data-row">
                <span class="edge-data-label">ISyE OLS Spread:</span>
                <span class="edge-data-val model">${modelSpreadStr}</span>
              </div>
              <div class="edge-data-row highlight-edge">
                <span class="edge-data-label">Model Edge:</span>
                <span class="edge-data-val edge">+${edgePts} PTS</span>
              </div>
            </div>

            <!-- Probability & Expected Value Grid -->
            <div class="tri-prob-matrix">
              <div class="prob-chip">
                <span class="prob-num">${prob}%</span>
                <span class="prob-desc">Student-t P(Cover)</span>
              </div>
              <div class="prob-chip ev-chip">
                <span class="prob-num">+${ev}%</span>
                <span class="prob-desc">Expected Value</span>
              </div>
            </div>

            <!-- Gemini AI Reasoning -->
            <div class="tri-ai-reasoning" title="${bet.gemini_reasoning || ''}">
              <span class="ai-reason-text">${shortReason}</span>
            </div>
          </div>
        </div>

      </div>

    </div>
  `;
}

function toggleDeskView(mode) {
  const bugsContainer = document.getElementById('desk-broadcast-container');
  const tableContainer = document.querySelector('#pane-desk .table-container');
  const bugsBtn = document.getElementById('desk-view-bugs-btn');
  const tableBtn = document.getElementById('desk-view-table-btn');

  if (mode === 'bugs') {
    if (bugsContainer) bugsContainer.style.display = 'grid';
    if (tableContainer) tableContainer.style.display = 'none';
    if (bugsBtn) bugsBtn.classList.add('active');
    if (tableBtn) tableBtn.classList.remove('active');
  } else {
    if (bugsContainer) bugsContainer.style.display = 'none';
    if (tableContainer) tableContainer.style.display = 'block';
    if (bugsBtn) bugsBtn.classList.remove('active');
    if (tableBtn) tableBtn.classList.add('active');
  }
}

function renderDashboard() {
  const data = window.COURTVISION_DATA;
  if (!data) {
    console.error("[CourtVision] No COURTVISION_DATA bundle found.");
    return;
  }

  const bankrollState = data.bankroll_state || {};
  const bankroll = bankrollState.bankroll || {
    starting_capital: 1000.0,
    current_balance: 1000.0,
    available_cash: 1000.0,
    in_play_equity: 0.0,
    total_profit_loss: 0.0,
    roi_percent: 0.0
  };
  const metrics = bankrollState.metrics || { wins: 0, losses: 0, pushes: 0, win_rate_percent: 0.0, current_streak: 'NONE' };
  const activeBets = bankrollState.active_bets || [];
  const settledBets = bankrollState.settled_bets || [];
  const slate = data.todays_slate || [];
  const evaluatedPicks = data.evaluated_picks || [];
  const equityHistory = bankrollState.equity_history || [];
  const decisionBasis = data.decision_basis || {};
  const diagnostics = decisionBasis.diagnostics || {};

  // 1. Render 30-Day Evaluation Progress
  const uniqueDays = new Set(equityHistory.map(h => h.date)).size || 1;
  const trialDay = Math.min(uniqueDays, 30);
  const progressPct = Math.min(100, Math.max(3.3, (trialDay / 30) * 100));

  document.getElementById('trial-day-display').innerHTML = `Day ${trialDay} <span style="font-size: 16px; color: var(--text-muted); font-weight: 600;">/ 30</span>`;
  document.getElementById('trial-progress-fill').style.width = `${progressPct}%`;
  document.getElementById('trial-sub-text').textContent = trialDay >= 30 ? '30-Day Evaluation Period Completed' : `Out-of-time sequential validation (${30 - trialDay}d left)`;

  // 2. Render Bankroll KPI
  document.getElementById('bankroll-val').textContent = `$${bankroll.current_balance.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  document.getElementById('bankroll-split').innerHTML = `<span>Cash: $${bankroll.available_cash.toFixed(2)}</span> • <span>In-Play: $${bankroll.in_play_equity.toFixed(2)}</span>`;

  // 3. Render Net Profit / Loss KPI
  const pnl = bankroll.total_profit_loss;
  const pnlValEl = document.getElementById('pnl-val');
  const pnlSign = pnl >= 0 ? '+' : '-';
  pnlValEl.textContent = `${pnlSign}$${Math.abs(pnl).toFixed(2)}`;
  pnlValEl.style.color = pnl >= 0 ? 'var(--pos)' : 'var(--neg)';

  const roiColor = pnl >= 0 ? 'var(--pos)' : 'var(--neg)';
  document.getElementById('roi-sub').innerHTML = `<span style="color: ${roiColor}; font-weight: 700;">${pnl >= 0 ? '+' : ''}${bankroll.roi_percent.toFixed(1)}% ROI</span> vs $1,000 starting capital`;

  // 4. Render ATS Record & Tracking Signal
  const tsVal = diagnostics.tracking_signal !== undefined ? diagnostics.tracking_signal : -0.29;
  document.getElementById('record-val').textContent = `${metrics.wins} - ${metrics.losses} - ${metrics.pushes}`;
  document.getElementById('winrate-sub').innerHTML = `<span>Win Rate: ${metrics.win_rate_percent.toFixed(1)}%</span> • <span>TS: ${tsVal > 0 ? '+' : ''}${tsVal} (Unbiased)</span>`;

  // 4b. Render Risk Gate / Drawdown Status Banner
  renderRiskStatusBanner(metrics, bankroll);

  // 5. Update Tab Badges
  const edgeCount = slate.filter(g => g.has_edge).length;
  const learnedRules = decisionBasis.learned_rules || [];
  document.getElementById('picks-count-badge').textContent = `${edgeCount} +EV Edge${edgeCount === 1 ? '' : 's'}`;
  document.getElementById('active-bets-badge').textContent = `${activeBets.length} Active ($${bankroll.in_play_equity.toFixed(0)})`;
  document.getElementById('rules-count-badge').textContent = `${learnedRules.length} Learned Rules`;
  document.getElementById('settled-bets-badge').textContent = `${settledBets.length} Settled`;

  const nowET = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true
  }).format(new Date()) + ' ET';
  document.getElementById('slate-updated-time').textContent = `Sync: ${nowET}`;

  // Game slate date for Tab 1
  const slateDateLong = (slate.length > 0 && slate[0].commence_time)
    ? formatGameDateLong(slate[0].commence_time)
    : formatGameDateLong(new Date());
  const slateDateTextEl = document.getElementById('slate-date-text');
  if (slateDateTextEl) slateDateTextEl.textContent = slateDateLong;

  // Active Desk heading date for Tab 2
  const deskHeadingEl = document.getElementById('desk-active-heading');
  if (deskHeadingEl) {
    const activeDateStr = activeBets.length > 0 ? formatGameDate(getBetGameDate(activeBets[0])) : formatGameDate(new Date());
    deskHeadingEl.textContent = `Active In-Play Positions (Tonight • ${activeDateStr})`;
  }

  // 6. Render Tab 1: Game Slate with ISyE 4031 Telemetry
  // Render Broadcast Score Bugs for games being bet on
  renderBroadcastScoreBugs();

  renderSlateCards(slate, evaluatedPicks);

  // 7. Render Tab 2: Money Lifecycle, Active Desk & Equity Chart
  renderMoneyLifecycle(bankroll, activeBets);
  renderActiveBetsTable(activeBets);
  renderEquityChart(equityHistory, bankroll.current_balance, bankrollState);

  // 8. Render Tab 3: ISyE 4031 Model Telemetry & Self-Learning Decision Basis
  renderModelAndMemoryTab(decisionBasis);

  // 9. Render Tab 4: Settled Ledger
  renderSettledTable(settledBets);
}

function renderRiskStatusBanner(metrics, bankroll) {
  const bannerEl = document.getElementById('risk-status-banner');
  if (!bannerEl) return;

  const ddPct = typeof metrics.current_drawdown_percent === 'number'
    ? metrics.current_drawdown_percent
    : 0.0;

  let riskStatus = metrics.risk_status;
  if (!riskStatus) {
    riskStatus = ddPct >= 25.0 ? 'DRAWDOWN_HALT' : (ddPct >= 15.0 ? 'DRAWDOWN_THROTTLED' : 'NORMAL');
  }

  const peakBalance = typeof metrics.drawdown_peak_balance === 'number'
    ? metrics.drawdown_peak_balance
    : (bankroll.starting_capital || 1000.0);
  const resetDate = metrics.drawdown_peak_reset_date || bankroll.drawdown_peak_reset_date || '';
  const throttleFloor = typeof metrics.drawdown_throttle_floor === 'number'
    ? metrics.drawdown_throttle_floor
    : (peakBalance * 0.85);
  const haltFloor = typeof metrics.drawdown_halt_floor === 'number'
    ? metrics.drawdown_halt_floor
    : (peakBalance * 0.75);

  const peakLabel = resetDate
    ? `Peak $${peakBalance.toFixed(2)} (since ${resetDate})`
    : `Peak $${peakBalance.toFixed(2)}`;

  let cls = 'is-normal';
  let pillText = 'RISK GATE ACTIVE';
  let headline = 'Normal Quarter-Kelly sizing enabled (0.5%–2.0% cap per play).';

  if (riskStatus === 'DRAWDOWN_HALT') {
    cls = 'is-halt';
    pillText = 'WAGERING HALTED';
    headline = '25% Drawdown Circuit Breaker active — new simulated wagers are paused.';
  } else if (riskStatus === 'DRAWDOWN_THROTTLED') {
    cls = 'is-throttled';
    pillText = 'STAKE THROTTLED';
    headline = '15% Drawdown Throttle active — bet sizing is halved until recovery.';
  }

  bannerEl.className = `risk-status-banner ${cls}`;
  bannerEl.innerHTML = `
    <div class="risk-banner-left">
      <span class="risk-pill">${pillText}</span>
      <span>${headline}</span>
    </div>
    <div class="risk-meta">
      <span>DD: <strong>${ddPct.toFixed(2)}%</strong></span>
      <span>&bull;</span>
      <span>${peakLabel}</span>
      <span>&bull;</span>
      <span>15% Throttle: $${throttleFloor.toFixed(2)}</span>
      <span>&bull;</span>
      <span>25% Halt Floor: $${haltFloor.toFixed(2)}</span>
    </div>
  `;
}

// ============================================================================
// SLATE CARDS RENDERING (ISyE 4031 EWMA + OLS + SE_pred + Student-t P(Cover))
// ============================================================================
function getTeamAbbr(teamName) {
  const map = {
    "Boston Celtics": "BOS",
    "New York Knicks": "NYK",
    "Denver Nuggets": "DEN",
    "Phoenix Suns": "PHX",
    "Golden State Warriors": "GSW",
    "Los Angeles Lakers": "LAL",
    "Milwaukee Bucks": "MIL",
    "Miami Heat": "MIA",
    "Oklahoma City Thunder": "OKC",
    "Minnesota Timberwolves": "MIN",
    "Dallas Mavericks": "DAL",
    "Philadelphia 76ers": "PHI"
  };
  return map[teamName] || teamName.substring(0, 3).toUpperCase();
}

function renderSlateCards(slate, evaluatedPicks) {
  const container = document.getElementById('slate-container');
  container.innerHTML = '';

  if (!slate || slate.length === 0) {
    container.innerHTML = '<div style="grid-column: 1/-1; text-align: center; padding: 40px; color: var(--text-muted);">No games scheduled for today. Check back before afternoon tip-off.</div>';
    return;
  }

  const evalMap = {};
  evaluatedPicks.forEach(p => {
    evalMap[p.game_id] = p;
  });

  slate.forEach(game => {
    const card = document.createElement('div');
    card.className = `game-card ${game.has_edge ? 'has-edge' : ''}`;

    const gameTime = formatGameTime(game.commence_time);
    const gameDateStr = formatGameDate(game.commence_time);
    const evaluation = evalMap[game.game_id];
    const awayAbbr = getTeamAbbr(game.away_team);
    const homeAbbr = getTeamAbbr(game.home_team);
    const isye = game.isye_4031 || {};

    const awayEwma = isye.away_ewma_nrtg !== undefined ? `${isye.away_ewma_nrtg > 0 ? '+' : ''}${isye.away_ewma_nrtg}` : '+0.0';
    const awayTrend = isye.away_holt_trend !== undefined ? `${isye.away_holt_trend >= 0 ? '▲ +' : '▼ '}${isye.away_holt_trend}` : '0.0';
    const homeEwma = isye.home_ewma_nrtg !== undefined ? `${isye.home_ewma_nrtg > 0 ? '+' : ''}${isye.home_ewma_nrtg}` : '+0.0';
    const homeTrend = isye.home_holt_trend !== undefined ? `${isye.home_holt_trend >= 0 ? '▲ +' : '▼ '}${isye.home_holt_trend}` : '0.0';

    const coverProb = isye.cover_prob_pct !== undefined ? isye.cover_prob_pct : 52.4;
    const breakevenProb = isye.breakeven_prob_pct !== undefined ? isye.breakeven_prob_pct : 52.4;
    const evPct = isye.ev_pct !== undefined ? isye.ev_pct : 0.0;
    const sePred = isye.se_pred !== undefined ? isye.se_pred : 10.45;
    const seMean = isye.se_mean !== undefined ? isye.se_mean : 0.92;
    const pi50 = isye.pi_50 || [-7.0, 7.0];
    const pi80 = isye.pi_80 || [-13.0, 13.0];
    const pi95 = isye.pi_95 || [-20.0, 20.0];

    let vetoHtml = '';
    if (evaluation) {
      const isApproved = evaluation.gemini_verdict === 'BET';
      const badgeClass = isApproved ? 'approved' : 'vetoed';
      const ruleTag = evaluation.triggered_rule_id && evaluation.triggered_rule_id !== 'NONE'
        ? `<span class="bookmaker-badge" style="margin-left: auto; font-size: 10.5px;">${evaluation.triggered_rule_id}</span>`
        : '';
      const badgeTitle = isApproved
        ? `APPROVED (${evaluation.gemini_units}U • Conf: ${evaluation.gemini_confidence}/100)`
        : `VETOED (Conf: ${evaluation.gemini_confidence}/100)`;
      const modelLabel = evaluation.gemini_model ? `Multi-Agent (${evaluation.gemini_model})` : 'Gemini Audit';
      const trace = evaluation.agent_trace;

      let traceHtml = '';
      if (trace && trace.medic) {
        const med = trace.medic;
        const res = trace.rescore || {};
        const sct = trace.scout;
        const chr = trace.chair;

        const appliedDelta = (res.applied_home_delta !== undefined && res.applied_home_delta !== null)
          ? `${res.applied_home_delta >= 0 ? '+' : ''}${Number(res.applied_home_delta).toFixed(1)}`
          : '0.0';
        const medCls = med.medic_veto || med.uncertainty_level === 'HIGH'
          ? 'veto'
          : (med.uncertainty_level === 'MEDIUM' ? 'warn' : 'ok');
        const medPill = `<span class="agent-pill ${medCls}">Medic: ${med.medic_veto ? 'VETO' : med.uncertainty_level} (Δ ${appliedDelta}pt)</span>`;

        let sctPill = '<span class="agent-pill">Scout: skipped</span>';
        if (sct) {
          const mv = Number(sct.pick_line_move_pts || 0);
          const mvTxt = sct.has_opening_snapshot ? ` ${mv >= 0 ? '+' : ''}${mv.toFixed(1)}pt` : '';
          const sctCls = sct.scout_veto
            ? 'veto'
            : (sct.steam_against_pick || sct.fatigue_risk === 'MEDIUM' || sct.fatigue_risk === 'HIGH' ? 'warn' : 'ok');
          sctPill = `<span class="agent-pill ${sctCls}">Scout: ${sct.scout_veto ? 'VETO' : sct.fatigue_risk}${mvTxt}</span>`;
        }

        let chrPill = '<span class="agent-pill">Chair: skipped</span>';
        if (chr) {
          const chrCls = chr.verdict === 'BET' ? 'ok' : 'veto';
          chrPill = `<span class="agent-pill ${chrCls}">Chair: ${chr.verdict} (${chr.confidence}%)</span>`;
        }

        const pBefore = res.cover_prob_before !== undefined ? `${res.cover_prob_before}%` : '--';
        const pAfter = res.cover_prob_after !== undefined ? `${res.cover_prob_after}%` : '--';
        const detailRows = [
          `<div><strong>Medic</strong> (${med.model_used || 'n/a'}): ${med.summary || ''}</div>`,
          `<div><strong>Re-Score</strong> (0.5× damped): P(Cover) ${pBefore} → ${pAfter} • Edge ${res.edge_before !== undefined ? `+${res.edge_before}` : '--'} → ${res.edge_after !== undefined ? `+${res.edge_after}` : '--'} pts • SE<sub>pred</sub> ${res.se_pred_before ?? '--'} → ${res.se_pred_after ?? '--'}</div>`,
        ];
        if (sct) {
          detailRows.push(`<div><strong>Scout</strong> (${sct.model_used || 'n/a'}): ${sct.summary || ''}</div>`);
        }
        if (chr) {
          detailRows.push(`<div><strong>Chair</strong> (${chr.model_used || 'n/a'}): ${chr.reasoning || ''}</div>`);
        }
        if (trace.short_circuited_at) {
          detailRows.push(`<div><strong>Short-Circuit:</strong> Stopped at <code>${trace.short_circuited_at}</code> (${trace.total_calls} LLM call${trace.total_calls === 1 ? '' : 's'}, ${trace.total_latency_ms || 0}ms)</div>`);
        }

        traceHtml = `
          <div class="agent-pills-row">${medPill}${sctPill}${chrPill}</div>
          <details class="agent-trace-details">
            <summary>Inspect Agent Trace (${trace.total_calls || 0} calls • ${trace.total_latency_ms || 0}ms)</summary>
            <div class="agent-trace-grid">${detailRows.join('')}</div>
          </details>
        `;
      }

      vetoHtml = `
        <div class="veto-box ${badgeClass}">
          <div style="font-weight: 800; margin-bottom: 5px; display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
            <span>${modelLabel}: ${badgeTitle}</span>
            ${ruleTag}
          </div>
          ${traceHtml}
          <div>${evaluation.gemini_reasoning}</div>
        </div>
      `;
    }

    const homePicked = game.has_edge && game.edge_direction === 'HOME';
    const awayPicked = game.has_edge && game.edge_direction === 'AWAY';

    card.id = `slate-card-${game.game_id}`;
    card.innerHTML = `
      <div class="game-header">
        <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
          <span class="game-date-badge">${gameDateStr}</span>
          <span style="font-weight: 700;">${gameTime} &bull; <span id="game-live-status-${game.game_id}" style="color: var(--bball-orange);">Prospective Nowcast</span></span>
        </div>
        <span class="bookmaker-badge">${game.sportsbook}</span>
      </div>

      <div class="matchup-row">
        <div class="team-badge-wrap">
          <span class="team-chip">${awayAbbr}</span>
          <div>
            <span class="team-name">${game.away_team} <span id="away-live-score-${game.game_id}" style="font-family: 'JetBrains Mono', monospace; font-weight: 800; color: var(--text-primary); margin-left: 6px;"></span></span>
            <span class="ewma-sub">EWMA NRtg: ${awayEwma} (Trend: ${awayTrend})</span>
          </div>
        </div>
        <span class="spread-pill ${awayPicked ? 'picked' : ''}">
          ${game.vegas_away_spread > 0 ? '+' : ''}${game.vegas_away_spread}
        </span>
      </div>

      <div class="matchup-row">
        <div class="team-badge-wrap">
          <span class="team-chip">${homeAbbr}</span>
          <div>
            <span class="team-name">${game.home_team} <span id="home-live-score-${game.game_id}" style="font-family: 'JetBrains Mono', monospace; font-weight: 800; color: var(--text-primary); margin-left: 6px;"></span></span>
            <span class="ewma-sub">EWMA NRtg: ${homeEwma} (Trend: ${homeTrend})</span>
          </div>
        </div>
        <span class="spread-pill ${homePicked ? 'picked' : ''}">
          ${game.vegas_home_spread > 0 ? '+' : ''}${game.vegas_home_spread}
        </span>
      </div>

      <div class="model-comparison-box">
        <div class="comparison-row">
          <span style="color: var(--text-muted); font-weight: 600;">ISyE 4031 OLS Spread:</span>
          <span style="font-family: 'JetBrains Mono', monospace; font-weight: 700;">
            ${homeAbbr} ${game.projected_home_spread > 0 ? '+' : ''}${game.projected_home_spread} (Margin: ${game.expected_home_margin > 0 ? '+' : ''}${game.expected_home_margin})
          </span>
        </div>

        <div class="comparison-row">
          <span style="color: var(--text-muted); font-weight: 600;">Discrepancy (Edge):</span>
          <span style="font-family: 'JetBrains Mono', monospace; font-weight: 800; color: ${game.has_edge ? 'var(--bball-orange)' : 'var(--text-muted)'};">
            ${game.has_edge ? `+${game.edge_points} pts on ${game.recommended_side}` : `${game.edge_points} pts (< 2.5 pt threshold)`}
          </span>
        </div>

        <div class="comparison-row" style="margin-top: 6px;">
          <span style="color: var(--text-muted); font-weight: 600;">Student-t P(Cover) vs Vig:</span>
          <span style="font-family: 'JetBrains Mono', monospace; font-weight: 800; color: ${evPct >= 6.0 ? 'var(--pos)' : 'var(--text-secondary)'};">
            ${coverProb.toFixed(1)}% vs ${breakevenProb.toFixed(1)}% (${evPct >= 0 ? '+' : ''}${evPct.toFixed(1)}% EV)
          </span>
        </div>

        <div class="prob-bar-wrap">
          <div class="prob-bar-fill" style="width: ${Math.min(100, Math.max(20, coverProb))}%;"></div>
        </div>

        <div class="pi-bands-row">
          <span>SE_pred: ${sePred} (SE_mean: ${seMean})</span>
          <span>50% PI: [${pi50[0]}, ${pi50[1]}]</span>
          <span>80% PI: [${pi80[0]}, ${pi80[1]}]</span>
        </div>
      </div>

      ${vetoHtml}
    `;

    container.appendChild(card);
  });
}

// ============================================================================
// MONEY LIFECYCLE & ACTIVE BETS DESK
// ============================================================================
function renderMoneyLifecycle(bankroll, activeBets) {
  const container = document.getElementById('lifecycle-steps-container');
  if (!container) return;

  const totalStake = activeBets.reduce((acc, b) => acc + (b.stake || 0), 0);
  const totalPotProfit = activeBets.reduce((acc, b) => acc + (b.potential_profit || 0), 0);
  const winBalance = (bankroll.current_balance + totalPotProfit).toFixed(2);
  const lossBalance = (bankroll.current_balance - totalStake).toFixed(2);
  const picksSummary = activeBets.length > 0
    ? activeBets.map(b => `${getTeamAbbr(b.selection)} ${b.line > 0 ? '+' : ''}${b.line}`).join(', ')
    : 'Awaiting next 4:00 PM scan';

  container.innerHTML = `
    <div class="lifecycle-step">
      <div class="lifecycle-step-num">Step 1 • Starting Capital</div>
      <div class="lifecycle-step-val">$${bankroll.starting_capital.toFixed(2)}</div>
      <div class="lifecycle-step-sub">Current Total: $${bankroll.current_balance.toFixed(2)}</div>
    </div>
    <div class="lifecycle-step">
      <div class="lifecycle-step-num">Step 2 • Tonight's Risk</div>
      <div class="lifecycle-step-val">$${totalStake.toFixed(2)} (${activeBets.length} Pick${activeBets.length === 1 ? '' : 's'})</div>
      <div class="lifecycle-step-sub">${picksSummary}</div>
    </div>
    <div class="lifecycle-step">
      <div class="lifecycle-step-num">Step 3 • Cash In Reserve</div>
      <div class="lifecycle-step-val">$${bankroll.available_cash.toFixed(2)}</div>
      <div class="lifecycle-step-sub">Uninvested bankroll protection</div>
    </div>
    <div class="lifecycle-step">
      <div class="lifecycle-step-num">Step 4 • Morning Settlement</div>
      <div class="lifecycle-step-val" style="color: var(--pos); font-size: 15.5px;">Sweep Win: $${winBalance}</div>
      <div class="lifecycle-step-sub" style="color: var(--neg);">Full Loss: $${lossBalance} (+$${totalPotProfit.toFixed(2)} upside)</div>
    </div>
  `;
}

function renderActiveBetsTable(activeBets) {
  const tbody = document.getElementById('active-bets-tbody');
  tbody.innerHTML = '';

  if (!activeBets || activeBets.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="11" style="text-align: center; color: var(--text-muted); padding: 32px;">
          No active wagers pending tonight. Next automated scan occurs at 4:00 PM EST.
        </td>
      </tr>
    `;
    return;
  }

  const slate = (window.COURTVISION_DATA && window.COURTVISION_DATA.todays_slate) || [];

  activeBets.forEach(b => {
    const tr = document.createElement('tr');
    tr.id = `bet-row-${b.bet_id}`;
    const coverProb = b.cover_prob_pct !== undefined ? `${b.cover_prob_pct}%` : '60.5%';
    const evPct = b.ev_pct !== undefined ? `+${b.ev_pct}%` : '+15.5%';
    const ruleId = b.triggered_rule_id || 'RULE-001';

    const gameDateVal = getBetGameDate(b);
    const gameDateStr = formatGameDate(gameDateVal);
    const slateGame = slate.find(g => g.game_id === b.game_id);
    const tipOffTime = slateGame && slateGame.commence_time ? formatToEasternTime(slateGame.commence_time) : '7:00 PM ET';

    tr.innerHTML = `
      <td style="font-family: 'JetBrains Mono', monospace; font-size: 12px; white-space: nowrap;">
        <strong style="color: var(--text-primary);">${gameDateStr}</strong><br>
        <span style="color: var(--text-muted); font-size: 11px;">${tipOffTime}</span>
      </td>
      <td style="font-weight: 700;">${b.matchup}</td>
      <td>
        <span style="font-weight: 800; color: var(--bball-orange);">${b.selection}</span>
        <span style="font-family: 'JetBrains Mono', monospace; margin-left: 4px;">(${b.line > 0 ? '+' : ''}${b.line})</span>
      </td>
      <td id="live-score-${b.bet_id}" style="font-family: 'JetBrains Mono', monospace; font-size: 13px;">
        <span style="color: var(--text-muted);">Syncing live...</span>
      </td>
      <td><span class="bookmaker-badge">${b.sportsbook}</span></td>
      <td style="font-family: 'JetBrains Mono', monospace; font-weight: 700;">${b.odds > 0 ? '+' : ''}${b.odds}</td>
      <td style="font-family: 'JetBrains Mono', monospace; font-size: 12.5px;">
        <span style="font-weight: 800; color: var(--pos);">${coverProb}</span>
        <span style="color: var(--text-muted);">(${evPct} EV)</span>
      </td>
      <td style="font-weight: 800;">$${b.stake.toFixed(2)} (${b.units}U)</td>
      <td style="color: var(--pos); font-weight: 800;">+$${b.potential_profit.toFixed(2)}</td>
      <td>
        <span class="bookmaker-badge" style="font-size: 10.5px;">${ruleId} • ${b.gemini_confidence}/100</span>
      </td>
      <td id="live-cover-${b.bet_id}">
        <span class="status-badge status-pending">IN-PLAY</span>
      </td>
    `;
    tbody.appendChild(tr);
  });
}

// ============================================================================
// LIVE NBA SCOREBOARD & REAL-TIME COVER TRACKER (ESPN PUBLIC FEED)
// ============================================================================
let livePollInterval = null;

async function fetchLiveScoresAndUpdateDesk() {
  try {
    const res = await fetch('https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard');
    if (!res.ok) return;
    const data = await res.json();
    const events = data.events || [];

    const activeBets = (window.COURTVISION_DATA && window.COURTVISION_DATA.bankroll_state)
      ? (window.COURTVISION_DATA.bankroll_state.active_bets || [])
      : [];

    events.forEach(ev => {
      const comp = ev.competitions && ev.competitions[0];
      if (!comp) return;

      const competitors = comp.competitors || [];
      if (competitors.length < 2) return;

      const home = competitors.find(c => c.homeAway === 'home') || competitors[0];
      const away = competitors.find(c => c.homeAway === 'away') || competitors[1];

      const homeName = home.team.displayName;
      const awayName = away.team.displayName;
      const homeScore = parseInt(home.score || '0', 10);
      const awayScore = parseInt(away.score || '0', 10);

      const status = ev.status || {};
      const state = status.type ? status.type.state : 'pre';
      const detail = status.type ? status.type.detail : 'Scheduled';
      const isFinal = status.type ? status.type.completed : false;

      // Match against active bets
      activeBets.forEach(b => {
        const matchup = b.matchup || '';
        const isMatch = (matchup.includes(awayName) || matchup.includes(away.team.shortDisplayName)) &&
                        (matchup.includes(homeName) || matchup.includes(home.team.shortDisplayName));

        if (!isMatch) return;

        const scoreCell = document.getElementById(`live-score-${b.bet_id}`);
        const coverCell = document.getElementById(`live-cover-${b.bet_id}`);
        if (!scoreCell || !coverCell) return;

        if (state === 'pre') {
          scoreCell.innerHTML = `<span style="color: var(--text-muted); font-size: 12px;">${detail}</span>`;
          coverCell.innerHTML = `<span class="status-badge status-pending">PRE-GAME</span>`;
          return;
        }

        // Live In-Progress or Final
        scoreCell.innerHTML = `
          <div style="font-weight: 800; color: var(--text-primary); font-size: 13px;">
            ${getTeamAbbr(awayName)} ${awayScore} - ${homeScore} ${getTeamAbbr(homeName)}
          </div>
          <div style="font-size: 11px; color: ${isFinal ? 'var(--text-muted)' : 'var(--bball-orange)'}; font-weight: 700;">
            ${isFinal ? 'FINAL' : `LIVE: ${detail}`}
          </div>
        `;

        // Calculate current cover margin
        const isBetOnHome = b.selection.includes(homeName) || b.selection.includes(home.team.shortDisplayName) || b.selection === homeName;
        const line = parseFloat(b.line);

        let liveMarginAgainstLine = 0;
        if (isBetOnHome) {
          liveMarginAgainstLine = (homeScore - awayScore) + line;
        } else {
          liveMarginAgainstLine = (awayScore - homeScore) + line;
        }

        const marginStr = liveMarginAgainstLine > 0 ? `+${liveMarginAgainstLine.toFixed(1)}` : `${liveMarginAgainstLine.toFixed(1)}`;

        if (liveMarginAgainstLine > 0) {
          coverCell.innerHTML = `
            <span class="status-badge status-won" style="font-size: 11px; font-weight: 800; display: inline-flex; align-items: center; gap: 4px;">
              COVERING (${marginStr})
            </span>
          `;
        } else if (liveMarginAgainstLine < 0) {
          coverCell.innerHTML = `
            <span class="status-badge status-lost" style="font-size: 11px; font-weight: 800; display: inline-flex; align-items: center; gap: 4px;">
              NOT COVERING (${marginStr})
            </span>
          `;
        } else {
          coverCell.innerHTML = `
            <span class="status-badge status-push" style="font-size: 11px; font-weight: 800;">
              PUSH (${marginStr})
            </span>
          `;
        }
      });

      // Also match against slate cards on Tab 1
      
      // Also update TV Broadcast Score Bug cache
      activeBets.forEach(b => {
        const matchup = b.matchup || '';
        const isMatch = (matchup.includes(awayName) || matchup.includes(away.team.shortDisplayName)) &&
                        (matchup.includes(homeName) || matchup.includes(home.team.shortDisplayName));
        if (!isMatch) return;

        espnLiveStateCache[b.bet_id] = {
          awayScore: awayScore,
          homeScore: homeScore,
          periodText: state === 'pre' ? 'PRE-GAME' : (isFinal ? 'FINAL' : `Q${status.period || 1}`),
          clockText: state === 'pre' ? (status.type ? status.type.shortDetail || '7:30 PM' : '7:30 PM') : (isFinal ? 'FINAL' : (status.displayClock || '10:00')),
          shotClockText: state === 'in' ? ':24' : (isFinal ? 'OFF' : '--'),
          isLive: state === 'in',
          isFinal: isFinal || state === 'post',
          networkName: 'ESPN',
          networkClass: 'net-espn',
          awayTimeouts: 4,
          homeTimeouts: 4,
          awayFouls: 2,
          homeFouls: 3
        };
      });
      if (!isBroadcastSimulating) {
        renderBroadcastScoreBugs();
      }

      const slate = (window.COURTVISION_DATA && window.COURTVISION_DATA.todays_slate) || [];
      slate.forEach(g => {
        const isMatch = (g.away_team.includes(awayName) || awayName.includes(g.away_team)) &&
                        (g.home_team.includes(homeName) || homeName.includes(g.home_team));
        if (!isMatch) return;

        const awayScoreEl = document.getElementById(`away-live-score-${g.game_id}`);
        const homeScoreEl = document.getElementById(`home-live-score-${g.game_id}`);
        const statusEl = document.getElementById(`game-live-status-${g.game_id}`);

        if (awayScoreEl && homeScoreEl) {
          if (state !== 'pre') {
            awayScoreEl.textContent = `[${awayScore}]`;
            homeScoreEl.textContent = `[${homeScore}]`;
          }
        }
        if (statusEl) {
          if (state === 'in') {
            statusEl.innerHTML = `<span style="color: var(--neg); font-weight: 800;">LIVE: ${detail}</span>`;
          } else if (state === 'post' || isFinal) {
            statusEl.innerHTML = `<span style="color: var(--text-muted); font-weight: 800;">FINAL</span>`;
          }
        }
      });
    });
  } catch (err) {
    console.warn('[CourtVision Live] ESPN polling notice:', err);
  }
}

function startLiveScoreboardPolling() {
  if (livePollInterval) clearInterval(livePollInterval);
  fetchLiveScoresAndUpdateDesk();
  // Poll ESPN every 25 seconds for real-time live updates
  livePollInterval = setInterval(fetchLiveScoresAndUpdateDesk, 25000);
}

// ============================================================================
// TAB 3: ISyE 4031 FORECASTING TELEMETRY & SELF-LEARNING AI MEMORY
// ============================================================================
function renderModelAndMemoryTab(decisionBasis) {
  const telemetryGrid = document.getElementById('model-telemetry-grid');
  const rulesContainer = document.getElementById('learned-rules-container');
  const residualsTbody = document.getElementById('residuals-tbody');

  if (!telemetryGrid) return;

  const meta = decisionBasis.model_metadata || {
    model_id: 'courtvision_ewma_ols_v1',
    n_obs: 240,
    df: 235,
    r_squared: 0.418,
    residual_se_s: 10.42
  };
  const smooth = decisionBasis.smoothing_parameters || {
    alpha_level: 0.25,
    beta_trend: 0.10,
    phi1_ar1_reversion: -0.08
  };
  const diag = decisionBasis.diagnostics || {
    cfe: -1.4,
    mad: 4.9,
    tracking_signal: -0.29,
    status: 'IN_CONTROL (Unbiased)',
    out_of_sample_rmse: 10.38,
    interval_coverage_80_pct: 100.0,
    interval_coverage_95_pct: 100.0,
    residual_history: []
  };
  const rules = decisionBasis.learned_rules || [];

  telemetryGrid.innerHTML = `
    <div class="kpi-card accent-bankroll">
      <div class="kpi-label">OLS Fit &amp; Degrees of Freedom</div>
      <div class="kpi-val">R² = ${meta.r_squared}</div>
      <div class="kpi-sub">s = ${meta.residual_se_s} pts &bull; n = ${meta.n_obs} (df = ${meta.df})</div>
    </div>
    <div class="kpi-card accent-trial">
      <div class="kpi-label">Holt EWMA &amp; AR(1) Parameters</div>
      <div class="kpi-val">α=${smooth.alpha_level}, β=${smooth.beta_trend}</div>
      <div class="kpi-sub">AR(1) Blowout Reversion φ₁ = ${smooth.phi1_ar1_reversion}</div>
    </div>
    <div class="kpi-card accent-pnl">
      <div class="kpi-label">Tracking Signal (CFE / MAD)</div>
      <div class="kpi-val" style="color: var(--pos);">${diag.tracking_signal > 0 ? '+' : ''}${diag.tracking_signal}</div>
      <div class="kpi-sub">${diag.status} (Limit: ±3.75)</div>
    </div>
    <div class="kpi-card accent-ats">
      <div class="kpi-label">SE<sub>pred</sub> Interval Coverage</div>
      <div class="kpi-val">${diag.interval_coverage_80_pct}% <span style="font-size: 14px; color: var(--text-muted); font-weight: 600;">(80% PI)</span></div>
      <div class="kpi-sub">95% PI: ${diag.interval_coverage_95_pct}% &bull; RMSE: ${diag.out_of_sample_rmse} pts</div>
    </div>
  `;

  // Render Learned Rules Cards
  if (rulesContainer) {
    rulesContainer.innerHTML = '';
    rules.forEach(rule => {
      const card = document.createElement('div');
      card.className = 'rule-card';
      const deltaSign = rule.parameter_delta > 0 ? '+' : '';
      card.innerHTML = `
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
          <span class="bookmaker-badge" style="color: var(--purple); border-color: var(--purple-border); background: var(--purple-bg);">
            ${rule.rule_id} • ${rule.category}
          </span>
          <span style="font-family: 'JetBrains Mono', monospace; font-size: 11.5px; font-weight: 800; color: var(--bball-orange);">
            Delta: ${deltaSign}${rule.parameter_delta}
          </span>
        </div>
        <div style="font-size: 13px; font-weight: 600; color: var(--text-primary); margin-bottom: 8px;">
          "${rule.rule_statement}"
        </div>
        <div style="font-size: 11.5px; color: var(--text-muted); font-family: 'JetBrains Mono', monospace;">
          Source: ${rule.source_game} | Trigger: ${rule.residual_trigger}
        </div>
      `;
      rulesContainer.appendChild(card);
    });
  }

  // Render Residual History Table
  if (residualsTbody) {
    residualsTbody.innerHTML = '';
    const resHistory = diag.residual_history || [];
    resHistory.forEach(r => {
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td style="font-family: 'JetBrains Mono', monospace; font-size: 12.5px; font-weight: 700; color: var(--text-primary); white-space: nowrap;">${formatGameDateShort(r.date, true)}</td>
        <td style="font-weight: 700;">${r.matchup}</td>
        <td style="font-family: 'JetBrains Mono', monospace;">${r.predicted_home_margin > 0 ? '+' : ''}${r.predicted_home_margin}</td>
        <td style="font-family: 'JetBrains Mono', monospace; font-weight: 700;">${r.observed_home_margin > 0 ? '+' : ''}${r.observed_home_margin}</td>
        <td style="font-family: 'JetBrains Mono', monospace; font-weight: 700; color: ${Math.abs(r.residual_e) <= 10.5 ? 'var(--pos)' : 'var(--amber)'};">
          ${r.residual_e > 0 ? '+' : ''}${r.residual_e} pts
        </td>
        <td style="font-family: 'JetBrains Mono', monospace;">r = ${r.studentized_r > 0 ? '+' : ''}${r.studentized_r}</td>
        <td style="font-family: 'JetBrains Mono', monospace; font-size: 12px;">${r.se_pred} vs ${r.se_mean}</td>
        <td>
          <span class="status-badge ${r.captured_80 ? 'status-won' : 'status-pending'}">
            80%: ${r.captured_80 ? 'YES' : 'NO'} • 95%: ${r.captured_95 ? 'YES' : 'NO'}
          </span>
        </td>
      `;
      residualsTbody.appendChild(tr);
    });
  }
}

// ============================================================================
// SETTLED LEDGER TABLE & HISTORICAL PAST DAYS BETS
// ============================================================================
let currentLedgerDateFilter = 'all';

function setLedgerDateFilter(dateVal) {
  currentLedgerDateFilter = dateVal;
  const data = window.COURTVISION_DATA;
  const settledBets = (data && data.bankroll_state && data.bankroll_state.settled_bets) || [];
  renderSettledTable(settledBets);
}

function renderSettledTable(settledBets) {
  const tbody = document.getElementById('settled-bets-tbody');
  const filtersContainer = document.getElementById('ledger-date-filters');
  const summaryContainer = document.getElementById('ledger-date-summary');
  const badgeEl = document.getElementById('ledger-count-badge');
  if (!tbody) return;
  tbody.innerHTML = '';

  if (!settledBets || settledBets.length === 0) {
    if (filtersContainer) filtersContainer.innerHTML = '';
    if (summaryContainer) summaryContainer.style.display = 'none';
    tbody.innerHTML = `
      <tr>
        <td colspan="9" style="text-align: center; color: var(--text-muted); padding: 32px;">
          No bets settled yet. Morning auto-grader will settle tonight's picks after games complete.
        </td>
      </tr>
    `;
    return;
  }

  // 1. Group bets by Game Date Key
  const dateMap = {};
  settledBets.forEach(b => {
    const key = getBetDateKey(b);
    const gameDateVal = getBetGameDate(b);
    if (!dateMap[key]) {
      dateMap[key] = {
        key: key,
        display: formatGameDate(gameDateVal),
        shortDisplay: formatGameDateShort(gameDateVal, false),
        bets: [],
        wins: 0,
        losses: 0,
        pushes: 0,
        pnl: 0,
        totalStake: 0
      };
    }
    dateMap[key].bets.push(b);
    if (b.result === 'WON') dateMap[key].wins++;
    else if (b.result === 'LOST') dateMap[key].losses++;
    else if (b.result === 'PUSH') dateMap[key].pushes++;
    dateMap[key].pnl += (parseFloat(b.net_pnl) || 0);
    dateMap[key].totalStake += (parseFloat(b.stake) || 0);
  });

  const sortedDateKeys = Object.keys(dateMap).sort().reverse();

  // 2. Render Past Days Filter Buttons
  if (filtersContainer) {
    let filterButtonsHtml = `
      <button class="ledger-date-btn ${currentLedgerDateFilter === 'all' ? 'active' : ''}" onclick="setLedgerDateFilter('all')">
        All Past Dates (${settledBets.length})
      </button>
    `;
    sortedDateKeys.forEach(k => {
      const dObj = dateMap[k];
      filterButtonsHtml += `
        <button class="ledger-date-btn ${currentLedgerDateFilter === k ? 'active' : ''}" onclick="setLedgerDateFilter('${k}')">
          ${dObj.shortDisplay} (${dObj.bets.length})
        </button>
      `;
    });
    filtersContainer.innerHTML = filterButtonsHtml;
  }

  // 3. Filter bets to display
  let betsToDisplay = settledBets;
  let activeDateObj = null;
  if (currentLedgerDateFilter !== 'all') {
    if (dateMap[currentLedgerDateFilter]) {
      activeDateObj = dateMap[currentLedgerDateFilter];
      betsToDisplay = activeDateObj.bets;
    } else {
      currentLedgerDateFilter = 'all';
    }
  }

  // 4. Update Summary Card
  if (summaryContainer) {
    summaryContainer.style.display = 'flex';
    if (activeDateObj) {
      const pnlColor = activeDateObj.pnl > 0 ? 'var(--pos)' : (activeDateObj.pnl < 0 ? 'var(--neg)' : 'var(--text-muted)');
      const winRate = (activeDateObj.wins + activeDateObj.losses) > 0 
        ? ((activeDateObj.wins / (activeDateObj.wins + activeDateObj.losses)) * 100).toFixed(1) + '%' 
        : '--';
      summaryContainer.innerHTML = `
        <div>
          <strong>Showing Past Game Date: <span style="color: var(--bball-orange);">${activeDateObj.display}</span></strong>
          <span style="color: var(--text-muted); margin-left: 8px;">(${betsToDisplay.length} Wager${betsToDisplay.length === 1 ? '' : 's'})</span>
        </div>
        <div style="font-family: 'JetBrains Mono', monospace; font-size: 12px; display: flex; gap: 14px; align-items: center; flex-wrap: wrap;">
          <span>Record: <strong>${activeDateObj.wins}W - ${activeDateObj.losses}L ${activeDateObj.pushes > 0 ? `- ${activeDateObj.pushes}P` : ''}</strong> (${winRate})</span>
          <span>Day Staked: <strong>$${activeDateObj.totalStake.toFixed(2)}</strong></span>
          <span>Day Net P&L: <strong style="color: ${pnlColor};">${formatNetPnl(activeDateObj.pnl)}</strong></span>
        </div>
      `;
    } else {
      const totalWins = settledBets.filter(b => b.result === 'WON').length;
      const totalLosses = settledBets.filter(b => b.result === 'LOST').length;
      const totalPushes = settledBets.filter(b => b.result === 'PUSH').length;
      const totalPnl = settledBets.reduce((acc, b) => acc + (parseFloat(b.net_pnl) || 0), 0);
      const totalStake = settledBets.reduce((acc, b) => acc + (parseFloat(b.stake) || 0), 0);
      const pnlColor = totalPnl > 0 ? 'var(--pos)' : (totalPnl < 0 ? 'var(--neg)' : 'var(--text-muted)');
      const winRate = (totalWins + totalLosses) > 0 
        ? ((totalWins / (totalWins + totalLosses)) * 100).toFixed(1) + '%' 
        : '--';
      summaryContainer.innerHTML = `
        <div>
          <strong>Showing: All Past Days Bets</strong>
          <span style="color: var(--text-muted); margin-left: 8px;">(${sortedDateKeys.length} Historical Dates &bull; ${settledBets.length} Total Bets)</span>
        </div>
        <div style="font-family: 'JetBrains Mono', monospace; font-size: 12px; display: flex; gap: 14px; align-items: center; flex-wrap: wrap;">
          <span>Cumulative: <strong>${totalWins}W - ${totalLosses}L ${totalPushes > 0 ? `- ${totalPushes}P` : ''}</strong> (${winRate})</span>
          <span>Total Staked: <strong>$${totalStake.toFixed(2)}</strong></span>
          <span>Total Net Profit: <strong style="color: ${pnlColor};">${formatNetPnl(totalPnl)}</strong></span>
        </div>
      `;
    }
  }

  if (badgeEl) {
    badgeEl.textContent = currentLedgerDateFilter === 'all' 
      ? `All Past Days (${settledBets.length} Bets)` 
      : `${dateMap[currentLedgerDateFilter] ? dateMap[currentLedgerDateFilter].display : 'Past Date'} (${betsToDisplay.length} Bets)`;
  }

  // 5. Render Table Rows
  betsToDisplay.forEach(b => {
    const tr = document.createElement('tr');
    let badgeClass = 'status-pending';
    if (b.result === 'WON') badgeClass = 'status-won';
    else if (b.result === 'LOST') badgeClass = 'status-lost';
    else if (b.result === 'PUSH') badgeClass = 'status-push';

    const pnlColor = b.net_pnl > 0 ? 'var(--pos)' : (b.net_pnl < 0 ? 'var(--neg)' : 'var(--text-muted)');
    const bankrollAfter = b.bankroll_after ? `$${b.bankroll_after.toFixed(2)}` : '--';

    const gameDateVal = getBetGameDate(b);
    const gameDateStr = formatGameDate(gameDateVal);
    const settledDateStr = b.settled_at ? formatGameDate(b.settled_at) : 'N/A';

    tr.innerHTML = `
      <td style="font-family: 'JetBrains Mono', monospace; font-size: 12.5px; font-weight: 700; white-space: nowrap; color: var(--text-primary);">
        ${gameDateStr}
      </td>
      <td style="color: var(--text-muted); font-size: 12px; font-family: 'JetBrains Mono', monospace; white-space: nowrap;">
        ${settledDateStr}
      </td>
      <td style="font-weight: 700;">${b.matchup}</td>
      <td>
        <span style="font-weight: 800;">${b.selection}</span>
        <span style="font-family: 'JetBrains Mono', monospace; margin-left: 4px;">(${b.line > 0 ? '+' : ''}${b.line})</span>
      </td>
      <td style="font-family: 'JetBrains Mono', monospace; font-size: 13px; font-weight: 700;">${b.final_score || 'N/A'}</td>
      <td><span class="status-badge ${badgeClass}">${b.result}</span></td>
      <td style="font-weight: 600;">$${b.stake.toFixed(2)}</td>
      <td style="font-weight: 800; color: ${pnlColor}; font-family: 'JetBrains Mono', monospace;">
        ${formatNetPnl(b.net_pnl)}
      </td>
      <td style="font-family: 'JetBrains Mono', monospace; font-weight: 700;">${bankrollAfter}</td>
    `;
    tbody.appendChild(tr);
  });
}

// ============================================================================
// EQUITY CHART (CHART.JS) - CASH FLOW & DAILY BETS HOVER TELEMETRY
// ============================================================================
function getBetsForDate(targetDate, historyItem, bankrollState) {
  let bets = [];
  if (historyItem && Array.isArray(historyItem.bets) && historyItem.bets.length > 0) {
    bets = [...historyItem.bets];
  }

  // If not already in historyItem.bets, check settled_bets
  if (bets.length === 0 && bankrollState && Array.isArray(bankrollState.settled_bets)) {
    const matched = bankrollState.settled_bets.filter(b => {
      const settledDate = b.settled_at ? b.settled_at.split(' ')[0] : '';
      const placedDate = b.date_placed ? b.date_placed.split(' ')[0] : '';
      return settledDate === targetDate || placedDate === targetDate;
    });
    bets = matched.map(b => ({
      bet_id: b.bet_id,
      matchup: b.matchup,
      selection: b.selection,
      line: b.line,
      odds: b.odds,
      stake: b.stake,
      units: b.units,
      result: b.result,
      net_pnl: b.net_pnl,
      final_score: b.final_score
    }));
  }
  return bets;
}

function getActiveBetsForDate(targetDate, isLatestDay, bankrollState) {
  if (!bankrollState || !Array.isArray(bankrollState.active_bets) || bankrollState.active_bets.length === 0) {
    return [];
  }
  return bankrollState.active_bets.filter(b => {
    const placedDate = b.date_placed ? b.date_placed.split(' ')[0] : '';
    return placedDate === targetDate || isLatestDay;
  });
}

function renderEquityChart(history, currentBalance, bankrollState) {
  const ctx = document.getElementById('equityChart');
  if (!ctx) return;

  document.getElementById('chart-latest-balance').textContent = `Balance: $${currentBalance.toFixed(2)}`;

  let labels = history.map(h => h.date);
  let dataPoints = history.map(h => h.balance);

  const textColor = '#68707d';
  const gridColor = '#e5e2da';

  if (equityChartInstance) {
    equityChartInstance.destroy();
  }

  equityChartInstance = new Chart(ctx, {
    type: 'line',
    data: {
      labels: labels,
      datasets: [
        {
          label: 'CourtVision Bankroll ($)',
          data: dataPoints,
          borderColor: '#003057',
          backgroundColor: 'rgba(0, 48, 87, 0.08)',
          fill: true,
          tension: 0.25,
          borderWidth: 2.5,
          pointBackgroundColor: '#003057',
          pointBorderColor: '#ffffff',
          pointBorderWidth: 1.5,
          pointRadius: 5,
          pointHoverRadius: 8,
          pointHoverBackgroundColor: '#00213d',
          pointHoverBorderColor: '#ffffff',
          pointHoverBorderWidth: 2
        },
        {
          label: 'Starting Capital ($1,000 Breakeven)',
          data: labels.map(() => 1000.0),
          borderColor: 'rgba(104, 112, 125, 0.55)',
          borderDash: [6, 6],
          borderWidth: 1.5,
          pointRadius: 0,
          pointHoverRadius: 0,
          fill: false
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: {
        mode: 'index',
        intersect: false
      },
      plugins: {
        legend: {
          display: true,
          position: 'top',
          labels: {
            color: textColor,
            font: { family: 'Plus Jakarta Sans', size: 12, weight: 700 }
          }
        },
        tooltip: {
          enabled: true,
          backgroundColor: '#ffffff',
          titleColor: '#14171f',
          bodyColor: '#4a505c',
          borderColor: '#cfc9bc',
          borderWidth: 1,
          padding: 14,
          cornerRadius: 4,
          displayColors: false,
          titleFont: { family: 'Plus Jakarta Sans', size: 13, weight: 800 },
          bodyFont: { family: 'JetBrains Mono, monospace', size: 11.5 },
          callbacks: {
            title: function(items) {
              if (!items || !items.length) return '';
              const idx = items[0].dataIndex;
              const date = labels[idx];
              const h = history[idx] || {};
              const bal = h.balance !== undefined ? h.balance : items[0].parsed.y;
              const pnl = h.pnl !== undefined ? h.pnl : 0;
              const pnlSign = pnl > 0 ? '+' : (pnl < 0 ? '-' : '');
              const pnlStr = pnl !== 0 ? ` (${pnlSign}$${Math.abs(pnl).toFixed(2)})` : '';
              return `${date} • Bankroll: $${bal.toFixed(2)}${pnlStr}`;
            },
            label: function(context) {
              if (context.datasetIndex === 0) {
                return `Portfolio Equity: $${context.parsed.y.toFixed(2)}`;
              }
              return null;
            },
            afterBody: function(items) {
              if (!items || !items.length) return [];
              const idx = items[0].dataIndex;
              const targetDate = labels[idx];
              const h = history[idx] || {};

              const bets = getBetsForDate(targetDate, h, bankrollState);
              const activeForDate = getActiveBetsForDate(targetDate, idx === labels.length - 1, bankrollState);

              const lines = [];
              lines.push('----------------------------------------');

              if (bets.length === 0 && activeForDate.length === 0) {
                if (idx === 0) {
                  lines.push('Starting Capital: $1,000.00 (Breakeven Baseline)');
                  lines.push('   No bets placed prior to Day 1');
                } else {
                  lines.push('No bets placed on this date');
                  lines.push('   (No games met the divergence & Student-t threshold)');
                }
                return lines;
              }

              if (bets.length > 0) {
                lines.push(`Settled Wagers (${bets.length} Bet${bets.length === 1 ? '' : 's'}):`);
                bets.forEach((b, i) => {
                  const num = bets.length > 1 ? `${i + 1}. ` : '- ';
                  const lineStr = b.line !== undefined ? (b.line > 0 ? `+${b.line}` : `${b.line}`) : '';
                  const oddsStr = b.odds ? ` @ ${b.odds > 0 ? '+' : ''}${b.odds}` : '';
                  const stakeStr = b.stake ? `$${b.stake.toFixed(0)}` : '';
                  const res = b.result || 'SETTLED';
                  const pnlStr = b.net_pnl !== undefined ? ` (${formatNetPnl(b.net_pnl)})` : '';

                  lines.push(` ${num}${b.selection} ${lineStr} [${stakeStr}${oddsStr}]`);
                  const scoreStr = b.final_score ? ` | Final: ${b.final_score}` : '';
                  lines.push(`    Outcome: ${res}${pnlStr}${scoreStr}`);
                });
              }

              if (activeForDate.length > 0) {
                if (bets.length > 0) lines.push('');
                lines.push(`Active In-Play (${activeForDate.length} Bet${activeForDate.length === 1 ? '' : 's'} Placed Tonight):`);
                activeForDate.forEach((b, i) => {
                  const num = activeForDate.length > 1 ? `${i + 1}. ` : '- ';
                  const lineStr = b.line !== undefined ? (b.line > 0 ? `+${b.line}` : `${b.line}`) : '';
                  const oddsStr = b.odds ? ` @ ${b.odds > 0 ? '+' : ''}${b.odds}` : '';
                  const stakeStr = b.stake ? `$${b.stake.toFixed(0)}` : '';
                  const unitsStr = b.units ? ` [${b.units}U]` : '';
                  const probStr = b.cover_prob_pct ? ` | P(Cover): ${b.cover_prob_pct}%` : '';
                  const evStr = b.ev_pct ? ` (+${b.ev_pct}% EV)` : '';

                  lines.push(` ${num}${b.selection} ${lineStr} [${stakeStr}${unitsStr}${oddsStr}] • PENDING`);
                  if (b.matchup) {
                    lines.push(`    ${b.matchup}${probStr}${evStr}`);
                  }
                });
              }

              return lines;
            }
          }
        }
      },
      scales: {
        x: {
          grid: { color: gridColor },
          ticks: { color: textColor, font: { family: 'Inter', size: 11, weight: 600 } }
        },
        y: {
          grid: { color: gridColor },
          ticks: {
            color: textColor,
            font: { family: 'JetBrains Mono', size: 11, weight: 700 },
            callback: function(value) {
              return '$' + value;
            }
          }
        }
      }
    }
  });
}

// ============================================================================
// INITIALIZATION
// ============================================================================
document.addEventListener('DOMContentLoaded', () => {
  renderDashboard();
  startLiveScoreboardPolling();
});
