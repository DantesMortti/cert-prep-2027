// Two-way non-destructive GitHub Private Gist Cloud Sync Engine
(function (global) {
  'use strict';

  const SYNC_FILE_NAME = 'cert_prep_2027_sync.json';
  const LS_STATE_KEY = 'cert_prep_2027_state_v1';
  const LS_SYNC_CFG = 'cert_prep_2027_sync_cfg_v1';

  function defaultState() {
    return {
      version: 1,
      updatedAt: 0,
      records: {},      // qid -> { choice, right, attempts, streak, mastered, fav, ts, favTs }
      studyDays: {},    // 'YYYY-MM-DD' -> count
      weekChecks: {},   // weekId -> { done: bool, ts: number }
      fcKnown: {},      // fcId -> { known: bool, ts: number }
      mockHistory: []   // [{ id, exam, score, total, pass, ts }]
    };
  }

  function loadLocalState() {
    try {
      const raw = localStorage.getItem(LS_STATE_KEY);
      if (!raw) return defaultState();
      return Object.assign(defaultState(), JSON.parse(raw));
    } catch (e) {
      return defaultState();
    }
  }

  function saveLocalState(state) {
    state.updatedAt = Date.now();
    localStorage.setItem(LS_STATE_KEY, JSON.stringify(state));
  }

  function loadSyncConfig() {
    try {
      return JSON.parse(localStorage.getItem(LS_SYNC_CFG) || '{}');
    } catch (e) {
      return {};
    }
  }

  function saveSyncConfig(cfg) {
    localStorage.setItem(LS_SYNC_CFG, JSON.stringify(cfg));
  }

  // Non-destructive CRDT-style smart merge between Phone & PC
  function mergeStates(a, b) {
    const out = defaultState();
    out.updatedAt = Math.max(a.updatedAt || 0, b.updatedAt || 0, Date.now());

    // 1. Merge question records
    const allQids = new Set([...Object.keys(a.records || {}), ...Object.keys(b.records || {})]);
    allQids.forEach(qid => {
      const ra = (a.records || {})[qid];
      const rb = (b.records || {})[qid];
      if (ra && !rb) { out.records[qid] = ra; return; }
      if (rb && !ra) { out.records[qid] = rb; return; }
      const newer = (ra.ts || 0) >= (rb.ts || 0) ? ra : rb;
      const favNewer = (ra.favTs || 0) >= (rb.favTs || 0) ? ra : rb;
      out.records[qid] = {
        choice: newer.choice,
        right: newer.right,
        attempts: Math.max(ra.attempts || 0, rb.attempts || 0),
        streak: newer.streak || 0,
        mastered: Boolean(newer.mastered),
        fav: Boolean(favNewer.fav),
        ts: Math.max(ra.ts || 0, rb.ts || 0),
        favTs: Math.max(ra.favTs || 0, rb.favTs || 0)
      };
    });

    // 2. Merge daily study counts (take max per day)
    const allDays = new Set([...Object.keys(a.studyDays || {}), ...Object.keys(b.studyDays || {})]);
    allDays.forEach(d => {
      out.studyDays[d] = Math.max((a.studyDays || {})[d] || 0, (b.studyDays || {})[d] || 0);
    });

    // 3. Merge 45-week checklist by timestamp
    const allWeeks = new Set([...Object.keys(a.weekChecks || {}), ...Object.keys(b.weekChecks || {})]);
    allWeeks.forEach(w => {
      const wa = (a.weekChecks || {})[w];
      const wb = (b.weekChecks || {})[w];
      if (wa && !wb) out.weekChecks[w] = wa;
      else if (wb && !wa) out.weekChecks[w] = wb;
      else out.weekChecks[w] = (wa.ts || 0) >= (wb.ts || 0) ? wa : wb;
    });

    // 4. Merge flashcards mastery
    const allFcs = new Set([...Object.keys(a.fcKnown || {}), ...Object.keys(b.fcKnown || {})]);
    allFcs.forEach(fid => {
      const fa = (a.fcKnown || {})[fid];
      const fb = (b.fcKnown || {})[fid];
      if (fa && !fb) out.fcKnown[fid] = fa;
      else if (fb && !fa) out.fcKnown[fid] = fb;
      else out.fcKnown[fid] = (fa.ts || 0) >= (fb.ts || 0) ? fa : fb;
    });

    // 5. Merge mock exam history by unique id
    const mockMap = new Map();
    [...(a.mockHistory || []), ...(b.mockHistory || [])].forEach(m => {
      if (m && m.id) mockMap.set(m.id, m);
    });
    out.mockHistory = [...mockMap.values()].sort((x, y) => (y.ts || 0) - (x.ts || 0)).slice(0, 50);

    return out;
  }

  async function ghRequest(path, token, method = 'GET', bodyObj = null) {
    const headers = {
      'Accept': 'application/vnd.github+json',
      'Authorization': 'Bearer ' + token.trim()
    };
    if (bodyObj) headers['Content-Type'] = 'application/json';
    const resp = await fetch('https://api.github.com' + path, {
      method,
      headers,
      body: bodyObj ? JSON.stringify(bodyObj) : null
    });
    if (!resp.ok) {
      const errTxt = await resp.text().catch(() => '');
      throw new Error(`GitHub API ${resp.status}: ${errTxt.slice(0, 120)}`);
    }
    return resp.json();
  }

  // Auto-discover existing secret gist or create one if none exists
  async function syncWithGist(currentState) {
    const cfg = loadSyncConfig();
    if (!cfg.token || !cfg.token.trim()) {
      throw new Error('请先在【云同步】页面填入你的 GitHub Token（仅需 gist 权限）');
    }
    const token = cfg.token.trim();
    let gistId = (cfg.gistId || '').trim();
    let remoteGist = null;

    if (gistId) {
      try {
        remoteGist = await ghRequest('/gists/' + gistId, token, 'GET');
      } catch (e) {
        gistId = '';
      }
    }

    // Auto-discover by filename so phone user never needs to copy Gist ID!
    if (!remoteGist) {
      const gists = await ghRequest('/gists?per_page=60', token, 'GET');
      const found = (gists || []).find(g => g.files && g.files[SYNC_FILE_NAME]);
      if (found) {
        gistId = found.id;
        remoteGist = await ghRequest('/gists/' + gistId, token, 'GET');
      }
    }

    let merged = currentState;
    if (remoteGist && remoteGist.files && remoteGist.files[SYNC_FILE_NAME]) {
      try {
        const remoteContent = remoteGist.files[SYNC_FILE_NAME].content;
        const remoteState = JSON.parse(remoteContent);
        merged = mergeStates(currentState, remoteState);
      } catch (e) {
        merged = currentState;
      }
      await ghRequest('/gists/' + gistId, token, 'PATCH', {
        description: '2027 方案A (高项 + CDGA) 双端刷题进度私有云同步库',
        files: {
          [SYNC_FILE_NAME]: { content: JSON.stringify(merged, null, 2) }
        }
      });
    } else {
      const created = await ghRequest('/gists', token, 'POST', {
        description: '2027 方案A (高项 + CDGA) 双端刷题进度私有云同步库',
        public: false,
        files: {
          [SYNC_FILE_NAME]: { content: JSON.stringify(merged, null, 2) }
        }
      });
      gistId = created.id;
    }

    cfg.gistId = gistId;
    cfg.lastSyncAt = Date.now();
    saveSyncConfig(cfg);
    saveLocalState(merged);
    return { state: merged, gistId, lastSyncAt: cfg.lastSyncAt };
  }

  global.CertSync = {
    loadLocalState,
    saveLocalState,
    loadSyncConfig,
    saveSyncConfig,
    mergeStates,
    syncWithGist
  };
})(window);
