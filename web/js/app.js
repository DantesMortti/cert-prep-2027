// Main Pedagogical Training & Synced Quiz Application
(function (global) {
  'use strict';

  const EXAM_META = {
    gaoxiang: {
      name: '软考高项·第4版',
      targetDate: '2027-05-22',
      mockCount: 75,
      mockMinutes: 150,
      passScore: 45,
      bank: () => global.GAOXIANG_QUESTIONS || []
    },
    cdga: {
      name: 'CDGA数据治理·DMBOK2',
      targetDate: '2027-09-19',
      mockCount: 100,
      mockMinutes: 100,
      passScore: 60,
      bank: () => global.CDGA_QUESTIONS || []
    }
  };

  let curExam = localStorage.getItem('cert2027_cur_exam') || 'gaoxiang';
  let curTab = 'home';
  let state = global.CertSync.loadLocalState();

  // Quiz state
  let activeList = [];
  let qIdx = 0;
  let specialMode = null; // null | 'sprint' | 'mock'
  let mockAnswers = {};
  let mockSubmitted = false;
  let mockTimer = null;
  let mockSecLeft = 0;

  // Flashcards state
  let fcList = [];
  let fcIdx = 0;
  let fcFlipped = false;

  // Auto-sync debounce timer
  let autoSyncTimer = null;
  let deferredPwaPrompt = null;

  function todayStr() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function showToast(msg) {
    const el = document.getElementById('appToast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => el.classList.remove('show'), 2400);
  }

  // Theme initialization: auto night eye-care mode between 20:00 and 06:30 if unset
  function initTheme() {
    let saved = localStorage.getItem('cert2027_theme');
    if (!saved) {
      const hr = new Date().getHours();
      saved = (hr >= 20 || hr < 7) ? 'dark' : 'light';
    }
    applyTheme(saved);
  }

  function applyTheme(t) {
    document.documentElement.setAttribute('data-theme', t);
    localStorage.setItem('cert2027_theme', t);
    const btn = document.getElementById('themeBtn');
    if (btn) btn.textContent = t === 'dark' ? '☀️' : '🌙';
  }

  function toggleTheme() {
    const cur = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    applyTheme(cur);
    showToast(cur === 'dark' ? '已开启夜间护眼模式' : '已切换至日间清爽模式');
  }

  function scheduleAutoSync() {
    global.CertSync.saveLocalState(state);
    const cfg = global.CertSync.loadSyncConfig();
    if (!cfg.token) return;
    clearTimeout(autoSyncTimer);
    autoSyncTimer = setTimeout(async () => {
      try {
        document.getElementById('syncShortText').textContent = '同步中';
        const res = await global.CertSync.syncWithGist(state);
        state = res.state;
        updateSyncBadge(res.lastSyncAt);
      } catch (e) {
        document.getElementById('syncShortText').textContent = '离线';
      }
    }, 6000);
  }

  function updateSyncBadge(ts) {
    const cfg = global.CertSync.loadSyncConfig();
    const msgEl = document.getElementById('syncStatusMsg');
    const shortEl = document.getElementById('syncShortText');
    const gistEl = document.getElementById('inpGistId');
    if (cfg.gistId && gistEl && !gistEl.value) gistEl.value = cfg.gistId;
    if (cfg.token) {
      const tStr = (ts || cfg.lastSyncAt) ? new Date(ts || cfg.lastSyncAt).toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'}) : '待同步';
      if (shortEl) shortEl.textContent = tStr;
      if (msgEl) msgEl.textContent = `✅ 已连接私有 Gist (${cfg.gistId ? cfg.gistId.slice(0, 8) + '...' : '自动发现'}) · 上次同步: ${tStr}`;
    } else {
      if (shortEl) shortEl.textContent = '同步';
      if (msgEl) msgEl.textContent = '尚未配置云同步（当前为纯本地离线存储模式）';
    }
  }

  function switchExam(examKey) {
    if (specialMode === 'mock' && !mockSubmitted) {
      if (!confirm('当前正在全真模考中，切换科目将退出本次模考，确认切换？')) return;
      clearInterval(mockTimer);
    }
    specialMode = null;
    curExam = examKey;
    localStorage.setItem('cert2027_cur_exam', examKey);
    document.getElementById('btnExamGx').classList.toggle('active', examKey === 'gaoxiang');
    document.getElementById('btnExamCdga').classList.toggle('active', examKey === 'cdga');

    const meta = EXAM_META[examKey];
    const diffDays = Math.max(0, Math.ceil((new Date(meta.targetDate) - new Date()) / 86400000));
    document.getElementById('countdownChip').textContent = `距${examKey === 'gaoxiang' ? '高项' : 'CDGA'} ${diffDays} 天`;
    document.getElementById('examSubLabel').textContent = meta.name;
    document.getElementById('mockHeroTitle').textContent = `⏱️ 全真限时模考 (${meta.mockCount}题)`;
    document.getElementById('mockHeroDesc').textContent = `严格按官方标准：${meta.mockCount}道单选 / ${meta.mockMinutes}分钟 / ${meta.passScore}分及格`;

    const predBanner = document.getElementById('predictPaperBanner');
    if (predBanner) predBanner.style.display = examKey === 'gaoxiang' ? 'flex' : 'none';

    populateFilterDropdowns();
    applyQuizFilter();
    filterFlashcards();
    renderDashboard();
  }

  function switchTab(tabName) {
    curTab = tabName;
    document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
    const target = document.getElementById('view-' + tabName);
    if (target) target.classList.add('active');
    document.querySelectorAll('.nav-tab').forEach(b => {
      b.classList.toggle('active', b.getAttribute('data-tab') === tabName);
    });
    if (tabName === 'home') renderDashboard();
    if (tabName === 'plan') renderRoadmap();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function calcStreakDays() {
    const days = state.studyDays || {};
    let streak = 0;
    const d = new Date();
    // Allow today or yesterday as anchor
    const todayKey = todayStr();
    if (!days[todayKey]) d.setDate(d.getDate() - 1);
    while (true) {
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      const k = `${y}-${m}-${day}`;
      if (days[k] && days[k] > 0) {
        streak++;
        d.setDate(d.getDate() - 1);
      } else {
        break;
      }
    }
    return streak;
  }

  function renderDashboard() {
    const bank = EXAM_META[curExam].bank();
    const todayCount = (state.studyDays || {})[todayStr()] || 0;
    document.getElementById('stToday').textContent = `${todayCount} / 15`;
    document.getElementById('stStreak').textContent = `连续打卡 ${calcStreakDays()} 天`;

    let done = 0, right = 0, activeWrong = 0, mastered = 0;
    const catMap = new Map();

    bank.forEach(q => {
      if (!catMap.has(q.category)) catMap.set(q.category, { total: 0, done: 0, right: 0 });
      const cStat = catMap.get(q.category);
      cStat.total++;

      const r = state.records[q.id];
      if (r && r.attempts > 0) {
        done++;
        cStat.done++;
        if (r.right) { right++; cStat.right++; }
        if (!r.right || ((r.streak || 0) < 3 && !r.mastered && r.hasBeenWrong)) {
          if (!r.mastered) activeWrong++;
        }
        if (r.mastered) mastered++;
      }
    });

    // Recompute exact activeWrong vs mastered cleanly
    activeWrong = 0; mastered = 0;
    bank.forEach(q => {
      const r = state.records[q.id];
      if (!r) return;
      if (r.inWrongBook && !r.mastered) activeWrong++;
      if (r.inWrongBook && r.mastered) mastered++;
    });

    document.getElementById('stCoverage').textContent = `${done} / ${bank.length}`;
    document.getElementById('stAccuracy').textContent = `最近正确率 ${done ? Math.round(right * 100 / done) : 0}%`;
    document.getElementById('stWrong').textContent = String(activeWrong);
    document.getElementById('stMastered').textContent = `已3连对毕业 ${mastered} 道`;

    const rm = global.ROADMAP_2027 || [];
    const doneWeeks = rm.filter(w => state.weekChecks[w.id] && state.weekChecks[w.id].done).length;
    document.getElementById('stWeeks').textContent = `${doneWeeks} / ${rm.length}`;

    // Category diagnostics
    const diagEl = document.getElementById('categoryDiagList');
    diagEl.innerHTML = '';
    [...catMap.entries()].sort((a, b) => a[0].localeCompare(b[0])).forEach(([cat, st]) => {
      const pct = st.total ? Math.round(st.done * 100 / st.total) : 0;
      const acc = st.done ? Math.round(st.right * 100 / st.done) : 0;
      const row = document.createElement('div');
      row.className = 'prog-row';
      row.innerHTML = `
        <div class="prog-head">
          <span>${cat}</span>
          <span style="color:var(--text-muted);font-size:.82rem;">已刷 ${st.done}/${st.total} · 正确率 ${acc}%</span>
        </div>
        <div class="prog-track"><div class="prog-fill" style="width:${pct}%;"></div></div>
      `;
      row.onclick = () => {
        exitSpecialMode(true);
        document.getElementById('selCategory').value = cat;
        document.getElementById('selStatus').value = 'ALL';
        applyQuizFilter();
        switchTab('quiz');
      };
      diagEl.appendChild(row);
    });

    // Mock history
    const mh = (state.mockHistory || []).filter(m => m.exam === curExam).slice(0, 5);
    const mhCard = document.getElementById('mockHistoryCard');
    if (mh.length) {
      mhCard.style.display = 'block';
      document.getElementById('mockHistoryList').innerHTML = mh.map(m => {
        const dt = new Date(m.ts).toLocaleDateString();
        return `<div style="display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid var(--border);">
          <span>${dt} 全真模考</span>
          <strong style="color:${m.pass ? 'var(--ok)' : 'var(--err)'};">${m.score} / ${m.total} 分 (${m.pass ? '合格' : '未达标'})</strong>
        </div>`;
      }).join('');
    } else {
      mhCard.style.display = 'none';
    }
  }

  function populateFilterDropdowns() {
    const bank = EXAM_META[curExam].bank();
    const realCnt = bank.filter(q => q.tier === 'real').length;
    const mockCnt = bank.filter(q => q.tier === 'mock').length;
    const predCnt = bank.filter(q => q.tier === 'predict').length;

    const selTier = document.getElementById('selTier');
    if (selTier) {
      if (curExam === 'gaoxiang') {
        selTier.style.display = 'inline-block';
        selTier.innerHTML =
          `<option value="ALL">全部题源 (${bank.length}题)</option>` +
          `<option value="real">🏛️ 历年真题精校 (${realCnt}题)</option>` +
          `<option value="mock">🧪 第4版高阶模拟 (${mockCnt}题)</option>` +
          `<option value="predict">🎯 2027押题密卷 (${predCnt}题)</option>`;
      } else {
        selTier.style.display = 'none';
        selTier.innerHTML = `<option value="ALL">全部题库 (${bank.length}题)</option>`;
      }
    }

    const cats = [...new Set(bank.map(q => q.category))].sort();
    const years = [...new Set(bank.map(q => q.year))].sort().reverse();

    const selCat = document.getElementById('selCategory');
    selCat.innerHTML = `<option value="ALL">全部章节模块</option>` +
      cats.map(c => `<option value="${c}">${c}</option>`).join('');

    const selYear = document.getElementById('selYear');
    selYear.innerHTML = `<option value="ALL">全部年份/批次</option>` +
      years.map(y => `<option value="${y}">${y}</option>`).join('');
  }

  function applyQuizFilter() {
    if (specialMode) return;
    const bank = EXAM_META[curExam].bank();
    const tierEl = document.getElementById('selTier');
    const tier = tierEl ? tierEl.value : 'ALL';
    const cat = document.getElementById('selCategory').value;
    const yr = document.getElementById('selYear').value;
    const st = document.getElementById('selStatus').value;
    const kw = document.getElementById('inpKeyword').value.trim().toLowerCase();

    activeList = bank.filter(q => {
      if (tier !== 'ALL' && q.tier !== tier) return false;
      if (cat !== 'ALL' && q.category !== cat) return false;
      if (yr !== 'ALL' && q.year !== yr) return false;
      const r = state.records[q.id];
      if (st === 'TODO' && r && r.attempts > 0) return false;
      if (st === 'WRONG' && !(r && r.inWrongBook && !r.mastered)) return false;
      if (st === 'MASTERED' && !(r && r.inWrongBook && r.mastered)) return false;
      if (st === 'FAV' && !(r && r.fav)) return false;
      if (kw) {
        const hay = `${q.q} ${q.options.A} ${q.options.B} ${q.options.C} ${q.options.D} ${q.exp}`.toLowerCase();
        if (!hay.includes(kw)) return false;
      }
      return true;
    });
    qIdx = 0;
    renderQuiz();
  }

  // Training Expert Mode 1: Night 15-Question Micro-Sprint (60% unseen + 40% active wrong)
  function startNightSprint() {
    const bank = EXAM_META[curExam].bank();
    const wrongPool = bank.filter(q => {
      const r = state.records[q.id];
      return r && r.inWrongBook && !r.mastered;
    }).sort(() => Math.random() - 0.5);

    const unseenPool = bank.filter(q => {
      const r = state.records[q.id];
      return !r || !r.attempts;
    }).sort(() => Math.random() - 0.5);

    const restPool = bank.sort(() => Math.random() - 0.5);

    const picked = [];
    const used = new Set();
    const pushFrom = (arr, limit) => {
      for (const item of arr) {
        if (picked.length >= limit) break;
        if (!used.has(item.id)) { used.add(item.id); picked.push(item); }
      }
    };
    pushFrom(wrongPool, 6);
    pushFrom(unseenPool, 15);
    pushFrom(restPool, 15);

    specialMode = 'sprint';
    activeList = picked;
    qIdx = 0;
    document.getElementById('specialModeBar').style.display = 'block';
    document.getElementById('quizFilterBar').style.display = 'none';
    document.getElementById('mockResultBox').style.display = 'none';
    document.getElementById('btnSubmitMock').style.display = 'none';
    document.getElementById('mockTimerText').textContent = '';
    document.getElementById('specialModeTitle').textContent = '🌙 晚间 15 题微刷闯关（新题 + 错题智能混排）';
    switchTab('quiz');
    renderQuiz();
  }

  // Training Expert Mode 2: Wrong Question 3-Streak Elimination
  function startWrongDrill() {
    exitSpecialMode(true);
    document.getElementById('selCategory').value = 'ALL';
    document.getElementById('selYear').value = 'ALL';
    document.getElementById('selStatus').value = 'WRONG';
    document.getElementById('inpKeyword').value = '';
    applyQuizFilter();
    switchTab('quiz');
    if (activeList.length === 0) {
      showToast('太棒了！当前科目暂无待攻坚错题');
    }
  }

  // Training Expert Mode 3: Full Timed Mock Exam (random draw from real+mock, or ordered 75-question 2027 Secret Prediction Paper)
  function startMockExam(usePredictPaper = false) {
    const meta = EXAM_META[curExam];
    let pool;
    if (usePredictPaper && curExam === 'gaoxiang') {
      pool = meta.bank().filter(q => q.tier === 'predict');
    } else {
      const bank = meta.bank().filter(q => q.tier !== 'predict');
      pool = [...bank].sort(() => Math.random() - 0.5).slice(0, Math.min(meta.mockCount, bank.length));
    }

    specialMode = 'mock';
    mockSubmitted = false;
    mockAnswers = {};
    activeList = pool;
    qIdx = 0;
    mockSecLeft = meta.mockMinutes * 60;

    document.getElementById('specialModeBar').style.display = 'block';
    document.getElementById('quizFilterBar').style.display = 'none';
    document.getElementById('mockResultBox').style.display = 'none';
    document.getElementById('btnSubmitMock').style.display = 'inline-block';
    document.getElementById('specialModeTitle').textContent = usePredictPaper
      ? `🎯 2027年5月高项标准押题预测密卷 (${pool.length}题按真卷题号顺序)`
      : `⏱️ ${meta.name} 全真限时模考 (${pool.length}题)`;

    clearInterval(mockTimer);
    const updateClock = () => {
      const m = String(Math.floor(mockSecLeft / 60)).padStart(2, '0');
      const s = String(mockSecLeft % 60).padStart(2, '0');
      document.getElementById('mockTimerText').textContent = `剩余 ${m}:${s}`;
    };
    updateClock();
    mockTimer = setInterval(() => {
      mockSecLeft--;
      updateClock();
      if (mockSecLeft <= 0) submitMock(true);
    }, 1000);

    switchTab('quiz');
    renderQuiz();
  }

  function submitMock(autoTimeout = false) {
    if (!autoTimeout && !confirm('确定现在交卷并生成诊断成绩单吗？')) return;
    clearInterval(mockTimer);
    mockSubmitted = true;
    const meta = EXAM_META[curExam];
    let score = 0;

    activeList.forEach(q => {
      const chosen = mockAnswers[q.id];
      const isRight = chosen === q.ans;
      if (isRight) score++;
      recordAnswerInternal(q, chosen || '', isRight, Boolean(chosen));
    });

    const passTarget = Math.round(meta.passScore * activeList.length / meta.mockCount);
    const passed = score >= passTarget;
    state.mockHistory = state.mockHistory || [];
    state.mockHistory.unshift({
      id: 'mock_' + Date.now(),
      exam: curExam,
      score,
      total: activeList.length,
      pass: passed,
      ts: Date.now()
    });
    scheduleAutoSync();

    const box = document.getElementById('mockResultBox');
    box.style.display = 'block';
    box.style.borderColor = passed ? 'var(--ok)' : 'var(--err)';
    box.innerHTML = `
      <h3 style="margin:0 0 6px;color:${passed ? 'var(--ok)' : 'var(--err)'};">
        ${passed ? '🎉 模考达标通过！' : '⚠️ 模考尚未达及格线'} 得分：${score} / ${activeList.length} 分（达标线 ${passTarget} 分）
      </h3>
      <div style="font-size:.86rem;color:var(--text-muted);">所有答错及未答题目均已自动加入你的【待攻坚错题本】（需连续答对3次毕业），下方可逐题复盘解析。</div>
    `;
    document.getElementById('btnSubmitMock').style.display = 'none';
    renderQuiz();
  }

  function exitSpecialMode(silent = false) {
    if (specialMode === 'mock' && !mockSubmitted && !silent) {
      if (!confirm('模考尚未交卷，确认放弃本次模考吗？')) return;
    }
    clearInterval(mockTimer);
    specialMode = null;
    mockSubmitted = false;
    document.getElementById('specialModeBar').style.display = 'none';
    document.getElementById('quizFilterBar').style.display = 'flex';
    document.getElementById('mockResultBox').style.display = 'none';
    if (!silent) applyQuizFilter();
  }

  function recordAnswerInternal(q, letter, isRight, countAttempt = true) {
    const prev = state.records[q.id] || {
      choice: '', right: false, attempts: 0, streak: 0, inWrongBook: false, mastered: false, fav: false, ts: 0, favTs: 0
    };
    if (countAttempt) {
      prev.choice = letter;
      prev.attempts = (prev.attempts || 0) + 1;
      state.studyDays[todayStr()] = (state.studyDays[todayStr()] || 0) + 1;
    }
    prev.right = isRight;
    prev.ts = Date.now();

    if (!isRight) {
      prev.inWrongBook = true;
      prev.streak = 0;
      prev.mastered = false;
    } else if (prev.inWrongBook) {
      prev.streak = Math.min(3, (prev.streak || 0) + 1);
      if (prev.streak >= 3) prev.mastered = true;
    }
    state.records[q.id] = prev;
  }

  function renderQuiz() {
    const stemEl = document.getElementById('qStem');
    const optEl = document.getElementById('qOptions');
    const expEl = document.getElementById('qExpPanel');
    const gridEl = document.getElementById('qNavGrid');

    if (!activeList.length) {
      document.getElementById('qTagBatch').textContent = EXAM_META[curExam].name;
      document.getElementById('qPosText').textContent = '0 / 0';
      document.getElementById('qMasteryDots').innerHTML = '';
      stemEl.textContent = '当前筛选条件下没有题目，试试切换上方筛选条件吧！';
      optEl.innerHTML = '';
      expEl.className = 'exp-panel';
      gridEl.innerHTML = '';
      return;
    }

    const q = activeList[qIdx];
    const rec = state.records[q.id] || {};
    const tierBadge = q.tier === 'predict' ? '🎯 押题密卷' : (q.tier === 'mock' ? '🧪 高阶模拟' : '🏛️ 历年真题');
    document.getElementById('qTagBatch').textContent = `${tierBadge} · ${q.batch} · ${q.category}`;
    document.getElementById('qPosText').textContent = `第 ${qIdx + 1} / ${activeList.length} 题`;
    document.getElementById('btnFav').textContent = rec.fav ? '★ 已收藏' : '☆ 收藏';

    // 3-streak dots for wrong-book items
    const dotsEl = document.getElementById('qMasteryDots');
    if (rec.inWrongBook) {
      const s = rec.mastered ? 3 : (rec.streak || 0);
      dotsEl.innerHTML = (rec.mastered ? '🎓已毕业 ' : '错题熟练度 ') +
        [0, 1, 2].map(i => `<span class="dot ${i < s ? 'on' : ''}"></span>`).join('');
    } else {
      dotsEl.innerHTML = '';
    }

    stemEl.textContent = `${qIdx + 1}. ${q.q}`;

    const chosen = specialMode === 'mock' ? mockAnswers[q.id] : rec.choice;
    const showJudge = specialMode === 'mock' ? mockSubmitted : Boolean(chosen);

    optEl.innerHTML = '';
    ['A', 'B', 'C', 'D'].forEach(k => {
      const btn = document.createElement('button');
      btn.className = 'opt-item';
      if (showJudge) {
        if (k === q.ans) btn.classList.add('correct');
        else if (chosen === k && chosen !== q.ans) btn.classList.add('wrong');
      } else if (chosen === k) {
        btn.classList.add('selected');
      }
      btn.innerHTML = `<span class="opt-letter">${k}</span><span>${q.options[k]}</span>`;
      btn.onclick = () => onChooseOption(q, k);
      optEl.appendChild(btn);
    });

    expEl.innerHTML = `<strong>【标准答案】 ${q.ans}</strong>\n\n${q.exp || '请对照官方教材巩固该考点。'}`;
    expEl.className = showJudge ? 'exp-panel visible' : 'exp-panel';

    // Render quick nav grid
    gridEl.innerHTML = '';
    activeList.forEach((item, idx) => {
      const b = document.createElement('button');
      b.className = 'q-num' + (idx === qIdx ? ' current' : '');
      if (specialMode === 'mock') {
        const ma = mockAnswers[item.id];
        if (ma) {
          if (!mockSubmitted) b.classList.add('done');
          else b.classList.add(ma === item.ans ? 'ok' : 'err');
        }
      } else {
        const r = state.records[item.id];
        if (r && r.choice) b.classList.add(r.right ? 'ok' : 'err');
      }
      b.textContent = idx + 1;
      b.onclick = () => { qIdx = idx; renderQuiz(); };
      gridEl.appendChild(b);
    });
  }

  function onChooseOption(q, letter) {
    if (specialMode === 'mock') {
      if (mockSubmitted) return;
      mockAnswers[q.id] = letter;
      renderQuiz();
      if (qIdx < activeList.length - 1) {
        setTimeout(() => { qIdx++; renderQuiz(); }, 180);
      }
      return;
    }

    const isRight = letter === q.ans;
    recordAnswerInternal(q, letter, isRight, true);
    scheduleAutoSync();
    renderQuiz();

    if (specialMode === 'sprint' && qIdx === activeList.length - 1) {
      showToast('🎉 今晚 15 题微刷闯关完成！正在自动云同步...');
    }
  }

  function prevQuestion() { if (qIdx > 0) { qIdx--; renderQuiz(); } }
  function nextQuestion() { if (qIdx < activeList.length - 1) { qIdx++; renderQuiz(); } }
  function toggleExplanation() {
    if (specialMode === 'mock' && !mockSubmitted) {
      showToast('全真模考交卷后方可查看解析');
      return;
    }
    document.getElementById('qExpPanel').classList.toggle('visible');
  }

  function toggleFav() {
    if (!activeList.length) return;
    const q = activeList[qIdx];
    const rec = state.records[q.id] || { choice:'', right:false, attempts:0, streak:0, inWrongBook:false, mastered:false, fav:false, ts:0, favTs:0 };
    rec.fav = !rec.fav;
    rec.favTs = Date.now();
    state.records[q.id] = rec;
    scheduleAutoSync();
    renderQuiz();
    showToast(rec.fav ? '★ 已加入收藏夹' : '已取消收藏');
  }

  // Flashcards
  function filterFlashcards() {
    const all = (global.FLASHCARDS_DATA || {})[curExam] || [];
    const mode = document.getElementById('selFcFilter').value;
    document.getElementById('fcExamTitle').textContent = `${EXAM_META[curExam].name} · 核心速记闪卡`;
    fcList = all.filter(c => {
      if (mode === 'TODO') return !(state.fcKnown[c.id] && state.fcKnown[c.id].known);
      return true;
    });
    fcIdx = 0;
    fcFlipped = false;
    renderFlashcard();
  }

  function renderFlashcard() {
    const textEl = document.getElementById('fcText');
    const badgeEl = document.getElementById('fcBadge');
    const idxEl = document.getElementById('fcIndexInfo');
    const knownBtn = document.getElementById('btnFcKnown');

    if (!fcList.length) {
      badgeEl.textContent = '已完成';
      idxEl.textContent = '0 / 0';
      textEl.textContent = '🎉 所有闪卡均已标记为熟记！可切换上方筛选查看全部闪卡。';
      return;
    }
    const card = fcList[fcIdx];
    const isKnown = state.fcKnown[card.id] && state.fcKnown[card.id].known;
    idxEl.textContent = `第 ${fcIdx + 1} / ${fcList.length} 张 · 【${card.tag}】`;
    badgeEl.textContent = fcFlipped ? '背面 · 标准答案与口诀' : '正面 · 考官提问（点击翻转）';
    textEl.textContent = fcFlipped ? card.back : card.front;
    knownBtn.textContent = isKnown ? '✓ 已熟记 (点击取消)' : '标记已熟记';
  }

  function flipFlashcard() { fcFlipped = !fcFlipped; renderFlashcard(); }
  function prevFlashcard() { if (fcIdx > 0) { fcIdx--; fcFlipped = false; renderFlashcard(); } }
  function nextFlashcard() { if (fcIdx < fcList.length - 1) { fcIdx++; fcFlipped = false; renderFlashcard(); } }
  function toggleFlashcardKnown() {
    if (!fcList.length) return;
    const card = fcList[fcIdx];
    const cur = state.fcKnown[card.id] && state.fcKnown[card.id].known;
    state.fcKnown[card.id] = { known: !cur, ts: Date.now() };
    scheduleAutoSync();
    renderFlashcard();
  }

  // 45-Week Roadmap
  function renderRoadmap() {
    const list = global.ROADMAP_2027 || [];
    const box = document.getElementById('roadmapList');
    box.innerHTML = '';
    list.forEach(item => {
      const done = Boolean(state.weekChecks[item.id] && state.weekChecks[item.id].done);
      const div = document.createElement('div');
      div.className = 'week-item' + (done ? ' done' : '');
      div.innerHTML = `
        <div class="week-check">${done ? '✓' : ''}</div>
        <div style="flex:1;">
          <div style="font-size:.78rem;color:var(--primary);font-weight:700;">${item.phase} · ${item.week}</div>
          <div style="font-weight:700;font-size:.96rem;margin:2px 0;">${item.title}</div>
          <div style="font-size:.85rem;color:var(--text-muted);">${item.detail}</div>
        </div>
      `;
      div.onclick = () => {
        state.weekChecks[item.id] = { done: !done, ts: Date.now() };
        scheduleAutoSync();
        renderRoadmap();
      };
      box.appendChild(div);
    });
  }

  // Sync Tab handlers
  async function saveAndSync() {
    const token = document.getElementById('inpGhToken').value.trim();
    const gistId = document.getElementById('inpGistId').value.trim();
    if (!token) {
      showToast('请先输入 GitHub Personal Access Token');
      return;
    }
    const cfg = global.CertSync.loadSyncConfig();
    cfg.token = token;
    if (gistId) cfg.gistId = gistId;
    global.CertSync.saveSyncConfig(cfg);

    const msgEl = document.getElementById('syncStatusMsg');
    msgEl.textContent = '⏳ 正在连接 GitHub 私有 Gist 并双向合并进度...';
    try {
      const res = await global.CertSync.syncWithGist(state);
      state = res.state;
      document.getElementById('inpGistId').value = res.gistId;
      updateSyncBadge(res.lastSyncAt);
      renderDashboard();
      applyQuizFilter();
      showToast('☁️ 双向云同步成功！手机与电脑进度已合并');
    } catch (e) {
      msgEl.textContent = '❌ 同步失败：' + e.message;
      showToast('同步失败，请检查 Token 是否有 gist 权限');
    }
  }

  async function triggerQuickSync() {
    const cfg = global.CertSync.loadSyncConfig();
    if (!cfg.token) {
      switchTab('sync');
      showToast('请先填入一次 GitHub Token 开启手机↔电脑云同步');
      return;
    }
    showToast('🔄 正在双向云同步...');
    try {
      const res = await global.CertSync.syncWithGist(state);
      state = res.state;
      updateSyncBadge(res.lastSyncAt);
      renderDashboard();
      if (curTab === 'quiz' && !specialMode) renderQuiz();
      if (curTab === 'plan') renderRoadmap();
      showToast('☁️ 同步完成！');
    } catch (e) {
      showToast('同步出错：' + e.message);
    }
  }

  function clearSyncToken() {
    if (!confirm('确认清除本机保存的同步 Token 吗？（本地已刷题记录不会丢失）')) return;
    global.CertSync.saveSyncConfig({});
    document.getElementById('inpGhToken').value = '';
    document.getElementById('inpGistId').value = '';
    updateSyncBadge();
    showToast('已清除本机同步配置');
  }

  function exportBackupJson() {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `cert-prep-2027-backup-${todayStr()}.json`;
    a.click();
  }

  function importBackupJson(ev) {
    const file = ev.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const imported = JSON.parse(reader.result);
        state = global.CertSync.mergeStates(state, imported);
        global.CertSync.saveLocalState(state);
        renderDashboard();
        applyQuizFilter();
        showToast('✅ 备份已无损合并导入！');
      } catch (e) {
        showToast('JSON 文件格式无效');
      }
    };
    reader.readAsText(file);
  }

  function installPwa() {
    if (!deferredPwaPrompt) return;
    deferredPwaPrompt.prompt();
  }

  // Keyboard shortcuts for fast PC study
  document.addEventListener('keydown', e => {
    if (curTab !== 'quiz' || ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
    const k = e.key.toLowerCase();
    if (k === 'a' || e.key === 'ArrowLeft') prevQuestion();
    else if (k === 'd' || e.key === 'ArrowRight') nextQuestion();
    else if (k === 'w') toggleExplanation();
    else if (k === 's') toggleFav();
    else if (['1', '2', '3', '4'].includes(k) && activeList.length) {
      onChooseOption(activeList[qIdx], ['A', 'B', 'C', 'D'][parseInt(k, 10) - 1]);
    }
  });

  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault();
    deferredPwaPrompt = e;
    const btn = document.getElementById('btnInstallPwa');
    if (btn) btn.style.display = 'inline-block';
  });

  // Init
  window.addEventListener('DOMContentLoaded', () => {
    initTheme();
    const cfg = global.CertSync.loadSyncConfig();
    if (cfg.token) document.getElementById('inpGhToken').value = cfg.token;
    if (cfg.gistId) document.getElementById('inpGistId').value = cfg.gistId;
    updateSyncBadge();
    switchExam(curExam);

    if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }

    // Auto-pull latest phone progress on startup if token configured
    if (cfg.token) {
      setTimeout(() => {
        global.CertSync.syncWithGist(state).then(res => {
          state = res.state;
          updateSyncBadge(res.lastSyncAt);
          renderDashboard();
        }).catch(() => {});
      }, 800);
    }
  });

  function browsePredictPaper() {
    exitSpecialMode(true);
    const tierEl = document.getElementById('selTier');
    if (tierEl) tierEl.value = 'predict';
    document.getElementById('selCategory').value = 'ALL';
    document.getElementById('selYear').value = 'ALL';
    document.getElementById('selStatus').value = 'ALL';
    document.getElementById('inpKeyword').value = '';
    applyQuizFilter();
    switchTab('quiz');
  }

  function startPredictPaperExam() {
    startMockExam(true);
  }

  global.App = {
    switchExam,
    switchTab,
    toggleTheme,
    applyQuizFilter,
    startNightSprint,
    startWrongDrill,
    startMockExam,
    browsePredictPaper,
    startPredictPaperExam,
    submitMock,
    exitSpecialMode,
    prevQuestion,
    nextQuestion,
    toggleExplanation,
    toggleFav,
    filterFlashcards,
    flipFlashcard,
    prevFlashcard,
    nextFlashcard,
    toggleFlashcardKnown,
    saveAndSync,
    triggerQuickSync,
    clearSyncToken,
    exportBackupJson,
    importBackupJson,
    installPwa
  };
})(window);
