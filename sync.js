// =====================================================
// ===== 기기 연동 (Supabase) =====
// =====================================================
// 같은 계정으로 로그인한 여러 기기(컴퓨터, 휴대폰)가 같은 기록을 보게 해 준다.
//
// - Supabase = 무료로 쓸 수 있는 인터넷 저장소(서버). 준비 방법은 SUPABASE-설정.md에 있다.
// - 라이브러리 없이 브라우저 기본 기능 fetch(인터넷으로 요청 보내기)로만 이야기한다.
// - 기록은 여전히 이 기기(localStorage, IndexedDB)에 먼저 저장되고, 인터넷이 되면 서버와 맞춘다.
//   그래서 인터넷이 끊겨도 앱은 그대로 쓸 수 있다.
//
// 서버에 저장하는 것
// 1) vanity_data 표: 화장품·루틴·주간 표·오늘 체크·시술·날씨 설정·공식 판매처·세일 일정을 한 덩어리로, 계정마다 한 줄.
//    version(고친 횟수 번호)으로 "내가 마지막으로 본 뒤 다른 기기가 고쳤는지" 알아챈다.
// 2) vanity_photos 표: 사진 일지의 날짜·컨디션·막대·요약 (사진마다 한 줄)
// 3) photos 보관함(Storage): 사진 파일. "계정번호/사진id.jpg", "계정번호/사진id-thumb.jpg"
//
// 맞추는 규칙
// - 이 기기만 고쳤으면 → 서버에 올림
// - 다른 기기만 고쳤으면 → 서버 내용으로 이 기기를 바꿈
// - 둘 다 고쳤으면(예: 둘 다 인터넷이 끊긴 채 고침) → 둘을 합침 (가져오기와 같은 규칙:
//   같은 기록은 이 기기 것을 남기고, 없는 것만 더함). 이때 한쪽에서 지운 기록이 다시 살아날 수 있다.
// - 사진은 한 장씩 따로 맞춘다.

// 이 기기 브라우저 저장소에 쓰는 이름표 (연동용)
const SYNC_SESSION_KEY = "myVanity.sync.session"; // 로그인 정보
const SYNC_DATA_VERSION_KEY = "myVanity.sync.dataVersion"; // 마지막으로 맞춘 서버 version
const SYNC_DATA_DIRTY_KEY = "myVanity.sync.dataDirty"; // "1"이면 아직 안 올린 변경이 있음
const SYNC_PHOTO_STATE_KEY = "myVanity.sync.photos"; // 사진별 연동 상태
const SYNC_LAST_KEY = "myVanity.sync.lastSyncedAt"; // 마지막으로 맞춘 시각

const PHOTO_BUCKET = "photos"; // Supabase 사진 보관함 이름
const SYNC_PUSH_DELAY = 3000; // 고친 뒤 3초 기다렸다가 올림 (여러 번 고쳐도 한 번에)
const SYNC_INTERVAL = 2 * 60 * 1000; // 앱이 켜져 있으면 2분마다 다른 기기 변경 확인

// sync-config.js에 적은 Supabase 주소와 열쇠
const syncConfig = window.SYNC_CONFIG || {};
// 주소 끝의 "/"나 "/rest/v1"(Data API 주소를 그대로 붙여 넣은 경우)은 떼고 "https://○○.supabase.co"만 씀
const SUPABASE_URL = String(syncConfig.supabaseUrl || "").trim()
  .replace(/\/+$/, "").replace(/\/rest\/v1$/, "");
const SUPABASE_KEY = String(syncConfig.supabaseAnonKey || "").trim();

// 실수로 비밀 열쇠(secret / service_role)를 넣었는지 확인. 그 열쇠는 모든 기록을 열 수 있어서 쓰면 안 됨
function isSecretKey(key) {
  if (key.startsWith("sb_secret_")) return true;
  try {
    const payload = JSON.parse(atob(key.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    return payload.role === "service_role";
  } catch (error) {
    return false;
  }
}

const SYNC_KEY_IS_SECRET = isSecretKey(SUPABASE_KEY);

function syncConfigured() {
  return SUPABASE_URL.startsWith("https://") && SUPABASE_KEY.length > 20 && !SYNC_KEY_IS_SECRET;
}


// ----- 로그인 정보 -----

function loadSession() {
  try {
    const session = JSON.parse(localStorage.getItem(SYNC_SESSION_KEY));
    return session && session.userId && session.refreshToken ? session : null;
  } catch (error) {
    return null;
  }
}

function saveSession(session) {
  if (session) {
    localStorage.setItem(SYNC_SESSION_KEY, JSON.stringify(session));
  } else {
    localStorage.removeItem(SYNC_SESSION_KEY);
  }
}

// Supabase가 돌려준 로그인 결과 → 저장할 모양
function sessionFromAuth(json) {
  return {
    accessToken: json.access_token, // 요청마다 보여 주는 출입증 (1시간쯤 뒤 만료)
    refreshToken: json.refresh_token, // 출입증을 새로 받을 때 쓰는 표
    expiresAt: Date.now() + (Number(json.expires_in) || 3600) * 1000,
    userId: json.user.id,
    email: json.user.email,
  };
}

// 로그아웃하거나 계정이 바뀔 때: 연동 기록만 지움 (화장품 등 이 기기 기록은 그대로)
function clearSyncState() {
  saveSession(null);
  localStorage.removeItem(SYNC_DATA_VERSION_KEY);
  localStorage.removeItem(SYNC_DATA_DIRTY_KEY);
  localStorage.removeItem(SYNC_PHOTO_STATE_KEY);
  localStorage.removeItem(SYNC_LAST_KEY);
}


// ----- 서버에 요청 보내기 -----

// kind: "offline"(인터넷 끊김) / "auth"(로그인 문제) / "server"(그 밖의 문제)
function syncError(message, kind, status) {
  const error = new Error(message);
  error.kind = kind;
  error.status = status || 0;
  return error;
}

function supabaseFetch(path, options) {
  const opts = Object.assign({}, options);
  opts.headers = Object.assign({ apikey: SUPABASE_KEY }, opts.headers);
  return fetch(SUPABASE_URL + path, opts).catch(function () {
    throw syncError("인터넷에 연결되지 않았어요.", "offline");
  });
}

// 실패한 응답에서 이유를 꺼내 에러로 만듦
function failResponse(response) {
  return response.text().then(function (text) {
    let message = text;
    try {
      const json = JSON.parse(text);
      message = json.msg || json.message || json.error_description || json.error || text;
    } catch (error) {
      // 글자 그대로 씀
    }
    const kind = response.status === 401 ? "auth" : "server";
    throw syncError(message || "서버 오류 (" + response.status + ")", kind, response.status);
  });
}

// 로그인·가입·출입증 새로 받기
function authRequest(path, body) {
  return supabaseFetch("/auth/v1/" + path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }).then(function (response) {
    return response.ok ? response.json() : failResponse(response);
  });
}

// 출입증 꺼내기. 곧 만료되면 새로 받아 둠
let refreshingToken = null;

function getAccessToken() {
  const session = loadSession();
  if (!session) return Promise.reject(syncError("로그인이 필요해요.", "auth"));
  if (Date.now() < session.expiresAt - 60 * 1000) return Promise.resolve(session.accessToken);

  if (!refreshingToken) {
    refreshingToken = authRequest("token?grant_type=refresh_token", {
      refresh_token: session.refreshToken,
    }).then(function (json) {
      const fresh = sessionFromAuth(json);
      saveSession(fresh);
      return fresh.accessToken;
    }, function (error) {
      if (error.kind === "offline") throw error;
      // 표가 만료됐거나 다른 곳에서 로그아웃됨 → 다시 로그인해야 함
      clearSyncState();
      throw syncError("로그인이 풀렸어요. 다시 로그인해 주세요.", "auth");
    }).finally(function () {
      refreshingToken = null;
    });
  }
  return refreshingToken;
}

// 로그인한 상태로 요청 (실패하면 에러)
function api(path, options) {
  return getAccessToken().then(function (token) {
    const opts = Object.assign({}, options);
    opts.headers = Object.assign({ Authorization: "Bearer " + token }, opts.headers);
    return supabaseFetch(path, opts);
  }).then(function (response) {
    return response.ok ? response : failResponse(response);
  });
}

function apiJson(path, options) {
  return api(path, options).then(function (response) {
    return response.status === 204 ? null : response.json();
  });
}


// ----- 기록(사진 뺀 것) 맞추기 -----

// 바뀐 횟수 (올리는 도중에 또 고쳤는지 알아보는 데 씀)
let dataChangeCount = 0;
// 서버 내용을 이 기기에 넣는 중이면 true (그때 생기는 저장은 "고침"으로 치지 않음)
let applyingServerData = false;

function localSnapshot() {
  return {
    products: loadProducts(),
    routineList: loadRoutineList(),
    weekPlan: loadWeekPlan(),
    checks: loadChecks(),
    clinicPackages: loadPackages(),
    // 한 번도 안 바꿨으면 null (다른 기기 설정을 덮어쓰지 않게)
    weatherSettings: localStorage.getItem(WEATHER_SETTINGS_KEY) === null ? null : loadWeatherSettings(),
    sellers: localStorage.getItem(SELLERS_KEY) === null ? null : loadSellerSettings(),
    sales: localStorage.getItem(SALES_KEY) === null ? null : loadSales(),
  };
}

function hasLocalData() {
  return loadProducts().length > 0 || loadRoutineList().length > 0 ||
    loadPackages().length > 0 || Object.keys(loadChecks()).length > 0 ||
    localStorage.getItem(SELLERS_KEY) !== null || localStorage.getItem(SALES_KEY) !== null;
}

function markDataSynced(version) {
  localStorage.setItem(SYNC_DATA_VERSION_KEY, String(version));
}

// 서버 내용으로 이 기기 기록을 통째로 바꿈
function replaceLocalData(data) {
  const isObject = function (value) {
    return value && typeof value === "object" && !Array.isArray(value);
  };
  applyingServerData = true;
  try {
    saveProducts(Array.isArray(data.products) ? data.products : []);
    saveRoutineList(Array.isArray(data.routineList) ? data.routineList : []);
    saveWeekPlan(isObject(data.weekPlan) ? data.weekPlan : emptyWeekPlan());
    saveChecks(isObject(data.checks) ? data.checks : {});
    savePackages(Array.isArray(data.clinicPackages) ? data.clinicPackages : []);
    if (isObject(data.weatherSettings)) {
      saveWeatherSettings(cleanWeatherSettings(data.weatherSettings));
    }
    if (isObject(data.sellers)) {
      saveSellerSettings(cleanSellerSettings(data.sellers));
    }
    if (Array.isArray(data.sales)) {
      saveSales(cleanSales(data.sales));
    }
  } finally {
    applyingServerData = false;
  }
}

// 기록이 바뀐 뒤 화면 전부 다시 그리기
function redrawAfterSync() {
  renderProducts(); // 안에서 루틴도 다시 그림
  renderPackages();
  renderToday();
  refreshAnalysisScreen(); // 찾기 화면의 제품 선택 칸과 저장한 분석
  renderSellers(); // 설정 화면의 공식 판매처
  refreshPriceScreen(); // 찾기 화면의 가격 비교 (공식 표시도 다시 계산)
  refreshSales(); // 설정의 세일 목록과 찾기 화면의 세일 달력
  fillWeatherForm();
  refreshWeather(false); // 도시가 바뀌었을 수 있음
}

// 이 기기 기록을 서버에 올림. 서버가 아직 baseVersion일 때만 성공 (아니면 "conflict")
function pushData(userId, baseVersion) {
  const stamp = dataChangeCount;
  const body = JSON.stringify({
    data: localSnapshot(),
    version: baseVersion + 1,
    updated_at: new Date().toISOString(),
  });
  return apiJson(
    "/rest/v1/vanity_data?user_id=eq." + userId + "&version=eq." + baseVersion,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Prefer: "return=representation" },
      body: body,
    }
  ).then(function (rows) {
    if (!rows || rows.length === 0) return "conflict"; // 그사이 다른 기기가 먼저 고침
    markDataSynced(baseVersion + 1);
    // 올리는 동안 또 고쳤으면 "안 올린 변경 있음"을 그대로 둠 (다음에 또 올림)
    if (stamp === dataChangeCount) localStorage.removeItem(SYNC_DATA_DIRTY_KEY);
    return "ok";
  });
}

// 이 계정의 첫 기록을 서버에 만듦
function insertData(userId) {
  const stamp = dataChangeCount;
  return api("/rest/v1/vanity_data", {
    method: "POST",
    headers: { "Content-Type": "application/json", Prefer: "return=minimal" },
    body: JSON.stringify({ user_id: userId, version: 1, data: localSnapshot() }),
  }).then(function () {
    markDataSynced(1);
    if (stamp === dataChangeCount) localStorage.removeItem(SYNC_DATA_DIRTY_KEY);
    return "ok";
  }, function (error) {
    if (error.status === 409) return "conflict"; // 다른 기기가 방금 먼저 만듦
    throw error;
  });
}

function syncData(userId, attempt) {
  if (attempt > 3) {
    return Promise.reject(syncError("다른 기기와 동시에 고치는 중이라 잠시 뒤 다시 할게요.", "server"));
  }
  return apiJson("/rest/v1/vanity_data?select=version,data&user_id=eq." + userId).then(function (rows) {
    const server = rows && rows[0];
    const baseVersion = Number(localStorage.getItem(SYNC_DATA_VERSION_KEY)) || 0; // 0 = 이 기기는 처음
    const dirty = localStorage.getItem(SYNC_DATA_DIRTY_KEY) === "1";

    let step;
    if (!server) {
      // 서버에 아직 아무것도 없음 → 이 기기 기록을 그대로 올림
      step = insertData(userId);
    } else if (server.version === baseVersion) {
      // 다른 기기는 안 고침 → 이 기기에서 고친 게 있으면 올림
      step = Promise.resolve(dirty ? pushData(userId, baseVersion) : "ok");
    } else if (baseVersion === 0 ? hasLocalData() : dirty) {
      // 양쪽 다 고침 (또는 이 기기 첫 연동인데 기록이 이미 있음) → 합친 뒤 올림
      mergeData(server.data || {});
      redrawAfterSync();
      step = pushData(userId, server.version);
    } else {
      // 다른 기기만 고침 → 서버 내용으로 바꿈
      replaceLocalData(server.data || {});
      markDataSynced(server.version);
      redrawAfterSync();
      step = Promise.resolve("ok");
    }

    return step.then(function (result) {
      if (result === "conflict") return syncData(userId, attempt + 1);
    });
  });
}


// ----- 사진 맞추기 -----
// 사진별 상태: { known: {사진id: 서버에서 본 rev}, dirty: {사진id: 고친 시각}, deleted: {사진id: 지운 시각} }
// rev = 사진 정보를 고칠 때마다 새로 붙이는 꼬리표. 서버 rev가 내가 아는 것과 다르면 다른 기기가 고친 것.

let applyingServerPhoto = false;

function loadPhotoState() {
  try {
    const state = JSON.parse(localStorage.getItem(SYNC_PHOTO_STATE_KEY)) || {};
    return { known: state.known || {}, dirty: state.dirty || {}, deleted: state.deleted || {} };
  } catch (error) {
    return { known: {}, dirty: {}, deleted: {} };
  }
}

function savePhotoState(state) {
  localStorage.setItem(SYNC_PHOTO_STATE_KEY, JSON.stringify(state));
}

// 상태를 읽고 → 고치고 → 저장 (한 번에)
function updatePhotoState(change) {
  const state = loadPhotoState();
  change(state);
  savePhotoState(state);
}

function photoPath(userId, id, isThumb) {
  return userId + "/" + encodeURIComponent(id) + (isThumb ? "-thumb" : "") + ".jpg";
}

// 사진 기록에서 사진 파일을 뺀 정보 (서버 표에 넣을 것)
function photoMeta(photo) {
  const meta = Object.assign({}, photo);
  delete meta.id;
  delete meta.image;
  delete meta.thumb;
  return meta;
}

function uploadBlob(path, blob) {
  return api("/storage/v1/object/" + PHOTO_BUCKET + "/" + path, {
    method: "POST",
    headers: { "Content-Type": blob.type || "image/jpeg", "x-upsert": "true" },
    body: blob,
  });
}

function downloadBlob(path) {
  return api("/storage/v1/object/authenticated/" + PHOTO_BUCKET + "/" + path).then(function (response) {
    return response.blob();
  });
}

// 사진 하나 올리기. withFiles가 false면 정보(날짜·요약 등)만 고침. 새 rev를 돌려줌
function uploadPhoto(userId, photo, withFiles) {
  const rev = makeId();
  let files = Promise.resolve();
  if (withFiles) {
    files = uploadBlob(photoPath(userId, photo.id, false), photo.image).then(function () {
      if (photo.thumb) return uploadBlob(photoPath(userId, photo.id, true), photo.thumb);
    });
  }
  return files.then(function () {
    return api("/rest/v1/vanity_photos?on_conflict=user_id,id", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Prefer: "resolution=merge-duplicates,return=minimal", // 있으면 고치고 없으면 새로
      },
      body: JSON.stringify({
        user_id: userId,
        id: photo.id,
        rev: rev,
        deleted: false,
        meta: photoMeta(photo),
        updated_at: new Date().toISOString(),
      }),
    });
  }).then(function () {
    return rev;
  });
}

// 서버에서 사진 지우기: 표에는 "지움" 표시를 남기고(다른 기기도 지우게), 파일은 실제로 지움
function deleteServerPhoto(userId, id) {
  return api("/rest/v1/vanity_photos?user_id=eq." + userId + "&id=eq." + encodeURIComponent(id), {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Prefer: "return=minimal" },
    body: JSON.stringify({ deleted: true, meta: {}, rev: makeId(), updated_at: new Date().toISOString() }),
  }).then(function () {
    return api("/storage/v1/object/" + PHOTO_BUCKET, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prefixes: [photoPath(userId, id, false), photoPath(userId, id, true)] }),
    });
  });
}

// 서버 사진을 이 기기에 넣기. 이미 있는 사진이면 파일은 그대로 두고 정보만 바꿈
function downloadPhoto(userId, row, existing) {
  let files;
  if (existing) {
    files = Promise.resolve({ image: existing.image, thumb: existing.thumb });
  } else {
    files = downloadBlob(photoPath(userId, row.id, false)).then(function (image) {
      // 작은 사진이 없으면 큰 사진을 대신 씀
      return downloadBlob(photoPath(userId, row.id, true)).catch(function () {
        return image;
      }).then(function (thumb) {
        return { image: image, thumb: thumb };
      });
    });
  }
  return files.then(function (blobs) {
    const record = Object.assign({}, row.meta || {}, { id: row.id, image: blobs.image, thumb: blobs.thumb });
    applyingServerPhoto = true;
    return putPhoto(record).finally(function () {
      applyingServerPhoto = false;
    });
  });
}

function deleteLocalPhoto(id) {
  applyingServerPhoto = true;
  return deletePhoto(id).finally(function () {
    applyingServerPhoto = false;
  });
}

function syncPhotos(userId) {
  let changedHere = false; // 이 기기 사진이 바뀌었으면 격자를 다시 그림

  // 1) 이 기기에서 지운 사진을 서버에서도 지움
  let chain = Promise.resolve();
  const deleted = loadPhotoState().deleted;
  Object.keys(deleted).forEach(function (id) {
    const stamp = deleted[id];
    chain = chain.then(function () {
      return deleteServerPhoto(userId, id);
    }).then(function () {
      updatePhotoState(function (state) {
        if (state.deleted[id] === stamp) delete state.deleted[id];
        delete state.known[id];
      });
    });
  });

  // 2) 서버 목록과 이 기기 사진을 비교
  return chain.then(function () {
    return Promise.all([
      apiJson("/rest/v1/vanity_photos?select=id,rev,deleted,meta&user_id=eq." + userId),
      getAllPhotos(),
    ]);
  }).then(function (results) {
    const rows = results[0] || [];
    const localById = {};
    results[1].forEach(function (photo) {
      localById[photo.id] = photo;
    });
    const rowById = {};
    rows.forEach(function (row) {
      rowById[row.id] = row;
    });

    let work = Promise.resolve();

    // 서버 → 이 기기
    rows.forEach(function (row) {
      work = work.then(function () {
        const state = loadPhotoState();
        // 이 기기에서 고치거나 지운 사진은 이 기기 것이 먼저 (아래에서 올림)
        if (state.dirty[row.id] || state.deleted[row.id]) return;
        const local = localById[row.id];

        if (row.deleted) {
          updatePhotoState(function (s) {
            delete s.known[row.id];
          });
          if (!local) return;
          changedHere = true;
          return deleteLocalPhoto(row.id);
        }
        if (local && state.known[row.id] === row.rev) return; // 이미 같음

        return downloadPhoto(userId, row, local).then(function () {
          changedHere = true;
          updatePhotoState(function (s) {
            s.known[row.id] = row.rev;
          });
        });
      });
    });

    // 이 기기 → 서버: 서버에 없는 사진(연동 전에 찍은 사진 포함)과 이 기기에서 고친 사진
    results[1].forEach(function (photo) {
      work = work.then(function () {
        const state = loadPhotoState();
        const row = rowById[photo.id];
        const stamp = state.dirty[photo.id];
        if (!stamp && row && !row.deleted) return; // 올릴 것 없음
        if (!stamp && row && row.deleted) return; // 다른 기기가 지운 사진 (위에서 지움)

        const needFiles = !row || row.deleted; // 서버에 파일이 없을 때만 파일도 올림
        return uploadPhoto(userId, photo, needFiles).then(function (rev) {
          updatePhotoState(function (s) {
            s.known[photo.id] = rev;
            if (s.dirty[photo.id] === stamp) delete s.dirty[photo.id];
          });
        });
      });
    });

    return work;
  }).finally(function () {
    if (changedHere) renderPhotos();
  });
}


// ----- 맞추기 전체 -----

let syncRunning = null; // 지금 맞추는 중이면 그 약속(Promise)
let syncAgain = false; // 맞추는 중에 또 요청이 오면 끝나고 한 번 더
let pushTimer = null;
let syncMessage = ""; // 설정 화면에 보일 상태 글

function syncNow() {
  if (!syncConfigured() || !loadSession()) return Promise.resolve();
  if (syncRunning) {
    syncAgain = true;
    return syncRunning;
  }
  clearTimeout(pushTimer);
  const userId = loadSession().userId;
  showSyncStatus("맞추는 중…");

  syncRunning = syncData(userId, 0).then(function () {
    return syncPhotos(userId);
  }).then(function () {
    localStorage.setItem(SYNC_LAST_KEY, String(Date.now()));
    showSyncStatus("");
  }, function (error) {
    console.error(error);
    if (error.kind === "offline") {
      showSyncStatus("인터넷이 끊겨서 나중에 맞출게요. 기록은 이 기기에 안전하게 저장돼 있어요.");
    } else if (error.kind === "auth" && !loadSession()) {
      renderSyncBox();
      showSyncStatus(error.message);
    } else {
      showSyncStatus("맞추지 못했어요: " + error.message);
    }
  }).then(function () {
    syncRunning = null;
    if (syncAgain) {
      syncAgain = false;
      return syncNow();
    }
  });
  return syncRunning;
}

// 고친 뒤 조금 기다렸다가 올림
function schedulePush() {
  if (!syncConfigured() || !loadSession()) return;
  clearTimeout(pushTimer);
  pushTimer = setTimeout(syncNow, SYNC_PUSH_DELAY);
}

// app.js의 빈 알림 함수를 진짜로 바꿔 끼움
syncHooks.dataChanged = function () {
  if (applyingServerData || !loadSession()) return;
  dataChangeCount++;
  localStorage.setItem(SYNC_DATA_DIRTY_KEY, "1");
  schedulePush();
};

syncHooks.photoSaved = function (id) {
  if (applyingServerPhoto || !loadSession()) return;
  updatePhotoState(function (state) {
    state.dirty[id] = Date.now();
    delete state.deleted[id];
  });
  schedulePush();
};

syncHooks.photoDeleted = function (id) {
  if (applyingServerPhoto || !loadSession()) return;
  updatePhotoState(function (state) {
    state.deleted[id] = Date.now();
    delete state.dirty[id];
  });
  schedulePush();
};


// ----- 설정 화면: 기기 연동 칸 -----

const syncHelp = document.getElementById("sync-help");
const syncLoginForm = document.getElementById("sync-login-form");
const syncAccount = document.getElementById("sync-account");
const syncAccountText = document.getElementById("sync-account-text");
const syncStatus = document.getElementById("sync-status");
const syncLoginButton = document.getElementById("sync-login-button");
const syncSignupButton = document.getElementById("sync-signup-button");
const syncNowButton = document.getElementById("sync-now-button");
const syncLogoutButton = document.getElementById("sync-logout-button");

// "오후 3:12" 또는 "12월 19일 오후 3:12"
function formatSyncTime(ms) {
  const date = new Date(ms);
  const time = date.toLocaleTimeString("ko-KR", { hour: "numeric", minute: "2-digit" });
  if (toDateString(date) === todayString()) return "오늘 " + time;
  return (date.getMonth() + 1) + "월 " + date.getDate() + "일 " + time;
}

// message가 비어 있으면 마지막으로 맞춘 시각을 보여 줌
function showSyncStatus(message) {
  syncMessage = message;
  if (!syncStatus) return;
  if (message) {
    syncStatus.textContent = message;
    return;
  }
  const last = Number(localStorage.getItem(SYNC_LAST_KEY));
  syncStatus.textContent = last ? "마지막으로 맞춘 때: " + formatSyncTime(last) : "아직 맞춘 적 없어요.";
}

// 로그인했는지에 따라 칸 바꾸기
function renderSyncBox() {
  const session = loadSession();
  if (!syncConfigured()) {
    syncHelp.textContent = SYNC_KEY_IS_SECRET
      ? "⚠️ sync-config.js에 비밀 열쇠(secret)가 들어 있어서 연동을 껐어요. Publishable(anon) 열쇠로 바꾸고, Supabase에서 그 비밀 열쇠를 새로 만들어(교체해) 주세요."
      : "아직 연동 준비가 안 됐어요. SUPABASE-설정.md를 따라 sync-config.js에 Supabase 주소와 열쇠를 넣어 주세요.";
    syncLoginForm.hidden = true;
    syncAccount.hidden = true;
    return;
  }
  syncLoginForm.hidden = !!session;
  syncAccount.hidden = !session;
  if (session) {
    syncHelp.textContent = "같은 계정으로 로그인한 기기끼리 기록과 사진이 저절로 맞춰져요.";
    syncAccountText.textContent = session.email + " 계정으로 연동 중";
    showSyncStatus(syncMessage);
  } else {
    syncHelp.textContent =
      "로그인하면 컴퓨터와 휴대폰처럼 여러 기기에서 같은 기록을 볼 수 있어요. " +
      "처음이면 '처음이에요 (가입)'을 눌러 계정을 만들고, 다른 기기에서는 같은 이메일·비밀번호로 로그인하세요.";
  }
}

// 로그인·가입 버튼 공통
function submitAuth(isSignup) {
  if (!syncLoginForm.reportValidity()) return;
  const email = syncLoginForm.elements.email.value.trim();
  const password = syncLoginForm.elements.password.value;
  const done = setBusy(isSignup ? syncSignupButton : syncLoginButton, isSignup ? "가입하는 중…" : "로그인하는 중…");

  const request = isSignup
    ? authRequest("signup", { email: email, password: password })
    : authRequest("token?grant_type=password", { email: email, password: password });

  request.then(function (json) {
    if (!json.access_token) {
      // 가입은 됐지만 메일 확인이 필요하게 설정된 경우
      alert("가입했어요! 메일함에서 확인 링크를 누른 뒤, 여기서 '로그인'을 눌러 주세요.");
      return;
    }
    // 다른 계정으로 바꿔 들어오면 예전 연동 기록은 지움 (이 기기 기록은 그대로, 새 계정에 합쳐짐)
    const before = loadSession();
    if (!before || before.userId !== json.user.id) clearSyncState();
    saveSession(sessionFromAuth(json));
    syncLoginForm.reset();
    syncMessage = "";
    renderSyncBox();
    return syncNow();
  }).catch(function (error) {
    console.error(error);
    if (error.kind === "offline") {
      alert("인터넷에 연결되지 않았어요. 연결한 뒤 다시 해 주세요.");
    } else if (/invalid login credentials/i.test(error.message)) {
      alert("이메일이나 비밀번호가 맞지 않아요.");
    } else if (/already registered|already exists/i.test(error.message)) {
      alert("이미 가입된 이메일이에요. '로그인'을 눌러 주세요.");
    } else if (/not confirmed/i.test(error.message)) {
      alert("메일함에서 가입 확인 링크를 먼저 눌러 주세요.");
    } else if (/signups not allowed|signup is disabled/i.test(error.message)) {
      alert("새 가입이 꺼져 있어요. 이미 만든 계정으로 로그인해 주세요.");
    } else {
      alert((isSignup ? "가입" : "로그인") + "하지 못했어요.\n(" + error.message + ")");
    }
  }).then(done);
}

syncLoginButton.addEventListener("click", function () {
  submitAuth(false);
});
syncSignupButton.addEventListener("click", function () {
  submitAuth(true);
});
// 비밀번호 칸에서 엔터를 누르면 로그인
syncLoginForm.addEventListener("submit", function (event) {
  event.preventDefault();
  submitAuth(false);
});

syncNowButton.addEventListener("click", function () {
  const done = setBusy(syncNowButton, "맞추는 중…");
  syncNow().then(done);
});

syncLogoutButton.addEventListener("click", function () {
  const dirty = localStorage.getItem(SYNC_DATA_DIRTY_KEY) === "1";
  const state = loadPhotoState();
  const waiting = dirty || Object.keys(state.dirty).length > 0 || Object.keys(state.deleted).length > 0;
  const ok = confirm(
    "로그아웃할까요?\n\n이 기기의 기록은 그대로 남지만, 더 이상 다른 기기와 맞추지 않아요." +
    (waiting ? "\n\n⚠️ 아직 서버에 올리지 못한 변경이 있어요. 인터넷을 켜고 '지금 맞추기'를 먼저 누르는 게 좋아요." : "")
  );
  if (!ok) return;

  const session = loadSession();
  // 서버에도 로그아웃을 알림 (실패해도 이 기기에서는 로그아웃)
  if (session) {
    supabaseFetch("/auth/v1/logout", {
      method: "POST",
      headers: { Authorization: "Bearer " + session.accessToken },
    }).catch(function () {});
  }
  clearTimeout(pushTimer);
  clearSyncState();
  syncMessage = "";
  renderSyncBox();
});


// ----- 언제 맞출까 -----

renderSyncBox();
syncNow(); // 앱을 열 때

// 다른 앱을 보다가 돌아왔을 때 (30초 넘게 안 맞췄으면)
document.addEventListener("visibilitychange", function () {
  if (document.visibilityState !== "visible") return;
  const last = Number(localStorage.getItem(SYNC_LAST_KEY)) || 0;
  if (Date.now() - last > 30 * 1000) syncNow();
});

// 인터넷이 다시 연결됐을 때
window.addEventListener("online", function () {
  syncNow();
});

// 앱을 켜 둔 동안 2분마다
setInterval(function () {
  if (document.visibilityState === "visible") syncNow();
}, SYNC_INTERVAL);
