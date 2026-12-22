// =====================================================
// ===== 공식 판매처 목록 =====
// =====================================================
// 가격 비교(price.js)에서 판매처가 "공식"인지 가릴 때 쓰는 목록.
//   - 아래 목록에 있는 곳 → "공식"
//   - 목록에 없는 곳 (오픈마켓 일반 판매자 등) → "정품 확인 필요"
// 처음 목록을 바꾸고 싶으면 이 표만 고치면 된다. 앱에서는 설정 화면에서 더하거나 뺄 수 있다.
//
// name:   판매처 이름
// others: 같은 곳으로 볼 다른 이름
// 이름 전체가 같을 때만 공식으로 본다 (띄어쓰기·괄호·"-"·"."·대소문자는 무시).
// 일부만 같은 이름(예: "올리브영 병행수입")은 공식으로 보지 않는다.
const OFFICIAL_SELLERS = [
  { name: "브랜드 공식몰", others: ["공식몰", "브랜드몰", "공식 홈페이지"] },
  { name: "올리브영", others: ["올리브영 온라인몰", "올영", "olive young"] },
  { name: "백화점 온라인몰", others: ["백화점몰", "롯데백화점몰", "신세계백화점몰", "현대백화점몰", "더현대닷컴", "갤러리아몰"] },
  // 그냥 "네이버 브랜드스토어"나 "네이버"는 공식 인증을 확인했는지 알 수 없어서 넣지 않음
  { name: "네이버 브랜드스토어 (공식 인증)", others: ["네이버 공식 인증 브랜드스토어", "네이버 공식 인증 스토어", "네이버 공식 스토어"] },
];

// 설정에서 바꾼 내용 저장 이름표. 저장 모양:
//   { added: ["라네즈 공식몰"], removed: ["올리브영"] }
//   added = 직접 더한 곳, removed = 위의 처음 목록에서 뺀 곳
// 목록 전체가 아니라 바꾼 것만 저장해서, 나중에 위 표를 고쳐도 그대로 반영된다.
const SELLERS_KEY = "myVanity.sellers";

const sellerForm = document.getElementById("seller-form");
const sellerNote = document.getElementById("seller-note");
const sellerList = document.getElementById("seller-list");
const sellerOptions = document.getElementById("seller-options");


// ----- 저장소에서 읽고 쓰기 -----

// 비교하기 쉽게: 소문자로, 띄어쓰기와 괄호·"-"·"." 없애기
function sellerKey(name) {
  return String(name).toLowerCase().replace(/[\s()[\].-]/g, "");
}

// 저장된 내용이 이상해도 앱이 멈추지 않게 글자만 골라냄
function cleanSellerSettings(saved) {
  const namesOf = function (list) {
    return Array.isArray(list) ? list.filter(function (name) {
      return typeof name === "string" && sellerKey(name);
    }) : [];
  };
  return { added: namesOf(saved && saved.added), removed: namesOf(saved && saved.removed) };
}

function loadSellerSettings() {
  try {
    return cleanSellerSettings(JSON.parse(localStorage.getItem(SELLERS_KEY)));
  } catch (error) {
    return cleanSellerSettings(null);
  }
}

function saveSellerSettings(settings) {
  localStorage.setItem(SELLERS_KEY, JSON.stringify(settings));
  syncHooks.dataChanged();
}

// 다른 곳(백업 파일, 다른 기기)에서 온 목록을 합침 (app.js의 mergeData가 부름)
// 한 번도 안 바꾼 기기면 그대로 받고, 바꾼 적이 있으면 직접 더한 곳만 보탠다.
function mergeSellerSettings(incoming) {
  if (!incoming || typeof incoming !== "object") return;
  const other = cleanSellerSettings(incoming);
  if (localStorage.getItem(SELLERS_KEY) === null) {
    saveSellerSettings(other);
    return;
  }
  const mine = loadSellerSettings();
  other.added.forEach(function (name) {
    if (!hasSeller(mine.added, name)) mine.added.push(name);
  });
  saveSellerSettings(mine);
}


// ----- 공식인지 가리기 -----

function hasSeller(names, name) {
  return names.some(function (other) {
    return sellerKey(other) === sellerKey(name);
  });
}

// 처음 목록에서 이 이름(다른 이름 포함)의 판매처를 찾음. 없으면 undefined
function findDefaultSeller(name) {
  return OFFICIAL_SELLERS.find(function (seller) {
    return hasSeller([seller.name].concat(seller.others), name);
  });
}

// 지금 쓰는 공식 판매처 이름들 (처음 목록에서 뺀 곳은 빼고, 직접 더한 곳은 더함)
function officialSellerNames(settings) {
  return OFFICIAL_SELLERS.map(function (seller) {
    return seller.name;
  }).filter(function (name) {
    return !hasSeller(settings.removed, name);
  }).concat(settings.added);
}

function isOfficialSeller(name) {
  const settings = loadSellerSettings();
  if (hasSeller(settings.added, name)) return true;
  const seller = findDefaultSeller(name);
  return Boolean(seller) && !hasSeller(settings.removed, seller.name);
}


// ----- 설정 화면 -----

function renderSellers() {
  const names = officialSellerNames(loadSellerSettings());
  document.getElementById("count-sellers").textContent = names.length;
  sellerList.innerHTML = "";
  sellerOptions.innerHTML = ""; // 가격 비교의 판매처 칸에 뜨는 추천 이름

  if (names.length === 0) {
    const li = document.createElement("li");
    li.className = "empty";
    li.textContent = "공식 판매처가 없어요. 모든 판매처가 '정품 확인 필요'로 보여요.";
    sellerList.appendChild(li);
  }
  names.forEach(function (name) {
    const option = document.createElement("option");
    option.value = name;
    sellerOptions.appendChild(option);

    const li = document.createElement("li");
    li.className = "seller-item";
    const text = document.createElement("span");
    text.className = "seller-name";
    text.textContent = name;
    li.appendChild(text);
    const button = document.createElement("button");
    button.type = "button";
    button.className = "remove-button";
    button.textContent = "빼기";
    button.setAttribute("aria-label", name + " 빼기");
    button.addEventListener("click", function () {
      removeSeller(name);
    });
    li.appendChild(button);
    sellerList.appendChild(li);
  });
}

function removeSeller(name) {
  const settings = loadSellerSettings();
  if (hasSeller(settings.added, name)) {
    settings.added = settings.added.filter(function (other) {
      return sellerKey(other) !== sellerKey(name);
    });
  } else {
    settings.removed.push(name);
  }
  saveSellerSettings(settings);
  renderSellers();
  sellerNote.textContent = "'" + name + "'을(를) 뺐어요. 이제 '정품 확인 필요'로 보여요.";
}

// "추가" 버튼
sellerForm.addEventListener("submit", function (event) {
  event.preventDefault();
  const input = sellerForm.elements.seller;
  const name = input.value.trim();
  if (!sellerKey(name)) {
    input.value = "";
    input.focus();
    return;
  }
  if (isOfficialSeller(name)) {
    sellerNote.textContent = "'" + name + "'은(는) 이미 공식 판매처예요.";
    return;
  }

  const settings = loadSellerSettings();
  const seller = findDefaultSeller(name);
  if (seller && sellerKey(seller.name) === sellerKey(name)) {
    // 처음 목록에서 뺐던 곳을 다시 넣음
    settings.removed = settings.removed.filter(function (other) {
      return sellerKey(other) !== sellerKey(name);
    });
  } else {
    settings.added.push(name);
  }
  saveSellerSettings(settings);
  renderSellers();
  input.value = "";
  sellerNote.textContent = "'" + name + "'을(를) 공식 판매처에 추가했어요.";
});

// "처음 목록으로" 버튼
document.getElementById("seller-reset-button").addEventListener("click", function () {
  if (!confirm("공식 판매처를 처음 목록으로 되돌릴까요? 직접 추가한 판매처는 사라져요.")) return;
  saveSellerSettings({ added: [], removed: [] });
  renderSellers();
  sellerNote.textContent = "처음 목록으로 되돌렸어요.";
});

renderSellers();
