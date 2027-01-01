// 測試版設定為 10 週；等你把 events.json 擴充到 40 則以上時，把這裡改成 40 即可！
const MAX_WEEKS = 10;
const STORAGE_KEY = "club_survival_unlocked_endings";

const STAT_META = {
  budget: { name: "社費", failTitle: "💸 社團破產清算", failDesc: "社費徹底歸零，連影印社課講義都付不出來，學務處正式公告停社。" },
  morale: { name: "凝聚", failTitle: "💨 幽靈社團解散", failDesc: "社課只剩社長一個人獨自吹冷氣，因出席率長期不足遭到強制廢社。" },
  trust:  { name: "信任", failTitle: "🚫 學務處勒令停權", failDesc: "違規與爭議累積過多，社辦鑰匙被沒收，本學年禁止舉辦任何活動。" },
  fame:   { name: "知名", failTitle: "👻 邊緣到沒人知道", failDesc: "全校幾乎沒人聽過你們社團，招新掛蛋、贊助全滅，只能黯然退場。" }
};

let clubsData = [];
let eventsData = [];
let state = {
  club: null,
  stats: { budget: 50, morale: 50, trust: 50, fame: 50 },
  week: 1,
  usedEventIds: new Set(),
  pendingFailKey: null
};

// 簡易 Web Audio API 合成音效（免音檔）
function playTone(freq = 520, duration = 0.08, type = "sine") {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + duration);
  } catch (_) {}
}

// 存檔系統：紀錄已解鎖結局
function getUnlockedEndings() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
  } catch (_) {
    return [];
  }
}

function unlockEnding(endingId) {
  const list = getUnlockedEndings();
  if (!list.includes(endingId)) {
    list.push(endingId);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  }
  document.getElementById("codex-count").textContent = list.length;
}

// 初始化：讀取 JSON 劇本與社團設定
async function init() {
  document.getElementById("codex-count").textContent = getUnlockedEndings().length;
  document.getElementById("hud-max-week").textContent = MAX_WEEKS;

  try {
    const [clubsRes, eventsRes] = await Promise.all([
      fetch("./data/clubs.json"),
      fetch("./data/events.json")
    ]);
    if (!clubsRes.ok || !eventsRes.ok) throw new Error("HTTP 讀取失敗");
    clubsData = await clubsRes.json();
    eventsData = await eventsRes.json();
    renderClubSelect();
  } catch (err) {
    document.getElementById("screen-select").classList.add("hidden");
    const errBox = document.getElementById("error-box");
    errBox.classList.remove("hidden");
    document.getElementById("error-msg").textContent =
      "瀏覽器安全限制禁止直接雙擊本機 HTML 讀取 JSON。請將專案推送到 GitHub Pages，或在 VS Code 使用 Live Server 開啟。";
  }
}

function renderClubSelect() {
  const container = document.getElementById("club-list");
  container.innerHTML = "";
  clubsData.forEach((club) => {
    const btn = document.createElement("button");
    btn.className = "club-btn";
    btn.innerHTML = `
      <h3>${club.name}</h3>
      <p>${club.tagline}</p>
      <div class="club-passive">${club.passiveText}</div>
    `;
    btn.addEventListener("click", () => startGame(club));
    container.appendChild(btn);
  });
}

function startGame(club) {
  playTone(660, 0.1, "triangle");
  state = {
    club,
    stats: { ...club.stats },
    week: 1,
    usedEventIds: new Set(),
    pendingFailKey: null
  };

  document.getElementById("hud-club-name").textContent = club.name;
  document.getElementById("hud-passive").textContent = club.passiveText;
  switchScreen("screen-game");
  renderStats();
  nextEvent();
}

function switchScreen(id) {
  ["screen-select", "screen-game", "screen-end"].forEach((s) => {
    document.getElementById(s).classList.toggle("hidden", s !== id);
  });
}

function renderStats() {
  document.getElementById("hud-week").textContent = state.week;
  Object.keys(STAT_META).forEach((key) => {
    const val = state.stats[key];
    document.getElementById(`val-${key}`).textContent = val;
    document.getElementById(`bar-${key}`).style.width = `${val}%`;
    const item = document.querySelector(`.stat-item[data-stat="${key}"]`);
    item.classList.toggle("danger", val <= 20);
  });
}

function pickEvent() {
  const pool = eventsData.filter(
    (e) => !state.usedEventIds.has(e.id) && (e.minWeek || 1) <= state.week
  );
  const candidates = pool.length > 0 ? pool : eventsData.filter((e) => !state.usedEventIds.has(e.id));
  const finalPool = candidates.length > 0 ? candidates : eventsData;
  const chosen = finalPool[Math.floor(Math.random() * finalPool.length)];
  state.usedEventIds.add(chosen.id);
  return chosen;
}

function nextEvent() {
  const evt = pickEvent();
  document.getElementById("event-speaker").textContent = evt.speaker;
  document.getElementById("event-title").textContent = evt.title;
  document.getElementById("event-text").textContent = evt.text;

  const choicesBox = document.getElementById("choices-box");
  const feedbackBox = document.getElementById("feedback-box");
  choicesBox.innerHTML = "";
  choicesBox.classList.remove("hidden");
  feedbackBox.classList.add("hidden");

  evt.choices.forEach((choice) => {
    const btn = document.createElement("button");
    btn.className = "choice-btn";
    btn.textContent = choice.label;
    btn.addEventListener("click", () => resolveChoice(choice));
    choicesBox.appendChild(btn);
  });
}

function applyPassive(rawEffect) {
  const eff = { ...rawEffect };
  const type = state.club.passiveType;
  if (type === "fame_boost" && eff.fame > 0) eff.fame += 3;
  if (type === "budget_shield" && eff.budget < 0) eff.budget = Math.min(0, eff.budget + 3);
  if (type === "budget_boost" && eff.budget > 0) eff.budget += 4;
  if (type === "morale_boost" && eff.morale > 0) eff.morale += 3;
  return eff;
}

function resolveChoice(choice) {
  const effect = applyPassive(choice.effect);
  const deltaBox = document.getElementById("delta-tags");
  deltaBox.innerHTML = "";

  let failedKey = null;
  Object.keys(STAT_META).forEach((key) => {
    const delta = effect[key] || 0;
    if (delta !== 0) {
      const pill = document.createElement("span");
      pill.className = `delta-pill ${delta > 0 ? "up" : "down"}`;
      pill.textContent = `${STAT_META[key].name} ${delta > 0 ? "+" : ""}${delta}`;
      deltaBox.appendChild(pill);
    }
    state.stats[key] = Math.max(0, Math.min(100, state.stats[key] + delta));
    if (state.stats[key] === 0 && !failedKey) failedKey = key;
  });

  state.pendingFailKey = failedKey;
  playTone(failedKey ? 220 : 540, 0.12, failedKey ? "sawtooth" : "triangle");
  renderStats();

  document.getElementById("choices-box").classList.add("hidden");
  document.getElementById("feedback-text").textContent = choice.feedback;
  const nextBtn = document.getElementById("btn-next");
  if (failedKey) {
    nextBtn.textContent = "查看倒社結局 →";
  } else if (state.week >= MAX_WEEKS) {
    nextBtn.textContent = "進入期末總結算 →";
  } else {
    nextBtn.textContent = "進入下一週 →";
  }
  document.getElementById("feedback-box").classList.remove("hidden");
}

function showEnding(id, typeLabel, title, desc) {
  unlockEnding(id);
  document.getElementById("end-type").textContent = typeLabel;
  document.getElementById("end-title").textContent = title;
  document.getElementById("end-desc").textContent = desc;
  document.getElementById("end-summary").textContent =
    `${state.club.name}｜撐過第 ${state.week} 週｜社費 ${state.stats.budget}・凝聚 ${state.stats.morale}・信任 ${state.stats.trust}・知名 ${state.stats.fame}`;
  switchScreen("screen-end");
}

document.getElementById("btn-next").addEventListener("click", () => {
  if (state.pendingFailKey) {
    const meta = STAT_META[state.pendingFailKey];
    showEnding(`fail_${state.pendingFailKey}`, "倒社結局", meta.failTitle, meta.failDesc);
    return;
  }

  if (state.week >= MAX_WEEKS) {
    const avg = (state.stats.budget + state.stats.morale + state.stats.trust + state.stats.fame) / 4;
    if (avg >= 65) {
      showEnding("win_legend", "傳奇通關", "🏆 校史傳奇社長", "社團不僅經費充裕、成發場場爆滿，連學務處都把你們當成模範社團寫進招生簡章！");
    } else {
      showEnding("win_normal", "平安通關", "🎓 順利交接的社長", "過程跌跌撞撞、帳本差點對不平，但你成功守住了社辦，把社團交棒給了下一屆！");
    }
    return;
  }

  state.week += 1;
  renderStats();
  nextEvent();
});

document.getElementById("btn-restart").addEventListener("click", () => {
  switchScreen("screen-select");
});

init();
