// =====================================================
// ===== "오늘" 화면 · 다 써 가는 화장품 알림 =====
// =====================================================
// 쓰는 중인 제품의 예상 소진일(app.js의 usageEstimate)이 14일 안으로 다가오면 "오늘" 화면에 카드를 띄운다.
//   - 오늘 뒤 ~ 소진일 사이에 시작하는 세일이 있으면 → "○월 ○일 ○○까지 기다려도 돼요"
//   - 없으면 → "지금 사는 게 나아요" + 가격 비교 바로가기 버튼
//   - 지금 세일 중이면 → 지금 사는 게 나으므로 "지금 사는 게 나아요"에 세일 이름을 함께 씀
// 세일은 판매처와 상관없이 세일 일정(sales.js)에 적힌 것을 모두 본다.

const RESTOCK_DAYS = 14; // 소진일 며칠 전부터 알려 줄지

const restockList = document.getElementById("restock-list");

// "2027-03-01" → "3월 1일"
function koreanMonthDay(text) {
  return Number(text.slice(5, 7)) + "월 " + Number(text.slice(8, 10)) + "일";
}

// 이 제품에 맞는 세일 안내. { wait: true/false, text }
function restockAdvice(runOutDate) {
  const today = todayString();
  const sales = sortSales(loadSales()); // sales.js (시작일 순서)

  // 1) 오늘 뒤에 시작해서 소진일 전에(소진일 당일 포함) 시작하는 가장 빠른 세일
  const upcoming = sales.find(function (sale) {
    return sale.start > today && sale.start <= runOutDate;
  });
  if (upcoming) {
    return {
      wait: true,
      text: koreanMonthDay(upcoming.start) + " " + upcoming.name +
        (upcoming.status === "예상" ? "(예상 날짜)" : "") + "까지 기다려도 돼요",
    };
  }

  // 2) 지금 하는 세일
  const now = sales.find(function (sale) {
    return sale.start <= today && today <= sale.end;
  });
  if (now) {
    return {
      wait: false,
      text: "지금 사는 게 나아요 · " + now.name + " 중이에요 (" + koreanMonthDay(now.end) + "까지)",
    };
  }

  // 3) 소진일 전에 세일이 없음
  return { wait: false, text: "지금 사는 게 나아요" };
}

// 카드 하나
function makeRestockItem(item) {
  const product = item.product;
  const li = document.createElement("li");
  const card = document.createElement("div");
  card.className = "restock-card";

  // 윗줄: 제품명 + 예상 소진일 / 오른쪽에 D-10
  const head = document.createElement("div");
  head.className = "restock-head";
  const text = document.createElement("span");
  text.className = "step-text";
  const title = document.createElement("span");
  title.className = "product-name";
  title.textContent = product.name + " 곧 다 써요";
  const info = document.createElement("span");
  info.className = "product-info";
  info.textContent = "예상 소진 " + koreanMonthDay(item.estimate.date) +
    (item.diff < 0 ? " (" + -item.diff + "일 지남)" : "") + " · " + item.estimate.basis;
  text.appendChild(title);
  text.appendChild(info);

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
  head.appendChild(text);
  head.appendChild(dday);
  card.appendChild(head);

  // 아랫줄: 세일 안내
  const advice = restockAdvice(item.estimate.date);
  const adviceText = document.createElement("p");
  adviceText.className = "restock-advice";
  adviceText.textContent = advice.text;
  card.appendChild(adviceText);

  // 지금 사는 게 나으면 가격 비교 바로가기
  if (!advice.wait) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "button-primary button-wide";
    button.textContent = "가격 비교 바로가기";
    button.setAttribute("aria-label", product.name + " 가격 비교 바로가기");
    button.addEventListener("click", function () {
      openPriceForProduct(product.id); // price.js
    });
    card.appendChild(button);
  }

  li.appendChild(card);
  return li;
}

function renderRestockCards() {
  const products = loadProducts();
  const items = [];
  products.forEach(function (product) {
    const estimate = usageEstimate(product, products); // app.js
    if (!estimate) return;
    const diff = daysUntil(estimate.date); // app.js (오늘 = 0, 지났으면 음수)
    if (diff <= RESTOCK_DAYS) items.push({ product: product, estimate: estimate, diff: diff });
  });

  // 급한 것(지난 것, 가까운 것)이 위로
  items.sort(function (a, b) {
    return a.diff - b.diff;
  });
  restockList.innerHTML = "";
  items.forEach(function (item) {
    restockList.appendChild(makeRestockItem(item));
  });
}

// app.js가 "오늘" 화면을 다시 그릴 때 이 함수를 부르게 끼워 넣음
restockHooks.render = renderRestockCards;
renderRestockCards();
