/**
 * Cloud Sync without an account: the real Supabase SDK and js/data-supabase.js
 * talk to a small stand-in for the server inside the page. Nothing is sent.
 * Covers sign-in, reading, export, import, deletion, failed writes, foreign
 * rows and both database versions (search log format 1 and 2).
 *   await load('workspace.js'); await load('ui-transfer.js'); await load('ui-cloud.js'); await checkCloud();
 * Returns the failures; an empty list means everything passed.
 */
(function () {
  'use strict';
  const HOST = 'https://slr-test.supabase.co', ME = '11111111-1111-4111-8111-111111111111', OTHER = '22222222-2222-4222-8222-222222222222';
  const FOLDER = '20261120_100000', KEYS = ['slr-supabase-url', 'slr-supabase-anon-key'];
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const until = async (f, ms = 6000) => { for (let t = 0; t < ms; t += 50) { const v = f(); if (v) return v; await wait(50); } return null; };
  const copy = x => JSON.parse(JSON.stringify(x));
  const b64 = o => btoa(JSON.stringify(o)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');

  /** Just enough of PostgREST and GoTrue for the calls in data-supabase.js. */
  function server(version) {
    const db = { projects: [], user_settings: [], account_deletion_requests: [] };
    const s = { db, calls: [], fail: null };
    const reply = (body, status = 200) => new Response(body === null ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
    const row = f => db.projects.find(r => r.user_id === ME && r.workspace_folder === f);
    const rpc = {
      slr_schema_version: () => version,
      merge_global_tags: a => { const r = row(a.p_workspace_folder); if (r) Object.assign(r.global_tags, a.p_updates); return null; },
      append_search_log: a => { const r = row(a.p_workspace_folder); if (r) r.search_log = [a.p_entry].concat(r.search_log); return null; },
      append_search_log_v2: a => {
        const r = row(a.p_workspace_folder); if (!r) return null; const l = r.search_log, old = Array.isArray(l) ? { works: {}, runs: l } : l;
        r.search_log = { format: 2, works: Object.assign({}, old.works, a.p_works), runs: [a.p_run].concat(old.runs) }; return null;
      },
    };
    s.answer = async (url, init) => {
      const u = new URL(url), method = (init.method || 'GET').toUpperCase(), h = new Headers(init.headers), body = init.body ? JSON.parse(init.body) : null;
      s.calls.push(method + ' ' + u.pathname);
      if (s.fail && s.fail(method, u, body)) return reply({ message: 'simulated failure', code: 'XX000' }, 500);
      if (u.pathname === '/auth/v1/token') {
        const exp = Math.floor(Date.now() / 1000) + 3600;
        return reply({ access_token: [b64({ alg: 'HS256', typ: 'JWT' }), b64({ sub: ME, exp, role: 'authenticated' }), 'c2ln'].join('.'), token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: 'test',
          user: { id: ME, aud: 'authenticated', email: 'test@example.com', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' } });
      }
      if (u.pathname.startsWith('/auth/v1/')) return reply({});
      const fn = u.pathname.match(/^\/rest\/v1\/rpc\/(\w+)$/);
      if (fn) return fn[1] === 'slr_schema_version' && version < 2 || !rpc[fn[1]] ? reply({ message: 'no such function', code: 'PGRST202' }, 404) : reply(rpc[fn[1]](body));
      const table = u.pathname.split('/').pop(), rows = db[table];
      if (!rows) return reply({ message: 'no such table' }, 404);
      // Row Level Security: nobody sees or changes foreign rows
      const hit = r => r.user_id === ME && [...u.searchParams].every(([k, v]) => !v.startsWith('eq.') || String(r[k]) === v.slice(3));
      let out;
      if (method === 'GET') out = rows.filter(hit);
      else if (method === 'PATCH') out = rows.filter(hit).map(r => Object.assign(r, body));
      else if (method === 'DELETE') { out = rows.filter(hit); db[table] = rows.filter(r => !out.includes(r)); }
      else {
        const old = u.searchParams.has('on_conflict') && rows.find(r => r.user_id === body.user_id);
        if (body.user_id !== ME) return reply({ message: 'new row violates row-level security policy', code: '42501' }, 403);
        if (table === 'projects' && row(body.workspace_folder)) return reply({ message: 'duplicate key value', code: '23505' }, 409);
        out = [old ? Object.assign(old, body) : body];
        if (!old) rows.push(table === 'projects' ? Object.assign(body, { icon: null, search_log: [], global_tags: {}, tag_aliases: {}, query_history: { terms: [] } }, body) : body);
      }
      if (method !== 'GET' && !/return=representation/.test(h.get('Prefer') || '')) return reply(null, 204);
      const cols = (u.searchParams.get('select') || '*').split(',');
      out = copy(out).map(r => cols[0] === '*' ? r : Object.fromEntries(cols.map(c => [c, r[c]])));
      if (!/vnd\.pgrst\.object/.test(h.get('Accept') || '')) return reply(out);
      return out.length === 1 ? reply(out[0]) : reply({ message: 'JSON object requested, multiple (or no) rows returned', code: 'PGRST116', details: `The result contains ${out.length} rows` }, 406);
    };
    return s;
  }

  window.checkCloud = async function (versions = [2, 1]) {
    const failures = []; let checks = 0; const yes = (ok, what) => { checks++; if (!ok) failures.push(what); };
    const D = testWorkspace.data, realFetch = window.fetch, stored = KEYS.map(k => localStorage.getItem(k)), backend = SLRData.getBackend();
    const file = f => D['projects/' + f];
    const dlg = () => document.querySelector('.pt-modal'), press = s => dlg().querySelector(s).click();
    let s;
    window.fetch = (input, init) => { const url = String(input && input.url || input); return url.startsWith(HOST) ? s.answer(url, init || {}) : url.includes('supabase') ? Promise.reject(new Error('real server called')) : realFetch(input, init); };
    try {
      for (const v of versions) {
        const T = t => `v${v}: ${t}`;
        s = server(v);
        for (const p of D['projects.json'].projects) {
          const g = n => copy(file(p.workspace_folder + '/' + n + '.json'));
          s.db.projects.push({ user_id: ME, name: p.name, description: p.description, created: p.created, workspace_folder: p.workspace_folder, icon: null, search_log: g('search_log'), global_tags: g('slr_global_tags'), tags_config: g('tags_config'), tag_aliases: {}, query_history: g('query_history') });
        }
        const foreign = { user_id: OTHER, name: 'Foreign', description: '', created: '2026-01-01', workspace_folder: FOLDER, icon: null, search_log: [], global_tags: {}, tags_config: {}, tag_aliases: {}, query_history: { terms: [] } };
        s.db.projects.push(copy(foreign));
        const untouched = () => JSON.stringify(s.db.projects.find(r => r.user_id === OTHER)) === JSON.stringify(foreign);

        SLRDataCloud.configure(HOST, 'test');
        await SLRApp.cloudAuth('signin', 'test@example.com', 'only-for-the-stand-in');
        yes(SLRData.getBackend() === 'cloud' && SLRApp.state.projects.length === 2, T('signed in, own projects only'));
        await SLRApp.openProject(FOLDER);
        yes(SLRApp.state.articles.length > 0, T('records are loaded'));

        const r = await checkTransfer(); checks += r.checks; failures.push(...r.failures.map(T));
        yes(untouched(), T('foreign project is untouched'));

        // A project from a file: what is in the database afterwards
        const doc = SLRProjectFormat.build({ project: SLRApp.state.projects.find(p => p.workspace_folder === FOLDER), data: SLRApp.state.allProjectData[FOLDER], app: 'test' }, { abstracts: true, screening: true, tags: true, library: true, notes: true });
        const f = new File([JSON.stringify(doc)], 'x.slr.json');
        const n = () => s.db.projects.filter(p => p.user_id === ME).length, n0 = n();

        // The server refuses the last write: no half project stays behind
        s.fail = (m, u, b) => m === 'PATCH' && b && 'search_log' in b;
        await SLRTransfer.readFile(f); await until(dlg); press('[data-pt="go"]');
        const shown = await until(() => dlg() && dlg().querySelector('.modal-error.visible'));
        yes(shown && shown.textContent.includes('simulated failure'), T('a failed import is reported'));
        yes(n() === n0, T('a failed import leaves no project behind'));
        yes(dlg() && !dlg().querySelector('[data-pt="go"]').disabled, T('and can be repeated'));
        s.fail = null; press('[data-pt="go"]'); await until(() => !dlg());
        yes(n() === n0 + 1, T('second attempt works'));
        const made = s.db.projects[s.db.projects.length - 1];
        yes(v === 2 ? made.search_log.format === 2 : Array.isArray(made.search_log), T('search log in the form this database knows'));

        // Deleting: refused by the server, then a project that is gone already
        await until(() => SLRApp.state.currentFolder === made.workspace_folder);
        s.fail = m => m === 'DELETE'; SLRTransfer.deleteProject(made.workspace_folder); await until(dlg); press('[data-pt="go"]');
        yes(await until(() => dlg() && dlg().querySelector('.modal-error.visible')) && n() === n0 + 1, T('a failed deletion is reported'));
        s.fail = null; press('[data-pt="go"]'); await until(() => !dlg());
        yes(n() === n0 && untouched(), T('project is deleted, foreign one is not'));
        let gone = ''; try { await SLRData.deleteProject(made.workspace_folder); } catch (e) { gone = e.message; }
        yes(gone, T('deleting it again is an error'));

        // A new session finds the same state
        SLRDataCloud.configure(HOST, 'test');
        yes(await SLRData.restoreSession(), T('session survives a reload'));
        yes((await SLRData.loadProjectData(FOLDER)).searchLog.length > 0, T('and reads the project'));
        await SLRApp.cloudSignOut();
        yes(!SLRData.hasWorkspace(), T('signed out'));
      }
    } finally {
      window.fetch = realFetch; const d = dlg(); if (d) d.closest('.modal-overlay').remove();
      SLRDataCloud.configure('', ''); KEYS.forEach((k, i) => stored[i] === null ? localStorage.removeItem(k) : localStorage.setItem(k, stored[i]));
      SLRData.setBackend(backend);
    }
    return { checks, failures };
  };
})();
