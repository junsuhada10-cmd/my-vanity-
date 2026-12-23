// ===== 기기 연동 알림 =====
// 기록이 바뀔 때마다 여기 있는 함수를 부른다.
// 처음엔 아무 일도 안 하는 빈 함수이고, 뒤에 읽히는 sync.js(기기 연동)가 진짜 일을 하는 함수로 바꿔 끼운다.
const syncHooks = {
  dataChanged: function () {}, // 화장품·루틴·체크·시술·날씨 설정·공식 판매처·세일 일정이 바뀜
  photoSaved: function (id) {}, // 사진을 새로 넣거나 고침
  photoDeleted: function (id) {}, // 사진을 지움
};

// ===== "오늘" 화면의 소진 알림 카드 =====
// 제품·세일 일정이 바뀌거나 "오늘" 화면을 다시 그릴 때 부른다.
// 처음엔 빈 함수이고, 뒤에 읽히는 restock.js가 진짜 카드를 그리는 함수로 바꿔 끼운다.
const restockHooks = {
  render: function () {},
};


// ===== 탭 바꾸기 =====
// 아래 탭을 누르면 그 탭에 맞는 화면만 보이고, 나머지 화면은 숨긴다.

const tabs = document.querySelectorAll(".tab");
const screens = document.querySelectorAll(".screen");

function showScreen(screenId) {
  // 1) 화면: 고른 것만 보이고 나머지는 숨김
  screens.forEach(function (screen) {
    screen.hidden = screen.id !== screenId;
  });

  // 2) 탭: 고른 탭만 민트색으로 표시
  tabs.forEach(function (tab) {
    const isActive = tab.dataset.screen === screenId;
    tab.classList.toggle("is-active", isActive);
    if (isActive) {
      tab.setAttribute("aria-current", "page");
    } else {
      tab.removeAttribute("aria-current");
    }
  });

  // 설정 화면이면 톱니바퀴를 민트로 (아래 탭은 모두 꺼진 상태)
  const settingsButton = document.getElementById("settings-button");
  const isSettings = screenId === "screen-settings";
  settingsButton.classList.toggle("is-active", isSettings);
  if (isSettings) {
    settingsButton.setAttribute("aria-current", "page");
  } else {
    settingsButton.removeAttribute("aria-current");
  }

  // 3) 새 화면은 맨 위부터 보이게
  window.scrollTo(0, 0);

  // 4) "오늘" 화면은 열 때마다 오늘로 돌아가서 다시 그림 (날짜가 바뀌었을 수도 있으니)
  if (screenId === "screen-today") {
    previewDayKey = null;
    renderToday();
    refreshWeather(false); // 날씨가 30분보다 오래됐으면 새로 받아 옴
  }

  // 5) "찾기" 화면은 열 때마다 제품 목록을 새로 채움 (analysis.js, price.js)
  if (screenId === "screen-search") {
    refreshAnalysisScreen();
    refreshPriceScreen();
  }
}

tabs.forEach(function (tab) {
  tab.addEventListener("click", function () {
    showScreen(tab.dataset.screen);
  });
});


// =====================================================
// ===== 내 화장품 =====
// =====================================================
// 화장품 목록을 브라우저 저장소(localStorage)에 저장하고,
// "지금 쓰는 중"과 "예전에 쓴 것"으로 나눠 보여 준다.

// 브라우저 저장소에 저장할 때 쓰는 이름표
const PRODUCTS_KEY = "myVanity.products";

// 상태 값 → 화면에 보일 글자
const STATUS_LABELS = {
  using: "사용 중",
  finished: "다 씀",
  stopped: "중단",
};

// 화면에서 쓸 요소들 찾아 두기
const addProductButton = document.getElementById("add-product-button");
const listCurrent = document.getElementById("list-current");
const listPast = document.getElementById("list-past");
const countCurrent = document.getElementById("count-current");
const countPast = document.getElementById("count-past");
const productDialog = document.getElementById("product-dialog");
const productForm = document.getElementById("product-form");
const productDialogTitle = document.getElementById("product-dialog-title");
const cancelButton = document.getElementById("cancel-button");
const deleteButton = document.getElementById("delete-button");

// 지금 수정 중인 제품의 id (새로 추가할 때는 null)
let editingId = null;

// "종류" 선택 칸 채우기: order.js의 목록 + 맨 끝에 "기타"
function fillCategoryOptions() {
  const select = productForm.elements.category;
  select.innerHTML = "";
  CATEGORY_ORDER.concat(["기타"]).forEach(function (category) {
    const option = document.createElement("option");
    option.value = category;
    option.textContent = category;
    select.appendChild(option);
  });
}

fillCategoryOptions();


// ----- 저장소에서 읽고 쓰기 -----

function loadProducts() {
  try {
    const saved = localStorage.getItem(PRODUCTS_KEY);
    const list = saved ? JSON.parse(saved) : [];
    return Array.isArray(list) ? list : [];
  } catch (error) {
    // 저장된 내용이 깨져 있으면 빈 목록으로 시작
    return [];
  }
}

function saveProducts(list) {
  localStorage.setItem(PRODUCTS_KEY, JSON.stringify(list));
  syncHooks.dataChanged();
}

// 제품마다 겹치지 않는 번호 만들기
function makeId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}


// ----- 목록 그리기 -----

// 25000 → "25,000원"
function formatPrice(price) {
  return Number(price).toLocaleString("ko-KR") + "원";
}


// ----- 날짜 계산 -----

// 오늘 날짜를 "2026-12-19" 형식으로
function todayString() {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return now.getFullYear() + "-" + month + "-" + day;
}

// "2026-12-19" → 날짜 (우리나라 시간 기준)
function parseDate(text) {
  const parts = text.split("-");
  return new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
}

// 시작일부터 끝 날까지 며칠인지 (시작일 = 1일째)
function countDays(startText, endText) {
  const oneDay = 24 * 60 * 60 * 1000;
  const diff = Math.round((parseDate(endText) - parseDate(startText)) / oneDay);
  return diff + 1;
}

// 카드에 보일 "며칠째" 글자. 시작일이 없으면 빈 글자
function daysText(product) {
  if (!product.startDate) return "";

  if (product.status === "using") {
    const days = countDays(product.startDate, todayString());
    if (days < 1) return "아직 시작 전";
    return days + "일째 쓰는 중";
  }

  // 예전 제품: 종료일이 있어야 계산할 수 있음
  if (!product.endDate) return "";
  const total = countDays(product.startDate, product.endDate);
  if (total < 1) return "";
  return "총 " + total + "일 사용";
}


// ----- 예상 소진일 -----
// 1) 같은 종류를 "다 씀"으로 끝낸 예전 기록이 있으면 → 실제로 쓴 기간(시작일~종료일)의 평균
// 2) 없으면 → 제품에 적은 "보통 몇 주 쓰는지"
// 기간은 "며칠째 쓰는 중"과 같은 방식으로 센다 (시작일 = 1일째). 예상 소진일 = 그 기간의 마지막 날.
//   예: 12월 1일 시작 + 보통 1주(7일) → 12월 7일
// 둘 다 없거나 시작일이 없으면 계산하지 않는다.
// ("중단"한 제품은 다 쓰기 전에 그만둔 것이라 평균에 넣지 않음. "기타"는 여러 가지가 섞여 있어서 평균을 내지 않음)

// 같은 종류를 다 쓴 기록들의 사용 일수 (제품 카드의 "총 ○일 사용"과 같은 숫자). 예: [51, 61]
function pastUsageDays(category, products) {
  if (!category || category === "기타") return [];
  return products.filter(function (p) {
    return p.status === "finished" && p.category === category && p.startDate && p.endDate;
  }).map(function (p) {
    return countDays(p.startDate, p.endDate);
  }).filter(function (days) {
    return days >= 2; // 시작일과 종료일이 같거나 뒤바뀐 기록은 뺌
  });
}

// 예상 소진일 정보. 계산할 수 없으면 null
//   { date: "2027-01-11", days: 42, basis: "같은 종류 3개 평균 42일" }
function usageEstimate(product, products) {
  if (product.status !== "using" || !product.startDate) return null;
  const past = pastUsageDays(product.category, products || loadProducts());
  let days;
  let basis;
  if (past.length > 0) {
    days = Math.round(past.reduce(function (sum, d) {
      return sum + d;
    }, 0) / past.length);
    basis = "같은 종류 " + past.length + "개 평균 " + days + "일";
  } else if (Number(product.usualWeeks) > 0) {
    days = Math.round(Number(product.usualWeeks) * 7);
    basis = "보통 " + product.usualWeeks + "주";
  } else {
    return null;
  }
  return { date: addDays(product.startDate, days - 1), days: days, basis: basis };
}

// 제품 한 개를 카드로 만들기 (allProducts: 예상 소진일 평균을 낼 전체 제품 목록)
function makeProductItem(product, allProducts) {
  const li = document.createElement("li");
  const button = document.createElement("button");
  button.type = "button";
  button.className = "product-item";

  // 첫 줄: 제품명
  const name = document.createElement("span");
  name.className = "product-name";
  name.textContent = product.name;

  // 둘째 줄: 브랜드 · 종류 · 용량 · 가격
  const infoParts = [];
  if (product.brand) infoParts.push(product.brand);
  if (product.category) infoParts.push(product.category);
  if (product.volume !== "") infoParts.push(product.volume + "ml");
  if (product.price !== "") infoParts.push(formatPrice(product.price));
  const info = document.createElement("span");
  info.className = "product-info";
  info.textContent = infoParts.join(" · ");

  // 셋째 줄: 시작일 ~ 종료일 · (예전 것이면) 상태
  const dateParts = [];
  if (product.status === "using") {
    if (product.startDate) dateParts.push(product.startDate + " 시작");
  } else {
    if (product.startDate || product.endDate) {
      dateParts.push((product.startDate || "?") + " ~ " + (product.endDate || "?"));
    }
    dateParts.push(STATUS_LABELS[product.status]);
  }
  const dates = document.createElement("span");
  dates.className = "product-info";
  dates.textContent = dateParts.join(" · ");

  // 넷째 줄: 며칠째 쓰는 중 / 총 며칠 사용
  const days = document.createElement("span");
  days.className = "product-days";
  days.textContent = daysText(product);

  // 다섯째 줄 (쓰는 중인 제품): 예상 소진일과 어떻게 계산했는지
  const estimate = usageEstimate(product, allProducts);
  const runOut = document.createElement("span");
  runOut.className = "product-info";
  if (estimate) runOut.textContent = "예상 소진 " + estimate.date + " (" + estimate.basis + ")";

  button.appendChild(name);
  if (infoParts.length) button.appendChild(info);
  if (dateParts.length) button.appendChild(dates);
  if (days.textContent) button.appendChild(days);
  if (estimate) button.appendChild(runOut);

  // 누르면 수정 창 열기
  button.addEventListener("click", function () {
    openForm(product);
  });

  const row = document.createElement("div");
  row.className = "product-row";
  row.appendChild(button);

  // 지금 쓰는 제품에만 "다 썼어요" 버튼
  if (product.status === "using") {
    const finishButton = document.createElement("button");
    finishButton.type = "button";
    finishButton.className = "finish-button";
    finishButton.textContent = "다 썼어요";
    finishButton.setAttribute("aria-label", product.name + " 다 썼어요");
    finishButton.addEventListener("click", function () {
      finishProduct(product.id);
    });
    row.appendChild(finishButton);
  }

  li.appendChild(row);
  return li;
}

// "다 썼어요": 상태를 "다 씀"으로, 종료일을 오늘로
function finishProduct(id) {
  const products = loadProducts();
  const product = products.find(function (p) {
    return p.id === id;
  });
  if (!product) return;
  product.status = "finished";
  product.endDate = todayString();
  saveProducts(products);
  renderProducts();
}

// 한 칸(목록)을 채우기. 비었으면 안내 문구
function fillList(listElement, products, emptyText, allProducts) {
  listElement.innerHTML = "";
  if (products.length === 0) {
    const li = document.createElement("li");
    li.className = "empty";
    li.textContent = emptyText;
    listElement.appendChild(li);
    return;
  }
  products.forEach(function (product) {
    listElement.appendChild(makeProductItem(product, allProducts));
  });
}

function renderProducts() {
  // 최근에 등록한 것이 위로
  const products = loadProducts().sort(function (a, b) {
    return b.createdAt - a.createdAt;
  });

  const current = products.filter(function (p) {
    return p.status === "using";
  });
  const past = products.filter(function (p) {
    return p.status !== "using";
  });

  fillList(listCurrent, current, "지금 쓰는 화장품이 없어요. + 버튼으로 추가해 보세요.", products);
  fillList(listPast, past, "예전에 쓴 화장품이 없어요.", products);

  countCurrent.textContent = current.length;
  countPast.textContent = past.length;

  // 제품이 바뀌면(다 씀, 삭제, 종류 변경 등) 루틴 화면도 다시 그림
  renderRoutines();
}


// ----- 추가·수정 창 -----

// product가 없으면 "추가", 있으면 "수정"
function openForm(product) {
  productForm.reset();
  fillCategoryOptions(); // 지난번에 붙인 "예전 종류" 칸을 지우고 새로 채움

  // 예전에 저장한 종류(예: "앰플")가 지금 목록에 없으면
  // 그 값이 사라지지 않게 선택 칸에 잠깐 붙여 둠
  if (product && product.category && !CATEGORY_ORDER.concat(["기타"]).includes(product.category)) {
    const option = document.createElement("option");
    option.value = product.category;
    option.textContent = product.category + " (예전 종류 · 새로 골라 주세요)";
    productForm.elements.category.appendChild(option);
  }

  if (product) {
    editingId = product.id;
    productDialogTitle.textContent = "제품 수정";
    productForm.elements.name.value = product.name;
    productForm.elements.brand.value = product.brand;
    productForm.elements.category.value = product.category;
    productForm.elements.volume.value = product.volume;
    productForm.elements.store.value = product.store;
    productForm.elements.price.value = product.price;
    productForm.elements.startDate.value = product.startDate;
    productForm.elements.usualWeeks.value = product.usualWeeks || "";
    productForm.elements.endDate.value = product.endDate || "";
    productForm.elements.status.value = product.status;
    deleteButton.hidden = false;
  } else {
    editingId = null;
    productDialogTitle.textContent = "제품 추가";
    productForm.elements.status.value = "using";
    deleteButton.hidden = true;
  }

  // 저장한 성분 분석이 있는 제품이면 "성분 분석 보기" 버튼을 보여 줌 (analysis.js)
  productAnalysisButton.hidden = !analysisOf(product);
  // 저장한 AI 요약이 있으면 "AI 요약 보기" 버튼도 (ai-summary.js)
  productAiButton.hidden = !aiSummaryOf(product);

  productDialog.showModal();
}

// 저장 버튼
productForm.addEventListener("submit", function (event) {
  event.preventDefault();

  const f = productForm.elements;
  const name = f.name.value.trim();
  if (!name) {
    // 띄어쓰기만 넣은 경우
    f.name.value = "";
    f.name.focus();
    return;
  }

  const products = loadProducts();
  const data = {
    name: name,
    brand: f.brand.value.trim(),
    category: f.category.value,
    volume: f.volume.value,
    store: f.store.value.trim(),
    price: f.price.value,
    startDate: f.startDate.value, // 2026-12-19 형식
    usualWeeks: f.usualWeeks.value, // 보통 몇 주 쓰는지 (비우면 "")
    endDate: f.endDate.value,
    status: f.status.value,
  };

  if (data.status === "using") {
    // 다시 "사용 중"으로 바꾸면 종료일은 지움
    data.endDate = "";
  } else if (!data.endDate) {
    // "다 씀"·"중단"인데 종료일이 비어 있으면 오늘로
    data.endDate = todayString();
  }

  if (editingId) {
    // 수정: 같은 id의 제품을 새 내용으로 바꿈
    const index = products.findIndex(function (p) {
      return p.id === editingId;
    });
    if (index !== -1) {
      products[index] = Object.assign({}, products[index], data);
    }
  } else {
    // 추가: 새 id를 붙여 목록에 넣음
    data.id = makeId();
    data.createdAt = Date.now();
    products.push(data);
  }

  saveProducts(products);
  renderProducts();
  productDialog.close();
});

// 취소 버튼
cancelButton.addEventListener("click", function () {
  productDialog.close();
});

// 삭제 버튼
deleteButton.addEventListener("click", function () {
  const name = productForm.elements.name.value || "이 제품";
  if (!confirm("'" + name + "'을(를) 삭제할까요? 되돌릴 수 없어요.")) {
    return;
  }
  const products = loadProducts().filter(function (p) {
    return p.id !== editingId;
  });
  saveProducts(products);
  renderProducts();
  productDialog.close();
});

// + 버튼
addProductButton.addEventListener("click", function () {
  openForm(null);
});


// =====================================================
// ===== 루틴 =====
// =====================================================
// 이름 붙은 루틴(예: 기본 저녁, 각질 케어 저녁)을 여러 개 만들고,
// 주간 표에서 요일마다 아침 루틴 1개·저녁 루틴 1개를 고른다.
// 정렬 순서와 아침/저녁 제한은 order.js에 있다.

// 루틴 목록 저장 이름표
// 저장 모양: [{ id, name, time: "morning" 또는 "evening",
//   season: "summer"(여름용) | "winter"(겨울용) | "all"(사계절) | ""(꼬리표 없음),
//   steps: [제품 id, ...], createdAt }, ...]
const ROUTINE_LIST_KEY = "myVanity.routineList";

// 계절 꼬리표 → 화면 글자 ("오늘" 화면이 날씨를 보고 이 꼬리표의 루틴을 골라 줌)
const SEASON_LABELS = {
  summer: "여름용",
  winter: "겨울용",
  all: "사계절",
};

// 주간 표 저장 이름표
// 저장 모양: { mon: { morning: 루틴 id 또는 "", evening: 루틴 id 또는 "" }, tue: ..., sun: ... }
const WEEK_PLAN_KEY = "myVanity.weekPlan";

// 예전(아침 1개·저녁 1개만 있던 때) 저장 이름표. 처음 한 번 옮길 때만 읽음
const OLD_ROUTINES_KEY = "myVanity.routines";

const TIME_LABELS = {
  morning: "아침",
  evening: "저녁",
};
const TIMES = ["morning", "evening"];

// 요일: 저장용 이름표와 화면 글자 (월요일부터)
const DAYS = [
  { key: "mon", label: "월" },
  { key: "tue", label: "화" },
  { key: "wed", label: "수" },
  { key: "thu", label: "목" },
  { key: "fri", label: "금" },
  { key: "sat", label: "토" },
  { key: "sun", label: "일" },
];

// 화면에서 쓸 요소들 찾아 두기
const weekBody = document.getElementById("week-body");
const addRoutineButton = document.getElementById("add-routine-button");

const routineInfoDialog = document.getElementById("routine-info-dialog");
const routineInfoForm = document.getElementById("routine-info-form");
const routineInfoTitle = document.getElementById("routine-info-title");
const routineInfoCancel = document.getElementById("routine-info-cancel");

const routineDetailDialog = document.getElementById("routine-detail-dialog");
const routineDetailTitle = document.getElementById("routine-detail-title");
const detailSteps = document.getElementById("detail-steps");

const routineDialog = document.getElementById("routine-dialog");
const routineForm = document.getElementById("routine-form");
const routineDialogTitle = document.getElementById("routine-dialog-title");
const pickList = document.getElementById("pick-list");
const routineCancelButton = document.getElementById("routine-cancel-button");

// 지금 상세 창에 열려 있는 루틴 id (닫혀 있으면 null)
let detailRoutineId = null;
// 이름 창에서 고치고 있는 루틴 id (새로 만들 때는 null)
let infoEditingId = null;
// 제품 고르기 창에서 고르고 있는 루틴 id
let pickingRoutineId = null;


// ----- 저장소에서 읽고 쓰기 -----

function loadRoutineList() {
  try {
    const list = JSON.parse(localStorage.getItem(ROUTINE_LIST_KEY)) || [];
    if (!Array.isArray(list)) return [];
    return list.filter(function (r) {
      return r && r.id && TIMES.includes(r.time);
    }).map(function (r) {
      r.steps = Array.isArray(r.steps) ? r.steps : [];
      r.season = SEASON_LABELS[r.season] ? r.season : ""; // 꼬리표가 없던 예전 루틴은 "없음"
      return r;
    });
  } catch (error) {
    return [];
  }
}

function saveRoutineList(list) {
  localStorage.setItem(ROUTINE_LIST_KEY, JSON.stringify(list));
  syncHooks.dataChanged();
}

// 모든 칸이 "선택 안 함"인 주간 표
function emptyWeekPlan() {
  const plan = {};
  DAYS.forEach(function (day) {
    plan[day.key] = { morning: "", evening: "" };
  });
  return plan;
}

function loadWeekPlan() {
  const plan = emptyWeekPlan();
  try {
    const saved = JSON.parse(localStorage.getItem(WEEK_PLAN_KEY)) || {};
    DAYS.forEach(function (day) {
      const savedDay = saved[day.key] || {};
      TIMES.forEach(function (time) {
        if (typeof savedDay[time] === "string") plan[day.key][time] = savedDay[time];
      });
    });
  } catch (error) {
    // 깨져 있으면 빈 표로 시작
  }
  return plan;
}

function saveWeekPlan(plan) {
  localStorage.setItem(WEEK_PLAN_KEY, JSON.stringify(plan));
  syncHooks.dataChanged();
}

// 예전 모양(아침 1개·저녁 1개)을 새 모양으로 한 번만 옮기기
// "기본 아침"·"기본 저녁" 루틴을 만들고 월~일 전부에 지정한다.
// 예전 저장 내용은 혹시 몰라 지우지 않고 그대로 둔다.
function migrateOldRoutines() {
  if (localStorage.getItem(ROUTINE_LIST_KEY) !== null) return; // 이미 옮겼음

  let old = null;
  try {
    old = JSON.parse(localStorage.getItem(OLD_ROUTINES_KEY));
  } catch (error) {
    old = null;
  }
  if (!old) return; // 예전 루틴이 없으면 빈 목록으로 시작

  const now = Date.now();
  const morning = {
    id: makeId(),
    name: "기본 아침",
    time: "morning",
    steps: Array.isArray(old.morning) ? old.morning : [],
    createdAt: now,
  };
  const evening = {
    id: makeId(),
    name: "기본 저녁",
    time: "evening",
    steps: Array.isArray(old.evening) ? old.evening : [],
    createdAt: now + 1,
  };
  saveRoutineList([morning, evening]);

  const plan = emptyWeekPlan();
  DAYS.forEach(function (day) {
    plan[day.key].morning = morning.id;
    plan[day.key].evening = evening.id;
  });
  saveWeekPlan(plan);
}

function findRoutine(list, id) {
  return list.find(function (r) {
    return r.id === id;
  });
}

// 오늘 요일의 이름표 ("mon" ~ "sun")
function todayKey() {
  return ["sun", "mon", "tue", "wed", "thu", "fri", "sat"][new Date().getDay()];
}


// ----- 순서와 제한 (order.js 표 사용) -----

// 종류가 순서 표(order.js)에서 몇 번째 단계인지. 같은 줄이면 같은 번호, 표에 없으면 맨 뒤
function categoryRank(category) {
  const name = OLD_CATEGORY_NAMES[category] || category; // 예전 이름(예: "앰플")도 알아봄
  const index = ROUTINE_STEPS.findIndex(function (step) {
    return step.includes(name);
  });
  return index === -1 ? ROUTINE_STEPS.length : index;
}

// 두 제품이 같은 단계인지 (같은 단계끼리만 화살표로 순서를 바꿀 수 있음)
function sameStep(a, b) {
  return categoryRank(a.category) === categoryRank(b.category);
}

// 종류 순서대로 정렬 (같은 종류끼리는 원래 순서 유지)
function sortByCategory(products) {
  return products.slice().sort(function (a, b) {
    return categoryRank(a.category) - categoryRank(b.category);
  });
}

// 이 시간대에 넣을 수 없는 제품이면 이유를, 넣을 수 있으면 빈 글자를 돌려줌
function notAllowedReason(product, time) {
  if (time === "morning" && EVENING_ONLY.includes(product.category)) {
    return product.category + " · 저녁에만 쓸 수 있어요";
  }
  if (time === "evening" && MORNING_ONLY.includes(product.category)) {
    return product.category + " · 아침에만 쓸 수 있어요";
  }
  return "";
}

// "지금 쓰는 중"인 제품만
function currentProducts() {
  return loadProducts().filter(function (p) {
    return p.status === "using";
  });
}

// 루틴에 보여 줄 제품 목록 (정렬됨)
// 다 썼거나 지웠거나, 종류가 바뀌어 이 시간대에 못 쓰게 된 제품은 빠짐
function routineProducts(routine) {
  const products = currentProducts();
  const picked = [];
  routine.steps.forEach(function (id) {
    const product = products.find(function (p) {
      return p.id === id;
    });
    if (product && !notAllowedReason(product, routine.time)) {
      picked.push(product);
    }
  });
  return sortByCategory(picked);
}

// 주간 표에서 이 루틴이 지정된 요일 글자들 (예: ["월", "수"])
function daysOfRoutine(routine, plan) {
  return DAYS.filter(function (day) {
    return plan[day.key][routine.time] === routine.id;
  }).map(function (day) {
    return day.label;
  });
}


// ----- 루틴 단계 (상세 창 안) -----

// 화살표 버튼 하나 만들기 (direction: -1 = 위로, 1 = 아래로)
function makeMoveButton(product, routineId, direction, enabled) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "move-button";
  button.textContent = direction === -1 ? "↑" : "↓";
  button.disabled = !enabled;
  button.setAttribute(
    "aria-label",
    product.name + " " + (direction === -1 ? "위로" : "아래로") + " 옮기기"
  );
  button.addEventListener("click", function () {
    moveInRoutine(routineId, product.id, direction);
  });
  return button;
}

// products: 화면에 보이는 순서대로 정렬된 목록, index: 이 제품의 위치
function makeStepItem(products, index, routine) {
  const product = products[index];
  const stepNumber = index + 1;

  // 바로 위·아래 제품이 같은 단계일 때만 그쪽으로 옮길 수 있음 (예: 세럼 ↔ 앰플)
  const before = products[index - 1];
  const after = products[index + 1];
  const canMoveUp = Boolean(before) && sameStep(before, product);
  const canMoveDown = Boolean(after) && sameStep(after, product);

  const li = document.createElement("li");
  const row = document.createElement("div");
  row.className = "routine-step";

  const number = document.createElement("span");
  number.className = "step-number";
  number.textContent = stepNumber;

  const text = document.createElement("div");
  text.className = "step-text";
  const name = document.createElement("span");
  name.className = "product-name";
  name.textContent = product.name;
  const info = document.createElement("span");
  info.className = "product-info";
  info.textContent = [product.brand, product.category].filter(Boolean).join(" · ");
  text.appendChild(name);
  if (info.textContent) text.appendChild(info);

  const removeButton = document.createElement("button");
  removeButton.type = "button";
  removeButton.className = "remove-button";
  removeButton.textContent = "빼기";
  removeButton.setAttribute("aria-label", routine.name + "에서 " + product.name + " 빼기");
  removeButton.addEventListener("click", function () {
    removeFromRoutine(routine.id, product.id);
  });

  row.appendChild(number);
  row.appendChild(text);
  // 같은 종류가 두 개 이상일 때만 화살표를 보여 줌
  if (canMoveUp || canMoveDown) {
    row.appendChild(makeMoveButton(product, routine.id, -1, canMoveUp));
    row.appendChild(makeMoveButton(product, routine.id, 1, canMoveDown));
  }
  row.appendChild(removeButton);
  li.appendChild(row);
  return li;
}

// 같은 종류 안에서 순서 바꾸기 (direction: -1 = 위로, 1 = 아래로)
function moveInRoutine(routineId, id, direction) {
  const list = loadRoutineList();
  const routine = findRoutine(list, routineId);
  if (!routine) return;

  const shown = routineProducts(routine);
  const from = shown.findIndex(function (p) {
    return p.id === id;
  });
  const to = from + direction;

  // 맨 끝이거나 다른 단계와는 바꾸지 않음
  if (from === -1 || to < 0 || to >= shown.length) return;
  if (!sameStep(shown[from], shown[to])) return;

  // 두 제품 자리 바꾸기
  const temp = shown[from];
  shown[from] = shown[to];
  shown[to] = temp;

  // 화면 순서대로 저장. 지금 안 보이는 제품(다 쓴 것 등)은 뒤에 그대로 둠
  const shownIds = shown.map(function (p) {
    return p.id;
  });
  const hiddenIds = routine.steps.filter(function (savedId) {
    return !shownIds.includes(savedId);
  });
  routine.steps = shownIds.concat(hiddenIds);

  saveRoutineList(list);
  renderRoutines();
}

function removeFromRoutine(routineId, id) {
  const list = loadRoutineList();
  const routine = findRoutine(list, routineId);
  if (!routine) return;
  routine.steps = routine.steps.filter(function (savedId) {
    return savedId !== id;
  });
  saveRoutineList(list);
  renderRoutines();
}


// ----- 루틴 화면 그리기 -----

// 주간 표: 요일마다 아침·저녁 선택 상자
function renderWeekTable(list, plan) {
  const today = todayKey();
  weekBody.innerHTML = "";

  DAYS.forEach(function (day) {
    const tr = document.createElement("tr");
    if (day.key === today) tr.className = "is-today";

    const th = document.createElement("th");
    th.scope = "row";
    th.textContent = day.label;
    if (day.key === today) {
      const mark = document.createElement("span");
      mark.className = "today-mark";
      mark.textContent = "오늘";
      th.appendChild(mark);
    }
    tr.appendChild(th);

    TIMES.forEach(function (time) {
      const td = document.createElement("td");
      const select = document.createElement("select");
      select.setAttribute("aria-label", day.label + "요일 " + TIME_LABELS[time] + " 루틴");

      const none = document.createElement("option");
      none.value = "";
      none.textContent = "선택 안 함";
      select.appendChild(none);

      list.filter(function (r) {
        return r.time === time;
      }).forEach(function (routine) {
        const option = document.createElement("option");
        option.value = routine.id;
        option.textContent = routine.name;
        select.appendChild(option);
      });

      // 지워진 루틴을 가리키고 있으면 "선택 안 함"으로 보임
      const savedId = plan[day.key][time];
      select.value = findRoutine(list, savedId) ? savedId : "";

      // 고르면 바로 저장
      select.addEventListener("change", function () {
        const newPlan = loadWeekPlan();
        newPlan[day.key][time] = select.value;
        saveWeekPlan(newPlan);
        renderRoutines(); // 루틴 카드의 요일 표시도 바뀜
      });

      td.appendChild(select);
      tr.appendChild(td);
    });

    weekBody.appendChild(tr);
  });
}

// 루틴 카드 하나 (누르면 상세 창)
function makeRoutineItem(routine, plan) {
  const li = document.createElement("li");
  const button = document.createElement("button");
  button.type = "button";
  button.className = "product-item routine-card";

  const name = document.createElement("span");
  name.className = "product-name";
  name.textContent = routine.name;
  // 계절 꼬리표가 있으면 이름 옆에 작게
  if (routine.season) {
    const tag = document.createElement("span");
    tag.className = "season-tag";
    tag.textContent = SEASON_LABELS[routine.season];
    name.appendChild(tag);
  }

  const days = daysOfRoutine(routine, plan);
  const info = document.createElement("span");
  info.className = "product-info";
  info.textContent =
    "제품 " + routineProducts(routine).length + "개 · " +
    (days.length ? days.join("·") : "요일 지정 안 됨");

  button.appendChild(name);
  button.appendChild(info);
  button.addEventListener("click", function () {
    openDetail(routine.id);
  });

  li.appendChild(button);
  return li;
}

// 아침 루틴 목록, 저녁 루틴 목록
function renderRoutineList(list, plan) {
  TIMES.forEach(function (time) {
    const ul = document.getElementById("routines-" + time);
    const routines = list.filter(function (r) {
      return r.time === time;
    });
    ul.innerHTML = "";

    if (routines.length === 0) {
      const li = document.createElement("li");
      li.className = "empty";
      li.textContent = "아직 " + TIME_LABELS[time] + " 루틴이 없어요. 아래 '+ 새 루틴'으로 만들어 보세요.";
      ul.appendChild(li);
    } else {
      routines.forEach(function (routine) {
        ul.appendChild(makeRoutineItem(routine, plan));
      });
    }

    document.getElementById("count-" + time).textContent = routines.length;
  });
}

// 상세 창이 열려 있으면 그 안의 단계 목록을 다시 그림
function renderDetail(list) {
  if (!detailRoutineId) return;
  const routine = findRoutine(list, detailRoutineId);
  if (!routine) {
    routineDetailDialog.close();
    return;
  }

  routineDetailTitle.textContent = routine.name + " (" + TIME_LABELS[routine.time] +
    (routine.season ? " · " + SEASON_LABELS[routine.season] : "") + ")";

  const products = routineProducts(routine);
  detailSteps.innerHTML = "";
  if (products.length === 0) {
    const li = document.createElement("li");
    li.className = "empty";
    li.textContent = "아직 고른 제품이 없어요.";
    detailSteps.appendChild(li);
  } else {
    products.forEach(function (product, index) {
      detailSteps.appendChild(makeStepItem(products, index, routine));
    });
  }
}

function renderRoutines() {
  const list = loadRoutineList().sort(function (a, b) {
    return a.createdAt - b.createdAt; // 먼저 만든 루틴이 위로
  });
  const plan = loadWeekPlan();

  renderWeekTable(list, plan);
  renderRoutineList(list, plan);
  renderDetail(list);
  renderToday(); // 루틴이 바뀌면 "오늘" 화면도 다시 그림
}


// ----- 루틴 상세 창 -----

function openDetail(routineId) {
  detailRoutineId = routineId;
  renderDetail(loadRoutineList());
  routineDetailDialog.showModal();
}

// 닫기 버튼이든 Esc 키든, 창이 닫히면 "열린 루틴 없음"으로
routineDetailDialog.addEventListener("close", function () {
  detailRoutineId = null;
});

document.getElementById("detail-close-button").addEventListener("click", function () {
  routineDetailDialog.close();
});

document.getElementById("detail-pick-button").addEventListener("click", function () {
  openPicker(detailRoutineId);
});

document.getElementById("detail-rename-button").addEventListener("click", function () {
  const routine = findRoutine(loadRoutineList(), detailRoutineId);
  if (routine) openInfoForm(routine);
});

// 루틴 삭제: 목록에서 빼고, 주간 표에서 이 루틴이 있던 칸은 "선택 안 함"으로
document.getElementById("detail-delete-button").addEventListener("click", function () {
  const list = loadRoutineList();
  const routine = findRoutine(list, detailRoutineId);
  if (!routine) return;
  if (!confirm("'" + routine.name + "' 루틴을 삭제할까요? 되돌릴 수 없어요.")) return;

  saveRoutineList(list.filter(function (r) {
    return r.id !== routine.id;
  }));

  const plan = loadWeekPlan();
  DAYS.forEach(function (day) {
    TIMES.forEach(function (time) {
      if (plan[day.key][time] === routine.id) plan[day.key][time] = "";
    });
  });
  saveWeekPlan(plan);

  routineDetailDialog.close();
  renderRoutines();
});


// ----- 루틴 이름·시간대 창 -----

// routine이 없으면 "새 루틴", 있으면 "이름·시간대·계절 바꾸기"
function openInfoForm(routine) {
  routineInfoForm.reset();
  if (routine) {
    infoEditingId = routine.id;
    routineInfoTitle.textContent = "이름·시간대·계절 바꾸기";
    routineInfoForm.elements.name.value = routine.name;
    routineInfoForm.elements.time.value = routine.time;
    routineInfoForm.elements.season.value = routine.season;
  } else {
    infoEditingId = null;
    routineInfoTitle.textContent = "새 루틴";
    routineInfoForm.elements.time.value = "morning";
    routineInfoForm.elements.season.value = "";
  }
  routineInfoDialog.showModal();
}

routineInfoForm.addEventListener("submit", function (event) {
  event.preventDefault();

  const f = routineInfoForm.elements;
  const name = f.name.value.trim();
  if (!name) {
    // 띄어쓰기만 넣은 경우
    f.name.value = "";
    f.name.focus();
    return;
  }
  const time = f.time.value;
  const season = SEASON_LABELS[f.season.value] ? f.season.value : "";
  const list = loadRoutineList();

  if (infoEditingId) {
    // 고치기
    const routine = findRoutine(list, infoEditingId);
    if (routine) {
      const oldTime = routine.time;
      routine.name = name;
      routine.season = season;

      if (time !== oldTime) {
        routine.time = time;

        // 새 시간대에 못 쓰는 제품(예: 저녁→아침이면 각질케어)은 루틴에서 뺌
        const products = loadProducts();
        routine.steps = routine.steps.filter(function (id) {
          const product = products.find(function (p) {
            return p.id === id;
          });
          return !product || !notAllowedReason(product, time);
        });

        // 주간 표의 예전 시간대 칸에서 이 루틴을 비움
        const plan = loadWeekPlan();
        DAYS.forEach(function (day) {
          if (plan[day.key][oldTime] === routine.id) plan[day.key][oldTime] = "";
        });
        saveWeekPlan(plan);
      }
    }
    saveRoutineList(list);
    routineInfoDialog.close();
    renderRoutines();
  } else {
    // 새로 만들기: 저장하고 바로 상세 창을 열어 제품을 고를 수 있게
    const routine = {
      id: makeId(),
      name: name,
      time: time,
      season: season,
      steps: [],
      createdAt: Date.now(),
    };
    list.push(routine);
    saveRoutineList(list);
    routineInfoDialog.close();
    renderRoutines();
    openDetail(routine.id);
  }
});

routineInfoCancel.addEventListener("click", function () {
  routineInfoDialog.close();
});

addRoutineButton.addEventListener("click", function () {
  openInfoForm(null);
});


// ----- 제품 고르기 창 -----

function openPicker(routineId) {
  const routine = findRoutine(loadRoutineList(), routineId);
  if (!routine) return;
  pickingRoutineId = routineId;
  const time = routine.time;
  routineDialogTitle.textContent = routine.name + " 제품 고르기";

  const products = sortByCategory(currentProducts());
  pickList.innerHTML = "";

  if (products.length === 0) {
    const li = document.createElement("li");
    li.className = "empty";
    li.textContent = "지금 쓰는 중인 제품이 없어요. '내 화장품'에서 먼저 추가해 주세요.";
    pickList.appendChild(li);
  }

  products.forEach(function (product) {
    const reason = notAllowedReason(product, time);

    const li = document.createElement("li");
    const label = document.createElement("label");
    label.className = "pick-item";

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.value = product.id;
    checkbox.checked = !reason && routine.steps.includes(product.id);
    checkbox.disabled = Boolean(reason);
    if (reason) label.classList.add("is-disabled");

    const text = document.createElement("span");
    text.className = "step-text";
    const name = document.createElement("span");
    name.className = "product-name";
    name.textContent = product.name;
    const info = document.createElement("span");
    info.className = "product-info";
    // 못 넣는 제품은 이유를, 넣을 수 있는 제품은 브랜드·종류를 보여 줌
    info.textContent = reason || [product.brand, product.category].filter(Boolean).join(" · ");
    text.appendChild(name);
    if (info.textContent) text.appendChild(info);

    label.appendChild(checkbox);
    label.appendChild(text);
    li.appendChild(label);
    pickList.appendChild(li);
  });

  routineDialog.showModal();
}

// 저장 버튼: 체크한 제품들로 루틴을 바꿈
routineForm.addEventListener("submit", function (event) {
  event.preventDefault();

  const checked = pickList.querySelectorAll("input[type=checkbox]:checked");
  const checkedIds = Array.from(checked).map(function (checkbox) {
    return checkbox.value;
  });
  const list = loadRoutineList();
  const routine = findRoutine(list, pickingRoutineId);
  if (!routine) {
    routineDialog.close();
    return;
  }

  // 이미 있던 제품은 화살표로 정해 둔 순서를 그대로 지키고,
  // 새로 고른 제품만 뒤에 붙임 (종류 순서 정렬은 그릴 때 따로 함)
  const kept = routine.steps.filter(function (id) {
    return checkedIds.includes(id);
  });
  const added = checkedIds.filter(function (id) {
    return !kept.includes(id);
  });
  routine.steps = kept.concat(added);

  saveRoutineList(list);
  renderRoutines();
  routineDialog.close();
});

routineCancelButton.addEventListener("click", function () {
  routineDialog.close();
});


// =====================================================
// ===== 오늘 =====
// =====================================================
// 오늘 날짜·요일과, 주간 표에서 오늘 요일에 고른 아침·저녁 루틴을 보여 준다.
// 단계마다 체크할 수 있고, 체크 기록은 날짜별로 저장한다 (다음 날엔 새로 시작).
// 다른 요일 버튼을 누르면 그 요일 루틴을 미리 볼 수 있다 (미리 보기에선 체크 안 됨).

// 체크 기록 저장 이름표
// 저장 모양: { "2026-12-19": { morning: { routineId, done: [제품 id, ...] }, evening: {...} }, ... }
const CHECKS_KEY = "myVanity.checks";

const todayDate = document.getElementById("today-date");
const dayPicker = document.getElementById("day-picker");
const previewNote = document.getElementById("preview-note");

// 미리 보고 있는 요일 ("mon" ~ "sun"). 오늘을 보고 있으면 null
let previewDayKey = null;


// ----- 체크 기록 읽고 쓰기 -----

function loadChecks() {
  try {
    const checks = JSON.parse(localStorage.getItem(CHECKS_KEY));
    return checks && typeof checks === "object" && !Array.isArray(checks) ? checks : {};
  } catch (error) {
    return {};
  }
}

function saveChecks(checks) {
  localStorage.setItem(CHECKS_KEY, JSON.stringify(checks));
  syncHooks.dataChanged();
}

// 그 날짜·시간대에 체크한 제품 id 목록
function doneIds(checks, date, time) {
  const entry = checks[date] && checks[date][time];
  return entry && Array.isArray(entry.done) ? entry.done : [];
}

// 체크하거나 풀기
function setChecked(date, time, routineId, productId, checked) {
  const checks = loadChecks();
  if (!checks[date]) checks[date] = {};
  const done = doneIds(checks, date, time).filter(function (id) {
    return id !== productId;
  });
  if (checked) done.push(productId);
  checks[date][time] = { routineId: routineId, done: done };
  saveChecks(checks);
}


// ----- 오늘 화면 그리기 -----

// 날짜 → "2026년 12월 19일 토요일"
function formatKoreanDate(date) {
  const dayNames = ["일", "월", "화", "수", "목", "금", "토"];
  return date.getFullYear() + "년 " + (date.getMonth() + 1) + "월 " + date.getDate() + "일 " +
    dayNames[date.getDay()] + "요일";
}

function dayLabel(key) {
  return DAYS.find(function (day) {
    return day.key === key;
  }).label;
}

// 다른 요일 미리 보기 버튼 7개
function renderDayPicker(today, shownKey) {
  dayPicker.innerHTML = "";
  DAYS.forEach(function (day) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "day-button";
    button.textContent = day.label;
    if (day.key === today) button.classList.add("is-today");
    if (day.key === shownKey) button.classList.add("is-selected");
    button.setAttribute("aria-pressed", day.key === shownKey ? "true" : "false");
    button.setAttribute("aria-label", day.label + "요일" + (day.key === today ? " (오늘)" : ""));
    button.addEventListener("click", function () {
      previewDayKey = day.key === todayKey() ? null : day.key;
      renderToday();
    });
    dayPicker.appendChild(button);
  });
}

// 단계 한 줄. 미리 보기에서는 체크 상자 없이 순서만 보여 줌
function makeTodayStep(product, index, time, routine, done, isPreview) {
  const li = document.createElement("li");
  const label = document.createElement(isPreview ? "div" : "label");
  label.className = "pick-item today-step";
  const isDone = done.includes(product.id);
  if (isDone) label.classList.add("is-done");

  if (!isPreview) {
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = isDone;
    checkbox.addEventListener("change", function () {
      setChecked(todayString(), time, routine.id, product.id, checkbox.checked);
      renderToday();
    });
    label.appendChild(checkbox);
  }

  const number = document.createElement("span");
  number.className = "step-number";
  number.textContent = index + 1;

  const text = document.createElement("span");
  text.className = "step-text";
  const name = document.createElement("span");
  name.className = "product-name";
  name.textContent = product.name;
  const info = document.createElement("span");
  info.className = "product-info";
  info.textContent = [product.brand, product.category].filter(Boolean).join(" · ");
  text.appendChild(name);
  if (info.textContent) text.appendChild(info);

  label.appendChild(number);
  label.appendChild(text);
  li.appendChild(label);
  return li;
}

function renderToday() {
  const today = todayKey();
  if (previewDayKey === today) previewDayKey = null;
  const shownKey = previewDayKey || today;
  const isPreview = Boolean(previewDayKey);
  const date = todayString();

  todayDate.textContent = formatKoreanDate(new Date());
  renderWeather(); // 날씨 카드 (아래 "날씨" 부분에 있음)
  renderReminders(); // 피부과 방문 알림 카드 (관리 기록 부분에 있음)
  restockHooks.render(); // 다 써 가는 화장품 카드 (restock.js)
  renderDayPicker(today, shownKey);

  previewNote.hidden = !isPreview;
  if (isPreview) {
    previewNote.textContent =
      dayLabel(shownKey) + "요일 루틴 미리 보기예요 (날씨 추천 없이 요일표대로). 체크는 오늘(" +
      dayLabel(today) + ")만 할 수 있어요. '" + dayLabel(today) + "' 버튼을 누르면 오늘로 돌아가요.";
  }

  const list = loadRoutineList();
  const plan = loadWeekPlan();
  const checks = loadChecks();

  TIMES.forEach(function (time) {
    const nameLine = document.getElementById("today-name-" + time);
    const steps = document.getElementById("today-steps-" + time);
    const progress = document.getElementById("today-progress-" + time);
    // 오늘은 날씨에 맞는 꼬리표 루틴을 먼저 찾고, 미리 보기는 요일표대로
    const picked = isPreview
      ? { routine: findRoutine(list, plan[shownKey][time]), note: "" }
      : pickTodayRoutine(list, plan, shownKey, time);
    const routine = picked.routine;

    steps.innerHTML = "";
    progress.textContent = "";
    progress.classList.remove("is-complete");

    if (!routine) {
      nameLine.textContent = "";
      const li = document.createElement("li");
      li.className = "empty";
      li.textContent = (isPreview ? dayLabel(shownKey) + "요일 " : "오늘 ") + TIME_LABELS[time] +
        " 루틴이 정해지지 않았어요. '루틴' 탭의 주간 표에서 골라 주세요.";
      steps.appendChild(li);
      return;
    }

    // 예: "여름 저녁 · 날씨 추천(여름용)" / "기본 저녁 · 요일표 (여름용 저녁 루틴이 없어요)"
    nameLine.textContent = routine.name + (picked.note ? " · " + picked.note : "");
    const products = routineProducts(routine);

    if (products.length === 0) {
      const li = document.createElement("li");
      li.className = "empty";
      li.textContent = "이 루틴에 아직 제품이 없어요. '루틴' 탭에서 골라 주세요.";
      steps.appendChild(li);
      return;
    }

    const done = isPreview ? [] : doneIds(checks, date, time);
    products.forEach(function (product, index) {
      steps.appendChild(makeTodayStep(product, index, time, routine, done, isPreview));
    });

    // 몇 개 했는지 (오늘만)
    if (!isPreview) {
      const doneCount = products.filter(function (p) {
        return done.includes(p.id);
      }).length;
      if (doneCount === products.length) {
        progress.textContent = "다 했어요!";
        progress.classList.add("is-complete");
      } else {
        progress.textContent = doneCount + "/" + products.length;
      }
    }
  });
}

// 앱을 켜 둔 채 자정이 지났다가 다시 보면 새 날짜로 다시 그림
document.addEventListener("visibilitychange", function () {
  if (!document.hidden) renderToday();
});


// =====================================================
// ===== 날씨와 계절 루틴 =====
// =====================================================
// Open-Meteo(무료 날씨 서비스, 가입·키 필요 없음)에서 고른 도시의 지금 기온과 습도를 받아
// "오늘" 화면 위쪽에 보여 주고, 규칙에 따라 여름용·겨울용·사계절 중 하나를 추천한다.
//   기온 ≥ 여름 기준 또는 습도 ≥ 여름 기준 → 여름용
//   (아니고) 기온 ≤ 겨울 기준 또는 습도 ≤ 겨울 기준 → 겨울용
//   그 사이 → 사계절
// 추천 꼬리표가 달린 루틴이 있으면 "오늘" 화면에 그 루틴을, 없으면 요일표 루틴을 그대로 보여 준다.

// 날씨 설정 저장 이름표
// 저장 모양: { city: "auto"(내 위치) 또는 "서울" 같은 도시, hotTemp: 25, humidHigh: 70, coldTemp: 5, humidLow: 35 }
const WEATHER_SETTINGS_KEY = "myVanity.weatherSettings";

// 마지막으로 받은 날씨 저장 이름표 (인터넷이 끊겨도 오늘 받은 값은 쓸 수 있게)
// 저장 모양: { city: "auto", place: "부산 동래구", temp: 3.2, humidity: 45, fetchedAt: 받은 시각(숫자) }
const WEATHER_CACHE_KEY = "myVanity.weather";

// 도시 칸에서 "내 위치 (자동)"을 뜻하는 값
const AUTO_CITY = "auto";

// 마지막으로 찾은 내 위치 저장 이름표 (이 기기에만 둠: 연동·내보내기 안 함)
// 저장 모양: { lat: 35.2, lon: 129.08, name: "부산 동래구", foundAt: 찾은 시각(숫자) }
const MY_PLACE_KEY = "myVanity.myPlace";
const MY_PLACE_MOVE = 1; // 1km 넘게 움직였을 때만 지역 이름을 다시 물어봄

const WEATHER_DEFAULTS = {
  city: AUTO_CITY,
  hotTemp: 25,
  humidHigh: 70,
  coldTemp: 5,
  humidLow: 35,
};

// 기준 숫자 칸: 이름표, 넣을 수 있는 범위
const WEATHER_NUMBERS = [
  { key: "hotTemp", min: -50, max: 50 },
  { key: "humidHigh", min: 0, max: 100 },
  { key: "coldTemp", min: -50, max: 50 },
  { key: "humidLow", min: 0, max: 100 },
];

// 고를 수 있는 도시와 위치(위도·경도). 도시를 더하려면 여기에 한 줄 추가하면 된다.
const CITIES = [
  { name: "서울", lat: 37.5665, lon: 126.978 },
  { name: "인천", lat: 37.4563, lon: 126.7052 },
  { name: "수원", lat: 37.2636, lon: 127.0286 },
  { name: "춘천", lat: 37.8813, lon: 127.7298 },
  { name: "강릉", lat: 37.7519, lon: 128.8761 },
  { name: "청주", lat: 36.6424, lon: 127.489 },
  { name: "세종", lat: 36.48, lon: 127.289 },
  { name: "대전", lat: 36.3504, lon: 127.3845 },
  { name: "전주", lat: 35.8242, lon: 127.148 },
  { name: "광주", lat: 35.1595, lon: 126.8526 },
  { name: "대구", lat: 35.8714, lon: 128.6014 },
  { name: "포항", lat: 36.019, lon: 129.3435 },
  { name: "울산", lat: 35.5384, lon: 129.3114 },
  { name: "창원", lat: 35.228, lon: 128.6811 },
  { name: "부산", lat: 35.1796, lon: 129.0756 },
  { name: "제주", lat: 33.4996, lon: 126.5312 },
];

const WEATHER_MAX_AGE = 30 * 60 * 1000; // 받아 둔 날씨는 30분 동안 그대로 씀 (그 뒤에 한 번 새로 받음)
const WEATHER_TIMEOUT = 10 * 1000; // 10초 안에 답이 없으면 포기
const WEATHER_RETRY_GAP = 60 * 1000; // 실패하면 1분 동안은 저절로 다시 시도하지 않음

const weatherCard = document.getElementById("weather-card");
const weatherPlace = document.getElementById("weather-place");
const weatherNow = document.getElementById("weather-now");
const weatherMessage = document.getElementById("weather-message");
const weatherPick = document.getElementById("weather-pick");
const weatherRefresh = document.getElementById("weather-refresh");
const weatherForm = document.getElementById("weather-form");

// 지금 날씨를 받아 오는 중인 도시 (아니면 null)
let weatherLoadingCity = null;
// 마지막으로 받으려다 실패한 시각 (실패 안 했으면 0)
// 실패한 동안에는 날씨 추천을 끄고 요일표 루틴을 쓴다.
let weatherFailedAt = 0;
// 실패한 이유: "location"(위치 허락 안 함) 또는 "" (그 밖)
let weatherFailReason = "";


// ----- 설정 읽고 쓰기 -----

function findCity(name) {
  return CITIES.find(function (city) {
    return city.name === name;
  });
}

// 저장된 설정을 확인해서, 이상한 값은 기본값으로 바꿔 돌려줌
function cleanWeatherSettings(saved) {
  const settings = Object.assign({}, WEATHER_DEFAULTS);
  if (!saved || typeof saved !== "object") return settings;
  if (saved.city === AUTO_CITY || findCity(saved.city)) settings.city = saved.city;
  WEATHER_NUMBERS.forEach(function (item) {
    const value = saved[item.key];
    if (typeof value === "number" && isFinite(value) && value >= item.min && value <= item.max) {
      settings[item.key] = value;
    }
  });
  return settings;
}

function loadWeatherSettings() {
  try {
    return cleanWeatherSettings(JSON.parse(localStorage.getItem(WEATHER_SETTINGS_KEY)));
  } catch (error) {
    return cleanWeatherSettings(null);
  }
}

function saveWeatherSettings(settings) {
  localStorage.setItem(WEATHER_SETTINGS_KEY, JSON.stringify(settings));
  syncHooks.dataChanged();
}

function loadWeatherCache() {
  try {
    const cache = JSON.parse(localStorage.getItem(WEATHER_CACHE_KEY));
    if (cache && typeof cache.temp === "number" && typeof cache.humidity === "number" &&
        typeof cache.fetchedAt === "number") {
      return cache;
    }
  } catch (error) {
    // 깨져 있으면 없는 것으로
  }
  return null;
}

// 이 도시에서 "오늘" 받은 날씨 (없거나 어제 받은 것이면 null)
function todayWeather(city) {
  const cache = loadWeatherCache();
  if (!cache || cache.city !== city) return null;
  if (toDateString(new Date(cache.fetchedAt)) !== todayString()) return null;
  return cache;
}

// 추천에 쓸 날씨: 오늘 받은 날씨. 단, 마지막으로 받으려다 실패했으면 null (→ 요일표 루틴)
function usableWeather(city) {
  return weatherFailedAt ? null : todayWeather(city);
}


// ----- 규칙 -----

// 날씨 → "summer" | "winter" | "all"
function seasonFor(weather, settings) {
  if (weather.temp >= settings.hotTemp || weather.humidity >= settings.humidHigh) return "summer";
  if (weather.temp <= settings.coldTemp || weather.humidity <= settings.humidLow) return "winter";
  return "all";
}

// 오늘 추천 꼬리표 (날씨를 아직 못 받았거나 못 가져왔으면 null)
function currentSeason() {
  const settings = loadWeatherSettings();
  const weather = usableWeather(settings.city);
  return weather ? seasonFor(weather, settings) : null;
}

// 오늘 이 시간대에 보여 줄 루틴 고르기 → { routine, note }
// 1) 추천 꼬리표 루틴이 있으면 그것. 여러 개면 요일표 루틴(그 꼬리표일 때) → 먼저 만든 것 순
// 2) 없으면 요일표 루틴 그대로
function pickTodayRoutine(list, plan, dayKey, time) {
  const planned = findRoutine(list, plan[dayKey][time]);
  const season = currentSeason();
  if (!season) return { routine: planned, note: "" };

  const tagged = list.filter(function (r) {
    return r.time === time && r.season === season;
  }).sort(function (a, b) {
    return a.createdAt - b.createdAt;
  });

  if (tagged.length === 0) {
    return {
      routine: planned,
      note: planned ? "요일표 (" + SEASON_LABELS[season] + " " + TIME_LABELS[time] + " 루틴이 없어요)" : "",
    };
  }
  const chosen = planned && planned.season === season ? planned : tagged[0];
  return { routine: chosen, note: "날씨 추천(" + SEASON_LABELS[season] + ")" };
}


// ----- 내 위치 찾기 -----
// 1) 브라우저 위치 기능으로 위도·경도를 찾고
// 2) OpenStreetMap Nominatim(무료 주소 찾기, 키 필요 없음)에서 "부산 동래구" 같은 이름을 받는다.
//    Nominatim은 자주 물어보면 안 되므로, 1km 넘게 움직였을 때만 다시 물어본다.

function loadMyPlace() {
  try {
    const place = JSON.parse(localStorage.getItem(MY_PLACE_KEY));
    if (place && typeof place.lat === "number" && typeof place.lon === "number") return place;
  } catch (error) {
    // 깨져 있으면 없는 것으로
  }
  return null;
}

// 두 위치 사이 거리 (km, 대략)
function distanceKm(lat1, lon1, lat2, lon2) {
  const toRad = Math.PI / 180;
  const dLat = (lat2 - lat1) * toRad;
  const dLon = (lon2 - lon1) * toRad;
  const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// 브라우저 위치 기능 → { lat, lon } (위치 허락을 안 하면 error.isLocation = true)
function askPosition() {
  return new Promise(function (resolve, reject) {
    if (!navigator.geolocation) {
      const error = new Error("이 브라우저는 위치 기능이 없어요.");
      error.isLocation = true;
      reject(error);
      return;
    }
    navigator.geolocation.getCurrentPosition(function (position) {
      resolve({ lat: position.coords.latitude, lon: position.coords.longitude });
    }, function (problem) {
      const error = new Error("위치를 못 찾았어요.");
      error.isLocation = problem.code === problem.PERMISSION_DENIED;
      reject(error);
    }, {
      enableHighAccuracy: false, // 구 단위면 충분 (배터리 아낌)
      timeout: WEATHER_TIMEOUT,
      maximumAge: WEATHER_MAX_AGE, // 30분 안에 찾은 위치는 다시 씀
    });
  });
}

// "부산광역시" → "부산", "서울특별시" → "서울", "경기도" → "경기"
function shortAreaName(name) {
  return name.replace(/(특별자치시|특별자치도|특별시|광역시)$/, "").replace(/^(.{2,})도$/, "$1");
}

// 위도·경도 → "부산 동래구" (못 받으면 null)
function askPlaceName(lat, lon) {
  const url = "https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=14&accept-language=ko" +
    "&lat=" + lat + "&lon=" + lon;
  const controller = new AbortController();
  const timer = setTimeout(function () {
    controller.abort();
  }, WEATHER_TIMEOUT);

  return fetch(url, { signal: controller.signal }).then(function (response) {
    if (!response.ok) throw new Error("주소 서버 응답: " + response.status);
    return response.json();
  }).then(function (data) {
    const address = (data && data.address) || {};
    const big = address.city || address.province || address.state || "";
    // 구(borough·city_district) → 없으면 군(county) → 없으면 동네(suburb·town)
    const small = address.borough || address.city_district || address.county ||
      address.suburb || address.town || address.village || "";
    const name = [shortAreaName(big), small].filter(Boolean).join(" ");
    return name || null;
  }).catch(function () {
    return null; // 이름을 못 받아도 날씨는 그대로 보여 줌
  }).then(function (name) {
    clearTimeout(timer);
    return name;
  });
}

// 지금 위치 → { lat, lon, name }
function findMyPlace() {
  return askPosition().then(function (spot) {
    const saved = loadMyPlace();
    if (saved && saved.name && distanceKm(saved.lat, saved.lon, spot.lat, spot.lon) < MY_PLACE_MOVE) {
      return saved; // 거의 그대로면 예전 이름을 씀
    }
    return askPlaceName(spot.lat, spot.lon).then(function (name) {
      const place = { lat: spot.lat, lon: spot.lon, name: name, foundAt: Date.now() };
      localStorage.setItem(MY_PLACE_KEY, JSON.stringify(place));
      return place;
    });
  });
}

// 날씨를 받을 곳 → { lat, lon, name }
function weatherPlaceFor(city) {
  if (city === AUTO_CITY) return findMyPlace();
  const place = findCity(city);
  return Promise.resolve({ lat: place.lat, lon: place.lon, name: place.name });
}


// ----- 날씨 받아 오기 -----

// 받아 둔 날씨가 30분 안 됐으면 아무것도 안 함 (30분에 한 번만 새로 받음)
// retry가 true면 실패한 지 1분이 안 됐어도 다시 시도함 ("다시 시도" 버튼)
function refreshWeather(retry) {
  const city = loadWeatherSettings().city;
  if (weatherLoadingCity === city) return; // 이미 받는 중

  const cache = loadWeatherCache();
  const age = cache ? Date.now() - cache.fetchedAt : Infinity;
  if (!weatherFailedAt && cache && cache.city === city && age >= 0 && age < WEATHER_MAX_AGE) return;
  // 실패한 직후 저절로 계속 다시 시도하지 않게
  if (!retry && weatherFailedAt && Date.now() - weatherFailedAt < WEATHER_RETRY_GAP) return;

  weatherLoadingCity = city;
  renderWeather();

  let timer = null;
  let placeName = null;

  weatherPlaceFor(city).then(function (place) {
    placeName = place.name;
    // 위도·경도는 소수 2자리(약 1km)로만 보냄
    const url = "https://api.open-meteo.com/v1/forecast" +
      "?latitude=" + place.lat.toFixed(2) + "&longitude=" + place.lon.toFixed(2) +
      "&current=temperature_2m,relative_humidity_2m&timezone=auto";

    // 너무 오래 걸리면 끊기
    const controller = new AbortController();
    timer = setTimeout(function () {
      controller.abort();
    }, WEATHER_TIMEOUT);
    return fetch(url, { signal: controller.signal });
  }).then(function (response) {
    if (!response.ok) throw new Error("날씨 서버 응답: " + response.status);
    return response.json();
  }).then(function (data) {
    const now = data && data.current;
    if (!now || typeof now.temperature_2m !== "number" || typeof now.relative_humidity_2m !== "number") {
      throw new Error("날씨 내용을 알아보지 못했어요.");
    }
    // 받는 사이에 도시를 바꿨으면 버림
    if (loadWeatherSettings().city !== city) return;
    localStorage.setItem(WEATHER_CACHE_KEY, JSON.stringify({
      city: city,
      place: placeName || "내 위치",
      temp: now.temperature_2m,
      humidity: now.relative_humidity_2m,
      fetchedAt: Date.now(),
    }));
    weatherFailedAt = 0;
    weatherFailReason = "";
  }).catch(function (error) {
    // 인터넷 끊김, 위치 허락 안 함 등: 알림창 없이 카드에 작게 알리고 요일표 루틴을 씀
    if (loadWeatherSettings().city === city) {
      weatherFailedAt = Date.now();
      weatherFailReason = error && error.isLocation ? "location" : "";
    }
  }).then(function () {
    clearTimeout(timer);
    if (weatherLoadingCity === city) weatherLoadingCity = null;
    renderToday(); // 날씨 카드와 추천 루틴을 다시 그림
  });
}


// ----- 날씨 카드 그리기 -----

// 3.24 → "3.2°C"
function formatTemp(temp) {
  return (Math.round(temp * 10) / 10) + "°C";
}

// 받은 시각 → "오후 2:05"
function formatClock(time) {
  return new Date(time).toLocaleTimeString("ko-KR", { hour: "numeric", minute: "2-digit" });
}

function renderWeather() {
  const settings = loadWeatherSettings();
  const weather = usableWeather(settings.city);
  const loading = weatherLoadingCity === settings.city;
  const failed = Boolean(weatherFailedAt) && !loading;

  // 못 가져왔을 때: 작은 한 줄 + 다시 시도 버튼만
  weatherCard.classList.toggle("is-failed", failed);
  weatherRefresh.hidden = !failed;

  if (failed) {
    weatherPlace.textContent = "";
    weatherNow.textContent = "";
    weatherMessage.textContent = weatherFailReason === "location"
      ? "위치 허락이 필요해요 (설정에서 도시를 골라도 돼요)"
      : "날씨 정보를 못 가져왔어요";
    weatherPick.textContent = "";
    return;
  }

  const auto = settings.city === AUTO_CITY;
  const placeName = weather ? (weather.place || settings.city) : (auto ? "내 위치" : settings.city);
  weatherPlace.textContent = placeName + (weather ? " · " + formatClock(weather.fetchedAt) + " 기준" : "");
  weatherNow.textContent = weather
    ? formatTemp(weather.temp) + " · 습도 " + Math.round(weather.humidity) + "%"
    : "";
  weatherMessage.textContent = loading && !weather
    ? (auto ? "내 위치 찾는 중…" : "날씨를 불러오는 중…")
    : "";
  weatherPick.textContent = weather
    ? "추천: " + SEASON_LABELS[seasonFor(weather, settings)] + " 루틴"
    : "";
}

weatherRefresh.addEventListener("click", function () {
  refreshWeather(true);
});

// 앱을 다시 보면 날씨가 30분 지났는지 확인
document.addEventListener("visibilitychange", function () {
  if (!document.hidden) refreshWeather(false);
});

// 앱을 켜 둔 채로 있어도 1분마다 확인 (30분이 지났을 때만 실제로 새로 받음)
setInterval(function () {
  if (!document.hidden) refreshWeather(false);
}, 60 * 1000);


// ----- 설정 화면: 도시와 기준 숫자 -----

// 설정 칸을 저장된 값으로 채우고, 지금 규칙을 글로 보여 줌
function fillWeatherForm() {
  const settings = loadWeatherSettings();
  const f = weatherForm.elements;

  if (f.city.options.length === 0) {
    const autoOption = document.createElement("option");
    autoOption.value = AUTO_CITY;
    autoOption.textContent = "내 위치 (자동)";
    f.city.appendChild(autoOption);
    CITIES.forEach(function (city) {
      const option = document.createElement("option");
      option.value = city.name;
      option.textContent = city.name;
      f.city.appendChild(option);
    });
  }
  f.city.value = settings.city;
  WEATHER_NUMBERS.forEach(function (item) {
    f[item.key].value = settings[item.key];
  });

  document.getElementById("weather-rules").textContent =
    "지금 규칙\n" +
    "· 기온 " + settings.hotTemp + "°C 이상이거나 습도 " + settings.humidHigh + "% 이상 → 여름용\n" +
    "· 기온 " + settings.coldTemp + "°C 이하이거나 습도 " + settings.humidLow + "% 이하 → 겨울용\n" +
    "· 그 사이 → 사계절\n" +
    "(여름용 조건을 먼저 봐요. 맞는 꼬리표 루틴이 없으면 요일표 루틴을 써요.)";
}

// 칸을 바꾸면 바로 저장. 비웠거나 범위를 벗어난 숫자는 원래 값으로 돌려놓음
weatherForm.addEventListener("change", function () {
  const settings = loadWeatherSettings();
  const f = weatherForm.elements;
  const oldCity = settings.city;

  if (f.city.value === AUTO_CITY || findCity(f.city.value)) settings.city = f.city.value;
  WEATHER_NUMBERS.forEach(function (item) {
    const text = f[item.key].value;
    const value = text === "" ? NaN : Number(text);
    if (isFinite(value) && value >= item.min && value <= item.max) {
      settings[item.key] = Math.round(value * 10) / 10;
    }
  });

  saveWeatherSettings(settings);
  fillWeatherForm();
  if (settings.city !== oldCity) {
    weatherFailedAt = 0; // 예전 도시에서 실패한 기록은 지움
    refreshWeather(false); // 새 도시 날씨 받아 오기 (저장된 날씨는 예전 도시 것이라 새로 받음)
  }
  renderToday();
});

// 엔터를 눌러도 화면이 새로고침되지 않게
weatherForm.addEventListener("submit", function (event) {
  event.preventDefault();
});

// 기준 숫자만 처음대로 (도시는 그대로)
document.getElementById("weather-reset-button").addEventListener("click", function () {
  const settings = loadWeatherSettings();
  const reset = Object.assign({}, WEATHER_DEFAULTS, { city: settings.city });
  saveWeatherSettings(reset);
  fillWeatherForm();
  renderToday();
});


// =====================================================
// ===== 관리 기록 · 피부과 =====
// =====================================================
// 시술 패키지(예: 레이저 토닝 10회)를 등록하고, 방문할 때마다 날짜·메모를 추가한다.
// 받은 횟수/남은 횟수, 1회당 가격, 다음 방문 권장일을 보여 주고,
// 횟수를 다 채우면 "완료"로 옮긴다.

// 시술 패키지 저장 이름표
// 저장 모양: [{ id, name, clinic, totalCount: 10, price: 500000 또는 null,
//   cycleValue: 4 또는 null, cycleUnit: "week" 또는 "month", paidDate: "2026-12-01" 또는 "",
//   priorCount: 이 앱 쓰기 전에 받은 횟수(0~), priorLastDate: 그 마지막 날 또는 "",
//   visits: [{ id, date: "2026-12-05", memo }], createdAt }, ...]
const PACKAGES_KEY = "myVanity.clinicPackages";

// 권장 주기 단위 → 화면 글자
const CYCLE_UNIT_LABELS = {
  week: "주",
  month: "개월",
};

const addPackageButton = document.getElementById("add-package-button");
const packagesActive = document.getElementById("packages-active");
const packagesDone = document.getElementById("packages-done");

const packageDialog = document.getElementById("package-dialog");
const packageForm = document.getElementById("package-form");
const packageDialogTitle = document.getElementById("package-dialog-title");

const packageDetailDialog = document.getElementById("package-detail-dialog");
const packageDetailTitle = document.getElementById("package-detail-title");
const packageDetailSummary = document.getElementById("package-detail-summary");
const visitList = document.getElementById("visit-list");
const visitFullNote = document.getElementById("visit-full-note");
const addVisitButton = document.getElementById("add-visit-button");

const visitDialog = document.getElementById("visit-dialog");
const visitForm = document.getElementById("visit-form");
const visitDialogTitle = document.getElementById("visit-dialog-title");
const visitDeleteButton = document.getElementById("visit-delete-button");

// 지금 상세 창에 열려 있는 패키지 id (닫혀 있으면 null)
let detailPackageId = null;
// 수정 중인 패키지 id (새로 추가할 때는 null)
let packageEditingId = null;
// 수정 중인 방문 기록 id (새로 추가할 때는 null)
let visitEditingId = null;


// ----- 저장소에서 읽고 쓰기 -----

function loadPackages() {
  try {
    const list = JSON.parse(localStorage.getItem(PACKAGES_KEY)) || [];
    if (!Array.isArray(list)) return [];
    return list.filter(function (p) {
      return p && p.id;
    }).map(function (p) {
      p.visits = Array.isArray(p.visits) ? p.visits : [];
      p.totalCount = Math.max(1, Number(p.totalCount) || 1);
      p.priorCount = Math.max(0, Math.round(Number(p.priorCount) || 0));
      p.priorLastDate = p.priorLastDate || "";

      // 예전 저장 모양("몇 주마다"만 있던 때)을 새 모양으로
      if (p.cycleValue === undefined && p.cycleWeeks) {
        p.cycleValue = p.cycleWeeks;
        p.cycleUnit = "week";
      }
      delete p.cycleWeeks;
      p.cycleUnit = p.cycleUnit === "month" ? "month" : "week";
      p.cycleValue = Number(p.cycleValue) > 0 ? Math.round(Number(p.cycleValue)) : null;
      return p;
    });
  } catch (error) {
    return [];
  }
}

function savePackages(list) {
  localStorage.setItem(PACKAGES_KEY, JSON.stringify(list));
  syncHooks.dataChanged();
}

function findPackage(list, id) {
  return list.find(function (p) {
    return p.id === id;
  });
}


// ----- 계산 -----

// 날짜 → "2026-12-19"
function toDateString(date) {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return date.getFullYear() + "-" + month + "-" + day;
}

// "2026-12-19"에서 며칠 뒤 날짜
function addDays(text, days) {
  const date = parseDate(text);
  date.setDate(date.getDate() + days);
  return toDateString(date);
}

// 방문 기록을 날짜 순서대로 (오래된 것이 먼저)
function sortedVisits(pkg) {
  return pkg.visits.slice().sort(function (a, b) {
    if (a.date < b.date) return -1;
    if (a.date > b.date) return 1;
    return 0;
  });
}

// "2026-01-31"에서 몇 개월 뒤 날짜
// 그 달에 같은 날이 없으면(예: 1월 31일 + 1개월) 그 달 마지막 날(2월 28일)로
function addMonths(text, months) {
  const parts = text.split("-").map(Number);
  const target = new Date(parts[0], parts[1] - 1 + months, 1);
  const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  target.setDate(Math.min(parts[2], lastDay));
  return toDateString(target);
}

// 날짜에 권장 주기를 더한 날짜
function addCycle(text, pkg) {
  if (pkg.cycleUnit === "month") return addMonths(text, pkg.cycleValue);
  return addDays(text, pkg.cycleValue * 7);
}

// "4주마다", "1개월마다" (주기가 없으면 빈 글자)
function cycleText(pkg) {
  if (!pkg.cycleValue) return "";
  return pkg.cycleValue + CYCLE_UNIT_LABELS[pkg.cycleUnit] + "마다";
}

// 받은 횟수 = 이미 받은 횟수 + 앱에 남긴 방문 기록 수
function doneCount(pkg) {
  return pkg.priorCount + pkg.visits.length;
}

// 가장 최근에 받은 날 (이미 받은 시술의 마지막 날과 방문 기록 중 더 늦은 날)
function lastVisitDate(pkg) {
  let last = pkg.priorCount > 0 ? pkg.priorLastDate : "";
  pkg.visits.forEach(function (visit) {
    if (visit.date > last) last = visit.date;
  });
  return last;
}

// 횟수를 다 채웠는지
function isComplete(pkg) {
  return doneCount(pkg) >= pkg.totalCount;
}

// 1회당 가격 (결제 금액이 없으면 null)
function perVisitPrice(pkg) {
  if (typeof pkg.price !== "number") return null;
  return Math.round(pkg.price / pkg.totalCount);
}

// 다음 권장일 = 가장 최근에 받은 날 + 권장 주기 (계산할 수 없으면 빈 글자)
function nextVisitDate(pkg) {
  if (!pkg.cycleValue) return "";
  const lastDate = lastVisitDate(pkg);
  return lastDate ? addCycle(lastDate, pkg) : "";
}

// 오늘부터 그 날짜까지 며칠 남았는지 (오늘 = 0, 지났으면 음수)
function daysUntil(dateText) {
  return countDays(todayString(), dateText) - 1;
}

// 다음 방문 권장일 안내 글자
// 완료된 패키지도 주기가 있으면 다음에 받을 날을 알려 줌 (예: 턱보톡스 1회 → 4개월 뒤 다시)
// 완료됐는데 주기나 마지막 날이 없으면 빈 글자
function nextVisitText(pkg) {
  const complete = isComplete(pkg);
  const label = complete ? "다음 시술 권장일: " : "다음 방문 권장일: ";

  if (!pkg.cycleValue) return complete ? "" : label + "권장 주기를 넣으면 계산돼요";

  const next = nextVisitDate(pkg);
  if (!next) {
    if (complete) return "";
    if (pkg.priorCount > 0) return label + "마지막으로 받은 날을 넣으면 계산돼요";
    return label + "첫 방문을 기록하면 계산돼요";
  }

  const diff = daysUntil(next);
  let when;
  if (diff > 0) when = diff + "일 남음";
  else if (diff === 0) when = "오늘";
  else when = -diff + "일 지남";

  return label + next + " (" + when + ")";
}


// ----- 카드·상세에 같이 쓰는 부분 -----

// 진행 막대: "받은 3회 · 남은 7회" + 민트 막대
function makeProgress(pkg) {
  const done = Math.min(doneCount(pkg), pkg.totalCount);
  const left = pkg.totalCount - done;

  const wrap = document.createElement("div");
  wrap.className = "progress";

  const text = document.createElement("div");
  text.className = "progress-text";
  const counts = document.createElement("span");
  counts.textContent = "받은 " + done + "회 · 남은 " + left + "회";
  const ratio = document.createElement("span");
  ratio.textContent = done + "/" + pkg.totalCount;
  text.appendChild(counts);
  text.appendChild(ratio);

  const bar = document.createElement("div");
  bar.className = "progress-bar";
  bar.setAttribute("role", "progressbar");
  bar.setAttribute("aria-valuemin", "0");
  bar.setAttribute("aria-valuemax", String(pkg.totalCount));
  bar.setAttribute("aria-valuenow", String(done));
  bar.setAttribute("aria-label", pkg.name + " 진행 " + done + "/" + pkg.totalCount + "회");
  const fill = document.createElement("div");
  fill.className = "progress-fill";
  fill.style.width = (done / pkg.totalCount) * 100 + "%";
  bar.appendChild(fill);

  wrap.appendChild(text);
  wrap.appendChild(bar);
  return wrap;
}

// 진행 막대 + 가격 줄 + 다음 방문 권장일 줄을 parent 안에 붙임
function appendPackageStatus(parent, pkg) {
  parent.appendChild(makeProgress(pkg));

  const moneyParts = [];
  if (typeof pkg.price === "number") moneyParts.push("결제 " + formatPrice(pkg.price));
  const per = perVisitPrice(pkg);
  if (per !== null) moneyParts.push("1회당 " + formatPrice(per));
  if (moneyParts.length) {
    const money = document.createElement("span");
    money.className = "product-info";
    money.textContent = moneyParts.join(" · ");
    parent.appendChild(money);
  }

  const nextText = nextVisitText(pkg);
  if (nextText) {
    const next = document.createElement("span");
    next.className = "product-days";
    next.textContent = nextText;
    parent.appendChild(next);
  }
}

// 시술 이름 (완료면 옆에 민트 "완료" 표시)
function makePackageName(pkg) {
  const name = document.createElement("span");
  name.className = "product-name";
  name.textContent = pkg.name;
  if (isComplete(pkg)) {
    const badge = document.createElement("span");
    badge.className = "badge";
    badge.textContent = "완료";
    name.appendChild(badge);
  }
  return name;
}


// ----- 목록 그리기 -----

// 패키지 카드 하나 (누르면 상세 창)
function makePackageItem(pkg) {
  const li = document.createElement("li");
  const button = document.createElement("button");
  button.type = "button";
  button.className = "product-item package-card";

  button.appendChild(makePackageName(pkg));

  const infoParts = [];
  if (pkg.clinic) infoParts.push(pkg.clinic);
  if (pkg.paidDate) infoParts.push(pkg.paidDate + " 결제");
  if (infoParts.length) {
    const info = document.createElement("span");
    info.className = "product-info";
    info.textContent = infoParts.join(" · ");
    button.appendChild(info);
  }

  appendPackageStatus(button, pkg);

  button.addEventListener("click", function () {
    openPackageDetail(pkg.id);
  });

  li.appendChild(button);
  return li;
}

function fillPackageList(listElement, packages, emptyText) {
  listElement.innerHTML = "";
  if (packages.length === 0) {
    const li = document.createElement("li");
    li.className = "empty";
    li.textContent = emptyText;
    listElement.appendChild(li);
    return;
  }
  packages.forEach(function (pkg) {
    listElement.appendChild(makePackageItem(pkg));
  });
}

function renderPackages() {
  // 최근에 등록한 것이 위로
  const list = loadPackages().sort(function (a, b) {
    return b.createdAt - a.createdAt;
  });
  const active = list.filter(function (p) {
    return !isComplete(p);
  });
  const done = list.filter(isComplete);

  fillPackageList(packagesActive, active, "진행 중인 시술 패키지가 없어요. + 버튼으로 추가해 보세요.");
  fillPackageList(packagesDone, done, "다 받은 패키지가 여기로 옮겨져요.");

  document.getElementById("count-packages-active").textContent = active.length;
  document.getElementById("count-packages-done").textContent = done.length;

  renderPackageDetail(list);
  renderReminders(); // "오늘" 화면의 알림 카드도 다시 그림
}


// ----- "오늘" 화면 알림 카드 -----
// 다음 권장일이 7일 이내로 다가왔거나 이미 지난 패키지를 "오늘" 화면 위쪽에 보여 준다.

const REMINDER_DAYS = 7; // 며칠 전부터 알려 줄지

// 알림 카드 하나 (누르면 관리 기록 화면에서 그 패키지 상세 창을 엶)
function makeReminderItem(item) {
  const pkg = item.pkg;
  const li = document.createElement("li");
  const button = document.createElement("button");
  button.type = "button";
  button.className = "reminder-card";

  // 왼쪽: "레이저 제모 5회차" + 병원 · 권장일
  const text = document.createElement("span");
  text.className = "step-text";
  const title = document.createElement("span");
  title.className = "product-name";
  title.textContent = isComplete(pkg)
    ? pkg.name + " 다음 시술"
    : pkg.name + " " + (doneCount(pkg) + 1) + "회차";
  const info = document.createElement("span");
  info.className = "product-info";
  const infoParts = [];
  if (pkg.clinic) infoParts.push(pkg.clinic);
  infoParts.push("권장일 " + item.next);
  if (item.diff < 0) infoParts.push(-item.diff + "일 지남");
  info.textContent = infoParts.join(" · ");
  text.appendChild(title);
  text.appendChild(info);

  // 오른쪽: "D-6" / "D-DAY" / "지났어요"
  const dday = document.createElement("span");
  dday.className = "dday";
  if (item.diff > 0) {
    dday.textContent = "D-" + item.diff;
  } else if (item.diff === 0) {
    dday.textContent = "D-DAY";
  } else {
    dday.textContent = "지났어요";
    dday.classList.add("is-over");
  }

  button.appendChild(text);
  button.appendChild(dday);
  button.addEventListener("click", function () {
    showScreen("screen-records");
    showRecordsPanel("clinic"); // 사진 일지 탭을 보고 있었어도 피부과 탭으로
    openPackageDetail(pkg.id);
  });

  li.appendChild(button);
  return li;
}

function renderReminders() {
  const reminderList = document.getElementById("reminder-list");
  reminderList.innerHTML = "";

  const items = [];
  loadPackages().forEach(function (pkg) {
    const next = nextVisitDate(pkg);
    if (!next) return;
    const diff = daysUntil(next);
    if (diff <= REMINDER_DAYS) items.push({ pkg: pkg, next: next, diff: diff });
  });

  // 급한 것(지난 것, 가까운 것)이 위로
  items.sort(function (a, b) {
    return a.diff - b.diff;
  });
  items.forEach(function (item) {
    reminderList.appendChild(makeReminderItem(item));
  });
}


// ----- 패키지 상세 창 -----

// "이미 받은 시술" 한 줄 (누르면 패키지 정보 수정 창에서 횟수·날짜를 고칠 수 있음)
function makePriorItem(pkg) {
  const li = document.createElement("li");
  const button = document.createElement("button");
  button.type = "button";
  button.className = "product-item visit-item";

  const text = document.createElement("span");
  text.className = "step-text";
  const title = document.createElement("span");
  title.className = "product-name";
  title.textContent = "이전에 받은 " + pkg.priorCount + "회" +
    (pkg.priorCount > 1 ? " (1~" + pkg.priorCount + "회차)" : " (1회차)");
  const date = document.createElement("span");
  date.className = "product-info";
  date.textContent = pkg.priorLastDate
    ? "마지막으로 받은 날 " + pkg.priorLastDate
    : "마지막으로 받은 날을 아직 안 넣었어요";
  text.appendChild(title);
  text.appendChild(date);

  button.appendChild(text);
  button.addEventListener("click", function () {
    openPackageForm(pkg);
  });

  li.appendChild(button);
  return li;
}

// 방문 기록 한 줄 (누르면 수정 창). round = 몇 회차인지
function makeVisitItem(visit, round) {
  const li = document.createElement("li");
  const button = document.createElement("button");
  button.type = "button";
  button.className = "product-item visit-item";

  const number = document.createElement("span");
  number.className = "step-number";
  number.textContent = round;
  number.setAttribute("aria-label", round + "회차");

  const text = document.createElement("span");
  text.className = "step-text";
  const date = document.createElement("span");
  date.className = "product-name";
  date.textContent = visit.date;
  const memo = document.createElement("span");
  memo.className = "product-info visit-memo";
  memo.textContent = visit.memo || "메모 없음";
  text.appendChild(date);
  text.appendChild(memo);

  button.appendChild(number);
  button.appendChild(text);
  button.addEventListener("click", function () {
    openVisitForm(visit);
  });

  li.appendChild(button);
  return li;
}

// 상세 창이 열려 있으면 내용을 다시 그림
function renderPackageDetail(list) {
  if (!detailPackageId) return;
  const pkg = findPackage(list, detailPackageId);
  if (!pkg) {
    packageDetailDialog.close();
    return;
  }

  packageDetailTitle.innerHTML = "";
  packageDetailTitle.appendChild(makePackageName(pkg));

  // 병원 · 결제일 · 권장 주기
  packageDetailSummary.innerHTML = "";
  const infoParts = [];
  if (pkg.clinic) infoParts.push(pkg.clinic);
  if (pkg.paidDate) infoParts.push(pkg.paidDate + " 결제");
  if (pkg.cycleValue) infoParts.push(cycleText(pkg));
  if (infoParts.length) {
    const info = document.createElement("span");
    info.className = "product-info";
    info.textContent = infoParts.join(" · ");
    packageDetailSummary.appendChild(info);
  }
  appendPackageStatus(packageDetailSummary, pkg);

  // 방문 기록: 이미 받은 시술(한 줄로 묶어서) → 앱에 남긴 방문 기록 (그다음 회차부터)
  visitList.innerHTML = "";
  if (pkg.priorCount > 0) visitList.appendChild(makePriorItem(pkg));
  const visits = sortedVisits(pkg);
  if (visits.length === 0 && pkg.priorCount === 0) {
    const li = document.createElement("li");
    li.className = "empty";
    li.textContent = "아직 방문 기록이 없어요. 시술을 받으면 '+ 방문 추가'를 눌러 주세요.";
    visitList.appendChild(li);
  }
  visits.forEach(function (visit, index) {
    visitList.appendChild(makeVisitItem(visit, pkg.priorCount + index + 1));
  });

  // 다 채웠으면 방문 추가 버튼을 숨기고 안내
  const complete = isComplete(pkg);
  addVisitButton.hidden = complete;
  visitFullNote.hidden = !complete;
}

function openPackageDetail(id) {
  detailPackageId = id;
  renderPackageDetail(loadPackages());
  packageDetailDialog.showModal();
}

packageDetailDialog.addEventListener("close", function () {
  detailPackageId = null;
});

document.getElementById("package-detail-close").addEventListener("click", function () {
  packageDetailDialog.close();
});

document.getElementById("edit-package-button").addEventListener("click", function () {
  const pkg = findPackage(loadPackages(), detailPackageId);
  if (pkg) openPackageForm(pkg);
});

document.getElementById("delete-package-button").addEventListener("click", function () {
  const list = loadPackages();
  const pkg = findPackage(list, detailPackageId);
  if (!pkg) return;
  if (!confirm("'" + pkg.name + "' 패키지와 방문 기록을 모두 삭제할까요? 되돌릴 수 없어요.")) return;
  savePackages(list.filter(function (p) {
    return p.id !== pkg.id;
  }));
  packageDetailDialog.close();
  renderPackages();
});

addVisitButton.addEventListener("click", function () {
  openVisitForm(null);
});


// ----- 패키지 추가·수정 창 -----

// pkg가 없으면 "추가", 있으면 "수정"
function openPackageForm(pkg) {
  packageForm.reset();
  const f = packageForm.elements;

  if (pkg) {
    packageEditingId = pkg.id;
    packageDialogTitle.textContent = "패키지 정보 수정";
    f.name.value = pkg.name;
    f.clinic.value = pkg.clinic || "";
    f.totalCount.value = pkg.totalCount;
    f.price.value = typeof pkg.price === "number" ? pkg.price : "";
    f.cycleValue.value = pkg.cycleValue || "";
    f.cycleUnit.value = pkg.cycleUnit;
    f.paidDate.value = pkg.paidDate || "";
    f.priorCount.value = pkg.priorCount || "";
    f.priorLastDate.value = pkg.priorLastDate || "";
  } else {
    packageEditingId = null;
    packageDialogTitle.textContent = "시술 패키지 추가";
    f.cycleUnit.value = "week";
    f.paidDate.value = todayString();
  }

  f.priorCount.setCustomValidity("");
  packageDialog.showModal();
}

// 칸을 고치면 "횟수가 너무 많아요" 경고를 지움 (저장할 때 다시 확인함)
packageForm.addEventListener("input", function () {
  packageForm.elements.priorCount.setCustomValidity("");
});

packageForm.addEventListener("submit", function (event) {
  event.preventDefault();

  const f = packageForm.elements;
  const name = f.name.value.trim();
  if (!name) {
    // 띄어쓰기만 넣은 경우
    f.name.value = "";
    f.name.focus();
    return;
  }

  const priorCount = f.priorCount.value === "" ? 0 : Math.max(0, Math.round(Number(f.priorCount.value)));
  const data = {
    name: name,
    clinic: f.clinic.value.trim(),
    totalCount: Math.max(1, Math.round(Number(f.totalCount.value))),
    price: f.price.value === "" ? null : Number(f.price.value),
    cycleValue: f.cycleValue.value === "" ? null : Math.max(1, Math.round(Number(f.cycleValue.value))),
    cycleUnit: f.cycleUnit.value,
    paidDate: f.paidDate.value,
    priorCount: priorCount,
    priorLastDate: priorCount > 0 ? f.priorLastDate.value : "",
  };

  const list = loadPackages();

  // 이미 받은 횟수 + 방문 기록 수가 총 횟수를 넘으면 저장하지 않고 알려 줌
  const editing = packageEditingId ? findPackage(list, packageEditingId) : null;
  const visitCount = editing ? editing.visits.length : 0;
  if (priorCount + visitCount > data.totalCount) {
    f.priorCount.setCustomValidity(
      visitCount
        ? "이미 받은 횟수(" + priorCount + "회)와 방문 기록(" + visitCount + "개)을 더하면 총 횟수(" +
          data.totalCount + "회)보다 많아요."
        : "이미 받은 횟수가 총 횟수(" + data.totalCount + "회)보다 많아요."
    );
    f.priorCount.reportValidity();
    return;
  }
  if (packageEditingId) {
    const index = list.findIndex(function (p) {
      return p.id === packageEditingId;
    });
    if (index !== -1) list[index] = Object.assign({}, list[index], data);
  } else {
    data.id = makeId();
    data.visits = [];
    data.createdAt = Date.now();
    list.push(data);
  }

  savePackages(list);
  packageDialog.close();
  renderPackages();
});

document.getElementById("package-cancel-button").addEventListener("click", function () {
  packageDialog.close();
});

addPackageButton.addEventListener("click", function () {
  openPackageForm(null);
});


// ----- 방문 추가·수정 창 -----

// visit이 없으면 "추가", 있으면 "수정"
function openVisitForm(visit) {
  visitForm.reset();
  const f = visitForm.elements;
  if (visit) {
    visitEditingId = visit.id;
    visitDialogTitle.textContent = "방문 기록 수정";
    f.date.value = visit.date;
    f.memo.value = visit.memo || "";
    visitDeleteButton.hidden = false;
  } else {
    visitEditingId = null;
    visitDialogTitle.textContent = "방문 추가";
    f.date.value = todayString();
    visitDeleteButton.hidden = true;
  }
  visitDialog.showModal();
}

visitForm.addEventListener("submit", function (event) {
  event.preventDefault();

  const f = visitForm.elements;
  const list = loadPackages();
  const pkg = findPackage(list, detailPackageId);
  if (!pkg) {
    visitDialog.close();
    return;
  }

  const data = { date: f.date.value, memo: f.memo.value.trim() };

  if (visitEditingId) {
    const visit = pkg.visits.find(function (v) {
      return v.id === visitEditingId;
    });
    if (visit) Object.assign(visit, data);
  } else {
    if (isComplete(pkg)) {
      // 이미 다 채웠으면 더 넣지 않음
      visitDialog.close();
      return;
    }
    data.id = makeId();
    pkg.visits.push(data);
  }

  savePackages(list);
  visitDialog.close();
  renderPackages(); // 다 채웠으면 여기서 "완료"로 옮겨짐
});

document.getElementById("visit-cancel-button").addEventListener("click", function () {
  visitDialog.close();
});

visitDeleteButton.addEventListener("click", function () {
  if (!confirm("이 방문 기록을 삭제할까요? 되돌릴 수 없어요.")) return;
  const list = loadPackages();
  const pkg = findPackage(list, detailPackageId);
  if (pkg) {
    pkg.visits = pkg.visits.filter(function (v) {
      return v.id !== visitEditingId;
    });
    savePackages(list);
  }
  visitDialog.close();
  renderPackages(); // 남은 횟수가 생기면 다시 "진행 중"으로
});

// 앱을 켜 둔 채 날짜가 바뀌면 "며칠 남음"을 다시 계산
document.addEventListener("visibilitychange", function () {
  if (!document.hidden) renderPackages();
});


// =====================================================
// ===== 관리 기록 · 탭 바꾸기 (피부과 / 사진 일지) =====
// =====================================================

const recordsTabs = document.querySelectorAll("#screen-records .sub-tab");

// name: "clinic"(피부과) 또는 "photos"(사진 일지)
function showRecordsPanel(name) {
  recordsTabs.forEach(function (tab) {
    const isActive = tab.dataset.panel === name;
    tab.classList.toggle("is-active", isActive);
    tab.setAttribute("aria-selected", isActive ? "true" : "false");
    document.getElementById("panel-" + tab.dataset.panel).hidden = !isActive;
  });

  // 위쪽 + 버튼은 시술 패키지 추가용이라 피부과 탭에서만 보임
  // (자리는 그대로 두어 제목 줄 높이가 바뀌지 않게)
  addPackageButton.style.visibility = name === "clinic" ? "" : "hidden";

  // 탭을 바꾸면 비교할 사진 고르기는 끝냄
  stopCompareMode();
}

recordsTabs.forEach(function (tab) {
  tab.addEventListener("click", function () {
    showRecordsPanel(tab.dataset.panel);
  });
});


// =====================================================
// ===== 관리 기록 · 사진 일지 =====
// =====================================================
// 얼굴 사진을 찍거나 앨범에서 골라, 날짜·컨디션·피부 상태 막대·요약과 함께 저장한다.
// 사진은 커서 localStorage(약 5MB) 대신 IndexedDB(브라우저 안의 더 큰 저장소)에 저장한다.
// 저장 전에 가로 1080px 정도로 줄이고, 격자에 보여 줄 작은 사진(가로 360px)도 따로 만든다.

// IndexedDB 이름과 그 안의 "사진" 보관함 이름
// 저장 모양: { id, date: "2026-12-19", condition: "good" | "normal" | "bad",
//   levels: { oil: 0~5, dryness: 0~5, heat: 0~5, inflammation: 0~5, itch: 0~5 },
//   memo: 글로 쓴 요약 (화면에는 "요약"으로 보임),
//   image: 사진 파일(가로 1080px 이하), thumb: 작은 사진 파일(가로 360px 이하), createdAt }
// levels가 없는 예전 기록은 모두 0(없음)으로 보여 준다.
const PHOTO_DB_NAME = "myVanity";
const PHOTO_STORE = "photos";

const PHOTO_MAX_WIDTH = 1080; // 저장할 사진 가로 크기
const THUMB_MAX_WIDTH = 360; // 격자에 보여 줄 작은 사진 가로 크기

const CONDITION_LABELS = {
  good: "좋음",
  normal: "보통",
  bad: "나쁨",
};

// 피부 상태 막대 목록. 항목을 더하거나 이름을 바꾸려면 여기만 고치면 된다.
const SKIN_LEVELS = [
  { key: "oil", label: "유분기" },
  { key: "dryness", label: "건조함" },
  { key: "heat", label: "열감" },
  { key: "inflammation", label: "염증" },
  { key: "itch", label: "가려움" },
];

// 막대 숫자(0~5) → 화면 글자
const LEVEL_WORDS = ["없음", "아주 낮음", "낮음", "보통", "높음", "아주 높음"];
const LEVEL_MAX = LEVEL_WORDS.length - 1;

const photoGrid = document.getElementById("photo-grid");
const levelList = document.getElementById("level-list");
const cameraInput = document.getElementById("camera-input");
const albumInput = document.getElementById("album-input");

const photoDialog = document.getElementById("photo-dialog");
const photoForm = document.getElementById("photo-form");
const photoDialogTitle = document.getElementById("photo-dialog-title");
const photoPreview = document.getElementById("photo-preview");
const photoSaveButton = document.getElementById("photo-save-button");
const photoDeleteButton = document.getElementById("photo-delete-button");

// 수정 중인 사진 id (새로 추가할 때는 null)
let photoEditingId = null;
// 새로 추가할 때 줄여 둔 사진 { image, thumb } (저장 버튼을 누르면 이걸 저장)
let pendingPhoto = null;
// 격자·미리 보기에 쓰고 있는 임시 사진 주소들 (다시 그릴 때 정리해서 메모리를 아낌)
let gridUrls = [];
let previewUrl = null;


// ----- IndexedDB 읽고 쓰기 -----
// IndexedDB는 결과가 "나중에" 오기 때문에 Promise(끝나면 알려 주는 약속)로 감싸서 쓴다.

let photoDbPromise = null;

function openPhotoDb() {
  if (!photoDbPromise) {
    photoDbPromise = new Promise(function (resolve, reject) {
      if (!window.indexedDB) {
        reject(new Error("이 브라우저는 IndexedDB를 쓸 수 없어요."));
        return;
      }
      const request = indexedDB.open(PHOTO_DB_NAME, 1);
      // 처음 열 때만: "사진" 보관함 만들기
      request.onupgradeneeded = function () {
        request.result.createObjectStore(PHOTO_STORE, { keyPath: "id" });
      };
      request.onsuccess = function () {
        resolve(request.result);
      };
      request.onerror = function () {
        reject(request.error);
      };
    });
    // 실패했으면 다음에 다시 시도할 수 있게
    photoDbPromise.catch(function () {
      photoDbPromise = null;
    });
  }
  return photoDbPromise;
}

// 보관함에 일 하나 시키기. mode: "readonly"(읽기) 또는 "readwrite"(쓰기)
function photoRequest(mode, work) {
  return openPhotoDb().then(function (db) {
    return new Promise(function (resolve, reject) {
      const transaction = db.transaction(PHOTO_STORE, mode);
      const request = work(transaction.objectStore(PHOTO_STORE));
      transaction.oncomplete = function () {
        resolve(request.result);
      };
      transaction.onerror = function () {
        reject(transaction.error);
      };
      transaction.onabort = function () {
        reject(transaction.error);
      };
    });
  });
}

function getAllPhotos() {
  return photoRequest("readonly", function (store) {
    return store.getAll();
  });
}

function getPhoto(id) {
  return photoRequest("readonly", function (store) {
    return store.get(id);
  });
}

function putPhoto(record) {
  return photoRequest("readwrite", function (store) {
    return store.put(record);
  }).then(function (result) {
    syncHooks.photoSaved(record.id);
    return result;
  });
}

function deletePhoto(id) {
  return photoRequest("readwrite", function (store) {
    return store.delete(id);
  }).then(function (result) {
    syncHooks.photoDeleted(id);
    return result;
  });
}

// 저장소 문제를 쉬운 말로 알려 줌
function alertPhotoError(error) {
  console.error(error);
  if (error && error.name === "QuotaExceededError") {
    alert("저장 공간이 부족해서 사진을 저장하지 못했어요. 필요 없는 사진을 지운 뒤 다시 해 주세요.");
  } else {
    alert("사진 저장소를 쓰지 못했어요. 이 브라우저에서는 사진 일지가 안 될 수 있어요.\n(" +
      (error && error.message ? error.message : error) + ")");
  }
}


// ----- 사진 줄이기 -----

// 고른 사진 파일을 그림으로 읽기
function loadImage(file) {
  return new Promise(function (resolve, reject) {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = function () {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = function () {
      URL.revokeObjectURL(url);
      reject(new Error("사진을 읽지 못했어요. 다른 사진으로 해 주세요."));
    };
    img.src = url;
  });
}

// 그림을 가로 maxWidth 이하로 줄여 JPEG 파일로 만들기 (작은 사진은 키우지 않음)
function resizeImage(img, maxWidth) {
  const scale = Math.min(1, maxWidth / img.naturalWidth);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(img.naturalWidth * scale);
  canvas.height = Math.round(img.naturalHeight * scale);
  canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
  return new Promise(function (resolve, reject) {
    canvas.toBlob(function (blob) {
      if (blob) resolve(blob);
      else reject(new Error("사진을 줄이지 못했어요."));
    }, "image/jpeg", 0.85);
  });
}


// ----- 격자 그리기 -----

// "2026-12-19" → "12/19"
function shortDate(text) {
  const parts = text.split("-");
  return Number(parts[1]) + "/" + Number(parts[2]);
}

// 컨디션 점 하나
function makeConditionDot(condition) {
  const dot = document.createElement("span");
  dot.className = "condition-dot is-" + condition;
  dot.setAttribute("aria-hidden", "true");
  return dot;
}

// 격자 칸 하나 (누르면 수정 창. 비교할 사진 고르는 중이면 고르기)
function makePhotoCell(photo) {
  const li = document.createElement("li");
  const button = document.createElement("button");
  button.type = "button";
  button.className = "photo-cell";
  button.dataset.id = photo.id;
  button.setAttribute(
    "aria-label",
    photo.date + " 사진, 컨디션 " + CONDITION_LABELS[photo.condition] + (photo.memo ? ", " + photo.memo : "")
  );

  const url = URL.createObjectURL(photo.thumb || photo.image);
  gridUrls.push(url);
  const img = document.createElement("img");
  img.src = url;
  img.alt = "";

  const dot = makeConditionDot(photo.condition);
  dot.classList.add("photo-cell-dot");

  const date = document.createElement("span");
  date.className = "photo-cell-date";
  date.textContent = shortDate(photo.date);

  // 비교할 사진으로 골랐을 때 보이는 번호 (1, 2)
  const pick = document.createElement("span");
  pick.className = "photo-cell-pick";
  pick.setAttribute("aria-hidden", "true");

  button.appendChild(img);
  button.appendChild(dot);
  button.appendChild(date);
  button.appendChild(pick);
  button.addEventListener("click", function () {
    if (compareMode) {
      toggleComparePick(photo.id);
    } else {
      openPhotoForEdit(photo.id);
    }
  });

  li.appendChild(button);
  return li;
}

function renderPhotos() {
  return getAllPhotos().then(function (photos) {
    // 최신순: 날짜가 늦은 것이 먼저, 같은 날이면 나중에 넣은 것이 먼저
    photos.sort(function (a, b) {
      if (a.date !== b.date) return a.date < b.date ? 1 : -1;
      return b.createdAt - a.createdAt;
    });

    // 지난번에 만든 임시 사진 주소 정리
    gridUrls.forEach(function (url) {
      URL.revokeObjectURL(url);
    });
    gridUrls = [];
    photoGrid.innerHTML = "";
    photoCount = photos.length;

    // 사진이 2장보다 적어지면 비교 고르기를 끝냄
    if (photos.length < 2) stopCompareMode();

    if (photos.length === 0) {
      const li = document.createElement("li");
      li.className = "empty photo-grid-empty";
      li.textContent = "아직 사진이 없어요. '사진 찍기'로 오늘 얼굴을 남겨 보세요.";
      photoGrid.appendChild(li);
      return;
    }
    photos.forEach(function (photo) {
      photoGrid.appendChild(makePhotoCell(photo));
    });
    showComparePicks(); // 고르는 중이었으면 고른 표시를 다시 붙임
  }).catch(function (error) {
    console.error(error);
    photoGrid.innerHTML = "";
    const li = document.createElement("li");
    li.className = "empty photo-grid-empty";
    li.textContent = "이 브라우저에서는 사진을 불러오지 못했어요.";
    photoGrid.appendChild(li);
  });
}


// ----- 추가·수정 창 -----

function setPreview(blob) {
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  previewUrl = URL.createObjectURL(blob);
  photoPreview.src = previewUrl;
}

// ----- 피부 상태 막대 -----

// 막대 옆 글자: "3 · 보통"
function levelText(value) {
  return value + " · " + LEVEL_WORDS[value];
}

// 창 안에 막대 5개 만들기 (처음 한 번만)
function buildLevelSliders() {
  SKIN_LEVELS.forEach(function (item) {
    const row = document.createElement("div");
    row.className = "level-row";

    const head = document.createElement("div");
    head.className = "level-head";
    const name = document.createElement("label");
    name.className = "level-name";
    name.htmlFor = "level-" + item.key;
    name.textContent = item.label;
    const value = document.createElement("output");
    value.className = "level-value";
    value.id = "level-value-" + item.key;
    value.htmlFor = "level-" + item.key;
    head.appendChild(name);
    head.appendChild(value);

    const slider = document.createElement("input");
    slider.type = "range";
    slider.className = "level-slider";
    slider.id = "level-" + item.key;
    slider.name = "level-" + item.key;
    slider.min = "0";
    slider.max = String(LEVEL_MAX);
    slider.step = "1";
    slider.value = "0";
    // 움직일 때마다 옆 글자를 바꿈
    slider.addEventListener("input", function () {
      showLevel(item.key, Number(slider.value));
    });

    // 막대 아래 양 끝 글자: 낮음 ……… 높음
    const ends = document.createElement("div");
    ends.className = "level-ends";
    ends.setAttribute("aria-hidden", "true");
    const low = document.createElement("span");
    low.textContent = "낮음";
    const high = document.createElement("span");
    high.textContent = "높음";
    ends.appendChild(low);
    ends.appendChild(high);

    row.appendChild(head);
    row.appendChild(slider);
    row.appendChild(ends);
    levelList.appendChild(row);
  });
}

// 막대 하나를 value(0~5)로 맞추고 옆 글자도 바꿈
function showLevel(key, value) {
  const slider = document.getElementById("level-" + key);
  slider.value = String(value);
  slider.setAttribute("aria-valuetext", LEVEL_WORDS[value]);
  document.getElementById("level-value-" + key).textContent = levelText(value);
}

// 저장된 값(없으면 0)으로 막대 5개 맞추기
function setLevels(levels) {
  SKIN_LEVELS.forEach(function (item) {
    showLevel(item.key, levelOf(levels, item.key));
  });
}

// 저장된 막대 값 하나 (없거나 이상한 값이면 0)
function levelOf(levels, key) {
  const saved = levels ? Number(levels[key]) : 0;
  return saved >= 0 && saved <= LEVEL_MAX ? Math.round(saved) : 0;
}

// 막대 5개의 지금 값 읽기
function readLevels() {
  const levels = {};
  SKIN_LEVELS.forEach(function (item) {
    levels[item.key] = Number(document.getElementById("level-" + item.key).value);
  });
  return levels;
}

buildLevelSliders();


// 새 사진: 줄여 둔 사진을 미리 보여 주고, 날짜는 오늘·컨디션은 보통·막대는 모두 0(없음)으로 시작
function openPhotoForNew(resized) {
  photoForm.reset();
  photoEditingId = null;
  pendingPhoto = resized;
  photoDialogTitle.textContent = "사진 기록";
  setPreview(resized.image);
  photoForm.elements.date.value = todayString();
  photoForm.elements.condition.value = "normal";
  setLevels(null);
  photoDeleteButton.hidden = true;
  photoSaveButton.disabled = false;
  photoDialog.showModal();
}

// 저장된 사진 고치기
function openPhotoForEdit(id) {
  getPhoto(id).then(function (photo) {
    if (!photo) {
      renderPhotos();
      return;
    }
    photoForm.reset();
    photoEditingId = id;
    pendingPhoto = null;
    photoDialogTitle.textContent = "사진 기록 수정";
    setPreview(photo.image);
    photoForm.elements.date.value = photo.date;
    photoForm.elements.condition.value = photo.condition;
    photoForm.elements.memo.value = photo.memo || "";
    setLevels(photo.levels);
    photoDeleteButton.hidden = false;
    photoSaveButton.disabled = false;
    photoDialog.showModal();
  }).catch(alertPhotoError);
}

// 사진을 찍거나 고르면: 줄이고 → 창 열기
function handlePhotoFile(input) {
  const file = input.files && input.files[0];
  input.value = ""; // 같은 사진을 다시 골라도 알아채도록 비워 둠
  if (!file) return;

  loadImage(file).then(function (img) {
    return Promise.all([resizeImage(img, PHOTO_MAX_WIDTH), resizeImage(img, THUMB_MAX_WIDTH)]);
  }).then(function (blobs) {
    openPhotoForNew({ image: blobs[0], thumb: blobs[1] });
  }).catch(function (error) {
    console.error(error);
    alert(error.message || "사진을 읽지 못했어요.");
  });
}

cameraInput.addEventListener("change", function () {
  handlePhotoFile(cameraInput);
});
albumInput.addEventListener("change", function () {
  handlePhotoFile(albumInput);
});

document.getElementById("take-photo-button").addEventListener("click", function () {
  cameraInput.click();
});
document.getElementById("pick-photo-button").addEventListener("click", function () {
  albumInput.click();
});

// 저장 버튼
photoForm.addEventListener("submit", function (event) {
  event.preventDefault();
  const f = photoForm.elements;
  const data = {
    date: f.date.value,
    condition: f.condition.value || "normal",
    levels: readLevels(),
    memo: f.memo.value.trim(), // 요약
  };

  // 저장하는 동안 두 번 눌리지 않게
  photoSaveButton.disabled = true;

  let saving;
  if (photoEditingId) {
    // 수정: 사진은 그대로, 날짜·컨디션·막대·요약만 바꿈
    saving = getPhoto(photoEditingId).then(function (photo) {
      if (!photo) return;
      return putPhoto(Object.assign(photo, data));
    });
  } else {
    if (!pendingPhoto) {
      photoDialog.close();
      return;
    }
    data.id = makeId();
    data.image = pendingPhoto.image;
    data.thumb = pendingPhoto.thumb;
    data.createdAt = Date.now();
    saving = putPhoto(data);
  }

  saving.then(function () {
    photoDialog.close();
    return renderPhotos();
  }).catch(function (error) {
    photoSaveButton.disabled = false;
    alertPhotoError(error);
  });
});

document.getElementById("photo-cancel-button").addEventListener("click", function () {
  photoDialog.close();
});

// 삭제 버튼
photoDeleteButton.addEventListener("click", function () {
  if (!confirm("이 사진을 삭제할까요? 되돌릴 수 없어요.")) return;
  deletePhoto(photoEditingId).then(function () {
    photoDialog.close();
    return renderPhotos();
  }).catch(alertPhotoError);
});

// 창이 닫히면(저장·취소·Esc) 미리 보기 정리
photoDialog.addEventListener("close", function () {
  pendingPhoto = null;
  photoEditingId = null;
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  previewUrl = null;
  photoPreview.removeAttribute("src");
});


// =====================================================
// ===== 관리 기록 · 사진 일지 · 두 장 비교 =====
// =====================================================
// "두 장 비교하기"를 누르면 격자에서 사진 두 장을 고를 수 있다.
// 두 장을 고르면 비교 창이 열려, 위에 두 날짜와 그 사이 며칠이 지났는지,
// 아래에 사진을 나란히 보여 준다 (날짜가 이른 사진이 왼쪽).

const compareButton = document.getElementById("compare-button");
const compareBar = document.getElementById("compare-bar");
const compareBarText = document.getElementById("compare-bar-text");
const compareDialog = document.getElementById("compare-dialog");
const compareGap = document.getElementById("compare-gap");

// 비교할 사진을 고르는 중인지
let compareMode = false;
// 고른 사진 id (고른 순서대로, 최대 2개)
let comparePicks = [];
// 지금 저장된 사진 수 (renderPhotos가 채움)
let photoCount = 0;
// 비교 창에 쓰고 있는 임시 사진 주소 (창을 닫을 때 정리)
let compareUrls = [];

// 고르기 시작
function startCompareMode() {
  if (photoCount < 2) {
    alert("사진이 2장 이상 있어야 비교할 수 있어요.");
    return;
  }
  compareMode = true;
  comparePicks = [];
  showComparePicks();
}

// 고르기 끝 (취소, 비교 창 열림, 탭 바꿈 등)
function stopCompareMode() {
  compareMode = false;
  comparePicks = [];
  showComparePicks();
}

// 고른 상태를 화면에 표시: 안내 줄, 격자 칸의 번호
function showComparePicks() {
  compareBar.hidden = !compareMode;
  compareButton.hidden = compareMode;
  photoGrid.classList.toggle("is-picking", compareMode);
  compareBarText.textContent = "비교할 사진 2장을 눌러 주세요 (" + comparePicks.length + "/2)";

  photoGrid.querySelectorAll(".photo-cell").forEach(function (cell) {
    const index = comparePicks.indexOf(cell.dataset.id);
    const picked = compareMode && index !== -1;
    cell.classList.toggle("is-picked", picked);
    cell.querySelector(".photo-cell-pick").textContent = picked ? index + 1 : "";
    // 고르는 중일 때만 "골랐음/안 골랐음"을 화면 읽기 프로그램에 알려 줌
    if (compareMode) {
      cell.setAttribute("aria-pressed", picked ? "true" : "false");
    } else {
      cell.removeAttribute("aria-pressed");
    }
  });
}

// 격자 칸을 눌렀을 때: 고르거나 고른 것을 풀기. 두 장이 되면 비교 창 열기
function toggleComparePick(id) {
  if (comparePicks.includes(id)) {
    comparePicks = comparePicks.filter(function (pickedId) {
      return pickedId !== id;
    });
  } else {
    comparePicks.push(id);
  }
  showComparePicks();

  if (comparePicks.length === 2) {
    const ids = comparePicks.slice();
    stopCompareMode();
    openCompare(ids);
  }
}

// 두 날짜 사이 며칠 지났는지 글자
function gapText(earlier, later) {
  const days = countDays(earlier, later) - 1;
  if (days === 0) return "같은 날";
  return days + "일 지남";
}

// 비교 창 위쪽 날짜 칸 하나: 날짜 + 컨디션 점
function fillCompareDate(element, photo) {
  element.innerHTML = "";
  const date = document.createElement("span");
  date.className = "compare-date-text";
  date.textContent = photo.date;
  const condition = document.createElement("span");
  condition.className = "compare-condition";
  condition.appendChild(makeConditionDot(photo.condition));
  condition.appendChild(document.createTextNode(" " + (CONDITION_LABELS[photo.condition] || "")));
  element.appendChild(date);
  element.appendChild(condition);
}

function clearCompareUrls() {
  compareUrls.forEach(function (url) {
    URL.revokeObjectURL(url);
  });
  compareUrls = [];
}

// 비교 창 열기 (ids: 사진 id 두 개)
function openCompare(ids) {
  Promise.all([getPhoto(ids[0]), getPhoto(ids[1])]).then(function (photos) {
    if (!photos[0] || !photos[1]) {
      renderPhotos();
      return;
    }
    // 날짜가 이른 사진이 왼쪽 (같은 날이면 먼저 넣은 사진이 왼쪽)
    photos.sort(function (a, b) {
      if (a.date !== b.date) return a.date < b.date ? -1 : 1;
      return a.createdAt - b.createdAt;
    });

    clearCompareUrls();
    photos.forEach(function (photo, index) {
      fillCompareDate(document.getElementById("compare-date-" + index), photo);
      const url = URL.createObjectURL(photo.image);
      compareUrls.push(url);
      const img = document.getElementById("compare-photo-" + index);
      img.src = url;
      img.alt = photo.date + " 사진";
    });
    compareGap.textContent = gapText(photos[0].date, photos[1].date);
    fillCompareLevels(photos);
    photos.forEach(function (photo, index) {
      const memo = document.getElementById("compare-memo-" + index);
      memo.textContent = photo.memo || "요약 없음";
      memo.classList.toggle("is-empty", !photo.memo);
    });

    compareDialog.showModal();
  }).catch(alertPhotoError);
}

// 읽기 전용 작은 막대 하나: 민트로 채운 정도 + "4 · 높음"
function makeMiniBar(value, label, side) {
  const wrap = document.createElement("div");
  wrap.className = "mini-level";

  const bar = document.createElement("div");
  bar.className = "mini-bar";
  bar.setAttribute("role", "img");
  bar.setAttribute("aria-label", side + " " + label + " " + value + "/" + LEVEL_MAX + " " + LEVEL_WORDS[value]);
  const fill = document.createElement("div");
  fill.className = "mini-bar-fill";
  fill.style.width = (value / LEVEL_MAX) * 100 + "%";
  bar.appendChild(fill);

  const text = document.createElement("span");
  text.className = "mini-level-text";
  text.setAttribute("aria-hidden", "true");
  text.textContent = levelText(value);

  wrap.appendChild(bar);
  wrap.appendChild(text);
  return wrap;
}

// 피부 상태: 항목마다 이름 + 달라진 정도(↑2 / ↓1 / 그대로), 아래에 왼쪽·오른쪽 사진의 막대
function fillCompareLevels(photos) {
  const list = document.getElementById("compare-levels");
  list.innerHTML = "";

  SKIN_LEVELS.forEach(function (item) {
    const before = levelOf(photos[0].levels, item.key);
    const after = levelOf(photos[1].levels, item.key);

    const row = document.createElement("div");
    row.className = "compare-level-row";

    const head = document.createElement("div");
    head.className = "level-head";
    const name = document.createElement("span");
    name.className = "level-name";
    name.textContent = item.label;
    const change = document.createElement("span");
    change.className = "level-change";
    const diff = after - before;
    if (diff > 0) {
      change.textContent = "↑" + diff + " 높아짐";
    } else if (diff < 0) {
      change.textContent = "↓" + -diff + " 낮아짐";
    } else {
      change.textContent = "그대로";
    }
    head.appendChild(name);
    head.appendChild(change);

    const bars = document.createElement("div");
    bars.className = "compare-level-bars";
    bars.appendChild(makeMiniBar(before, item.label, "왼쪽 사진"));
    bars.appendChild(makeMiniBar(after, item.label, "오른쪽 사진"));

    row.appendChild(head);
    row.appendChild(bars);
    list.appendChild(row);
  });
}

compareButton.addEventListener("click", startCompareMode);
document.getElementById("compare-cancel-button").addEventListener("click", stopCompareMode);

document.getElementById("compare-close-button").addEventListener("click", function () {
  compareDialog.close();
});

// "다른 사진 고르기": 창을 닫고 바로 다시 고르기
document.getElementById("compare-again-button").addEventListener("click", function () {
  compareDialog.close();
  startCompareMode();
});

compareDialog.addEventListener("close", function () {
  clearCompareUrls();
  document.getElementById("compare-photo-0").removeAttribute("src");
  document.getElementById("compare-photo-1").removeAttribute("src");
});


// =====================================================
// ===== 설정 · 백업 (내보내기 / 가져오기) =====
// =====================================================
// 톱니바퀴를 누르면 설정 화면이 열린다.
// "데이터 내보내기": 사진을 뺀 모든 기록을 날짜가 붙은 JSON 파일 하나로 저장
//   (JSON = 글자로 된 데이터 파일 형식. 메모장으로도 열어 볼 수 있다)
// "사진 내보내기": 사진 일지를 따로 JSON 파일로 저장 (사진은 글자로 바꿔서 넣음)
// "가져오기": 위 두 파일 중 하나를 골라 지금 기록에 합친다.
//   같은 기록(같은 id)이 이미 있으면 그대로 두고, 없는 것만 더한다. 지우는 건 없다.

// 내보낸 파일 맨 앞에 붙는 표시. 가져올 때 "이 앱 파일이 맞는지" 확인하는 데 쓴다.
const BACKUP_APP = "my-vanity";
const BACKUP_VERSION = 1;

const exportDataButton = document.getElementById("export-data-button");
const exportPhotosButton = document.getElementById("export-photos-button");
const importButton = document.getElementById("import-button");
const importInput = document.getElementById("import-input");

document.getElementById("settings-button").addEventListener("click", function () {
  showScreen("screen-settings");
});


// ----- 서버 연결 테스트 (api/hello.js) -----
// 화면 쪽 코드는 서버 주소만 알고, 열쇠(API 키)는 모른다.

const serverTestButton = document.getElementById("server-test-button");
const serverTestResult = document.getElementById("server-test-result");

function showServerTestResult(text) {
  serverTestResult.textContent = text;
  serverTestResult.hidden = false;
}

serverTestButton.addEventListener("click", function () {
  // index.html을 파일로 바로 열면 서버가 없음
  if (location.protocol === "file:") {
    showServerTestResult(
      "지금은 index.html을 파일로 바로 연 상태라 서버가 없어요. " +
      "터미널에서 vercel dev를 켜고 http://localhost:3000 으로 열어 주세요."
    );
    return;
  }

  const done = setBusy(serverTestButton, "물어보는 중…");
  fetch("/api/hello", { cache: "no-store" })
    .then(function (response) {
      if (!response.ok) throw new Error("서버 답 번호 " + response.status);
      return response.json();
    })
    .then(function (data) {
      showServerTestResult("연결 성공! 서버의 답: " + data.message);
    })
    .catch(function (error) {
      showServerTestResult(
        "연결 실패 (" + error.message + "). " +
        "vercel dev가 켜져 있는지, 인터넷이 되는지 확인해 주세요."
      );
    })
    .finally(done);
});


// ----- 파일로 내려받기 -----

// parts: 파일에 들어갈 글자 조각들. 사진 파일처럼 클 때 한 덩어리로 합치지 않고 조각째 넘긴다.
function downloadFile(parts, fileName) {
  const blob = new Blob(parts, { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // 바로 지우면 내려받기가 끊길 수 있어서 조금 뒤에 정리
  setTimeout(function () {
    URL.revokeObjectURL(url);
  }, 60000);
}

// 버튼을 "하는 중…"으로 바꿔 두 번 누르지 않게. 끝나면 원래대로 돌리는 함수를 돌려줌
function setBusy(button, busyText) {
  const original = button.textContent;
  button.disabled = true;
  button.textContent = busyText;
  return function () {
    button.disabled = false;
    button.textContent = original;
  };
}


// ----- 데이터 내보내기 -----

exportDataButton.addEventListener("click", function () {
  const backup = {
    app: BACKUP_APP,
    kind: "data",
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    data: {
      products: loadProducts(),
      routineList: loadRoutineList(),
      weekPlan: loadWeekPlan(),
      checks: loadChecks(),
      clinicPackages: loadPackages(),
      weatherSettings: loadWeatherSettings(),
      // 한 번도 안 바꿨으면 null
      sellers: localStorage.getItem(SELLERS_KEY) === null ? null : loadSellerSettings(),
      sales: localStorage.getItem(SALES_KEY) === null ? null : loadSales(),
    },
  };
  // 사람이 열어 봐도 읽기 쉽게 줄을 바꿔서 저장
  downloadFile([JSON.stringify(backup, null, 2)], "GyeolLog-기록-" + todayString() + ".json");
});


// ----- 사진 내보내기 -----

// 사진 파일(Blob) → 글자로 바꾼 사진 ("data:image/jpeg;base64,...")
function blobToDataUrl(blob) {
  return new Promise(function (resolve, reject) {
    const reader = new FileReader();
    reader.onload = function () {
      resolve(reader.result);
    };
    reader.onerror = function () {
      reject(reader.error);
    };
    reader.readAsDataURL(blob);
  });
}

// 글자로 바꾼 사진 → 다시 사진 파일(Blob)
function dataUrlToBlob(dataUrl) {
  const comma = dataUrl.indexOf(",");
  const type = (dataUrl.slice(5, comma).split(";")[0]) || "image/jpeg";
  const bytes = atob(dataUrl.slice(comma + 1));
  const array = new Uint8Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) {
    array[i] = bytes.charCodeAt(i);
  }
  return new Blob([array], { type: type });
}

exportPhotosButton.addEventListener("click", function () {
  const done = setBusy(exportPhotosButton, "사진 모으는 중…");

  getAllPhotos().then(function (photos) {
    if (photos.length === 0) {
      alert("저장된 사진이 없어요.");
      return;
    }
    // 오래된 사진부터 순서대로
    photos.sort(function (a, b) {
      if (a.date !== b.date) return a.date < b.date ? -1 : 1;
      return a.createdAt - b.createdAt;
    });

    const header = {
      app: BACKUP_APP,
      kind: "photos",
      version: BACKUP_VERSION,
      exportedAt: new Date().toISOString(),
    };
    // 파일 앞부분: {"app":..., "photos":[  (마지막 "}"를 떼고 사진 목록을 이어 붙임)
    const parts = [JSON.stringify(header).slice(0, -1) + ',"photos":['];

    // 사진을 한 장씩 글자로 바꿔 붙임 (한꺼번에 하면 휴대폰 메모리가 모자랄 수 있음)
    let chain = Promise.resolve();
    photos.forEach(function (photo, index) {
      chain = chain.then(function () {
        return Promise.all([
          photo.image ? blobToDataUrl(photo.image) : "",
          photo.thumb ? blobToDataUrl(photo.thumb) : "",
        ]).then(function (urls) {
          const copy = Object.assign({}, photo, { image: urls[0], thumb: urls[1] });
          if (index > 0) parts.push(",");
          parts.push(JSON.stringify(copy));
        });
      });
    });

    return chain.then(function () {
      parts.push("]}");
      downloadFile(parts, "GyeolLog-사진-" + todayString() + ".json");
    });
  }).catch(function (error) {
    console.error(error);
    alert("사진을 내보내지 못했어요.\n(" + (error && error.message ? error.message : error) + ")");
  }).then(done);
});


// ----- 가져오기 -----

importButton.addEventListener("click", function () {
  importInput.click();
});

importInput.addEventListener("change", function () {
  const file = importInput.files[0];
  importInput.value = ""; // 같은 파일을 다시 골라도 다시 동작하게
  if (!file) return;

  const done = setBusy(importButton, "읽는 중…");
  file.text().then(function (text) {
    let backup = null;
    try {
      backup = JSON.parse(text);
    } catch (error) {
      backup = null;
    }
    if (!backup || backup.app !== BACKUP_APP) {
      alert("'Gyeol Log'에서 내보낸 파일이 아니에요. 파일을 다시 확인해 주세요.");
      return;
    }
    if (backup.kind === "data" && backup.data && typeof backup.data === "object") {
      return importData(backup);
    }
    if (backup.kind === "photos" && Array.isArray(backup.photos)) {
      return importPhotos(backup);
    }
    alert("파일 내용을 알아보지 못했어요.");
  }).catch(function (error) {
    console.error(error);
    alert("가져오지 못했어요.\n(" + (error && error.message ? error.message : error) + ")");
  }).then(done);
});

// "2026-12-19T03:00:00Z" → "2026-12-19"에 내보낸 파일
function exportedText(backup) {
  const day = typeof backup.exportedAt === "string" ? backup.exportedAt.slice(0, 10) : "";
  return day ? day + "에 내보낸 " : "";
}

// id로 합치기: 지금 목록에 없는 id만 뒤에 더함. 더한 개수를 돌려줌
// isValid: 들여올 만한 기록인지 확인하는 함수
function mergeById(current, incoming, isValid) {
  if (!Array.isArray(incoming)) return 0;
  const ids = new Set(current.map(function (item) {
    return item.id;
  }));
  let added = 0;
  incoming.forEach(function (item) {
    if (!item || typeof item !== "object" || typeof item.id !== "string") return;
    if (ids.has(item.id) || !isValid(item)) return;
    current.push(item);
    ids.add(item.id);
    added++;
  });
  return added;
}

function importData(backup) {
  const data = backup.data;
  const countOf = function (list) {
    return Array.isArray(list) ? list.length : 0;
  };
  const ok = confirm(
    exportedText(backup) + "기록 파일을 지금 기록에 합칠까요?\n\n" +
    "파일 안: 화장품 " + countOf(data.products) + "개, 루틴 " + countOf(data.routineList) +
    "개, 시술 패키지 " + countOf(data.clinicPackages) + "개\n\n" +
    "이미 있는 기록은 그대로 두고, 없는 것만 더해요."
  );
  if (!ok) return;

  const added = mergeData(data);

  // 화면 전부 다시 그리기
  renderProducts(); // 안에서 루틴도 다시 그림
  renderPackages();
  renderToday();
  renderSellers();
  refreshSales(); // 설정의 세일 목록과 찾기 화면의 세일 달력

  alert(
    "합쳤어요!\n새로 더한 것: 화장품 " + added.products + "개, 루틴 " + added.routines +
    "개, 시술 패키지 " + added.packages + "개\n(이미 있던 기록은 그대로 뒀어요)"
  );
}

// 다른 곳(백업 파일, 다른 기기)에서 온 기록 data를 지금 기록에 합친다.
// 이미 있는 기록은 그대로 두고 없는 것만 더한다. 지우는 건 없다.
// 가져오기와 기기 연동(sync.js)이 함께 쓴다. 새로 더한 개수를 돌려줌.
function mergeData(data) {
  // 1) 화장품
  const products = loadProducts();
  const addedProducts = mergeById(products, data.products, function (p) {
    return typeof p.name === "string";
  });
  // 이미 있는 제품이라도 성분 분석·AI 요약·가격 비교가 비어 있으면 들어온 쪽 것을 채움
  if (Array.isArray(data.products)) {
    data.products.forEach(function (incoming) {
      if (!analysisOf(incoming) && !aiSummaryOf(incoming) && !pricesOf(incoming)) return;
      const mine = products.find(function (p) {
        return p.id === incoming.id;
      });
      if (!mine) return;
      if (!analysisOf(mine) && analysisOf(incoming)) mine.analysis = incoming.analysis;
      if (!aiSummaryOf(mine) && aiSummaryOf(incoming)) mine.aiSummary = incoming.aiSummary;
      if (!pricesOf(mine) && pricesOf(incoming)) mine.prices = incoming.prices;
    });
  }
  saveProducts(products);

  // 2) 루틴
  const routines = loadRoutineList();
  const addedRoutines = mergeById(routines, data.routineList, function (r) {
    return TIMES.includes(r.time);
  });
  saveRoutineList(routines);

  // 3) 주간 표: 지금 비어 있는 칸만 파일 내용으로 채움 (있는 루틴일 때만)
  const plan = loadWeekPlan();
  const incomingPlan = data.weekPlan && typeof data.weekPlan === "object" ? data.weekPlan : {};
  const routineIds = new Set(routines.map(function (r) {
    return r.id;
  }));
  DAYS.forEach(function (day) {
    const incomingDay = incomingPlan[day.key] || {};
    TIMES.forEach(function (time) {
      const id = incomingDay[time];
      if (!plan[day.key][time] && typeof id === "string" && routineIds.has(id)) {
        plan[day.key][time] = id;
      }
    });
  });
  saveWeekPlan(plan);

  // 4) 오늘 체크 기록: 없는 날짜·시간대는 더하고, 같은 루틴이면 체크한 것을 합침
  const checks = loadChecks();
  const incomingChecks = data.checks && typeof data.checks === "object" ? data.checks : {};
  Object.keys(incomingChecks).forEach(function (date) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
    const incomingDay = incomingChecks[date] || {};
    TIMES.forEach(function (time) {
      const entry = incomingDay[time];
      if (!entry || !Array.isArray(entry.done)) return;
      if (!checks[date]) checks[date] = {};
      const mine = checks[date][time];
      if (!mine) {
        checks[date][time] = { routineId: entry.routineId, done: entry.done.slice() };
      } else if (mine.routineId === entry.routineId && Array.isArray(mine.done)) {
        entry.done.forEach(function (id) {
          if (!mine.done.includes(id)) mine.done.push(id);
        });
      }
    });
  });
  saveChecks(checks);

  // 5) 피부과 시술 패키지
  const packages = loadPackages();
  const addedPackages = mergeById(packages, data.clinicPackages, function (p) {
    return typeof p.name === "string";
  });
  savePackages(packages);

  // 6) 날씨 설정: 이 브라우저에서 아직 한 번도 바꾼 적 없을 때만 파일 내용을 씀
  if (localStorage.getItem(WEATHER_SETTINGS_KEY) === null && data.weatherSettings) {
    saveWeatherSettings(cleanWeatherSettings(data.weatherSettings));
    fillWeatherForm();
    refreshWeather(false); // 도시가 바뀌었을 수 있음
  }

  // 7) 공식 판매처 목록 (sellers.js)
  mergeSellerSettings(data.sellers);

  // 8) 세일 일정 (sales.js)
  mergeSales(data.sales);

  return { products: addedProducts, routines: addedRoutines, packages: addedPackages };
}

function importPhotos(backup) {
  const ok = confirm(
    exportedText(backup) + "사진 파일을 사진 일지에 합칠까요?\n\n" +
    "파일 안: 사진 " + backup.photos.length + "장\n" +
    "이미 있는 사진은 그대로 두고, 없는 것만 더해요."
  );
  if (!ok) return;

  importButton.textContent = "사진 넣는 중…";
  let added = 0;
  let skipped = 0;

  // 한 장씩 차례로 저장
  let chain = Promise.resolve();
  backup.photos.forEach(function (item) {
    chain = chain.then(function () {
      if (!item || typeof item.id !== "string" || typeof item.image !== "string" ||
          !item.image.startsWith("data:image/")) {
        skipped++;
        return;
      }
      return getPhoto(item.id).then(function (existing) {
        if (existing) {
          skipped++;
          return;
        }
        const record = Object.assign({}, item, {
          image: dataUrlToBlob(item.image),
          // 작은 사진이 없으면 큰 사진을 대신 씀
          thumb: typeof item.thumb === "string" && item.thumb.startsWith("data:image/")
            ? dataUrlToBlob(item.thumb)
            : dataUrlToBlob(item.image),
        });
        return putPhoto(record).then(function () {
          added++;
        });
      });
    });
  });

  return chain.then(function () {
    renderPhotos();
    alert("사진 " + added + "장을 더했어요." +
      (skipped ? "\n(이미 있거나 읽을 수 없는 " + skipped + "장은 건너뛰었어요)" : ""));
  }, function (error) {
    renderPhotos();
    if (added) alert("사진 " + added + "장까지 넣고 멈췄어요.");
    alertPhotoError(error);
  });
}


// =====================================================
// ===== 처음 열었을 때 =====
// =====================================================
// 맨 아래에 둬야 위에서 만든 것들을 모두 쓸 수 있음
migrateOldRoutines(); // 예전 루틴(아침 1개·저녁 1개)이 있으면 새 모양으로 한 번만 옮김
renderProducts(); // 안에서 renderRoutines()도 함께 부름
renderPackages();
renderPhotos();
fillWeatherForm(); // 설정 화면의 도시·기준 숫자 칸
refreshWeather(false); // 지금 날씨 받아 오기 (30분 안에 받은 게 있으면 그대로 씀)
