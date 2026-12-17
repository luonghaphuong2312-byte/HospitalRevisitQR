// js/admin.js
import { auth, db } from "./firebase-config.js";
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  collection,
  onSnapshot,
  doc,
  updateDoc,
  orderBy,
  query
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

let allUsers = [];
let currentRoleFilter = "all";

onAuthStateChanged(auth, (user) => {
  if (!user && !localStorage.getItem("hospital_user")) {
    // Có thể bật dòng dưới khi triển khai thực tế để chặn truy cập chưa đăng nhập
    // window.location.href = "index.html";
  }
  subscribeUsers();
});

// 1. Lắng nghe danh sách người dùng toàn viện theo thời gian thực
function subscribeUsers() {
  try {
    const q = query(collection(db, "users"), orderBy("createdAt", "desc"));
    onSnapshot(q, (snapshot) => {
      if (snapshot.empty) return;
      allUsers = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
      renderUsersTable();
    });
  } catch (err) {
    console.warn("Sử dụng dữ liệu người dùng mặc định trên HTML:", err.message);
  }
}

function renderUsersTable() {
  const tbody = document.getElementById("usersTableBody");
  const keyword = (document.getElementById("searchUserInput")?.value || "").toLowerCase();
  if (!tbody || allUsers.length === 0) return;

  const filtered = allUsers.filter((u) => {
    const matchRole = currentRoleFilter === "all" || u.role === currentRoleFilter;
    const matchText =
      (u.code || "").toLowerCase().includes(keyword) ||
      (u.fullName || "").toLowerCase().includes(keyword) ||
      (u.email || "").toLowerCase().includes(keyword);
    return matchRole && matchText;
  });

  tbody.innerHTML = filtered
    .map((u) => {
      const isLocked = u.status === "locked";
      return `
        <tr>
          <td><strong style="color:#1A64F0;">${u.code || "—"}</strong></td>
          <td>
            <strong>${u.fullName}</strong><br>
            <span style="font-size:12px;color:#6B7280;">${u.email}</span>
          </td>
          <td>
            <select class="select-field role-select" data-uid="${u.id}" style="padding:4px 8px;">
              <option value="patient" ${u.role === "patient" ? "selected" : ""}>Bệnh nhân</option>
              <option value="doctor" ${u.role === "doctor" ? "selected" : ""}>Bác sĩ / Tiếp đón</option>
              <option value="admin" ${u.role === "admin" ? "selected" : ""}>Quản trị viên</option>
            </select>
          </td>
          <td>${u.department || "Khoa Khám bệnh"}</td>
          <td>
            <span class="badge ${isLocked ? "badge-red" : "badge-green"}">
              ${isLocked ? "Đã khóa" : "Hoạt động"}
            </span>
          </td>
          <td>
            <button class="btn btn-sm ${isLocked ? "btn-blue" : "btn-danger"} toggle-lock-btn"
                    data-uid="${u.id}" data-status="${u.status || "active"}">
              ${isLocked ? "Mở" : "Khóa"}
            </button>
          </td>
        </tr>
      `;
    })
    .join("");

  // Sự kiện đổi vai trò phân quyền
  tbody.querySelectorAll(".role-select").forEach((sel) => {
    sel.addEventListener("change", async () => {
      await updateDoc(doc(db, "users", sel.dataset.uid), { role: sel.value });
      alert("Đã cập nhật vai trò phân quyền!");
    });
  });

  // Sự kiện Khóa / Mở khóa tài khoản
  tbody.querySelectorAll(".toggle-lock-btn").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const nextStatus = btn.dataset.status === "locked" ? "active" : "locked";
      await updateDoc(doc(db, "users", btn.dataset.uid), { status: nextStatus });
    });
  });
}

// 2. Bộ lọc vai trò & Tìm kiếm nhanh
document.querySelectorAll(".pill-btn[data-role-filter]").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".pill-btn").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    currentRoleFilter = btn.dataset.roleFilter;
    renderUsersTable();
  });
});

document.getElementById("searchUserInput")?.addEventListener("input", renderUsersTable);

// 3. Đăng xuất
document.getElementById("logoutBtn")?.addEventListener("click", async () => {
  await signOut(auth);
  localStorage.removeItem("hospital_user");
  window.location.href = "index.html";
});