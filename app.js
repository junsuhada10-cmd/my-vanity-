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

  // 3) 새 화면은 맨 위부터 보이게
  window.scrollTo(0, 0);

  // 4) "오늘" 화면은 열 때마다 오늘로 돌아가서 다시 그림 (날짜가 바뀌었을 수도 있으니)
  if (screenId === "screen-today") {
    previewDayKey = null;
    renderToday();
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

// 제품 한 개를 카드로 만들기
function makeProductItem(product) {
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

  button.appendChild(name);
  if (infoParts.length) button.appendChild(info);
  if (dateParts.length) button.appendChild(dates);
  if (days.textContent) button.appendChild(days);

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
function fillList(listElement, products, emptyText) {
  listElement.innerHTML = "";
  if (products.length === 0) {
    const li = document.createElement("li");
    li.className = "empty";
    li.textContent = emptyText;
    listElement.appendChild(li);
    return;
  }
  products.forEach(function (product) {
    listElement.appendChild(makeProductItem(product));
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

  fillList(listCurrent, current, "지금 쓰는 화장품이 없어요. + 버튼으로 추가해 보세요.");
  fillList(listPast, past, "예전에 쓴 화장품이 없어요.");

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
    productForm.elements.endDate.value = product.endDate || "";
    productForm.elements.status.value = product.status;
    deleteButton.hidden = false;
  } else {
    editingId = null;
    productDialogTitle.textContent = "제품 추가";
    productForm.elements.status.value = "using";
    deleteButton.hidden = true;
  }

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
// 저장 모양: [{ id, name, time: "morning" 또는 "evening", steps: [제품 id, ...], createdAt }, ...]
const ROUTINE_LIST_KEY = "myVanity.routineList";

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
      return r;
    });
  } catch (error) {
    return [];
  }
}

function saveRoutineList(list) {
  localStorage.setItem(ROUTINE_LIST_KEY, JSON.stringify(list));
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

  routineDetailTitle.textContent = routine.name + " (" + TIME_LABELS[routine.time] + ")";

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

// routine이 없으면 "새 루틴", 있으면 "이름·시간대 바꾸기"
function openInfoForm(routine) {
  routineInfoForm.reset();
  if (routine) {
    infoEditingId = routine.id;
    routineInfoTitle.textContent = "이름·시간대 바꾸기";
    routineInfoForm.elements.name.value = routine.name;
    routineInfoForm.elements.time.value = routine.time;
  } else {
    infoEditingId = null;
    routineInfoTitle.textContent = "새 루틴";
    routineInfoForm.elements.time.value = "morning";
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
  const list = loadRoutineList();

  if (infoEditingId) {
    // 고치기
    const routine = findRoutine(list, infoEditingId);
    if (routine) {
      const oldTime = routine.time;
      routine.name = name;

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
  renderReminders(); // 피부과 방문 알림 카드 (관리 기록 부분에 있음)
  renderDayPicker(today, shownKey);

  previewNote.hidden = !isPreview;
  if (isPreview) {
    previewNote.textContent =
      dayLabel(shownKey) + "요일 루틴 미리 보기예요. 체크는 오늘(" + dayLabel(today) +
      ")만 할 수 있어요. '" + dayLabel(today) + "' 버튼을 누르면 오늘로 돌아가요.";
  }

  const list = loadRoutineList();
  const plan = loadWeekPlan();
  const checks = loadChecks();

  TIMES.forEach(function (time) {
    const nameLine = document.getElementById("today-name-" + time);
    const steps = document.getElementById("today-steps-" + time);
    const progress = document.getElementById("today-progress-" + time);
    const routine = findRoutine(list, plan[shownKey][time]);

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

    nameLine.textContent = routine.name;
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
// ===== 처음 열었을 때 =====
// =====================================================
// 맨 아래에 둬야 위에서 만든 것들을 모두 쓸 수 있음
migrateOldRoutines(); // 예전 루틴(아침 1개·저녁 1개)이 있으면 새 모양으로 한 번만 옮김
renderProducts(); // 안에서 renderRoutines()도 함께 부름
renderPackages();
