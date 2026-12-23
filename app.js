const APP_VERSION = "1.4.0";
const STORAGE_PREFIX = "callbackSheet:";
const ACTIVE_KEY = "callbackSheet:activeDate";

const PRODUCTIVITY_MULTIPLIER = 3.675;
const BASIC_FIELDS = ["name", "date", "weather", "teamMember", "placeName", "address", "territoryCode", "theme"];
const SIGNUP_FIELDS = [
  "serialNumber",
  "ageOrBirthYear",
  "gender",
  "signupTime",
  "paymentType",
  "bankOrCardCompany",
  "withdrawalDate",
  "donorName",
  "obj",
  "handling",
  "quality",
  "taxDeduction",
  "donationAmount",
  "note"
];
const BUTTON_FIELDS = ["gender", "paymentType", "withdrawalDate", "obj", "handling", "quality", "taxDeduction", "donationAmount"];
const PRESET_AMOUNTS = [30000, 50000, 70000, 100000];

let data = createEmptyData();


const elements = {
  summaryStats: document.querySelector("#summaryStats"),
  hourlyRecords: document.querySelector("#hourlyRecords"),
  signupForms: document.querySelector("#signupForms"),
  signupSummary: document.querySelector("#signupSummary"),

  saveStatus: document.querySelector("#saveStatus"),
  saveButton: document.querySelector("#saveButton"),

  csvButton: document.querySelector("#csvButton"),
  shareButton: document.querySelector("#shareButton"),
  addHourButton: document.querySelector("#addHourButton"),
  addSignupButton: document.querySelector("#addSignupButton")
};

document.addEventListener("DOMContentLoaded", init);

const $ = selector => document.querySelector(selector);
const reasons = ["금액", "기후원자", "정기", "바빠서", "기구불신", "가족상의", "마음없음", "기타"];
const fields = ["stop", "pitch", "close", "rehash", "signupCount"];
const labels = ["Stop", "Pitch", "Close", "Rehash", "사인업"];
const count = value => Math.max(0, Math.trunc(Number(value) || 0));
const pad = n => String(n).padStart(2, "0");
const clock = minutes => pad(Math.floor(minutes / 60)) + ":" + pad(minutes % 60);
function today() {
  const d = new Date();
  return [d.getFullYear(), pad(d.getMonth()+1), pad(d.getDate())].join("-");
}

let page = 0, expanded = false, following = true, pending = null;
let dirty = false, unreadable = false;
let loadedRaw = null;
const store = () => saveData(false);

function readDay(date, raw = localStorage.getItem(storageKey(date))) {
  const sheet = raw === null ? createEmptyData() : normalizeData(JSON.parse(raw));
  sheet.basicInfo.date = date;
  return sheet;
}

// 날짜는 저장 대상의 식별자다. 날짜 변경 자체는 일지 내용을 쓰지 않는다.
function openDay(date) {
  if (!date || (dirty && !store())) return renderBasicInfo();
  try {
    const raw = localStorage.getItem(storageKey(date));
    const next = readDay(date, raw);
    localStorage.setItem(ACTIVE_KEY, date);
    loadedRaw = raw;
    data = next;
    unreadable = false;
  } catch {
    unreadable = !data.basicInfo.date;
    renderBasicInfo();
    alert("기록을 불러오지 못했습니다. 기존 기록은 그대로 유지됩니다.");
    return;
  }
  promptedPlace = "";
  $("#places").hidden = true;
  elements.saveStatus.textContent = "";
  expanded = false;
  following = true;
  page = currentIndex();
  renderAll();
}

function saveData(showMessage) {
  const date = data.basicInfo.date;
  if (!date || unreadable) return false;
  if (showMessage && !isTerritoryCodeValid(data.basicInfo.territoryCode)) {
    $("#territoryCode").reportValidity();
    return false;
  }
  try {
    const key = storageKey(date);
    if (localStorage.getItem(key) !== loadedRaw) {
      if (!dirty || showMessage) alert("다른 탭에서 기록이 변경되어 저장하지 않았습니다. 현재 입력을 따로 기록한 뒤 새로고침해주세요.");
      dirty = true;
      return false;
    }
    const text = JSON.stringify(data);
    localStorage.setItem(key, text);
    loadedRaw = text;
    dirty = false;
    if (showMessage) showStatus(date + " 기록을 저장했습니다.");
    return true;
  } catch {
    if (!dirty || showMessage) alert("저장에 실패했습니다. 브라우저 저장 공간과 권한을 확인해주세요.");
    dirty = true;
    return false;
  }
}

function historyDays() {
  return Object.keys(localStorage).filter(k => /^callbackSheet:\d{4}-\d\d-\d\d$/.test(k))
    .sort().reverse().flatMap(key => {
      try { return [readDay(key.slice(STORAGE_PREFIX.length))]; }
      catch { showStatus("읽지 못한 기록은 제외했습니다."); return []; }
    });
}

function init() {
  bindBackup();
  bindBasicInputs();
  bindGlobalActions();
  bindHours();
  $("#history").onclick = () => {
    renderReport();
    $("#report").showModal();
  };
  $("#from").onchange = $("#until").onchange = renderReport;
  $("#all").onclick = () => {
    $("#from").value = $("#until").value = "";
    renderReport();
  };
  document.querySelectorAll("[data-dismiss]").forEach(b => b.onclick = () => b.closest("dialog").close());
  let day = today();
  try { day = localStorage.getItem(ACTIVE_KEY) || day; } catch {}
  openDay(day);
  const version = $("#appVersion");
  if (version) version.textContent = "v" + APP_VERSION;
}

function bindBasicInputs() {
  $("#date").onchange = event => openDay(event.target.value);
  for (const field of BASIC_FIELDS.filter(f => f !== "date")) {
    const input = $("#" + field);
    input.oninput = event => {
      if (field === "territoryCode") input.value = input.value.toUpperCase().replace(/[^A-Z0-9]/g, "");
      data.basicInfo[field] = input.value;
      store();
      if (field === "placeName") suggestPlaces(!event.isComposing);
    };
  }
  $("#placeName").onfocus = () => suggestPlaces();
  $("#placeName").oncompositionend = () => {
    data.basicInfo.placeName = $("#placeName").value;
    store();
    suggestPlaces(true);
  };
  document.addEventListener("click", e => {
    if (!e.target.closest("#places, #placeName")) $("#places").hidden = true;
  });
}

let promptedPlace = "";
function suggestPlaces(exact = false) {
  const box = $("#places");
  const info = data.basicInfo;
  const key = s => s.trim().toLowerCase();
  const query = key(info.placeName);
  const seen = new Set();
  const token = info.date + "/" + query;
  if (promptedPlace !== token) promptedPlace = "";
  box.replaceChildren();
  for (const {basicInfo: old} of historyDays()) {
    const name = key(old.placeName);
    if (old.date === info.date || !name || seen.has(name) || !name.includes(query) ||
        !(old.address || old.territoryCode)) continue;
    seen.add(name);
    const use = () => {
      promptedPlace = info.date + "/" + name;
      box.hidden = true;
      if (!confirm(old.placeName + "의 기존 주소와 테리토리 코드를 불러올까요?\n" + old.address + " / " + old.territoryCode)) return;
      for (const f of ["placeName","address","territoryCode"]) info[f] = old[f];
      renderBasicInfo();
      store();
    };
    if (exact && promptedPlace !== token && name === query && (old.address !== info.address || old.territoryCode !== info.territoryCode)) return use();
    const b = document.createElement("button");
    b.textContent = old.placeName + " · " + old.address + " / " + old.territoryCode;
    b.onclick = use;
    box.append(b);
  }
  box.hidden = !box.childElementCount;
}

function createEmptyData() {
  // 이 구조를 기준으로 PDF 출력, 구글시트 연동, 월별 통계를 확장할 수 있습니다.
  return {
    basicInfo: {
      name: "",
      date: "",
      weather: "",
      teamMember: "",
      placeName: "",
      address: "",
      territoryCode: "",
      theme: ""
    },
    hourlyRecords: [],
    signups: []
  };
}

function createHourlyRecord(time = "") {
  return {
    time,
    stop: 0,
    pitch: 0,
    close: 0,
    rehash: 0,
    objections: {},
    objectionHistory: {close: [], rehash: []},
    memo: "",
    signupCount: 0
  };
}

function normalizeData(savedData) {
  const empty = createEmptyData();
  const hourlyRecords = Array.isArray(savedData.hourlyRecords) ? savedData.hourlyRecords : [];

  return {
    basicInfo: { ...empty.basicInfo, ...(savedData.basicInfo || {}) },
    hourlyRecords: hourlyRecords.map(normalizeHourlyRecord),
    signups: (savedData.signups || []).map(normalizeSignup)
  };
}

function normalizeHourlyRecord(record) {
  const { signupMarked, ...currentRecord } = record;
  const signupCount = Number.isFinite(Number(record.signupCount))
    ? Number(record.signupCount)
    : signupMarked
      ? 1
      : 0;

  return {
    ...createHourlyRecord(record.time || ""),
    ...currentRecord,
    stop: Number(record.stop) || 0,
    pitch: Number(record.pitch) || 0,
    close: Number(record.close) || 0,
    rehash: count(record.rehash),
    objections: record.objections || {},
    signupCount: count(signupCount)
  };
}

function normalizeSignup(signup) {
  const { selfIntro, durationMark, ...currentSignup } = signup;
  return {
    ...emptySignup(false),
    ...currentSignup,
    donorName: currentSignup.donorName || selfIntro || "",
    obj: normalizeOX(currentSignup.obj),
    handling: normalizeOX(currentSignup.handling),
    quality: currentSignup.quality || durationMark || "",
    taxDeduction: normalizeOX(currentSignup.taxDeduction),
    donationAmount: Number(currentSignup.donationAmount) || 0,
    collapsed: Boolean(currentSignup.collapsed),
    confirmed: Boolean(currentSignup.confirmed)
  };
}

function normalizeOX(value) {
  if (value === "있음") return "O";
  if (value === "없음") return "X";
  return value || "";
}

function emptySignup(collapsed = false) {
  return {
    serialNumber: "",
    ageOrBirthYear: "",
    gender: "",
    signupTime: "",
    paymentType: "",
    bankOrCardCompany: "",
    withdrawalDate: "",
    donorName: "",
    obj: "",
    handling: "",
    quality: "",
    taxDeduction: "",
    donationAmount: 30000,
    note: "",
    collapsed,
    confirmed: false
  };
}

function bindGlobalActions() {
  elements.saveButton.addEventListener("click", () => saveData(true));

  elements.csvButton.addEventListener("click", downloadCsv);
  elements.shareButton.addEventListener("click", shareSheet);
  elements.addHourButton.addEventListener("click", addHourlyRecord);
  elements.addSignupButton.addEventListener("click", () => {
    data.signups.push(emptySignup(false));
    renderSignups();
    updateSummary();
    store();
  });
}

function renderAll() {
  renderBasicInfo();
  renderHourlyRecords();
  renderSignups();
  updateSummary();
}

function renderBasicInfo() {
  BASIC_FIELDS.forEach((field) => {
    const input = document.querySelector(`[data-basic="${field}"]`);
    input.value = data.basicInfo[field] || "";
  });
}

function minutes(time) {
  const match = time.trim().match(/^(\d{1,2})(?:시|:)\s*(\d{1,2})?/);
  return match ? Number(match[1])*60 + Number(match[2] || 0) : -1;
}

function currentIndex() {
  const now = new Date();
  const t = now.getHours()*60 + now.getMinutes();
  const records = data.hourlyRecords;
  const index = records.findIndex(r => {
    const start = minutes(r.time);
    return start >= 0 && start <= t && t < (r.endMinute ?? (start - start%60 + 60));
  });
  if (index >= 0) return index;
  const next = records.findIndex(r => minutes(r.time) > t);
  return next >= 0 ? next : Math.max(0, records.length-1);
}

function bindHours() {
  for (let m=0; m<=1440; m+=30) {
    if (m<1440) $("#start").add(new Option(clock(m),m));
    if (m>0) $("#end").add(new Option(clock(m),m));
  }
  $("#start").value = 720;
  $("#end").value = 1200;
  $("#hoursForm").onsubmit = event => {
    event.preventDefault();
    const start = Number($("#start").value), end = Number($("#end").value);
    if (end <= start) {
      $("#rangeError").textContent = "종료 시간을 시작 시간보다 늦게 선택해주세요.";
      return;
    }
    const records = data.hourlyRecords;
    for (let m=start; m<end; m+=60-m%60) {
      const limit = Math.min(end,m+60-m%60);
      const existing = records.find(r => minutes(r.time) === m);
      if (existing) existing.endMinute = Math.max(existing.endMinute ?? m+60-m%60,limit);
      else records.push({...createHourlyRecord(clock(m)), endMinute:limit});
    }
    records.sort((a,b) => minutes(a.time)-minutes(b.time));
    $("#range").close();
    following = true;
    page = currentIndex();
    renderHourlyRecords();
    store();
  };
  $("#prev").onclick = () => move(page-1);
  $("#next").onclick = () => move(page+1);
  $("#now").onclick = () => move(currentIndex());
  $("#expand").onclick = () => {
    expanded = !expanded;
    renderHourlyRecords();
    $("#paging").parentElement.scrollIntoView({block:"start"});
  };
  let touch;
  const list = elements.hourlyRecords;
  list.addEventListener("touchstart", e => {
    touch = !expanded && e.touches.length === 1 && !e.target.matches("input") ? e.touches[0] : null;
  }, {passive:true});
  list.addEventListener("touchend", e => {
    if (!touch) return;
    const dx = e.changedTouches[0].clientX-touch.clientX;
    const dy = e.changedTouches[0].clientY-touch.clientY;
    touch = null;
    if (Math.abs(dx)>45 && Math.abs(dx)>Math.abs(dy)*1.5) move(page-Math.sign(dx));
  });
  function followTime() {
    if (expanded || !list.children.length || document.querySelector("dialog[open]") || list.contains(document.activeElement) && document.activeElement.matches("input")) return;
    if (following && page !== currentIndex()) move(currentIndex());
    else $("#now").hidden = page === currentIndex();
  }
  setInterval(followTime, 15000);
  document.addEventListener("visibilitychange", followTime);
  for (const reason of reasons) {
    const button = document.createElement("button");
    button.textContent = reason;
    button.onclick = () => finish(reason);
    $("#options").append(button);
  }
  $("#skip").onclick = () => finish("");
  function finish(reason) {
    $("#objection").close();
    pending(reason);
    pending = null;
  }
}

function move(index) {
  if (index < 0 || index >= data.hourlyRecords.length) return;
  page = index;
  following = page === currentIndex();
  renderHourlyRecords();
}

function addHourlyRecord() {
  $("#rangeError").textContent = "";
  $("#range").showModal();
}

// 직접 기록한 단계의 사유만 되돌린다. 연쇄 증감은 다른 단계의 이력을 소비하지 않는다.
function adjustActivity(record, index, delta, reason = "") {
  const field = fields[index];
  const step = Math.max(-record[field], delta);
  if (!step) return;
  for (const key of fields.slice(0, index + 1)) {
    record[key] = count(record[key] + step);
  }
  if (field !== "close" && field !== "rehash") return;
  const history = record.objectionHistory[field];
  if (step > 0) {
    // 사유가 없는 건도 구별하며 숫자 직접 입력으로 늘어난 여러 건은 묶어서 저장한다.
    history.push({reason, units:step});
    if (reason) record.objections[reason] = count(record.objections[reason]) + 1;
    return;
  }
  let remaining = -step;
  while (remaining > 0 && history.length) {
    const last = history[history.length - 1];
    const removed = Math.min(remaining, last.units);
    remaining -= removed;
    last.units -= removed;
    if (!last.units) {
      history.pop();
      if (last.reason) {
        const n = count(record.objections[last.reason]) - 1;
        if (n > 0) record.objections[last.reason] = n;
        else delete record.objections[last.reason];
      }
    }
  }
}

function renderHourlyRecords() {
  const list = elements.hourlyRecords, records = data.hourlyRecords;
  list.replaceChildren();
  page = Math.max(0,Math.min(page,records.length-1));
  $("#paging").hidden = expanded || !records.length;
  $("#prev").disabled = page === 0;
  $("#next").disabled = page >= records.length-1;
  $("#page").textContent = (records[page]?.time || "") + " · " + (page+1) + " / " + records.length;
  $("#expand").hidden = !records.length;
  $("#expand").textContent = expanded ? "접어서 보기" : "펼쳐서 보기";
  $("#now").hidden = expanded || page === currentIndex();
  list.classList.toggle("expanded",expanded);
  if (!records.length) list.textContent = "등록된 시간대가 없습니다.";
  records.forEach((r,i) => {
    if (!expanded && i !== page) return;
    const card = $("#hourlyTemplate").content.firstElementChild.cloneNode(true);
    const time = card.querySelector(".hour-time-input"), memo = card.querySelector(".hour-memo");
    time.value = r.time;
    time.onchange = () => {
      r.time = time.value;
      delete r.endMinute;
      store();
      if (!expanded) $("#page").textContent = r.time + " · " + (page+1) + " / " + records.length;
    };
    memo.value = r.memo;
    memo.oninput = () => { r.memo = memo.value; store(); };
    card.querySelector(".delete-hour").onclick = () => {
      if (!confirm(r.time+" 기록을 삭제할까요?")) return;
      records.splice(i,1);
      if (following) page = currentIndex();
      renderHourlyRecords();
      updateSummary();
      store();
    };
    const inputs = [];
    function refresh() {
      inputs.forEach((input,j) => input.value = r[fields[j]]);
      card.classList.toggle("signup-marked",r.signupCount>0);
      card.querySelector(".signup-badge").textContent = "SIGNUP "+r.signupCount;
      const summary = card.querySelector(".reasons");
      summary.textContent = reasons.filter(k => r.objections[k]).map(k => k+" "+r.objections[k]).join(" / ");
      summary.hidden = !summary.textContent;
    }
    fields.forEach((f,j) => {
      const row = $("#counterTemplate").content.firstElementChild.cloneNode(true);
      const input = row.querySelector("input");
      inputs.push(input);
      row.querySelector(".counter-label").textContent = labels[j];
      input.setAttribute("aria-label",labels[j]);
      function change(delta) {
        const apply = reason => {
          adjustActivity(r, j, delta, reason);
          refresh();
          updateSummary();
          store();
        };
        if (delta === 1 && (f === "close" || f === "rehash")) {
          input.value = r[f];
          pending = apply;
          $("#reasonTitle").textContent = labels[j]+" 오브젝션";
          $("#objection").showModal();
        } else apply("");
      }
      input.onfocus = () => input.select();
      input.onchange = () => change(count(input.value) - r[f]);
      row.querySelector(".minus").onclick = () => change(-1);
      row.querySelector(".plus").onclick = () => change(1);
      card.querySelector(".counter-grid").append(row);
    });
    refresh();
    list.append(card);
  });
}

function renderSignups() {
  elements.signupForms.innerHTML = "";
  const signupTemplate = document.querySelector("#signupTemplate");

  data.signups.forEach((signup, index) => {
    const signupNode = signupTemplate.content.cloneNode(true);
    const card = signupNode.querySelector(".signup-card");
    const toggleButton = signupNode.querySelector(".signup-toggle");
    const confirmButton = signupNode.querySelector(".confirm-signup");
    const editButton = signupNode.querySelector(".edit-signup");
    const deleteButton = signupNode.querySelector(".delete-signup");
    const customAmount = signupNode.querySelector(".custom-amount");
    const editable = !signup.confirmed;

    card.dataset.index = index;
    card.classList.toggle("collapsed", Boolean(signup.collapsed));
    card.classList.toggle("confirmed", Boolean(signup.confirmed));
    toggleButton.textContent = `${signupSummaryText(signup)} ${signup.collapsed ? "펼치기" : "접기"}`;

    toggleButton.addEventListener("click", () => {
      data.signups[index].collapsed = !data.signups[index].collapsed;
      renderSignups();
      store();
    });

    SIGNUP_FIELDS.forEach((field) => {
      const input = signupNode.querySelector(`[data-signup="${field}"]`);
      if (!input) return;
      input.value = signup[field] ?? "";
      input.disabled = !editable;

      const updateSignupField = () => {
        if (data.signups[index].confirmed) return;
        const value = field === "donationAmount" ? Math.max(0, Number(input.value) || 0) : input.value;
        data.signups[index][field] = value;
        updateSummary();
        renderSignupSummary();
        store();
      };

      input.addEventListener("input", updateSignupField);
      input.addEventListener("change", updateSignupField);
    });

    bindChoiceButtons(signupNode, index, editable);
    updateCustomAmountVisibility(customAmount, signup.donationAmount);

    confirmButton.addEventListener("click", () => {
      data.signups[index].confirmed = true;
      data.signups[index].collapsed = true;
      renderSignups();
      store();
    });

    editButton.addEventListener("click", () => {
      data.signups[index].confirmed = false;
      data.signups[index].collapsed = false;
      renderSignups();
      store();
    });

    deleteButton.addEventListener("click", () => {
      if (!confirm("이 사인업 기록을 삭제할까요?")) return;
      data.signups.splice(index, 1);
      renderSignups();
      updateSummary();
      store();
    });

    elements.signupForms.appendChild(signupNode);
  });

  renderSignupSummary();
}

function bindChoiceButtons(signupNode, signupIndex, editable) {
  BUTTON_FIELDS.forEach((field) => {
    const group = signupNode.querySelector(`[data-choice-field="${field}"]`);
    if (!group) return;

    const currentValue = field === "donationAmount"
      ? donationChoiceValue(data.signups[signupIndex].donationAmount)
      : data.signups[signupIndex][field];

    group.querySelectorAll("[data-choice]").forEach((button) => {
      const choice = button.dataset.choice;
      const isDisabled = !editable || (field === "withdrawalDate" && data.signups[signupIndex].paymentType === "카드" && choice === "15일");

      button.classList.toggle("selected", String(currentValue) === choice);
      button.disabled = isDisabled;

      button.addEventListener("click", () => {
        if (data.signups[signupIndex].confirmed) return;
        handleChoice(signupIndex, field, choice);
      });
    });
  });
}

function handleChoice(signupIndex, field, choice) {
  if (field === "donationAmount") {
    if (choice === "custom") {
      if (PRESET_AMOUNTS.includes(Number(data.signups[signupIndex].donationAmount))) {
        data.signups[signupIndex].donationAmount = 0;
      }
    } else {
      data.signups[signupIndex].donationAmount = Number(choice);
    }
    renderSignups();
    updateSummary();
    store();
    return;
  }

  data.signups[signupIndex][field] = choice;

  if (field === "paymentType" && choice === "카드") {
    data.signups[signupIndex].withdrawalDate = "1일";
  }

  renderSignups();
  updateSummary();
  store();
}

function donationChoiceValue(amount) {
  const numericAmount = Number(amount) || 0;
  return PRESET_AMOUNTS.includes(numericAmount) ? String(numericAmount) : "custom";
}

function updateCustomAmountVisibility(customAmount, amount) {
  customAmount.classList.toggle("hidden", donationChoiceValue(amount) !== "custom");
}

function signupSummaryText(signup) {
  const donorName = signup.donorName || "이름 없음";
  const time = signup.signupTime || "시간 없음";
  const amount = formatCurrency(signup.donationAmount);
  const payment = signup.paymentType || "결제 미선택";
  const quality = signup.quality || "퀄리티 미선택";
  return `${donorName} / ${time} / ${amount} / ${payment} / ${quality}`;
}

function renderSignupSummary() {
  elements.signupSummary.innerHTML = "";

  if (data.signups.length === 0) {
    elements.signupSummary.innerHTML = '<tr><td colspan="14">아직 사인업 기록이 없습니다.</td></tr>';
    return;
  }

  data.signups.forEach((signup) => {
    const row = document.createElement("tr");
    row.innerHTML = `
      <td>${escapeHtml(signup.donorName || "-")}</td>
      <td>${escapeHtml(signup.signupTime || "-")}</td>
      <td>${escapeHtml(signup.serialNumber || "-")}</td>
      <td>${escapeHtml(signup.ageOrBirthYear || "-")}</td>
      <td>${escapeHtml(signup.gender || "-")}</td>
      <td>${formatCurrency(signup.donationAmount)}</td>
      <td>${escapeHtml(signup.paymentType || "-")}</td>
      <td>${escapeHtml(signup.bankOrCardCompany || "-")}</td>
      <td>${escapeHtml(signup.withdrawalDate || "-")}</td>
      <td>${escapeHtml(signup.obj || "-")}</td>
      <td>${escapeHtml(signup.handling || "-")}</td>
      <td>${escapeHtml(signup.quality || "-")}</td>
      <td>${escapeHtml(signup.taxDeduction || "-")}</td>
      <td>${escapeHtml(signup.note || "-")}</td>
    `;
    elements.signupSummary.appendChild(row);
  });
}

function calculateSummary(sheet = data) {
  // 모든 요약 통계는 현재 data 객체에서 계산해 화면, CSV, 공유가 같은 값을 씁니다.
  const totalStop = sheet.hourlyRecords.reduce((sum, record) => sum + (Number(record.stop) || 0), 0);
  const totalPitch = sheet.hourlyRecords.reduce((sum, record) => sum + (Number(record.pitch) || 0), 0);
  const totalClose = sheet.hourlyRecords.reduce((sum, record) => sum + (Number(record.close) || 0), 0);
  const totalRehash = sheet.hourlyRecords.reduce((n,r) => n+r.rehash,0);
  // 시간대별 집계와 상세 기록은 같은 사인업을 가리킬 수 있다.
  const totalSignups = Math.max(sheet.signups.length, sheet.hourlyRecords.reduce((n,r) => n+r.signupCount,0));
  const totalDonation = sheet.signups.reduce((sum, signup) => sum + (Number(signup.donationAmount) || 0), 0);
  const productivity = Math.round(totalDonation * PRODUCTIVITY_MULTIPLIER);

  return {
    totalStop,
    totalPitch,
    totalClose,
    totalRehash,
    totalSignups,
    totalDonation,
    productivity,
    pitchRate: conversionRate(totalPitch, totalStop),

    signupRate: conversionRate(totalSignups, totalClose)
  };
}

function updateSummary() {
  const summary = calculateSummary();
  const items = [
    ["총 Stop", summary.totalStop],
    ["총 Pitch", summary.totalPitch],
    ["총 Close", summary.totalClose],
    ["총 Rehash", summary.totalRehash],
    ["총 사인업", summary.totalSignups],
    
    ["생산성", formatCurrency(summary.productivity)],
    ["Pitch 전환율", summary.pitchRate],
    ["KPI", summary.signupRate]
  ];

  elements.summaryStats.innerHTML = items
    .map(([label, value]) => `<div class="summary-card"><strong>${label}</strong><span>${value}</span></div>`)
    .join("");
}

function conversionRate(numerator, denominator) {
  if (!numerator || !denominator) return "0:1(0.0%)";
  const ratio = denominator / numerator;
  const percent = (numerator / denominator) * 100;
  return `${ratio.toFixed(1)}:1(${percent.toFixed(1)}%)`;
}

function formatCurrency(value) {
  return `${(Number(value) || 0).toLocaleString("ko-KR")}원`;
}

function renderReport() {
  const start = $("#from").value, end = $("#until").value;
  const days = historyDays().filter(({basicInfo:{date}}) => (!start || date>=start) && (!end || date<=end));
  const table = $("#days");
  table.replaceChildren();
  const row = table.createTHead().insertRow();
  for (const title of ["날짜", ...labels, "장소", "팀원", ...reasons, "총 후원금액", "생산성"]) {
    const th = document.createElement("th");
    th.textContent = title;
    row.append(th);
  }
  const body = table.createTBody();
  const totals = [0,0,0,0,0], objections = reasons.map(() => 0);
  let productivity = 0;
  for (const sheet of days) {
    const s = calculateSummary(sheet);
    const numbers = [s.totalStop,s.totalPitch,s.totalClose,s.totalRehash,s.totalSignups];
    const counts = reasons.map(k => sheet.hourlyRecords.reduce((sum,r) => sum+count(r.objections[k]),0));
    numbers.forEach((v,i) => totals[i]+=v);
    counts.forEach((v,i) => objections[i]+=v);
    productivity += s.productivity;
    const {date,placeName,teamMember} = sheet.basicInfo;
    const line = body.insertRow();
    for (const value of [date,...numbers,placeName,teamMember,...counts,formatCurrency(s.totalDonation),formatCurrency(s.productivity)]) {
      line.insertCell().textContent = value;
    }
  }
  const total = objections.reduce((a,b) => a+b,0);
  $("#ratios").textContent = reasons.map((k,i) => k+" "+objections[i]+"건 ("+(total ? (100*objections[i]/total).toFixed(1) : 0)+"%)").join(" · ");
  const stats = [["평균 KPI",conversionRate(totals[4],totals[2])],["총 생산성",formatCurrency(productivity)],
    ...labels.map((label,i) => [label,totals[i]]),["기록 일수",days.length]];
  $("#totals").innerHTML = stats.map(([k,v]) => '<div class="summary-card"><strong>'+k+'</strong><span>'+v+'</span></div>').join("");
  if (!days.length) $("#totals").textContent = start && end && start>end ? "기간을 확인해주세요." : "해당 기간에 저장된 기록이 없습니다.";
}

const backupFormat = "digital-callback-sheet";

// 파일 전체를 검사한 후에만 날짜별 저장을 시작한다.
function validHistory(history) {
  if (history === undefined) return true;
  return ["close","rehash"].every(field => Array.isArray(history?.[field]) &&
    history[field].every(entry => entry && Number.isSafeInteger(entry.units) && entry.units > 0 &&
      (entry.reason === "" || (entry.units === 1 && reasons.includes(entry.reason)))));
}

function validateDay(sheet) {
  const date = sheet?.basicInfo?.date;
  const validNumber = n => Number.isFinite(n) && n >= 0;
  const matches = (item, template) => item && Object.entries(template).every(([k,v]) =>
    typeof v === "number" ? validNumber(item[k]) : typeof item[k] === typeof v);
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      new Date(date).toISOString().slice(0,10) !== date ||
      !matches(sheet.basicInfo, createEmptyData().basicInfo) ||
      !Array.isArray(sheet.hourlyRecords) || !Array.isArray(sheet.signups) ||
      !sheet.hourlyRecords.every(r => r && validHistory(r.objectionHistory) &&
        matches({objectionHistory: {}, ...r}, createHourlyRecord()) &&
        r.objections && !Array.isArray(r.objections) && Object.values(r.objections).every(validNumber) &&
        (r.endMinute === undefined || (Number.isInteger(r.endMinute) && r.endMinute > 0 && r.endMinute <= 1440))) ||
      !sheet.signups.every(s => matches(s,emptySignup()))) {
    throw new Error("Invalid day");
  }
  return date;
}

function exportBackup() {
  if (dirty && !store()) return;
  let date = "";
  try {
    const keys = Object.keys(localStorage).filter(k => /^callbackSheet:\d{4}-\d{2}-\d{2}$/.test(k)).sort();
    if (!keys.length) return alert("백업할 기록이 없습니다.");
    const days = keys.map(key => {
      date = key.slice(STORAGE_PREFIX.length);
      const raw = JSON.parse(localStorage.getItem(key));
      if (!Array.isArray(raw.hourlyRecords) || !Array.isArray(raw.signups) || raw.basicInfo.date !== date) throw new Error();
      const sheet = normalizeData(raw);
      validateDay(sheet);
      return sheet;
    });
    date = "";
    const createdAt = new Date().toISOString();
    const payload = { format: backupFormat, version: 1, createdAt, activeDate: data.basicInfo.date, days };
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([JSON.stringify(payload)], {type:"application/json"}));
    link.download = "callback-backup-" + createdAt.replace(/[:.]/g,"-") + ".json";
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 60000);
    showStatus(days.length + "일분 백업을 요청했습니다. 다운로드한 파일을 확인해주세요.");
  } catch {
    alert(date ? date + " 기록을 읽을 수 없어 전체 백업을 중단했습니다." : "백업 파일을 만들지 못했습니다.");
  }
}

function bindBackup() {
  const fileInput = $("#backupFile"), dialog = $("#restorePreview");
  const replace = $("#replaceDays"), apply = $("#applyRestore");
  let rows = [], activeDate;
  $("#backup").onclick = exportBackup;
  $("#restore").onclick = () => fileInput.click();
  dialog.onclose = () => { rows = []; };
  const selected = () => rows.filter(row => row.before === null || replace.checked);
  function preview() {
    const n = selected().length;
    apply.disabled = !n;
    $("#restorePlan").textContent = n + "일분 복원 · " + (rows.length-n) + "일분 건너뜀. 백업에 없는 날짜는 유지됩니다.";
  }
  replace.onchange = preview;
  fileInput.onchange = async () => {
    const file = fileInput.files[0];
    fileInput.value = "";
    if (!file || (dirty && !store())) return;
    try {
      const backup = JSON.parse(await file.text());
      if (backup.format !== backupFormat || backup.version !== 1 ||
          !Array.isArray(backup.days) || !backup.days.length) throw new Error();
      const dates = new Set();
      rows = backup.days.map(sheet => {
        const date = validateDay(sheet);
        if (dates.has(date)) throw new Error();
        dates.add(date);
        const key = storageKey(date);
        return {date, key, before:localStorage.getItem(key), after:JSON.stringify(sheet)};
      }).sort((a,b) => a.date.localeCompare(b.date));
      activeDate = backup.activeDate;
    } catch {
      rows = [];
      alert("복원할 수 없습니다. 콜백싯 전체 백업 JSON 파일과 브라우저 저장 권한을 확인해주세요. 기존 기록은 변경되지 않았습니다.");
      return;
    }
    const conflicts = rows.filter(row => row.before !== null);
    $("#backupInfo").textContent = rows[0].date + " ~ " + rows.at(-1).date + "\n전체 " + rows.length +
      "일 · 신규 " + (rows.length-conflicts.length) + "일 · 중복 " + conflicts.length + "일";
    $("#conflicts").hidden = $("#replaceRow").hidden = !conflicts.length;
    $("#conflicts").open = false;
    $("#conflictDates").textContent = conflicts.map(row => row.date).join(", ");
    replace.checked = false;
    preview();
    dialog.showModal();
  };
  apply.onclick = () => {
    const chosen = selected();
    if (!chosen.length || (dirty && !store())) return;
    if (replace.checked && !confirm("겹치는 날짜의 기존 기록 전체를 백업 내용으로 교체합니다. 계속할까요?")) return;
    const written = [];
    try {
      for (const row of chosen) {
        if (localStorage.getItem(row.key) !== row.before) throw new Error();
        localStorage.setItem(row.key,row.after);
        written.push(row);
      }
    } catch {
      // localStorage는 여러 키를 한 번에 저장할 수 없어 실패 시 역순으로 되돌린다.
      let reverted = true;
      for (const row of written.reverse()) {
        try {
          if (localStorage.getItem(row.key) !== row.after) throw new Error();
          if (row.before === null) localStorage.removeItem(row.key);
          else localStorage.setItem(row.key,row.before);
        } catch { reverted = false; }
      }
      dialog.close();
      alert(reverted ? "저장 공간 부족 또는 기록 변경으로 복원을 중단했습니다. 복원한 내용은 모두 취소했습니다."
        : "일부 기록을 되돌리지 못했습니다. 전체 기록을 확인해주세요.");
      return;
    }
    dialog.close();
    openDay(chosen.find(r => r.date === activeDate)?.date || chosen.at(-1).date);
    alert(chosen.length + "일분의 기록을 복원했습니다.");
  };
}

function storageKey(date) {
  return `${STORAGE_PREFIX}${date}`;
}

function isTerritoryCodeValid(value) {
  if (!value) return true;
  return /^[A-Z]{4}$/.test(value) || /^\d{5}$/.test(value);
}

function buildCsvBlob() {
  const summary = calculateSummary();
  const rows = [
    ["구분", "항목", "값"],
    ...Object.entries(data.basicInfo).map(([key, value]) => ["기본 정보", basicLabel(key), value]),
    [],
    ["시간", "Stop", "Pitch", "Close", "Rehash", "사인업", "기타 메모", ...reasons],
    ...data.hourlyRecords.map((record) => [
      record.time,
      record.stop,
      record.pitch,
      record.close,
      record.rehash,
      record.signupCount,
      record.memo,
      ...reasons.map(k => count(record.objections[k]))
    ]),
    [],
    [
      "시리얼넘버",
      "나이 또는 년생",
      "성별",
      "시간",
      "결제수단",
      "은행명 또는 카드사명",
      "출금일",
      "후원자 이름",
      "Obj",
      "Handling",
      "퀄리티",
      "소득공제",
      "후원금액",
      "비고",
      "확정 여부"
    ],
    ...data.signups.map((signup) => [
      ...SIGNUP_FIELDS.map((field) => signup[field]),
      signup.confirmed ? "Y" : "N"
    ]),
    [],
    ["요약", "총 Stop", summary.totalStop],
    ["요약", "총 Pitch", summary.totalPitch],
    ["요약", "총 Close", summary.totalClose],
    ["요약", "총 Rehash", summary.totalRehash],
    ["요약", "총 사인업 수", summary.totalSignups],
    ["요약", "총 후원금액", summary.totalDonation],
    ["요약", "생산성", summary.productivity],
    ["요약", "Pitch 전환율", summary.pitchRate],
    ["요약", "KPI", summary.signupRate]
  ];

  const csv = rows.map((row) => row.map(csvCell).join(",")).join("\n");
  return new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8;" });
}

function downloadCsv() {
  saveData(false);
  const blob = buildCsvBlob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = csvFileName();
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

async function shareSheet() {
  saveData(false);
  const text = buildShareText();
  const file = new File([buildCsvBlob()], csvFileName(), { type: "text/csv" });

  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ title: "콜백싯 요약", text, files: [file] });
      return;
    }
    if (navigator.share) {
      await navigator.share({ title: "콜백싯 요약", text });
      return;
    }
    await copyShareText(text);
  } catch (error) {
    if (error.name !== "AbortError") {
      await copyShareText(text);
    }
  }
}

async function copyShareText(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    await navigator.clipboard.writeText(text);
  } else {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    document.body.appendChild(textarea);
    textarea.select();
    document.execCommand("copy");
    textarea.remove();
  }
  showStatus("공유 기능이 지원되지 않아 요약 내용을 클립보드에 복사했습니다.");
}

function buildShareText() {
  const summary = calculateSummary();
  return [
    "[콜백싯 요약]",
    `날짜: ${data.basicInfo.date || "-"}`,
    `이름: ${data.basicInfo.name || "-"}`,
    `장소: ${data.basicInfo.placeName || "-"} / ${data.basicInfo.territoryCode || "-"}`,
    `총 Stop: ${summary.totalStop}`,
    `총 Pitch: ${summary.totalPitch}`,
    `총 Close: ${summary.totalClose}`,
    `총 Rehash: ${summary.totalRehash}`,
    `KPI: ${summary.signupRate}`,
    `총 사인업: ${summary.totalSignups}`,
    `총 후원금액: ${formatCurrency(summary.totalDonation)}`,
    `생산성: ${formatCurrency(summary.productivity)}`
  ].join("\n");
}

function csvFileName() {
  return `callback-sheet-${data.basicInfo.date || "today"}.csv`;
}

function showStatus(message) {
  elements.saveStatus.textContent = message;
  setTimeout(() => {
    if (elements.saveStatus.textContent === message) elements.saveStatus.textContent = "";
  }, 3500);
}

function csvCell(value) {
  const text = String(value ?? "");
  return `"${text.replace(/"/g, '""')}"`;
}

function basicLabel(key) {
  const labels = {
    name: "이름",
    date: "날짜",
    weather: "날씨",
    teamMember: "팀원 이름",
    placeName: "장소명",
    address: "주소",
    territoryCode: "테리토리 코드",
    theme: "오늘의 테마"
  };
  return labels[key] || key;
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}
