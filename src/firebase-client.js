/* Firebase browser bridge. Bundled locally by tools/build_site.mjs so the site
   does not depend on a third-party CDN. Firebase config is public; Firestore
   security is enforced by firestore.rules, never by hiding this config. */
import { getApp, getApps, initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, getRedirectResult, onAuthStateChanged,
  signInWithPopup, signInWithRedirect, signOut } from 'firebase/auth';
import { collection, deleteDoc, doc, getDocs, getFirestore, setDoc } from 'firebase/firestore';

let cached;
export function client(config) {
  if (cached) return cached;
  if (!config || !config.apiKey || !config.projectId || !config.authDomain) {
    throw new Error('Thiếu cấu hình Firebase web app.');
  }
  const app = getApps().length ? getApp() : initializeApp(config);
  cached = { app, auth: getAuth(app), db: getFirestore(app) };
  return cached;
}
export function googleProvider() { return new GoogleAuthProvider(); }
export function signInGoogle(auth, redirect) {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  return redirect ? signInWithRedirect(auth, provider) : signInWithPopup(auth, provider);
}
export { getRedirectResult, onAuthStateChanged, signOut };
function plain(value) {
  if (value && typeof value.toDate === 'function') return value.toDate().toISOString();
  if (Array.isArray(value)) return value.map(plain);
  if (value && typeof value === 'object') {
    const out = {};
    Object.keys(value).forEach((key) => { out[key] = plain(value[key]); });
    return out;
  }
  return value;
}
export async function listPersonal(db, uid, kind) {
  const snap = await getDocs(collection(db, 'users', uid, kind));
  return snap.docs.map((row) => ({ ...plain(row.data()), _docId: row.id }));
}
export function putPersonal(db, uid, kind, id, value) {
  return setDoc(doc(db, 'users', uid, kind, id), value, { merge: true });
}
export function removePersonal(db, uid, kind, id) {
  return deleteDoc(doc(db, 'users', uid, kind, id));
}
