// Stands in for the Claude artifact database. Saves live in Firebase Realtime Database.
// Each record is stored as JSON text, because Firebase drops empty lists and objects.
// The database rules enforce who can read and who can change anything. index.html calls this after sign-in.
window.startSaving = (auth, fdb, editor) => {
  const cols = {}, saving = {};
  const parse = s => { try { return JSON.parse(s) } catch { return {del: true} } };
  const split = p => { const i = p.indexOf('/'); return [p.slice(0, i), p.slice(i + 1)] };
  const change = (id, text) => text === undefined ? {type: 'removed', doc: {id, data: () => ({})}} : {type: 'modified', doc: {id, data: () => parse(text)}};
  const tell = (c, changes) => cols[c].cbs.forEach(cb => cb({docChanges: () => changes, metadata: {fromCache: false}}));

  // Notes
  const css = document.createElement('style');
  css.textContent = '#fbn{position:fixed;z-index:60;font-size:14px;line-height:1.35;left:50%;top:12px;transform:translateX(-50%);max-width:92vw;padding:8px 14px;border-radius:8px;background:#5a2a24;color:#fff;box-shadow:0 2px 12px #000a}';
  document.head.append(css);
  let note, timer;
  const say = (text, ms) => {
    clearTimeout(timer); note?.remove(); note = null;
    if (!text) return;
    note = document.createElement('div'); note.id = 'fbn'; note.setAttribute('role', 'status'); note.textContent = text;
    document.body.append(note); if (ms) timer = setTimeout(() => say(''), ms);
  };
  let offTimer;
  fdb.ref('.info/connected').on('value', s => {
    clearTimeout(offTimer);
    if (s.val()) { if (note?.dataset.off) say('') }
    else offTimer = setTimeout(() => { say("You're offline. Keep this page open and your changes will save when you're back."); note.dataset.off = 1 }, 5000);
  });
  addEventListener('beforeunload', e => { if (Object.keys(saving).length) e.preventDefault() });

  const set = async (p, value) => {
    const [c, id] = split(p), text = JSON.stringify(value);
    // The page ignores news about a record while it is saving it, so pass on the stored copy afterwards.
    const settle = () => setTimeout(() => { if (!saving[p] && cols[c]?.now && cols[c].now[id] !== text) tell(c, [change(id, cols[c].now[id])]) });
    if (!editor) { say('This is a view-only copy, so changes are not kept.', 4000); settle(); return }
    saving[p] = 1;
    try { await fdb.ref(`saves/${c}/${id}`).set(text) }
    catch (e) { throw Object.assign(new Error(e.message), {code: 'permission-denied'}) }
    finally { delete saving[p]; settle() }
  };

  const collection = c => {
    const q = {orderBy: () => q, limit: () => q, onSnapshot: (cb, bad) => {
      const s = cols[c] ||= {cbs: [], now: null}; s.cbs.push(cb);
      let ref = fdb.ref('saves/' + c);
      if (c === 'log') ref = ref.orderByKey().limitToLast(200);
      ref.on('value', snap => {
        const old = s.now || {}, now = snap.val() || {}; s.now = now;
        tell(c, [...new Set([...Object.keys(old), ...Object.keys(now)])].filter(k => old[k] !== now[k]).map(k => change(k, now[k])));
      }, bad);
    }};
    return q;
  };
  const db = {doc: p => ({set: v => set(p, v)}), collection};
  window.claude = {use: async n => n === 'db' ? db : null};
};
