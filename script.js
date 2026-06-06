const form = document.querySelector("#bookingForm");
const dateInput = document.querySelector("#dateInput");
const timeGrid = document.querySelector("#timeGrid");
const serviceCards = document.querySelectorAll(".service-card");
const summaryService = document.querySelector("#summaryService");
const summaryMinutes = document.querySelector("#summaryMinutes");
const summaryDate = document.querySelector("#summaryDate");
const summaryTime = document.querySelector("#summaryTime");
const bookingList = document.querySelector("#bookingList");
const operationStatus = document.querySelector("#operationStatus");
const submitButton = document.querySelector(".submit-button");
const toast = document.querySelector("#toast");

const config = window.MIEN_SKIN_CONFIG || {};
const apiUrl = (config.apiUrl || "").trim();
const storageKey = "mien-skin-bookings";
const timeSlots = ["10:00", "11:30", "13:00", "14:30", "16:00", "17:30", "19:00", "20:00"];
let selectedTime = "";
let blockedTimes = [];
let isSubmitting = false;

const today = new Date();
const yyyy = today.getFullYear();
const mm = String(today.getMonth() + 1).padStart(2, "0");
const dd = String(today.getDate()).padStart(2, "0");
dateInput.min = `${yyyy}-${mm}-${dd}`;

function formatDate(value) {
  if (!value) return "날짜 선택 전";
  const date = new Date(`${value}T00:00:00`);
  return new Intl.DateTimeFormat("ko-KR", {
    month: "long",
    day: "numeric",
    weekday: "short",
  }).format(date);
}

function getLocalBookings() {
  try {
    return JSON.parse(localStorage.getItem(storageKey)) || [];
  } catch {
    return [];
  }
}

function saveLocalBookings(bookings) {
  localStorage.setItem(storageKey, JSON.stringify(bookings));
}

function selectedServices() {
  return Array.from(form.querySelectorAll('input[name="service"]:checked'));
}

function updateSummary() {
  const services = selectedServices();
  const totalMinutes = services.reduce((sum, service) => sum + Number(service.dataset.minutes), 0);
  summaryService.textContent = services.length > 0 ? services.map((service) => service.value).join(", ") : "관리 선택 전";
  summaryMinutes.textContent = totalMinutes > 0 ? `총 ${totalMinutes}분` : "소요시간 선택 전";
  summaryDate.textContent = formatDate(dateInput.value);
  summaryTime.textContent = selectedTime || "시간 선택 전";
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("show");
  window.setTimeout(() => toast.classList.remove("show"), 3000);
}

function setSubmitting(submitting) {
  isSubmitting = submitting;
  submitButton.disabled = submitting;
  submitButton.textContent = submitting ? "예약 요청 중..." : "예약 요청하기";
}

function apiGet(params) {
  return new Promise((resolve, reject) => {
    if (!apiUrl) {
      reject(new Error("API URL is empty"));
      return;
    }

    const callbackName = `mienSkinCallback_${Date.now()}_${Math.round(Math.random() * 100000)}`;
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

async function apiPost(payload) {
  if (!apiUrl) {
    throw new Error("API URL is empty");
  }

  await fetch(apiUrl, {
    method: "POST",
    mode: "no-cors",
    headers: {
      "Content-Type": "text/plain;charset=utf-8",
    },
    body: JSON.stringify(payload),
  });
}

async function loadBlockedTimes() {
  if (!dateInput.value) {
    blockedTimes = [];
    renderTimes();
    return;
  }

  if (!apiUrl) {
    blockedTimes = getLocalBookings()
      .filter((booking) => booking.date === dateInput.value && booking.status !== "취소")
      .map((booking) => booking.time);
    renderTimes();
    return;
  }

  try {
    const response = await apiGet({ action: "availability", date: dateInput.value });
    blockedTimes = response.ok ? response.blockedTimes || [] : [];
  } catch {
    blockedTimes = [];
    showToast("예약 가능 시간 확인이 잠시 불안정합니다. 다시 시도해주세요.");
  }
  renderTimes();
}

function renderTimes() {
  timeGrid.innerHTML = "";
  timeSlots.forEach((time) => {
    const button = document.createElement("button");
    const isBlocked = blockedTimes.includes(time);
    button.type = "button";
    button.className = "time-button";
    button.textContent = isBlocked ? `${time} 마감` : time;
    button.disabled = isBlocked;
    button.setAttribute("aria-pressed", String(selectedTime === time));
    button.addEventListener("click", () => {
      selectedTime = time;
      renderTimes();
      updateSummary();
    });
    timeGrid.append(button);
  });
}

function renderLocalBookings() {
  const bookings = getLocalBookings();
  bookingList.innerHTML = "";

  const statusItem = document.createElement("li");
  if (apiUrl) {
    statusItem.innerHTML = "<strong>운영 모드</strong>예약 요청은 연결된 구글시트로 저장됩니다.";
  } else {
    statusItem.innerHTML = "<strong>시연 모드</strong>아직 구글시트가 연결되지 않아 이 브라우저에만 저장됩니다.";
  }
  bookingList.append(statusItem);

  bookings
    .slice()
    .reverse()
    .slice(0, 3)
    .forEach((booking) => {
      const item = document.createElement("li");
      item.innerHTML = `
        <strong>${booking.date} ${booking.time} · ${booking.name}</strong>
        ${booking.service} / ${booking.minutes ? `총 ${booking.minutes}분` : "소요시간 미기록"} / ${booking.phone}
      `;
      bookingList.append(item);
    });
}

function resetForm() {
  form.reset();
  serviceCards.forEach((item, index) => {
    const input = item.querySelector('input[name="service"]');
    input.checked = index === 0;
    item.classList.toggle("selected", index === 0);
  });
  selectedTime = "";
  blockedTimes = [];
  renderTimes();
  updateSummary();
}

serviceCards.forEach((card) => {
  card.addEventListener("click", () => {
    window.setTimeout(() => {
      serviceCards.forEach((item) => {
        const input = item.querySelector('input[name="service"]');
        item.classList.toggle("selected", input.checked);
      });
      updateSummary();
    }, 0);
  });
});

dateInput.addEventListener("change", async () => {
  selectedTime = "";
  updateSummary();
  await loadBlockedTimes();
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (isSubmitting) return;

  const services = selectedServices();
  if (services.length === 0) {
    showToast("원하시는 관리를 하나 이상 선택해주세요.");
    return;
  }

  if (!selectedTime) {
    showToast("예약 시간을 선택해주세요.");
    return;
  }

  const data = new FormData(form);
  const booking = {
    service: services.map((service) => service.value).join(", "),
    minutes: services.reduce((sum, service) => sum + Number(service.dataset.minutes), 0),
    date: data.get("date"),
    time: selectedTime,
    name: data.get("name").trim(),
    phone: data.get("phone").trim(),
    note: data.get("note").trim(),
    status: "대기",
    createdAt: new Date().toISOString(),
  };

  setSubmitting(true);

  if (!apiUrl) {
    const bookings = getLocalBookings();
    const alreadyBooked = bookings.some((item) => item.date === booking.date && item.time === booking.time && item.status !== "취소");
    if (alreadyBooked) {
      setSubmitting(false);
      showToast("방금 다른 예약 요청이 들어온 시간입니다. 다른 시간을 골라주세요.");
      await loadBlockedTimes();
      return;
    }
    bookings.push(booking);
    saveLocalBookings(bookings);
    resetForm();
    renderLocalBookings();
    setSubmitting(false);
    showToast("시연 모드로 예약 요청이 저장되었습니다.");
    return;
  }

  try {
    await apiPost({ action: "create", ...booking });
    resetForm();
    renderLocalBookings();
    showToast("예약 요청이 접수되었습니다. 샵에서 확인 후 연락드릴게요.");
  } catch {
    showToast("예약 접수가 실패했습니다. 잠시 후 다시 시도해주세요.");
  } finally {
    setSubmitting(false);
  }
});

operationStatus.textContent = apiUrl
  ? "운영 모드입니다. 예약 요청은 연결된 구글시트로 저장됩니다."
  : "구글시트 연결 전입니다. 지금은 시연 모드로 작동합니다.";

renderTimes();
renderLocalBookings();
updateSummary();
