// Asks for the password, then unlocks sheet.enc. The key is in Firebase, which only hands it to a signed-in account.
(() => {
  const cfg = window.SYLAS_FIREBASE, $ = i => document.getElementById(i);
  // Two fixed accounts: the player can edit and the DM can view. The password decides which one you get.
  const PLAYER = 'player@sylas.example', DM = 'dm@sylas.example';
  firebase.initializeApp(cfg);
  const auth = firebase.auth(), fdb = firebase.database();
  if (cfg.emulator) { auth.useEmulator(cfg.emulator.auth, {disableWarnings: true}); fdb.useEmulator('127.0.0.1', cfg.emulator.db) }
  const say = t => { $('lm').textContent = t };
  const bytes = b64 => Uint8Array.from(atob(b64), c => c.charCodeAt(0));
  const ask = t => { $('lf0').hidden = false; $('lb').disabled = false; say(t || ''); $('lp').focus() };

  const unlock = async user => {
    say('Opening...');
    const [snap, res] = await Promise.all([fdb.ref('key').get(), fetch('sheet.enc', {cache: 'no-cache'})]);
    if (!res.ok || !snap.val()) throw new Error('missing');
    const data = new Uint8Array(await res.arrayBuffer());
    const key = await crypto.subtle.importKey('raw', bytes(snap.val()), 'AES-GCM', false, ['decrypt']);
    const pack = JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name: 'AES-GCM', iv: data.slice(0, 12)}, key, data.slice(12))));

    // The sheet asks for these files by name, so answer from the unlocked pack.
    const real = window.fetch.bind(window);
    window.fetch = (u, o) => typeof u === 'string' && u in pack.files ? Promise.resolve(new Response(pack.files[u])) : real(u, o);
    const picture = URL.createObjectURL(new Blob([bytes(pack.portrait)], {type: 'image/jpeg'}));
    const page = new DOMParser().parseFromString(pack.html.replaceAll('portrait.jpg', picture), 'text/html');
    const scripts = [...page.querySelectorAll('script')]; scripts.forEach(s => s.remove());
    $('ls').remove();
    document.title = page.title;
    document.head.append(...page.head.querySelectorAll('style,link[rel=stylesheet]'));
    for (const a of page.body.attributes) document.body.setAttribute(a.name, a.value);
    document.body.replaceChildren(...page.body.childNodes);

    const out = document.createElement('p'), editor = user.email === PLAYER;
    out.innerHTML = `<small>${editor ? 'You can edit this sheet.' : 'You can view this sheet, but changes are not kept.'}</small> <button type="button">Lock this device</button>`;
    out.style.marginTop = '20px'; out.lastChild.onclick = () => auth.signOut().then(() => location.reload());
    $('changes')?.append(out);
    startSaving(auth, fdb, editor);
    for (const s of scripts) { const n = document.createElement('script'); n.textContent = s.textContent; document.body.append(n) }
  };

  let opened = false;
  const open = user => { if (opened) return; opened = true; unlock(user).catch(e => { opened = false; console.error(e); ask('The sheet could not open. Check your connection and try again.') }) };
  const wrong = /wrong-password|user-not-found|invalid-credential|invalid-login/;
  $('lf0').addEventListener('submit', async e => {
    e.preventDefault(); $('lb').disabled = true; say('Checking...');
    if (auth.currentUser) return open(auth.currentUser);
    const pw = $('lp').value;
    for (const email of [PLAYER, DM]) try {
      return open((await auth.signInWithEmailAndPassword(email, pw)).user);
    } catch (x) {
      if (!wrong.test(x.code)) return ask(x.code === 'auth/too-many-requests' ? 'Too many tries. Wait a few minutes, then try again.' : 'Could not check the password. Check your connection and try again.');
    }
    ask('That password is not right.');
  });
  const stop = auth.onAuthStateChanged(user => { stop(); user ? open(user) : ask() });
})();
