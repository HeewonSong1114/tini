/* =====================================================================
   티니의 미적분 여행 — Firebase 서버 연결 (구글 앱스스크립트 대신)
   게임 코드는 예전처럼 gasCall('함수이름', ...)을 부르고,
   이 파일이 그 요청을 Firebase(로그인 + Firestore 저장소)로 처리해요.
   설정값은 firebase-config.js 에 넣어요.
   ===================================================================== */
(function () {
  const cfg = window.FIREBASE_CONFIG;
  if (typeof firebase === 'undefined' || !cfg || !cfg.apiKey || /여기에/.test(cfg.apiKey)) {
    console.warn('[티니] Firebase 설정이 없어서 혼자 하기 모드로 실행해요.');
    return;
  }
  firebase.initializeApp(cfg);
  const auth = firebase.auth();
  const db = firebase.firestore();

  /* 아이디(한글 가능)를 Firebase용 이메일로 바꿔요. 실제로 메일이 가지는 않아요. */
  const hex = s => Array.from(new TextEncoder().encode(s)).map(b => b.toString(16).padStart(2, '0')).join('');
  const idToEmail = id => 'u' + hex(id) + '@tini.example.com';
  /* Firebase는 비밀번호가 6자 이상이어야 해서, 4자 비밀번호도 쓸 수 있게 뒤에 고정 글자를 붙여요. */
  const fbPw = pw => pw + '#tini';
  const newToken = () => Math.random().toString(36).slice(2) + Date.now().toString(36);

  let UID = null, MYID = null, TOKEN = null, kicked = false, lastMin = null;
  const today = () => { const t = new Date(); return t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0'); };
  let unsubs = [], usersMap = {}, hearts = [], watchReady = null, lastPublic = '';
  const friendCbs = new Set();

  const authReady = new Promise(res => { const off = auth.onAuthStateChanged(u => { off(); res(u); }); });

  const fail = (msg, code) => ({ ok: false, msg, code });
  const authMsg = e => {
    const c = (e && e.code) || '';
    if (c === 'auth/email-already-in-use') return '이미 있는 아이디예요. 로그인을 눌러 주세요.';
    if (/invalid-credential|wrong-password|user-not-found|invalid-login/.test(c)) return '아이디나 비밀번호가 맞지 않아요.';
    if (c === 'auth/too-many-requests') return '너무 여러 번 시도했어요. 잠시 후 다시 해 보세요.';
    if (c === 'auth/operation-not-allowed') return '선생님: Firebase에서 이메일/비밀번호 로그인을 켜 주세요.';
    if (c === 'auth/network-request-failed') return '연결이 잘 안 돼요. 잠시 후 다시 해 보세요.';
    return '잠시 문제가 생겼어요. 다시 해 보세요. (' + c + ')';
  };

  /* ---------- 실시간 구독: 공개한 친구들 + 하트 + 내 로그인 기기 ---------- */
  function notifyFriends() { friendCbs.forEach(cb => { try { cb(); } catch (e) {} }); }
  function startWatch() {
    stopWatch();
    let gotUsers = false, gotHearts = false, done;
    watchReady = new Promise(r => (done = r));
    const check = () => { if (gotUsers && gotHearts) done(); };
    unsubs.push(db.collection('users').where('pub', '==', true).onSnapshot(s => {
      const m = {}; s.forEach(d => (m[d.id] = d.data())); usersMap = m; gotUsers = true; check(); notifyFriends();
    }, e => console.warn('[티니] 친구 목록 구독 오류', e)));
    unsubs.push(db.collection('hearts').onSnapshot(s => {
      const a = []; s.forEach(d => a.push(d.data())); hearts = a; gotHearts = true; check(); notifyFriends();
    }, e => console.warn('[티니] 하트 구독 오류', e)));
    unsubs.push(db.doc('private/' + UID).onSnapshot(d => {
      const v = d.exists && d.data().session;
      if (v && TOKEN && v !== TOKEN && !kicked) { kicked = true; window.dispatchEvent(new Event('tini-kicked')); }
    }));
  }
  function stopWatch() { unsubs.forEach(f => f()); unsubs = []; usersMap = {}; hearts = []; watchReady = null; }

  function uidOf(id) { return Object.keys(usersMap).find(k => usersMap[k].id === id) || null; }
  function heartCount(uid) { return hearts.filter(h => h.to === uid).length; }

  async function loadMine() {
    const [u, s] = await Promise.all([db.doc('users/' + UID).get(), db.doc('saves/' + UID).get()]);
    const ud = u.exists ? u.data() : {};
    lastPublic = '';
    lastMin = s.exists ? (s.data().playMin || 0) : 0;
    return { nick: ud.nick || '', data: s.exists ? s.data().json || null : null };
  }
  async function begin(user, id) {
    UID = user.uid; MYID = id; kicked = false;
    await db.doc('users/' + UID).set({ id }, { merge: true });
  }

  /* ---------- 예전 앱스스크립트 함수들 ---------- */
  const API = {
    async signup(id, pw, name) {
      let cred;
      try { cred = await auth.createUserWithEmailAndPassword(idToEmail(id), fbPw(pw)); }
      catch (e) { return fail(authMsg(e)); }
      TOKEN = newToken();
      await begin(cred.user, id);
      await db.doc('users/' + UID).set({ id, nick: '', pub: true, created: Date.now(), stars: 0, love: 0 }, { merge: true });
      await db.doc('private/' + UID).set({ name: name || '', session: TOKEN, created: Date.now() }, { merge: true });
      lastMin = 0;
      startWatch();
      return { ok: true, token: TOKEN, nick: '', data: null };
    },
    async login(id, pw) {
      let cred;
      try { cred = await auth.signInWithEmailAndPassword(idToEmail(id), fbPw(pw)); }
      catch (e) { return fail(authMsg(e)); }
      TOKEN = newToken();
      await begin(cred.user, id);
      await db.doc('private/' + UID).set({ session: TOKEN, lastLogin: Date.now() }, { merge: true });
      const mine = await loadMine();
      startWatch();
      return { ok: true, token: TOKEN, nick: mine.nick, data: mine.data };
    },
    async resume(id, token) {
      const user = await authReady;
      if (!user) return fail('다시 로그인해 주세요.');
      const p = await db.doc('private/' + user.uid).get();
      if (!p.exists || p.data().session !== token) { await auth.signOut(); return fail('다른 기기에서 로그인했어요. 다시 로그인해 주세요.'); }
      TOKEN = token;
      await begin(user, id);
      const mine = await loadMine();
      startWatch();
      return { ok: true, nick: mine.nick, data: mine.data };
    },
    async saveGame(id, token, json, coins, stars, byW, playMin, report) {
      if (!UID) return fail('로그인이 필요해요.', 'session');
      if (kicked) return fail('다른 기기에서 로그인했어요.', 'session');
      await db.doc('saves/' + UID).set({ json, coins, stars, byWorld: byW, playMin, report: report || null, at: Date.now() });
      /* 날짜별 학습 시간: 지난번 저장보다 늘어난 분만큼 오늘 칸에 더해요 */
      if (lastMin !== null && playMin > lastMin) {
        const add = Math.min(playMin - lastMin, 60), d = today();
        await db.doc('daily/' + UID + '_' + d).set({ uid: UID, id: MYID, date: d, min: firebase.firestore.FieldValue.increment(add), at: Date.now() }, { merge: true });
      }
      if (playMin > (lastMin || 0)) lastMin = playMin;
      /* 친구들 탭에 보이는 정보는 바뀌었을 때만 올려요 (실시간 갱신 횟수를 줄이려고) */
      let d = {}; try { d = JSON.parse(json) || {}; } catch (e) {}
      const pub = { eq: d.equip || {}, love: d.love || 0, pets: d.pets || null, lvAt: d.lvAt || {}, stars: stars || 0 };
      const key = JSON.stringify(pub);
      if (key !== lastPublic) { await db.doc('users/' + UID).set(Object.assign({ updated: Date.now() }, pub), { merge: true }); lastPublic = key; }
      return { ok: true };
    },
    async setNickname(id, token, n) {
      if (!UID) return fail('다시 로그인해 주세요.', 'session');
      const key = n.toLowerCase();
      try {
        await db.runTransaction(async t => {
          const ref = db.doc('nicks/' + key), s = await t.get(ref);
          if (s.exists && s.data().uid !== UID) throw { taken: true };
          const u = await t.get(db.doc('users/' + UID));
          const old = u.exists && u.data().nick;
          t.set(ref, { uid: UID });
          if (old && old.toLowerCase() !== key) t.delete(db.doc('nicks/' + old.toLowerCase()));
          t.set(db.doc('users/' + UID), { nick: n }, { merge: true });
        });
      } catch (e) {
        if (e && e.taken) return fail('다른 친구가 이미 쓰고 있는 닉네임이에요. 다른 닉네임을 정해 주세요.');
        throw e;
      }
      return { ok: true, nick: n };
    },
    async listFriends() {
      if (!UID) return fail('다시 로그인해 주세요.', 'session');
      if (!watchReady) startWatch();
      await watchReady;
      const me = await db.doc('users/' + UID).get();
      const pub = !me.exists || me.data().pub !== false;
      const list = Object.keys(usersMap).filter(u => usersMap[u].nick).map(u => {
        const d = usersMap[u], hs = hearts.filter(h => h.to === u);
        return { id: d.id, nick: d.nick, eq: d.eq || {}, love: d.love || 0, pets: d.pets || null, lvAt: d.lvAt || {},
          stars: d.stars || 0, hearts: hs.length, hAt: hs.reduce((m, h) => Math.max(m, h.at || 0), 0) };
      });
      const liked = hearts.filter(h => h.from === UID && usersMap[h.to]).map(h => usersMap[h.to].id);
      return { ok: true, list, liked, pub };
    },
    async toggleHeart(id, token, targetId) {
      if (!UID) return fail('다시 로그인해 주세요.', 'session');
      const to = uidOf(targetId);
      if (!to) return fail('지금은 하트를 줄 수 없는 친구예요.');
      if (to === UID) return fail('내 티니에게는 하트를 줄 수 없어요.');
      const ref = db.doc('hearts/' + UID + '_' + to), s = await ref.get();
      if (s.exists) { await ref.delete(); hearts = hearts.filter(h => !(h.from === UID && h.to === to)); return { ok: true, on: false, hearts: heartCount(to) }; }
      const h = { from: UID, to, at: Date.now() };
      await ref.set(h); if (!hearts.some(x => x.from === UID && x.to === to)) hearts.push(h);
      return { ok: true, on: true, hearts: heartCount(to) };
    },
    async setPublic(id, token, on) {
      if (!UID) return fail('다시 로그인해 주세요.', 'session');
      await db.doc('users/' + UID).set({ pub: !!on }, { merge: true });
      return { ok: true };
    },
    async buySnack(id, token, item) {
      if (!UID) return fail('다시 로그인해 주세요.', 'session');
      const code = 'T-' + Math.random().toString(36).slice(2, 8).toUpperCase();
      await db.collection('snacks').add({ uid: UID, id: MYID, item, code, at: Date.now(), when: new Date().toLocaleString('ko-KR') });
      return { ok: true, code };
    },
    async logRun(id, token, r) {
      if (!UID) return fail('로그인이 필요해요.', 'session');
      await db.collection('logs').add(Object.assign({ uid: UID, id: MYID, at: Date.now(), date: today() }, r));
      return { ok: true };
    },
    async reportBug(id, token, text, ctx) {
      if (!auth.currentUser) return fail('로그인한 뒤에 보낼 수 있어요.');
      await db.collection('bugs').add({ uid: auth.currentUser.uid, id: id || MYID || '', text, ctx, at: Date.now(), when: new Date().toLocaleString('ko-KR') });
      return { ok: true };
    }
  };

  window.TINI_FB = {
    ready: true,
    call(fn, ...args) { if (!API[fn]) return Promise.reject(new Error('없는 함수: ' + fn)); return API[fn](...args); },
    /* 친구들·하트가 바뀌면 cb를 불러요 (실시간 갱신) */
    watchFriends(cb) { friendCbs.add(cb); return () => friendCbs.delete(cb); },
    async signOut() { stopWatch(); UID = MYID = TOKEN = null; kicked = false; try { await auth.signOut(); } catch (e) {} }
  };
})();
