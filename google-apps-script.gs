const SHEET_NAME = "예약";
const SCRIPT_PROPERTIES = PropertiesService.getScriptProperties();

function doGet(event) {
  const params = event.parameter || {};
  const action = params.action || "";
  let result;

  try {
    if (action === "availability") {
      result = getAvailability(params.date);
    } else if (action === "list") {
      result = listBookings(params.pin);
    } else if (action === "update") {
      result = updateBookingStatus(params.pin, params.id, params.status);
    } else {
      result = { ok: false, message: "Unknown action" };
    }
  } catch (error) {
    result = { ok: false, message: error.message };
  }

  return jsonp(params.callback, result);
}

function doPost(event) {
  let payload = {};

  try {
    payload = JSON.parse(event.postData.contents || "{}");
    if (payload.action !== "create") {
      return json({ ok: false, message: "Unknown action" });
    }

    const result = createBooking(payload);
    return json(result);
  } catch (error) {
    return json({ ok: false, message: error.message });
  }
}

function setup() {
  const sheet = getSheet();
  if (sheet.getLastRow() === 0) {
    sheet.appendRow([
      "id",
      "createdAt",
      "date",
      "time",
      "service",
      "minutes",
      "name",
      "phone",
      "note",
      "status",
    ]);
  }

  if (!SCRIPT_PROPERTIES.getProperty("ADMIN_PIN")) {
    SCRIPT_PROPERTIES.setProperty("ADMIN_PIN", "1234");
  }
}

function getSheet() {
  const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  return spreadsheet.getSheetByName(SHEET_NAME) || spreadsheet.insertSheet(SHEET_NAME);
}

function getRows() {
  const sheet = getSheet();
  const values = sheet.getDataRange().getValues();
  if (values.length <= 1) return [];

  const headers = values[0];
  return values.slice(1).map((row, index) => {
    const booking = { rowNumber: index + 2 };
    headers.forEach((header, columnIndex) => {
      booking[header] = row[columnIndex];
    });
    return booking;
  });
}

function createBooking(payload) {
  if (!payload.date || !payload.time || !payload.name || !payload.phone || !payload.service) {
    throw new Error("필수 예약 정보가 부족합니다.");
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(5000);

  try {
    const existing = getRows().some((booking) => (
      normalizeDateValue(booking.date) === normalizeDateValue(payload.date)
      && normalizeTimeValue(booking.time) === normalizeTimeValue(payload.time)
      && ["대기", "확정"].includes(String(booking.status))
    ));

    if (existing) {
      throw new Error("이미 예약 요청이 있는 시간입니다.");
    }

    getSheet().appendRow([
      Utilities.getUuid(),
      new Date(),
      normalizeDateValue(payload.date),
      normalizeTimeValue(payload.time),
      payload.service,
      Number(payload.minutes || 0),
      payload.name,
      payload.phone,
      payload.note || "",
      "대기",
    ]);
  } finally {
    lock.releaseLock();
  }

  sendOwnerNotification(payload);
  return { ok: true };
}

function getAvailability(date) {
  const blockedTimes = getRows()
    .filter((booking) => (
      normalizeDateValue(booking.date) === normalizeDateValue(date)
      && ["대기", "확정"].includes(String(booking.status))
    ))
    .map((booking) => normalizeTimeValue(booking.time));

  return { ok: true, blockedTimes };
}

function listBookings(pin) {
  requireAdmin(pin);
  const bookings = getRows()
    .map((booking) => ({
      id: String(booking.id),
      createdAt: normalizeDateTimeValue(booking.createdAt),
      date: normalizeDateValue(booking.date),
      time: normalizeTimeValue(booking.time),
      service: String(booking.service),
      minutes: Number(booking.minutes || 0),
      name: String(booking.name),
      phone: String(booking.phone),
      note: String(booking.note || ""),
      status: String(booking.status || "대기"),
    }))
    .sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));

  return { ok: true, bookings };
}

function updateBookingStatus(pin, id, status) {
  requireAdmin(pin);
  if (!["대기", "확정", "완료", "취소"].includes(status)) {
    throw new Error("사용할 수 없는 상태입니다.");
  }

  const sheet = getSheet();
  const rows = getRows();
  const booking = rows.find((row) => String(row.id) === String(id));
  if (!booking) {
    throw new Error("예약을 찾을 수 없습니다.");
  }

  sheet.getRange(booking.rowNumber, 10).setValue(status);
  return { ok: true };
}

function requireAdmin(pin) {
  const savedPin = SCRIPT_PROPERTIES.getProperty("ADMIN_PIN") || "1234";
  if (String(pin) !== String(savedPin)) {
    throw new Error("관리자 PIN이 맞지 않습니다.");
  }
}

function sendOwnerNotification(payload) {
  const ownerEmail = SCRIPT_PROPERTIES.getProperty("OWNER_EMAIL");
  if (!ownerEmail) return;

  const subject = `[미앤스킨] 새 예약 요청: ${payload.date} ${payload.time}`;
  const body = [
    "새 예약 요청이 들어왔습니다.",
    "",
    `예약일: ${payload.date}`,
    `시간: ${payload.time}`,
    `관리: ${payload.service}`,
    `소요시간: 총 ${payload.minutes || 0}분`,
    `성함: ${payload.name}`,
    `연락처: ${payload.phone}`,
    `요청사항: ${payload.note || "없음"}`,
    "",
    "관리자 화면에서 확인 후 상태를 변경해주세요.",
  ].join("\n");

  MailApp.sendEmail(ownerEmail, subject, body);
}

function normalizeDateValue(value) {
  if (Object.prototype.toString.call(value) === "[object Date]" && !isNaN(value.getTime())) {
    return Utilities.formatDate(value, Session.getScriptTimeZone(), "yyyy-MM-dd");
  }

  const text = String(value || "").trim();
  const isoMatch = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;

  const parsed = new Date(text);
  if (!isNaN(parsed.getTime())) {
    return Utilities.formatDate(parsed, Session.getScriptTimeZone(), "yyyy-MM-dd");
  }

  return text;
}

function normalizeTimeValue(value) {
  if (Object.prototype.toString.call(value) === "[object Date]" && !isNaN(value.getTime())) {
    return Utilities.formatDate(value, Session.getScriptTimeZone(), "HH:mm");
  }

  const text = String(value || "").trim();
  const timeMatch = text.match(/(\d{1,2}):(\d{2})/);
  if (timeMatch) {
    return `${timeMatch[1].padStart(2, "0")}:${timeMatch[2]}`;
  }

  const parsed = new Date(text);
  if (!isNaN(parsed.getTime())) {
    return Utilities.formatDate(parsed, Session.getScriptTimeZone(), "HH:mm");
  }

  return text;
}

function normalizeDateTimeValue(value) {
  if (Object.prototype.toString.call(value) === "[object Date]" && !isNaN(value.getTime())) {
    return Utilities.formatDate(value, Session.getScriptTimeZone(), "yyyy-MM-dd HH:mm:ss");
  }

  return String(value || "");
}

function json(data) {
  return ContentService
    .createTextOutput(JSON.stringify(data))
    .setMimeType(ContentService.MimeType.JSON);
}

function jsonp(callback, data) {
  const safeCallback = /^[a-zA-Z_$][0-9a-zA-Z_$]*$/.test(callback || "") ? callback : "callback";
  return ContentService
    .createTextOutput(`${safeCallback}(${JSON.stringify(data)});`)
    .setMimeType(ContentService.MimeType.JAVASCRIPT);
}
