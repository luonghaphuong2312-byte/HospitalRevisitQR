// js/doctor.js
import { auth, db } from "./firebase-config.js";
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  doc,
  setDoc,
  updateDoc,
  getDoc,
  collection,
  query,
  where,
  onSnapshot,
  orderBy,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

let currentDoctor = JSON.parse(localStorage.getItem("hospital_user") || "null") || {
  uid: "demo_bs004",
  code: "BS004",
  fullName: "BS. Trần Văn Hùng",
  department: "Phòng Khám Nội 01",
  role: "doctor"
};

let activeSessionId = "SES_20261015_N01";
let unsubscribeQueue = null;

const CLINIC_MAP = {
  PK_NOI_01: "Phòng Khám Nội 01 · Tầng 2 – Khu A",
  PK_TIM_02: "Phòng Khám Tim mạch 02 · Tầng 2 – Khu B",
  PK_TIEPDON: "Quầy Tiếp đón Trung tâm · Tầng 1"
};

onAuthStateChanged(auth, async (user) => {
  if (user) {
    const snap = await getDoc(doc(db, "users", user.uid));
    if (snap.exists()) {
      currentDoctor = snap.data();
      localStorage.setItem("hospital_user", JSON.stringify(currentDoctor));
    }
  }
  document.getElementById("doctorNameDisplay").textContent = currentDoctor.fullName;
  document.getElementById("doctorMetaDisplay").textContent = `Bác sĩ Chuyên khoa · ${currentDoctor.department || "Phòng Khám Nội 01"}`;
  subscribeRealtimeQueue(activeSessionId);
});

// 1. Tạo phiên tiếp đón mới & Sinh mã QR
document.getElementById("createReceptionSessionForm")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const title = document.getElementById("sessionTitleInput").value.trim();
  const clinicCode = document.getElementById("sessionClinicSelect").value;
  const startAt = document.getElementById("sessionStartInput").value.trim();
  const lateAfter = document.getElementById("sessionLateInput").value.trim();
  const endAt = document.getElementById("sessionEndInput").value.trim();

  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const randPart = Math.floor(100 + Math.random() * 900);
  activeSessionId = `SES_${datePart}_${clinicCode.split("_")[1]}_${randPart}`;

  const clinicName = CLINIC_MAP[clinicCode] || clinicCode;

  try {
    await setDoc(doc(db, "sessions", activeSessionId), {
      sessionId: activeSessionId,
      title,
      clinicCode,
      clinicName,
      doctorId: currentDoctor.uid,
      doctorName: currentDoctor.fullName,
      startAt,
      lateAfter,
      endAt,
      status: "open",
      createdAt: serverTimestamp()
    });
  } catch (err) {
    console.warn("Chế độ chạy thử cục bộ:", err.message);
  }

  // Cập nhật giao diện thẻ QR
  document.getElementById("sessionIdLabel").textContent = `Session ID: ${activeSessionId}`;
  document.getElementById("qrRoomSubtitle").textContent = clinicName;
  document.getElementById("qrValidityText").textContent = `Hiệu lực: ${startAt.split(" ")[1] || startAt} - ${endAt.split(" ")[1] || endAt} (Đúng hẹn trước ${lateAfter.split(" ")[1] || lateAfter})`;
  document.getElementById("sessionStatusBadge").className = "badge badge-green";
  document.getElementById("sessionStatusBadge").textContent = "● ĐANG MỞ PHIÊN";

  const qrCanvas = document.getElementById("receptionQrCanvas");
  if (qrCanvas && window.QRCode) {
    qrCanvas.innerHTML = "";
    new QRCode(qrCanvas, { text: activeSessionId, width: 190, height: 190 });
  }

  subscribeRealtimeQueue(activeSessionId);
});

// 2. Đóng phiên tiếp đón
document.getElementById("closeReceptionSessionBtn")?.addEventListener("click", async () => {
  if (!confirm("Xác nhận đóng phiên tiếp đón QR này? Bệnh nhân sẽ không thể quét mã được nữa.")) return;
  try {
    await updateDoc(doc(db, "sessions", activeSessionId), { status: "closed" });
  } catch (_) {}
  const badge = document.getElementById("sessionStatusBadge");
  badge.className = "badge badge-red";
  badge.textContent = "● ĐÃ ĐÓNG PHIÊN";
});

// 3. Lắng nghe danh sách bệnh nhân check-in theo thời gian thực (onSnapshot)
function subscribeRealtimeQueue(sessionId) {
  if (unsubscribeQueue) unsubscribeQueue();

  try {
    const q = query(
      collection(db, "checkins"),
      where("sessionId", "==", sessionId),
      orderBy("scannedAt", "asc")
    );

    unsubscribeQueue = onSnapshot(q, (snapshot) => {
      if (snapshot.empty) return;

      const list = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
      const total = list.length;
      const onTime = list.filter((i) => i.punctuality === "on_time").length;
      const late = total - onTime;
      const waiting = list.filter((i) => i.queueStatus === "waiting").length;

      document.getElementById("sessionCheckedInCount").textContent = `${total} bệnh nhân`;
      document.getElementById("qTotalCheckin").textContent = total;
      document.getElementById("qOnTimeCount").textContent = `${onTime} (${total ? Math.round((onTime / total) * 100) : 0}%)`;
      document.getElementById("qLateCount").textContent = `${late} (${total ? Math.round((late / total) * 100) : 0}%)`;
      document.getElementById("qWaitingCount").textContent = waiting;

      renderRealtimeTable(list);
    });
  } catch (err) {
    console.warn("Sử dụng dữ liệu mẫu hàng đợi:", err.message);
  }
}

function renderRealtimeTable(list) {
  const tbody = document.getElementById("patientQueueTableBody");
  if (!tbody) return;

  tbody.innerHTML = list
    .map((p, index) => {
      const stt = String(index + 1).padStart(2, "0");
      const timeOnly = (p.scannedAtText || "").split("·")[1]?.trim() || p.scannedAtText || "--:--";
      const puncBadge =
        p.punctuality === "on_time"
          ? `<span class="badge badge-green">Đúng hẹn</span>`
          : `<span class="badge badge-amber">Trễ hẹn</span>`;

      let statusBadge = `<span class="badge badge-blue">Đang chờ</span>`;
      let actionHtml = `<button class="btn btn-sm btn-blue" data-id="${p.id}" data-next="in_progress">Tiếp nhận khám</button>`;

      if (p.queueStatus === "in_progress") {
        statusBadge = `<span class="badge badge-amber">Đang khám</span>`;
        actionHtml = `<button class="btn btn-sm" style="background:#16A34A;color:#fff;" data-id="${p.id}" data-next="completed">Hoàn tất</button>`;
      } else if (p.queueStatus === "completed") {
        statusBadge = `<span class="badge" style="background:#F1F5F9;color:#64748B;">Hoàn tất</span>`;
        actionHtml = `—`;
      }

      return `
        <tr>
          <td>${stt}</td>
          <td><strong style="color:#1A64F0;">${p.patientCode}</strong></td>
          <td><strong>${p.patientName}</strong></td>
          <td>${timeOnly}</td>
          <td>${puncBadge}</td>
          <td>${statusBadge}</td>
          <td>${actionHtml}</td>
        </tr>
      `;
    })
    .join("");

  tbody.querySelectorAll("button[data-id]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const docId = btn.dataset.id;
      const nextStatus = btn.dataset.next;
      await updateDoc(doc(db, "checkins", docId), { queueStatus: nextStatus });
    });
  });
}

// 4. Đăng xuất
document.getElementById("logoutBtn")?.addEventListener("click", async () => {
  await signOut(auth);
  localStorage.removeItem("hospital_user");
  window.location.href = "index.html";
});

function formatDateTimeVN(date) {
  const dd = String(date.getDate()).padStart(2, "0");
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const yyyy = date.getFullYear();
  const hh = String(date.getHours()).padStart(2, "0");
  const min = String(date.getMinutes()).padStart(2, "0");
  return `${dd}/${mm}/${yyyy} ${hh}:${min}`;
}

function initDefaultSessionTimes() {
  const now = new Date();
  const late = new Date(now.getTime() + 60 * 60 * 1000); // Đúng hẹn trong vòng 1 tiếng
  const end = new Date(now.getTime() + 2 * 60 * 60 * 1000); // Kết thúc phiên sau 2 tiếng

  const startEl = document.getElementById("sessionStartInput");
  const lateEl = document.getElementById("sessionLateInput");
  const endEl = document.getElementById("sessionEndInput");

  if (startEl) startEl.value = formatDateTimeVN(now);
  if (lateEl) lateEl.value = formatDateTimeVN(late);
  if (endEl) endEl.value = formatDateTimeVN(end);
}

initDefaultSessionTimes();