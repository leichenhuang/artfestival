// 登入、名單與資料庫。網站畫面在 index.html。
import { firebaseConfig } from './firebase-config.js';
import { initializeApp } from 'https://www.gstatic.com/firebasejs/12.17.1/firebase-app.js';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/12.17.1/firebase-auth.js';
import { getFirestore, collection, doc, onSnapshot, setDoc, updateDoc, deleteDoc, getDoc, getDocs, writeBatch } from 'https://www.gstatic.com/firebasejs/12.17.1/firebase-firestore.js';

const $ = i => document.getElementById(i);
const gate = (text, btn, act) => {
  document.body.classList.add('locked');
  $('gatemsg').textContent = text;
  $('gatebtn').hidden = !btn; $('gatebtn').textContent = btn || ''; $('gatebtn').onclick = act || null;
};
const key = e => e.trim().toLowerCase();

if (!firebaseConfig.apiKey || !firebaseConfig.projectId) {
  gate('還沒接上資料庫。請先把 Firebase 的設定填進 firebase-config.js。');
} else {
  const app = initializeApp(firebaseConfig), auth = getAuth(app), fs = getFirestore(app);
  const login = async () => {
    try { await signInWithPopup(auth, new GoogleAuthProvider()); }
    catch (e) {
      if (/popup-closed|cancelled-popup/.test(e.code || '')) return;
      gate(/unauthorized-domain/.test(e.code || '') ? '這個網址還沒加進 Firebase 的授權網域，請管理人補上。'
        : /popup-blocked/.test(e.code || '') ? '瀏覽器擋住了登入視窗，請允許彈出視窗後再試一次。'
        : '登入沒有成功，請再試一次。', '用 Google 登入', login);
    }
  };
  const leave = () => signOut(auth).then(() => location.reload());
  let started = false;

  onAuthStateChanged(auth, async user => {
    if (started) { if (!user) location.reload(); return; }
    if (!user) {
      if (/Line\/|FBAN|FBAV|Instagram/i.test(navigator.userAgent)) return gate('這裡沒辦法登入 Google。請點右上角選單，改用 Safari 或 Chrome 開啟。');
      return gate('這是藝術季幹部用的進度表，請先登入。', '用 Google 登入', login);
    }
    gate('正在確認名單');
    let owner = false, ok = false;
    try { await getDocs(collection(fs, 'members')); owner = ok = true; } catch (e) {
      if (e.code !== 'permission-denied') return gate('連不上資料庫，請檢查網路後重新整理。', '重新整理', () => location.reload());
    }
    if (!owner) try { ok = (await getDoc(doc(fs, 'members', key(user.email)))).exists(); } catch {}
    if (!ok) return gate(`${user.email} 還沒在名單上。請把這個信箱傳給管理人，請他加你進來。`, '換一個帳號', leave);

    started = true;
    document.body.classList.remove('locked');
    $('acct').hidden = false; $('acctmail').textContent = user.email; $('out').onclick = leave;
    window.startApp({
      collection: c => ({ onSnapshot: (ok, bad) => onSnapshot(collection(fs, c), ok, bad) }),
      doc: p => { const r = doc(fs, p); return { update: o => updateDoc(r, o), set: o => setDoc(r, o), delete: () => deleteDoc(r) }; }
    });
    if (owner) admin(fs);
  });
}

function admin(fs) {
  $('mem').hidden = false;
  const note = t => $('memmsg').textContent = t, dlg = $('memdlg');
  let pack = null;
  onSnapshot(collection(fs, 'members'), s => {
    $('memlist').replaceChildren(...s.docs.map(d => {
      const li = document.createElement('li'), t = document.createElement('span'), b = document.createElement('button');
      t.textContent = d.id; b.type = 'button'; b.textContent = '移除'; b.setAttribute('aria-label', `移除 ${d.id}`);
      b.onclick = async () => {
        if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = '確定移除？'; return; }
        try { await deleteDoc(doc(fs, 'members', d.id)); note(`已移除 ${d.id}`); } catch { note('沒有移除成功，請再試一次。'); }
      };
      li.append(t, b); return li;
    }));
    if (!s.docs.length) $('memlist').textContent = '目前只有你能編輯。';
  });
  $('mem').onclick = () => { note(''); dlg.showModal(); };
  $('memx').onclick = () => dlg.close();
  dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });
  $('memform').onsubmit = async e => {
    e.preventDefault();
    const list = [...new Set($('memmail').value.split(/[\s,，、;；]+/).map(key).filter(Boolean))];
    const bad = list.filter(m => !/^[^@\s/]+@[^@\s/]+\.[^@\s/]+$/.test(m));
    if (!list.length) return;
    if (bad.length) return note(`這個信箱看起來不對：${bad.join('、')}`);
    try {
      const w = writeBatch(fs); list.forEach(m => w.set(doc(fs, 'members', m), { added: new Date().toISOString() })); await w.commit();
      $('memmail').value = ''; note(`已加入 ${list.length} 人`);
    } catch { note('沒有加入成功，請再試一次。'); }
  };
  $('imp').onchange = async e => {
    const f = e.target.files[0]; e.target.value = ''; $('impgo').hidden = true; if (!f) return;
    try {
      pack = Object.entries(JSON.parse(await f.text())).filter(([p, d]) => /^(tasks|issues)\/[\w-]+$/.test(p) && d && typeof d === 'object');
      if (!pack.length || pack.length > 450) throw 0;
      const now = await getDocs(collection(fs, 'tasks'));
      $('impgo').hidden = false; note(`讀到 ${pack.length} 筆。${now.size ? `資料庫裡已經有 ${now.size} 項任務，同一項會被這份蓋掉。` : ''}按「開始匯入」就會放進去。`);
    } catch { note('這個檔案讀不出資料，請選 import-data.json。'); }
  };
  $('impgo').onclick = async () => {
    $('impgo').disabled = true;
    try { const w = writeBatch(fs); pack.forEach(([p, d]) => w.set(doc(fs, p), d)); await w.commit(); $('impgo').hidden = true; note('匯入完成。'); }
    catch { note('匯入沒有成功，請再試一次。'); } finally { $('impgo').disabled = false; }
  };
}
