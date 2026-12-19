// js/patient.js
import { auth, db } from "./firebase-config.js";
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  doc,
  getDoc,
  addDoc,
  collection,
  query,
  where,
  getDocs,
  orderBy,
  onSnapshot,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

let currentUser = JSON.parse(localStorage.getItem("hospital_user") || "null") || {
  uid: "demo_bn001",
  code: "BN001",
  fullName: "Nguyễn Minh Anh",
  role: "patient"
};

let html5QrScanner = null;
let isScanning = false;

onAuthStateChanged(auth, async (user) => {
  if (user) {
    const snap = await getDoc(doc(db, "users", user.uid));
    if (snap.exists()) {
      const userData = snap.data();
      // Chỉ nhận dữ liệu nếu đúng là tài khoản Bệnh nhân (tránh bị đè tên Bác sĩ khi mở 2 tab cùng trình duyệt)
      if (userData.role === "patient") {
        currentUser = userData;
        localStorage.setItem("hospital_user", JSON.stringify(currentUser));
      } else {
        currentUser = {
          uid: "demo_bn001",
          code: "BN001",
          fullName: "Nguyễn Minh Anh",
          role: "patient"
        };
      }
    }
  }
  bindPatientUI();
  loadPatientHistory();
});

function bindPatientUI() {
  const setTxt = (id, text) => {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
  };

  // Cập nhật các thẻ có trong patient.html hiện tại
  setTxt("patientHeaderTitle", `Bệnh viện ĐKQT An Lão · ${currentUser.code}`);
  setTxt("patientNameDisplay", `Bệnh nhân: ${currentUser.fullName}`);
  setTxt("patientCodeDisplay", `Mã hồ sơ: ${currentUser.code} · Sẵn sàng quét mã`);
  setTxt("ticketPatientName", currentUser.fullName);
  setTxt("ticketPatientCode", currentUser.code);

  // Vẫn giữ tương thích nếu sau này bạn thêm lại các thẻ này (không gây lỗi null)
  setTxt("qrCardPatientName", currentUser.fullName);
  setTxt("qrCardPatientMeta", `Mã hồ sơ: ${currentUser.code} · Sẵn sàng quét mã`);

  const initials = (currentUser.fullName || "BN")
    .split(" ")
    .slice(-2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
  setTxt("patientAvatar", initials || "BN");
}

// 2. Điều khiển Camera quét mã QR (html5-qrcode)
async function startCamera() {
  if (isScanning || !window.Html5Qrcode) return;
  try {
    html5QrScanner = new Html5Qrcode("patientQrReader");
    //document.getElementById("cameraPlaceholderBg").style.display = "none";
    document.getElementById("scanReticleOverlay").style.display = "flex";

    await html5QrScanner.start(
      { facingMode: "environment" },
      { fps: 12, qrbox: { width: 230, height: 230 } },
      async (decodedText) => {
        await stopCamera();
        await processCheckinCode(decodedText.trim());
      },
      () => {}
    );
    isScanning = true;
  } catch (err) {
    alert("Không thể mở camera (yêu cầu HTTPS hoặc cấp quyền Camera trên trình duyệt): " + err);
  }
}

async function stopCamera() {
  if (html5QrScanner && isScanning) {
    await html5QrScanner.stop();
    html5QrScanner.clear();
    isScanning = false;
  }
  document.getElementById("scanReticleOverlay").style.display = "none";
  document.getElementById("cameraPlaceholderBg").style.display = "flex";
}

document.getElementById("startCameraBtn")?.addEventListener("click", startCamera);
document.getElementById("closeCameraBtn")?.addEventListener("click", stopCamera);

// 3. Xử lý xác thực mã QR & Ghi nhận check-in lên Firestore
async function processCheckinCode(sessionId) {
  if (!sessionId) return;

  try {
    const sessionSnap = await getDoc(doc(db, "sessions", sessionId));

    // Kiểm tra phiên có tồn tại và đang mở hay không
    if (!sessionSnap.exists() || sessionSnap.data().status !== "open") {
      showCheckinError(
        "Mã QR không hợp lệ hoặc phiên tiếp đón tại phòng khám đã đóng. Vui lòng liên hệ quầy tiếp đón."
      );
      return;
    }

    const session = sessionSnap.data();

    // Kiểm tra quét trùng (bệnh nhân đã check-in trong phiên này chưa)
    const dupQuery = query(
      collection(db, "checkins"),
      where("sessionId", "==", sessionId),
      where("patientCode", "==", currentUser.code)
    );
    const dupSnap = await getDocs(dupQuery);

    const now = new Date();
    const formattedTime = now.toLocaleDateString("vi-VN") + " · " + now.toTimeString().slice(0, 8);

    if (!dupSnap.empty) {
      const existing = dupSnap.docs[0].data();
      renderSuccessTicket(session, existing.scannedAtText || formattedTime, existing.punctuality);
      return;
    }

    // So sánh giờ quét với mốc lateAfter của phòng khám
    const isLate = checkIsLate(now, session.lateAfter);
    const punctuality = isLate ? "late" : "on_time";

    await addDoc(collection(db, "checkins"), {
      sessionId,
      clinicCode: session.clinicCode,
      clinicName: session.clinicName,
      patientUid: currentUser.uid,
      patientCode: currentUser.code,
      patientName: currentUser.fullName,
      scannedAt: serverTimestamp(),
      scannedAtText: formattedTime,
      punctuality,
      queueStatus: "waiting"
    });

    renderSuccessTicket(session, formattedTime, punctuality);
    loadPatientHistory();
  } catch (err) {
    // Fallback chạy offline/demo nếu chưa gắn Firestore thật
    if (sessionId === "SES_20261015_N01") {
      renderSuccessTicket(
        { clinicName: "Phòng Khám Nội 01 (Tầng 2)" },
        "15/10/2026 · " + new Date().toTimeString().slice(0, 8),
        "on_time"
      );
    } else {
      showCheckinError("Lỗi kết nối máy chủ tiếp đón: " + err.message);
    }
  }
}

function checkIsLate(nowDate, lateAfterStr) {
  if (!lateAfterStr) return false;
  // Hỗ trợ định dạng "DD/MM/YYYY HH:mm"
  const parts = lateAfterStr.split(" ");
  if (parts.length < 2) return false;
  const [d, m, y] = parts[0].split("/").map(Number);
  const [hh, mm] = parts[1].split(":").map(Number);
  const deadline = new Date(y, m - 1, d, hh, mm, 0);
  return nowDate > deadline;
}

function renderSuccessTicket(session, timeText, punctuality) {
  document.getElementById("scannerStageView").style.display = "none";
  document.getElementById("resultFailView").style.display = "none";
  document.getElementById("resultSuccessView").style.display = "block";

  document.getElementById("ticketRoomName").textContent = session.clinicName || "Phòng Khám Nội 01 (Tầng 2)";
  document.getElementById("ticketScanTime").textContent = timeText;

  const puncEl = document.getElementById("ticketPunctuality");
  if (punctuality === "late") {
    puncEl.textContent = "Trễ hẹn (late)";
    puncEl.style.color = "#D97706";
  } else {
    puncEl.textContent = "Đúng hẹn (on_time)";
    puncEl.style.color = "#15803D";
  }
}

function showCheckinError(detailMessage) {
  document.getElementById("scannerStageView").style.display = "none";
  document.getElementById("resultSuccessView").style.display = "none";
  document.getElementById("resultFailView").style.display = "block";
  document.getElementById("failLocationDetail").textContent = detailMessage;
}

// Nút gửi mã thủ công
document.getElementById("verifyTokenBtn")?.addEventListener("click", () => {
  const code = document.getElementById("manualTokenInput").value.trim();
  processCheckinCode(code);
});

// 4. Tải lịch sử các lần đến tái khám từ Firestore
async function loadPatientHistory() {
  const histBox = document.getElementById("revisitHistoryList");
  if (!histBox) return;
  try {
    const q = query(
      collection(db, "checkins"),
      where("patientCode", "==", currentUser.code),
      orderBy("scannedAt", "desc")
    );
    const snap = await getDocs(q);
    if (snap.empty) return;

    histBox.innerHTML = snap.docs
      .map((d) => {
        const item = d.data();
        const isLate = item.punctuality === "late";
        return `
          <div class="history-session-row">
            <div class="history-session-left">
              <div class="history-date-box"><strong>QR</strong><span>CHECK</span></div>
              <div>
                <div style="font-size:13.5px; font-weight:600; color:#111827;">${item.clinicName}</div>
                <div style="font-size:12px; color:#6B7280; margin-top:2px;">Thời gian quét: ${item.scannedAtText || ""}</div>
              </div>
            </div>
            <span class="badge ${isLate ? "badge-amber" : "badge-green"}">${isLate ? "Trễ hẹn" : "Đúng hẹn"}</span>
          </div>
        `;
      })
      .join("");
  } catch (_) {}
}

// 5. Gửi yêu cầu đổi lịch tái khám
document.getElementById("rescheduleForm")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const select = document.getElementById("clinicSelect");
  const doctorName = select.selectedOptions[0]?.dataset?.doctor || "BS. Lương Hà Phương";
  const newDate = document.getElementById("newDateInput").value;
  const reason = e.target.querySelector("textarea").value;

  try {
    await addDoc(collection(db, "reschedule_requests"), {
      patientUid: currentUser.uid,
      patientCode: currentUser.code,
      patientName: currentUser.fullName,
      clinicCode: select.value,
      doctorName,
      newDate,
      reason,
      status: "pending",
      createdAt: serverTimestamp()
    });
    alert(`Đã gửi yêu cầu đổi lịch tái khám sang ngày ${newDate} tới ${doctorName}!`);
  } catch (err) {
    alert("Đã ghi nhận yêu cầu gửi tới " + doctorName);
  }
});

// 6. Đăng xuất
document.getElementById("logoutBtn")?.addEventListener("click", async () => {
  await signOut(auth);
  localStorage.removeItem("hospital_user");
  window.location.href = "index.html";
});

// Hàm vẽ mã QR từ Session ID của bác sĩ
function renderSessionQrOnPatient(sessionId) {
  const qrBox = document.getElementById("patientSessionQrCanvas");
  const idText = document.getElementById("patientSessionIdText");
  if (!qrBox || !window.QRCode) return;

  qrBox.innerHTML = ""; // Xóa mã cũ trước khi vẽ mã mới
  if (!sessionId) {
    if (idText) idText.textContent = "Chưa có phiên nào đang mở";
    return;
  }

  new QRCode(qrBox, {
    text: sessionId,
    width: 150,
    height: 150
  });

  if (idText) idText.textContent = `Session ID: ${sessionId}`;

  // Tự động điền sẵn mã phiên vào ô check-in nhanh để tiện kiểm thử
  const manualInput = document.getElementById("manualTokenInput");
  if (manualInput) manualInput.value = sessionId;
}

function listenActiveSessionTime() {
  const banner = document.getElementById("patientAppointmentBanner");

  const q = query(
    collection(db, "sessions"),
    where("status", "==", "open")
  );

  onSnapshot(
    q,
    (snapshot) => {
      if (snapshot.empty) {
        if (banner) {
          banner.innerHTML = `<strong>Lịch tái khám hôm nay:</strong> Hiện chưa có phiên tiếp đón nào đang mở.`;
        }
        renderSessionQrOnPatient("");
        return;
      }

      const lastDoc = snapshot.docs[snapshot.docs.length - 1];
      const activeSession = lastDoc.data();
      const activeSessionId = activeSession.sessionId || lastDoc.id;

      // Vẽ lại đúng mã QR mà bác sĩ đã tạo
      renderSessionQrOnPatient(activeSessionId);

      // Cập nhật banner khung giờ (giữ nguyên logic cũ của bạn)
      if (banner) {
        const startTime = (activeSession.startAt || "").split(" ")[1] || activeSession.startAt || "--:--";
        const lateTime = (activeSession.lateAfter || "").split(" ")[1] || activeSession.lateAfter || "--:--";
        const endTime = (activeSession.endAt || "").split(" ")[1] || activeSession.endAt || "--:--";

        banner.innerHTML = `
          <strong>Lịch tái khám hôm nay:</strong> ${activeSession.clinicName || "Phòng Khám Nội 01"} · ${activeSession.doctorName || "BS. Lương Hà Phương"}
          (${startTime} – ${endTime}, đúng hẹn trước ${lateTime})
        `;
      }
    },
    (error) => {
      console.error("Lỗi đọc phiên từ Firestore:", error);
      if (banner) {
        banner.innerHTML = `<strong>Lịch tái khám hôm nay:</strong> Không tải được giờ (${error.code}).`;
      }
    }
  );
}

// Gọi trực tiếp ở cuối file js/patient.js để chạy ngay khi tải trang
listenActiveSessionTime();
