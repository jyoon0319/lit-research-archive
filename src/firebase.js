import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';

const firebaseConfig = {
  apiKey: "AIzaSyBSn3Ll0GeAGvHmXON8_HOk5beUxxUaLZI",
  authDomain: "lit-research-archive.firebaseapp.com",
  projectId: "lit-research-archive",
  storageBucket: "lit-research-archive.firebasestorage.app",
  messagingSenderId: "462101328119",
  appId: "1:462101328119:web:57e844ad9b38b94a4123f2",
};

// 관리자 전용 Google 이메일 (필요 시 본인 Google 이메일로 수정하세요)
export const ADMIN_EMAIL = 'jyoon@gnu.ac.kr';

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
export const db = getFirestore(app);
