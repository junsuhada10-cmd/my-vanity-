// =====================================================
// ===== 찾기 · 성분 분석 · AI 요약 =====
// =====================================================
// 제품명, 전성분, 리뷰 글을 서버 함수(api/analyze.js)에 보내고, 받은 요약을 카드로 보여 준다.
// 화면 쪽 코드는 서버 주소만 알고, 열쇠(API 키)는 모른다.
//
// 저장: 화장품 기록(products) 안에 aiSummary라는 칸으로 넣는다.
//   { input: { name, ingredients, reviews }, result: 요약, savedAt: 만든 날짜 }
//   제품에 딸린 기록이라 내보내기·기기 연동에 저절로 함께 들어간다.
// 같은 글로 다시 누르면 저장해 둔 요약을 보여 주고 AI를 부르지 않는다.
//   제품에 연결하지 않은 요약도 찾을 수 있게, 최근 요약 몇 개를 이 기기에만 따로 둔다.
//   (다시 만들 수 있는 임시 기록이라 내보내기·기기 연동에는 넣지 않음)

const AI_RECENT_KEY = "myVanity.aiRecent"; // 최근 요약 저장 이름표
const AI_RECENT_COUNT = 10; // 최근 요약을 몇 개까지 둘지

const aiButton = document.getElementById("ai-button");
const aiStatus = document.getElementById("ai-status");
const aiResult = document.getElementById("ai-result");
const aiCards = document.getElementById("ai-cards");
const aiSaveForm = document.getElementById("ai-save-form");
const aiSaveNote = document.getElementById("ai-save-note");
const productAiButton = document.getElementById("product-ai-button");

// 지금 화면에 보이는 요약 { input, result, savedAt }. 없으면 null
let shownSummary = null;

// 요청마다 번호를 붙임. 기다리는 동안 다른 제품을 열면 늦게 온 답을 버리기 위한 것
let aiRequestNumber = 0;

function showAiStatus(text) {
  aiStatus.textContent = text;
  aiStatus.hidden = !text;
}

// 저장한 분석을 새로 열 때: 앞 제품의 요약과 리뷰를 치움 (analysis.js가 부름)
function clearAiSummary() {
  aiRequestNumber++;
  analysisForm.elements.reviews.value = "";
  hideAiResult();
  showAiStatus("");
}

function hideAiResult() {
  shownSummary = null;
  aiCards.innerHTML = "";
  aiResult.hidden = true;
}


// ----- 저장한 요약 찾기 -----

// 요약의 모양이 맞는지 (가져온 파일이 이상해도 화면이 멈추지 않게)
function isAiSummary(saved) {
  const areObjects = function (list) {
    return Array.isArray(list) && list.every(function (item) {
      return item && typeof item === "object";
    });
  };
  const input = saved && saved.input;
  const result = saved && saved.result;
  return Boolean(
    input && typeof input.name === "string" && typeof input.ingredients === "string" &&
    typeof input.reviews === "string" &&
    result && result.usage && result.cautions && areObjects(result.effects) &&
    result.effects.every(function (item) {
      return areObjects(item.ingredients);
    }) &&
    areObjects(result.cautions.irritants) && areObjects(result.cautions.combinations) &&
    Array.isArray(result.pros) && Array.isArray(result.cons)
  );
}

// 제품에 저장된 AI 요약. 없거나 모양이 이상하면 null
function aiSummaryOf(product) {
  return product && isAiSummary(product.aiSummary) ? product.aiSummary : null;
}

function loadRecentSummaries() {
  try {
    const list = JSON.parse(localStorage.getItem(AI_RECENT_KEY));
    return Array.isArray(list) ? list.filter(isAiSummary) : [];
  } catch (error) {
    return [];
  }
}

function rememberSummary(summary) {
  const list = [summary].concat(loadRecentSummaries()).slice(0, AI_RECENT_COUNT);
  try {
    localStorage.setItem(AI_RECENT_KEY, JSON.stringify(list));
  } catch (error) {
    // 저장 공간이 꽉 찼으면 임시 기록을 비워서 진짜 기록이 들어갈 자리를 남김
    localStorage.removeItem(AI_RECENT_KEY);
  }
}

// 같은 글인지 (줄바꿈·띄어쓰기 개수만 다른 것은 같은 글로 봄)
function isSameInput(a, b) {
  return ["name", "ingredients", "reviews"].every(function (key) {
    return a[key].replace(/\s+/g, " ").trim() === b[key].replace(/\s+/g, " ").trim();
  });
}

function findSavedSummary(input) {
  return loadProducts().map(aiSummaryOf).filter(Boolean).concat(loadRecentSummaries())
    .find(function (summary) {
      return isSameInput(summary.input, input);
    });
}


// ----- 제품에 저장하기 -----

function saveSummaryToProduct(productId, summary) {
  const products = loadProducts();
  const product = products.find(function (p) {
    return p.id === productId;
  });
  if (!product) return;
  const old = aiSummaryOf(product);
  if (old && !isSameInput(old.input, summary.input) &&
    !confirm("'" + product.name + "'에 이미 저장한 AI 요약이 있어요. 지금 것으로 바꿀까요?")) {
    return;
  }
  product.aiSummary = summary;
  try {
    saveProducts(products);
  } catch (error) {
    aiSaveNote.textContent = "저장 공간이 부족해서 저장하지 못했어요.";
    return;
  }
  renderProducts(); // 제품 카드가 옛 내용을 기억하고 있지 않게 새로 그림
  aiSaveNote.textContent = "'" + product.name + "'에 저장했어요. 내 화장품에서 제품을 누르면 다시 볼 수 있어요.";
}

// 요약을 화면에 보여 주고, 저장할 제품을 골라 둠
function showSummary(summary) {
  shownSummary = summary;
  renderAiSummary(summary.input.name, summary.result);
  aiSaveNote.textContent = "";

  const products = loadProducts();
  const linked = products.find(function (p) {
    const saved = aiSummaryOf(p);
    return saved && isSameInput(saved.input, summary.input);
  });
  const sameName = products.filter(function (p) {
    return plainName(p.name) === plainName(summary.input.name);
  });
  const target = linked || sameName[0];
  aiSaveForm.elements.product.value = target ? target.id : "";

  if (linked) {
    aiSaveNote.textContent = "'" + linked.name + "'에 저장돼 있어요.";
  } else if (sameName.length === 1 && !aiSummaryOf(target)) {
    // 이름이 같은 제품이 딱 하나이고 저장한 요약이 없으면 바로 저장
    saveSummaryToProduct(target.id, summary);
  }
  aiResult.scrollIntoView();
}

aiSaveForm.addEventListener("submit", function (event) {
  event.preventDefault();
  if (shownSummary) saveSummaryToProduct(aiSaveForm.elements.product.value, shownSummary);
});

// 제품 수정 창의 "AI 요약 보기" 버튼
productAiButton.addEventListener("click", function () {
  const saved = aiSummaryOf(loadProducts().find(function (p) {
    return p.id === editingId;
  }));
  productDialog.close();
  if (!saved) return;

  showScreen("screen-search"); // 안에서 제품 선택 칸도 다시 채움
  showSearchPanel("analysis"); // 가격 비교 탭을 보던 중이었을 수 있음 (price.js)
  clearAiSummary();
  analysisResult.hidden = true; // 앞에서 보던 다른 제품의 성분 분석은 숨김
  const f = analysisForm.elements;
  f.name.value = saved.input.name;
  f.ingredients.value = saved.input.ingredients;
  f.promos.value = "";
  f.reviews.value = saved.input.reviews;
  showSummary(saved);
  showAiStatus(savedStatusText(saved));
});

function savedStatusText(summary) {
  return "저장해 둔 요약이에요" + (summary.savedAt ? " (" + summary.savedAt + ")" : "") +
    ". AI를 새로 부르지 않았어요.";
}

// ----- 카드 그리기 -----

function makeAiText(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  element.textContent = text;
  return element;
}

function makeAiCard(title) {
  const card = document.createElement("section");
  card.className = "ai-card";
  card.appendChild(makeAiText("h3", "", title));
  return card;
}

// 작은 제목 + 목록. items가 비면 emptyText를 보여 줌. 목록 한 줄은 [굵은 글씨, 설명, 설명…]
function addAiList(card, title, items, emptyText) {
  if (title) card.appendChild(makeAiText("h4", "", title));
  if (items.length === 0) {
    card.appendChild(makeAiText("p", "", emptyText));
    return;
  }
  const list = document.createElement("ul");
  items.forEach(function (lines) {
    const li = document.createElement("li");
    li.appendChild(makeAiText("strong", "", lines[0]));
    lines.slice(1).forEach(function (line) {
      li.appendChild(makeSpan("product-info", line));
    });
    list.appendChild(li);
  });
  card.appendChild(list);
}

function renderAiSummary(name, data) {
  aiCards.innerHTML = "";
  aiCards.appendChild(makeAiText("h2", "list-title", name + " · AI 요약"));

  const usage = makeAiCard("사용감");
  addAiList(usage, "", [
    ["제형", data.usage.texture],
    ["흡수", data.usage.absorption],
    ["끈적임", data.usage.stickiness],
  ], "");
  aiCards.appendChild(usage);

  const effects = makeAiCard("기대 효과와 근거 성분");
  addAiList(effects, "", data.effects.map(function (item) {
    return [item.effect].concat(item.ingredients.map(function (one) {
      return one.name + " · 함량 " + one.amount;
    }), item.reason);
  }), "전성분에서 뚜렷한 근거를 찾지 못했어요.");
  aiCards.appendChild(effects);

  const cautions = makeAiCard("주의할 점");
  addAiList(cautions, "자극이 될 수 있는 성분", data.cautions.irritants.map(function (item) {
    return [item.name, "함량 " + item.amount, item.reason];
  }), "AI가 찾은 성분이 없어요. 자극이 없다는 뜻은 아니에요.");
  addAiList(cautions, "같이 쓰면 안 좋은 조합", data.cautions.combinations.map(function (item) {
    return [item.ingredient + " + " + item.avoid, item.reason];
  }), "AI가 찾은 조합이 없어요.");
  aiCards.appendChild(cautions);

  const reviews = makeAiCard("리뷰에서 자주 나온 말");
  const toLines = function (text) {
    return [text];
  };
  addAiList(reviews, "장점", data.pros.map(toLines), "리뷰에서 찾지 못했어요.");
  addAiList(reviews, "단점", data.cons.map(toLines), "리뷰에서 찾지 못했어요.");
  aiCards.appendChild(reviews);

  aiCards.appendChild(makeAiText(
    "p", "screen-help",
    "AI가 정리한 내용이라 틀릴 수 있어요. 피부에 문제가 있으면 전문가와 상의해 주세요."
  ));
  aiResult.hidden = false;
}


// ----- 서버에 물어보기 -----

aiButton.addEventListener("click", function () {
  if (!analysisForm.reportValidity()) return; // 제품명·전성분이 비었으면 알려 줌
  const f = analysisForm.elements;
  const input = {
    name: f.name.value.trim(),
    ingredients: f.ingredients.value.trim(),
    reviews: f.reviews.value.trim(),
  };

  // 같은 글로 만든 요약이 있으면 그걸 보여 주고 끝 (인터넷이 없어도 됨)
  const saved = findSavedSummary(input);
  if (saved) {
    showSummary(saved);
    showAiStatus(savedStatusText(saved));
    return;
  }

  if (location.protocol === "file:") {
    showAiStatus(
      "지금은 index.html을 파일로 바로 연 상태라 AI 요약을 쓸 수 없어요. " +
      "터미널에서 vercel dev를 켜고 http://localhost:3000 으로 열어 주세요."
    );
    return;
  }

  const requestNumber = ++aiRequestNumber;
  const done = setBusy(aiButton, "요약하는 중…");
  hideAiResult();
  showAiStatus("AI가 읽고 있어요. 조금 걸릴 수 있어요.");

  fetch("/api/analyze", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  })
    .then(function (response) {
      return response.json().catch(function () {
        throw new Error("서버 답을 읽을 수 없어요. (번호 " + response.status + ")");
      }).then(function (data) {
        if (!response.ok) throw new Error(data.error || "서버 답 번호 " + response.status);
        return data;
      });
    }, function () {
      throw new Error("서버에 연결하지 못했어요. 인터넷을 확인해 주세요.");
    })
    .then(function (data) {
      const summary = { input: input, result: data.result, savedAt: todayString() };
      rememberSummary(summary); // 기다리는 동안 다른 제품을 열었어도 받은 요약은 남겨 둠
      if (requestNumber !== aiRequestNumber) return;
      showSummary(summary);
      showAiStatus("오늘 AI 요약을 " + data.remaining + "번 더 쓸 수 있어요.");
    })
    .catch(function (error) {
      if (requestNumber === aiRequestNumber) showAiStatus("AI 요약 실패: " + error.message);
    })
    .finally(done);
});

// 요약이 나온 뒤 글을 고치면, 요약은 고치기 전 글로 만든 것이라고 알려 줌
analysisForm.addEventListener("input", function () {
  if (!aiResult.hidden) showAiStatus("글이 바뀌었어요. 새 글로 보려면 AI 요약을 다시 눌러 주세요.");
});
