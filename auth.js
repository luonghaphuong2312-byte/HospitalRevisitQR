// js/auth.js
import { auth, db, normalizeLoginIdentifier } from "./firebase-config.js";
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  doc,
  setDoc,
  getDoc,
  collection,
  query,
  where,
  getDocs,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const msgBox = document.getElementById("authMessage");

function showAlert(text, isError = true) {
  if (!msgBox) return;
  msgBox.style.display = "block";
  msgBox.textContent = text;
  msgBox.style.background = isError ? "#FEF2F2" : "#ECFDF5";
  msgBox.style.color = isError ? "#B91C1C" : "#065F46";
  msgBox.style.border = isError ? "1px solid #FECACA" : "1px solid #A7F3D0";
}

// 1. Bật/tắt hiển thị mật khẩu
document.querySelectorAll(".toggle-pwd").forEach((icon) => {
  icon.addEventListener("click", () => {
    const targetId = icon.dataset.target;
    const input = document.getElementById(targetId);
    if (!input) return;
    const isPwd = input.type === "password";
    input.type = isPwd ? "text" : "password";
    icon.classList.toggle("fa-eye", !isPwd);
    icon.classList.toggle("fa-eye-slash", isPwd);
  });
});

// 2. Điều hướng theo vai trò (role)
function redirectByRole(role) {
  if (role === "admin") window.location.href = "admin.html";
  else if (role === "doctor") window.location.href = "doctor.html";
  else window.location.href = "patient.html";
}

// 3. Xử lý Đăng nhập (index.html)
const loginForm = document.getElementById("loginForm");
if (loginForm) {
  loginForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const rawAccount = document.getElementById("loginAccount").value.trim();
    const password = document.getElementById("loginPassword").value;
    const loginBtn = document.getElementById("loginBtn");

    loginBtn.disabled = true;
    loginBtn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> Đang xác thực...`;

    try {
      let loginEmail = normalizeLoginIdentifier(rawAccount);

      // Nếu người dùng nhập Mã BN/BS (không chứa @), tra cứu email thật trong Firestore trước
      if (!rawAccount.includes("@")) {
        const q = query(collection(db, "users"), where("code", "==", rawAccount.toUpperCase()));
        const snap = await getDocs(q);
        if (!snap.empty) {
          loginEmail = snap.docs[0].data().email;
        }
      }

      const cred = await signInWithEmailAndPassword(auth, loginEmail, password);
      const userSnap = await getDoc(doc(db, "users", cred.user.uid));

      if (!userSnap.exists()) {
        throw new Error("Tài khoản chưa được khởi tạo hồ sơ phân quyền trên hệ thống.");
      }

      const profile = userSnap.data();
      if (profile.status === "locked") {
        throw new Error("Tài khoản của bạn đang bị tạm khóa. Vui lòng liên hệ Phòng CNTT (1900).");
      }

      localStorage.setItem("hospital_user", JSON.stringify(profile));
      showAlert("Đăng nhập thành công! Đang chuyển hướng...", false);
      setTimeout(() => redirectByRole(profile.role), 500);
    } catch (err) {
      showAlert("Đăng nhập thất bại: " + err.message, true);
      loginBtn.disabled = false;
      loginBtn.innerHTML = `Đăng nhập <i class="fa-solid fa-arrow-right"></i>`;
    }
  });

  // Quên mật khẩu
  document.getElementById("forgotPwdBtn")?.addEventListener("click", async (e) => {
    e.preventDefault();
    const account = document.getElementById("loginAccount").value.trim();
    if (!account || !account.includes("@")) {
      showAlert("Vui lòng nhập địa chỉ Email đã đăng ký vào ô Tài khoản trước khi bấm Quên mật khẩu.", true);
      return;
    }
    try {
      await sendPasswordResetEmail(auth, account);
      showAlert("Đã gửi liên kết đặt lại mật khẩu tới " + account, false);
    } catch (err) {
      showAlert("Không thể gửi email khôi phục: " + err.message, true);
    }
  });
}

// 4. Xử lý Đăng ký bệnh nhân mới (register.html)
const registerForm = document.getElementById("registerForm");
if (registerForm) {
  registerForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const fullName = document.getElementById("fullName").value.trim();
    const userCode = document.getElementById("userCode").value.trim().toUpperCase();
    const email = document.getElementById("email").value.trim().toLowerCase();
    const password = document.getElementById("password").value;
    const confirmPassword = document.getElementById("confirmPassword").value;
    const submitBtn = document.getElementById("submitBtn");

    if (password.length < 8) {
      showAlert("Mật khẩu phải có tối thiểu 8 ký tự.", true);
      return;
    }
    if (password !== confirmPassword) {
      showAlert("Mật khẩu xác nhận không trùng khớp.", true);
      return;
    }

    submitBtn.disabled = true;
    submitBtn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> Đang khởi tạo hồ sơ...`;

    try {
      const cred = await createUserWithEmailAndPassword(auth, email, password);
      const profile = {
        uid: cred.user.uid,
        code: userCode,
        fullName,
        email,
        role: "patient",
        department: "Khoa Khám bệnh Ngoại trú",
        status: "active",
        createdAt: serverTimestamp()
      };

      await setDoc(doc(db, "users", cred.user.uid), profile);
      localStorage.setItem("hospital_user", JSON.stringify(profile));

      showAlert("Đăng ký hồ sơ bệnh nhân thành công! Đang mở cổng bệnh nhân...", false);
      setTimeout(() => (window.location.href = "patient.html"), 800);
    } catch (err) {
      showAlert("Đăng ký không thành công: " + err.message, true);
      submitBtn.disabled = false;
      submitBtn.innerHTML = `Hoàn tất đăng ký <i class="fa-solid fa-arrow-right"></i>`;
    }
  });
}