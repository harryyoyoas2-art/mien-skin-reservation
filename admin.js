const config = window.MIEN_SKIN_CONFIG || {};
const apiUrl = (config.apiUrl || "").trim();
const pinInput = document.querySelector("#pinInput");
const loadBookings = document.querySelector("#loadBookings");
const refreshBookings = document.querySelector("#refreshBookings");
const copyAdminBookings = document.querySelector("#copyAdminBookings");
const filterDate = document.querySelector("#filterDate");
const filterStatus = document.querySelector("#filterStatus");
const adminRows = document.querySelector("#adminBookingRows");
const adminModeNote = document.querySelector("#adminModeNote");
const toast = document.querySelector("#toast");

let bookings = [];

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("show");
  window.setTimeout(() => toast.classList.remove("show"), 3000);
}

function apiGet(params) {
  return new Promise((resolve, reject) => {
    if (!apiUrl) {
      reject(new Error("API URL is empty"));
      return;
    }

    const callbackName = `mienSkinAdminCallback_${Date.now()}_${Math.round(Math.random() * 100000)}`;
    const script = document.createElement("script");
    const url = new URL(apiUrl);

    Object.entries(params).forEach(([key, value]) => url.searchParams.set(key, value));
    url.searchParams.set("callback", callbackName);

    window[callbackName] = (data) => {
      resolve(data);
      script.remove();
      delete window[callbackName];
    };

    script.onerror = () => {
      reject(new Error("API request failed"));
      script.remove();
      delete window[callbackName];
    };

    script.src = url.toString();
    document.body.append(script);
  });
}

function filteredBookings() {
  return bookings.filter((booking) => {
    const dateMatches = !filterDate.value || formatDateValue(booking.date) === filterDate.value;
    const statusMatches = !filterStatus.value || booking.status === filterStatus.value;
    return dateMatches && statusMatches;
  });
}

function formatDateValue(value) {
  const text = String(value || "").trim();
  const isoMatch = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;

  const parsed = new Date(text);
  if (!Number.isNaN(parsed.getTime())) {
    const year = parsed.getFullYear();
    const month = String(parsed.getMonth() + 1).padStart(2, "0");
    const day = String(parsed.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }

  return text;
}

function formatTimeValue(value) {
  const text = String(value || "").trim();
  const timeMatch = text.match(/(\d{1,2}):(\d{2})/);
  if (timeMatch) return `${timeMatch[1].padStart(2, "0")}:${timeMatch[2]}`;

  const parsed = new Date(text);
  if (!Number.isNaN(parsed.getTime())) {
    const hours = String(parsed.getHours()).padStart(2, "0");
    const minutes = String(parsed.getMinutes()).padStart(2, "0");
    return `${hours}:${minutes}`;
  }

  return text;
}

function renderRows() {
  const visibleBookings = filteredBookings();
  adminRows.innerHTML = "";

  if (visibleBookings.length === 0) {
    const row = document.createElement("tr");
    row.innerHTML = '<td colspan="6">표시할 예약이 없습니다.</td>';
    adminRows.append(row);
    return;
  }

  visibleBookings.forEach((booking) => {
    const row = document.createElement("tr");
    const date = formatDateValue(booking.date);
    const time = formatTimeValue(booking.time);
    row.innerHTML = `
      <td>${date}</td>
      <td>${time}</td>
      <td><strong>${booking.name}</strong><br />${booking.phone}</td>
      <td>${booking.service}<br /><span>${booking.minutes ? `총 ${booking.minutes}분` : ""}</span></td>
      <td>${booking.note || "요청사항 없음"}</td>
      <td>
        <select data-id="${booking.id}" aria-label="${booking.name} 예약 상태">
          <option value="대기" ${booking.status === "대기" ? "selected" : ""}>대기</option>
          <option value="확정" ${booking.status === "확정" ? "selected" : ""}>확정</option>
          <option value="완료" ${booking.status === "완료" ? "selected" : ""}>완료</option>
          <option value="취소" ${booking.status === "취소" ? "selected" : ""}>취소</option>
        </select>
      </td>
    `;
    adminRows.append(row);
  });
}

async function fetchBookings() {
  if (!apiUrl) {
    adminRows.innerHTML = '<tr><td colspan="6">아직 구글시트가 연결되지 않았습니다. SETUP.md 안내대로 API 주소를 config.js에 넣어주세요.</td></tr>';
    return;
  }

  const pin = pinInput.value.trim();
  if (!pin) {
    showToast("관리자 PIN을 입력해주세요.");
    return;
  }

  try {
    const response = await apiGet({ action: "list", pin });
    if (!response.ok) {
      showToast(response.message || "예약을 불러오지 못했습니다.");
      return;
    }
    bookings = response.bookings || [];
    renderRows();
    showToast("예약 목록을 불러왔습니다.");
  } catch {
    showToast("예약 목록 연결이 불안정합니다.");
  }
}

async function updateStatus(id, status) {
  const pin = pinInput.value.trim();
  if (!pin) {
    showToast("관리자 PIN을 입력해주세요.");
    return;
  }

  try {
    const response = await apiGet({ action: "update", pin, id, status });
    if (!response.ok) {
      showToast(response.message || "상태 변경에 실패했습니다.");
      return;
    }

    bookings = bookings.map((booking) => (booking.id === id ? { ...booking, status } : booking));
    renderRows();
    showToast("예약 상태를 변경했습니다.");
  } catch {
    showToast("상태 변경 연결이 불안정합니다.");
  }
}

adminRows.addEventListener("change", (event) => {
  if (event.target.matches("select[data-id]")) {
    updateStatus(event.target.dataset.id, event.target.value);
  }
});

loadBookings.addEventListener("click", fetchBookings);
refreshBookings.addEventListener("click", fetchBookings);
filterDate.addEventListener("change", renderRows);
filterStatus.addEventListener("change", renderRows);

copyAdminBookings.addEventListener("click", async () => {
  const text = filteredBookings()
    .map((booking) => `${formatDateValue(booking.date)} ${formatTimeValue(booking.time)} / ${booking.status} / ${booking.service} / ${booking.name} / ${booking.phone} / ${booking.note || "요청사항 없음"}`)
    .join("\n");

  if (!text) {
    showToast("복사할 예약이 없습니다.");
    return;
  }

  await navigator.clipboard.writeText(text);
  showToast("예약 목록을 복사했습니다.");
});

adminModeNote.textContent = apiUrl
  ? "운영 모드입니다. 관리자 PIN으로 예약을 불러오세요."
  : "구글시트 연결 전입니다. SETUP.md 안내대로 API 주소를 넣으면 운영 모드가 됩니다.";
