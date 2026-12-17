// js/firebase-config.js
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyDAoIKQOHcpzmZSjU1rGbFiZ6dVvVVWlYA",
  authDomain: "hospital-qr.firebaseapp.com",
  projectId: "hospital-qr",
  storageBucket: "hospital-qr.firebasestorage.app",
  messagingSenderId: "797777724398",
  appId: "1:797777724398:web:b2f100e53cc15a93b204ff",
  measurementId: "G-NDKNH6G8FT"
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);

// Hàm hỗ trợ chuyển đổi Mã BN/BS (VD: BN001) thành email nội bộ nếu người dùng đăng nhập bằng Mã
export function normalizeLoginIdentifier(input) {
  const val = input.trim();
  if (val.includes("@")) return val.toLowerCase();
  return `${val.toLowerCase()}@anlaohospital.vn`;
}
