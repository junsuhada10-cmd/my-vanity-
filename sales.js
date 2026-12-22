// =====================================================
// ===== 세일 일정 =====
// =====================================================
// 판매처 세일·브랜드 세일·쿠폰 기간을 적어 두고 "찾기" 화면에 1년 달력 막대로 보여 준다.
// 설정 화면에서 날짜를 고치거나, 새 세일을 더하거나, 뺄 수 있다.
//
// 세일 한 개의 모양:
//   { id, name: "올영세일", store: "올리브영", start: "2027-03-01", end: "2027-03-07", status: "예상" }
//   status: "확정"(발표된 날짜) 또는 "예상"(지난 해를 보고 짐작한 날짜)

// ----- 처음 목록 (2027년, 모두 "예상") -----
// 날짜가 발표되면 설정 화면에서 고치고 "확정"으로 바꾸면 된다.
// 처음 목록을 바꾸고 싶으면 아래 만드는 부분만 고치면 된다.
const DEFAULT_SALES = (function () {
  const list = [];
  const two = function (n) {
    return String(n).padStart(2, "0");
  };

  // 올영세일: 3·6·9·12월 초 일주일 (1~7일)
  [3, 6, 9, 12].forEach(function (month) {
    list.push({
      id: "default-oysale-2027-" + two(month),
      name: "올영세일",
      store: "올리브영",
      start: "2027-" + two(month) + "-01",
      end: "2027-" + two(month) + "-07",
      status: "예상",
    });
  });

  // 올영데이: 매달 25~27일
  for (let month = 1; month <= 12; month++) {
    list.push({
      id: "default-oyday-2027-" + two(month),
      name: "올영데이",
      store: "올리브영",
      start: "2027-" + two(month) + "-25",
      end: "2027-" + two(month) + "-27",
      status: "예상",
    });
  }

  // 블랙프라이데이: 11월 (정확한 기간을 몰라서 한 달 전체로 넣음)
  list.push({
    id: "default-blackfriday-2027",
    name: "블랙프라이데이",
    store: "여러 판매처",
    start: "2027-11-01",
    end: "2027-11-30",
    status: "예상",
  });

  return list;
})();

// 저장 이름표. 한 번도 안 바꿨으면 비어 있고(null), 그때는 위의 처음 목록을 쓴다.
// 한 번이라도 바꾸면 목록 전체를 저장한다 (뺀 세일도 그대로 빠져 있게).
const SALES_KEY = "myVanity.sales";
const SALE_STATUSES = ["확정", "예상"];
const SALE_NAME_MAX = 30;

const saleForm = document.getElementById("sale-form");
const saleFormTitle = document.getElementById("sale-form-title");
const saleSubmitButton = document.getElementById("sale-submit-button");
const saleCancelButton = document.getElementById("sale-cancel-button");
const saleNote = document.getElementById("sale-note");
const saleList = document.getElementById("sale-list");
const saleCalendar = document.getElementById("sale-calendar");
const saleYearLabel = document.getElementById("sale-year");
const salePrevButton = document.getElementById("sale-prev-year");
const saleNextButton = document.getElementById("sale-next-year");
const saleNextNote = document.getElementById("sale-next-note");

let editingSaleId = null; // 설정에서 고치는 중인 세일 id (없으면 새로 추가)
let calendarYear = null;  // 달력에서 보고 있는 해 (null이면 알아서 고름)


// ----- 저장소에서 읽고 쓰기 -----

// "2027-03-01" 처럼 진짜 있는 날짜인지
function isSaleDate(text) {
  if (typeof text !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const date = parseDate(text); // app.js
  return date.getMonth() + 1 === Number(text.slice(5, 7)) && date.getDate() === Number(text.slice(8, 10));
}

// 저장된 내용이 이상해도 앱이 멈추지 않게 올바른 세일만 골라냄
function cleanSales(list) {
  if (!Array.isArray(list)) return [];
  return list.filter(function (sale) {
    return sale && typeof sale === "object" &&
      typeof sale.id === "string" && sale.id &&
      typeof sale.name === "string" && sale.name.trim() &&
      typeof sale.store === "string" &&
      isSaleDate(sale.start) && isSaleDate(sale.end) && sale.start <= sale.end;
  }).map(function (sale) {
    return {
      id: sale.id,
      name: sale.name.trim().slice(0, SALE_NAME_MAX),
      store: sale.store.trim().slice(0, SALE_NAME_MAX),
      start: sale.start,
      end: sale.end,
      status: sale.status === "확정" ? "확정" : "예상",
    };
  });
}

function loadSales() {
  const saved = localStorage.getItem(SALES_KEY);
  if (saved === null) return cleanSales(DEFAULT_SALES);
  try {
    return cleanSales(JSON.parse(saved));
  } catch (error) {
    return cleanSales(DEFAULT_SALES);
  }
}

function saveSales(list) {
  localStorage.setItem(SALES_KEY, JSON.stringify(list));
  syncHooks.dataChanged();
}

// 다른 곳(백업 파일, 다른 기기)에서 온 목록을 합침 (app.js의 mergeData가 부름)
// 한 번도 안 바꾼 기기면 그대로 받고, 바꾼 적이 있으면 없는 세일(id)만 더한다.
function mergeSales(incoming) {
  if (!Array.isArray(incoming)) return;
  const other = cleanSales(incoming);
  if (localStorage.getItem(SALES_KEY) === null) {
    saveSales(other);
    return;
  }
  const mine = loadSales();
  other.forEach(function (sale) {
    const exists = mine.some(function (m) {
      return m.id === sale.id;
    });
    if (!exists) mine.push(sale);
  });
  saveSales(mine);
}

// 시작일 순서로 (같으면 이름 순)
function sortSales(list) {
  return list.slice().sort(function (a, b) {
    if (a.start !== b.start) return a.start < b.start ? -1 : 1;
    return a.name.localeCompare(b.name, "ko");
  });
}


// ----- 날짜 글자 만들기 -----

function daysInMonth(year, month) {
  return new Date(year, month, 0).getDate();
}

// "2027-03-01" → "3/1"
function shortDate(text) {
  return Number(text.slice(5, 7)) + "/" + Number(text.slice(8, 10));
}

// 기간을 짧게: "3/1~7", "11/28~12/3", 해가 다르면 "2027-12-28~2028-01-03"
function saleRangeText(sale) {
  if (sale.start.slice(0, 4) !== sale.end.slice(0, 4)) return sale.start + "~" + sale.end;
  if (sale.start === sale.end) return shortDate(sale.start);
  if (sale.start.slice(0, 7) === sale.end.slice(0, 7)) {
    return shortDate(sale.start) + "~" + Number(sale.end.slice(8, 10));
  }
  return shortDate(sale.start) + "~" + shortDate(sale.end);
}

// 두 날짜 사이 며칠인지
function daysBetween(fromText, toText) {
  return Math.round((parseDate(toText) - parseDate(fromText)) / 86400000);
}


// ----- 찾기 화면 · 1년 달력 막대 -----

// 세일이 걸쳐 있는 해들
function saleYears(list) {
  const years = [];
  list.forEach(function (sale) {
    for (let y = Number(sale.start.slice(0, 4)); y <= Number(sale.end.slice(0, 4)); y++) {
      if (years.indexOf(y) === -1) years.push(y);
    }
  });
  return years.sort(function (a, b) {
    return a - b;
  });
}

// 처음 보여 줄 해: 올해에 세일이 있으면 올해, 없으면 앞으로 가장 가까운 해
function defaultCalendarYear(list) {
  const thisYear = new Date().getFullYear();
  const years = saleYears(list);
  if (years.length === 0 || years.indexOf(thisYear) !== -1) return thisYear;
  const later = years.filter(function (y) {
    return y > thisYear;
  });
  return later.length > 0 ? later[0] : years[years.length - 1];
}

// 지금 하는 세일, 없으면 다음 세일을 한 줄로
function renderNextSale(list) {
  const today = todayString(); // app.js
  const now = list.filter(function (sale) {
    return sale.start <= today && today <= sale.end;
  });
  if (now.length > 0) {
    saleNextNote.textContent = "지금 진행 중: " + now.map(function (sale) {
      return sale.name + " (" + sale.status + ", ~" + shortDate(sale.end) + ")";
    }).join(", ");
    return;
  }
  const next = list.filter(function (sale) {
    return sale.start > today;
  })[0];
  saleNextNote.textContent = next
    ? "다음 세일: " + next.name + " " + saleRangeText(next) + " (" + next.status + ") · D-" + daysBetween(today, next.start)
    : "앞으로 예정된 세일이 없어요. 설정에서 추가할 수 있어요.";
}

// 한 달 안에 들어가는 부분들. 겹치는 세일은 아래 줄로 내려 보냄
function monthSegments(list, year, month) {
  const first = year + "-" + String(month).padStart(2, "0") + "-01";
  const last = first.slice(0, 8) + String(daysInMonth(year, month)).padStart(2, "0");
  const segments = list.filter(function (sale) {
    return sale.start <= last && sale.end >= first;
  }).map(function (sale) {
    return {
      sale: sale,
      from: Number((sale.start < first ? first : sale.start).slice(8, 10)),
      to: Number((sale.end > last ? last : sale.end).slice(8, 10)),
    };
  });

  const laneEnds = []; // 줄마다 마지막 막대가 끝나는 날
  segments.forEach(function (segment) {
    let lane = laneEnds.findIndex(function (end) {
      return end < segment.from;
    });
    if (lane === -1) {
      lane = laneEnds.length;
      laneEnds.push(0);
    }
    laneEnds[lane] = segment.to;
    segment.lane = lane;
  });
  return { segments: segments, lanes: Math.max(laneEnds.length, 1) };
}

function renderSaleCalendar() {
  const list = sortSales(loadSales());
  if (calendarYear === null) calendarYear = defaultCalendarYear(list);
  saleYearLabel.textContent = calendarYear + "년";
  renderNextSale(list);

  // 세일이 있는 해 ~ 올해 사이에서만 앞뒤로 넘길 수 있게
  const years = saleYears(list).concat([new Date().getFullYear()]);
  salePrevButton.disabled = calendarYear <= Math.min.apply(null, years);
  saleNextButton.disabled = calendarYear >= Math.max.apply(null, years);

  const today = todayString();
  saleCalendar.innerHTML = "";
  let shown = 0;

  for (let month = 1; month <= 12; month++) {
    const result = monthSegments(list, calendarYear, month);
    shown += result.segments.length;

    const li = document.createElement("li");
    li.className = "sale-month";

    const label = document.createElement("span");
    label.className = "sale-month-label";
    label.textContent = month + "월";
    li.appendChild(label);

    // 막대 칸: 31일을 같은 폭으로 나눠서 날짜가 위아래 달과 줄이 맞게
    const track = document.createElement("div");
    track.className = "sale-track";
    track.setAttribute("aria-hidden", "true"); // 화면 읽기 프로그램은 아래 글 목록을 읽음
    track.style.height = (result.lanes * 14 + 4) + "px";

    const days = document.createElement("div");
    days.className = "sale-track-days"; // 그 달에 있는 날만큼 옅은 바탕
    days.style.width = (daysInMonth(calendarYear, month) / 31 * 100) + "%";
    track.appendChild(days);

    result.segments.forEach(function (segment) {
      const bar = document.createElement("div");
      bar.className = "sale-bar" + (segment.sale.status === "확정" ? " is-confirmed" : " is-expected");
      bar.style.left = ((segment.from - 1) / 31 * 100) + "%";
      bar.style.width = ((segment.to - segment.from + 1) / 31 * 100) + "%";
      bar.style.top = (2 + segment.lane * 14) + "px";
      bar.title = segment.sale.name + " " + saleRangeText(segment.sale) + " (" + segment.sale.status + ")";
      track.appendChild(bar);
    });

    // 오늘 표시 (검정 세로줄)
    if (today.slice(0, 7) === calendarYear + "-" + String(month).padStart(2, "0")) {
      const mark = document.createElement("div");
      mark.className = "sale-today";
      mark.style.left = ((Number(today.slice(8, 10)) - 0.5) / 31 * 100) + "%";
      track.appendChild(mark);
    }
    li.appendChild(track);

    // 막대 아래에 세일 이름과 날짜를 글로
    const names = document.createElement("p");
    names.className = "sale-month-names";
    if (result.segments.length === 0) {
      names.textContent = "세일 없음";
      names.classList.add("is-empty");
    }
    result.segments.forEach(function (segment) {
      const item = document.createElement("span");
      item.className = "sale-name-item";
      item.textContent = segment.sale.name + " " + saleRangeText(segment.sale) + " ";
      const tag = document.createElement("span");
      tag.className = "sale-status" + (segment.sale.status === "확정" ? " is-confirmed" : "");
      tag.textContent = segment.sale.status;
      item.appendChild(tag);
      names.appendChild(item);
    });
    li.appendChild(names);

    saleCalendar.appendChild(li);
  }

  document.getElementById("sale-empty-note").hidden = shown > 0;
}

salePrevButton.addEventListener("click", function () {
  calendarYear--;
  renderSaleCalendar();
});

saleNextButton.addEventListener("click", function () {
  calendarYear++;
  renderSaleCalendar();
});


// ----- 설정 화면 · 세일 목록 -----

function renderSaleSettings() {
  const list = sortSales(loadSales());
  document.getElementById("count-sales").textContent = list.length;
  saleList.innerHTML = "";

  if (list.length === 0) {
    const li = document.createElement("li");
    li.className = "empty";
    li.textContent = "세일이 없어요. 아래에서 추가해 주세요.";
    saleList.appendChild(li);
  }

  list.forEach(function (sale) {
    const li = document.createElement("li");
    li.className = "seller-item sale-item" + (sale.id === editingSaleId ? " is-editing" : "");

    const text = document.createElement("div");
    text.className = "seller-name";
    const title = document.createElement("strong");
    title.textContent = sale.name;
    text.appendChild(title);
    const tag = document.createElement("span");
    tag.className = "sale-status" + (sale.status === "확정" ? " is-confirmed" : "");
    tag.textContent = sale.status;
    text.appendChild(tag);
    const detail = document.createElement("span");
    detail.className = "sale-item-detail";
    detail.textContent = (sale.store ? sale.store + " · " : "") + sale.start + " ~ " + sale.end;
    text.appendChild(detail);
    li.appendChild(text);

    const editButton = document.createElement("button");
    editButton.type = "button";
    editButton.className = "remove-button";
    editButton.textContent = "고치기";
    editButton.setAttribute("aria-label", sale.name + " " + sale.start + " 고치기");
    editButton.addEventListener("click", function () {
      startEditSale(sale.id);
    });
    li.appendChild(editButton);

    const removeButton = document.createElement("button");
    removeButton.type = "button";
    removeButton.className = "remove-button";
    removeButton.textContent = "빼기";
    removeButton.setAttribute("aria-label", sale.name + " " + sale.start + " 빼기");
    removeButton.addEventListener("click", function () {
      removeSale(sale.id);
    });
    li.appendChild(removeButton);

    saleList.appendChild(li);
  });
}

// 세일 목록이 바뀌면 설정 목록과 달력을 함께 다시 그림
function refreshSales() {
  renderSaleSettings();
  renderSaleCalendar();
  restockHooks.render(); // "오늘" 화면의 소진 카드 (세일 안내가 바뀔 수 있음)
}

// 입력 칸을 "새 세일 추가" 상태로
function resetSaleForm() {
  editingSaleId = null;
  saleForm.reset();
  saleFormTitle.textContent = "새 세일 추가";
  saleSubmitButton.textContent = "세일 추가";
  saleCancelButton.hidden = true;
}

function startEditSale(id) {
  const sale = loadSales().find(function (s) {
    return s.id === id;
  });
  if (!sale) return;
  editingSaleId = id;
  const f = saleForm.elements;
  f.name.value = sale.name;
  f.store.value = sale.store;
  f.start.value = sale.start;
  f.end.value = sale.end;
  f.status.value = sale.status;
  saleFormTitle.textContent = "세일 고치기: " + sale.name + " " + saleRangeText(sale);
  saleSubmitButton.textContent = "고친 내용 저장";
  saleCancelButton.hidden = false;
  saleNote.textContent = "";
  renderSaleSettings(); // 고치는 중인 줄 표시
  saleFormTitle.scrollIntoView({ behavior: "smooth", block: "start" });
  f.name.focus({ preventScroll: true });
}

function removeSale(id) {
  const list = loadSales();
  const sale = list.find(function (s) {
    return s.id === id;
  });
  if (!sale) return;
  if (!confirm("'" + sale.name + " " + saleRangeText(sale) + "'을(를) 뺄까요?")) return;
  saveSales(list.filter(function (s) {
    return s.id !== id;
  }));
  if (editingSaleId === id) resetSaleForm();
  refreshSales();
  saleNote.textContent = "'" + sale.name + " " + saleRangeText(sale) + "'을(를) 뺐어요.";
}

// "세일 추가" / "고친 내용 저장" 버튼
saleForm.addEventListener("submit", function (event) {
  event.preventDefault();
  const f = saleForm.elements;
  const sale = {
    id: editingSaleId || "sale-" + makeId(), // makeId: app.js
    name: f.name.value.trim(),
    store: f.store.value.trim(),
    start: f.start.value,
    end: f.end.value,
    status: SALE_STATUSES.indexOf(f.status.value) !== -1 ? f.status.value : "예상",
  };

  if (!sale.name) {
    saleNote.textContent = "세일 이름을 적어 주세요.";
    f.name.focus();
    return;
  }
  if (!isSaleDate(sale.start) || !isSaleDate(sale.end)) {
    saleNote.textContent = "시작일과 끝일을 골라 주세요.";
    return;
  }
  if (sale.start > sale.end) {
    saleNote.textContent = "끝일이 시작일보다 빨라요. 날짜를 확인해 주세요.";
    f.end.focus();
    return;
  }

  const list = loadSales();
  const index = list.findIndex(function (s) {
    return s.id === sale.id;
  });
  if (index === -1) list.push(sale);
  else list[index] = sale;
  saveSales(list);

  const wasEditing = editingSaleId !== null;
  resetSaleForm();
  calendarYear = Number(sale.start.slice(0, 4)); // 달력을 그 세일이 있는 해로
  refreshSales();
  saleNote.textContent = "'" + sale.name + " " + saleRangeText(sale) + "'을(를) " +
    (wasEditing ? "고쳤어요." : "추가했어요.") + " 찾기 → 세일 일정에서 볼 수 있어요.";
});

// "취소" 버튼 (고치기 그만두기)
saleCancelButton.addEventListener("click", function () {
  resetSaleForm();
  renderSaleSettings();
  saleNote.textContent = "";
});

// "처음 목록으로" 버튼
document.getElementById("sale-reset-button").addEventListener("click", function () {
  if (!confirm("세일 일정을 처음 목록(2027년 예상 일정)으로 되돌릴까요? 고친 날짜와 직접 추가한 세일은 사라져요.")) return;
  saveSales(cleanSales(DEFAULT_SALES));
  resetSaleForm();
  calendarYear = null;
  refreshSales();
  saleNote.textContent = "처음 목록으로 되돌렸어요.";
});

refreshSales();
