/**
 * TechMobile SQLite Bridge (db-sync.js)
 * - Dong bo 2 chieu voi SQLite qua run.py (/api/data, /api/sync, /api/version)
 * - Tach rieng phien dang nhap (currentUser) va gio hang (cart) theo tung tab
 *   bang sessionStorage -> chay song song Admin (Tab 1) va Khach hang (Tab 2)
 *   ngay tren cung 1 trinh duyet
 * - Chi day key thuc su thay doi + merge an toan theo known_ids de khong ghi de
 *   hay xoa nham don hang / du lieu vua tao o tab khac
 */
(function () {
  if (!window.location.protocol.startsWith('http')) return;

  const SYNCED_KEYS = ['users', 'tm_products', 'tm_imeis', 'tm_orders', 'tm_warranties', 'tm_coupons'];
  const TAB_ISOLATED_KEYS = ['currentUser', 'cart'];
  const PK_MAP = {
    users: 'username',
    tm_products: 'id',
    tm_imeis: 'imei',
    tm_orders: 'id',
    tm_warranties: 'id',
    tm_coupons: 'code'
  };

  const origGetItem = Storage.prototype.getItem;
  const origSetItem = Storage.prototype.setItem;
  const origRemoveItem = Storage.prototype.removeItem;

  const lastKnownJson = {};
  const pageKnownIds = {};
  const dirtyKeys = new Set();

  let localVersion = 0;
  let initialized = false;
  let serverReachable = false;
  let syncTimer = null;
  let isPushing = false;
  let bannerShown = false;

  function extractIds(key, arr) {
    const pk = PK_MAP[key];
    if (!pk || !Array.isArray(arr)) return [];
    const ids = [];
    for (const item of arr) {
      if (!item || typeof item !== 'object' || item[pk] === undefined || item[pk] === null) continue;
      let val = String(item[pk]).trim();
      if (!val) continue;
      if (key === 'tm_coupons') val = val.toUpperCase();
      ids.push(val);
    }
    return ids;
  }

  function showUpdateBanner() {
    if (bannerShown || !document.body) return;
    bannerShown = true;
    const bar = document.createElement('div');
    bar.id = 'tm-db-sync-banner';
    bar.style.cssText = [
      'position:fixed',
      'right:18px',
      'bottom:18px',
      'z-index:99999',
      'background:#111827',
      'color:#f9fafb',
      'padding:12px 16px',
      'border-radius:10px',
      'box-shadow:0 8px 24px rgba(0,0,0,0.28)',
      'display:flex',
      'align-items:center',
      'gap:10px',
      'font:500 13px/1.4 system-ui,-apple-system,sans-serif',
      'max-width:360px'
    ].join(';');

    const text = document.createElement('span');
    text.textContent = 'Có dữ liệu mới từ tài khoản/tab khác.';

    const reloadBtn = document.createElement('button');
    reloadBtn.type = 'button';
    reloadBtn.textContent = 'Tải lại';
    reloadBtn.style.cssText =
      'background:#FDD835;color:#111;border:none;border-radius:6px;padding:6px 11px;font-weight:700;cursor:pointer;white-space:nowrap;';
    reloadBtn.onclick = function () {
      window.location.reload();
    };

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.textContent = '×';
    closeBtn.title = 'Ẩn thông báo';
    closeBtn.style.cssText =
      'background:transparent;color:#9ca3af;border:none;font-size:18px;line-height:1;cursor:pointer;padding:0 2px;';
    closeBtn.onclick = function () {
      bar.remove();
      bannerShown = false;
    };

    bar.appendChild(text);
    bar.appendChild(reloadBtn);
    bar.appendChild(closeBtn);
    document.body.appendChild(bar);
  }

  function loadFromSqliteSync() {
    try {
      const xhr = new XMLHttpRequest();
      xhr.open('GET', '/api/data?ts=' + Date.now(), false);
      xhr.send(null);
      if (xhr.status !== 200) return false;

      const data = JSON.parse(xhr.responseText);
      serverReachable = true;
      initialized = Boolean(data.initialized);
      localVersion = Number(data.version || 0);

      if (Array.isArray(data.tm_coupons)) {
        const jsonStr = JSON.stringify(data.tm_coupons);
        origSetItem.call(window.localStorage, 'tm_coupons', jsonStr);
        lastKnownJson.tm_coupons = jsonStr;
        pageKnownIds.tm_coupons = extractIds('tm_coupons', data.tm_coupons);
      }

      if (initialized) {
        for (const key of SYNCED_KEYS) {
          if (key === 'tm_coupons') continue;
          if (Array.isArray(data[key])) {
            const jsonStr = JSON.stringify(data[key]);
            origSetItem.call(window.localStorage, key, jsonStr);
            lastKnownJson[key] = jsonStr;
            pageKnownIds[key] = extractIds(key, data[key]);
          }
        }
        dirtyKeys.clear();
      } else {
        window.addEventListener('DOMContentLoaded', function () {
          setTimeout(function () {
            if (!initialized) pushDirty(true);
          }, 300);
        });
      }
      return true;
    } catch (err) {
      console.warn('[db-sync] Khong ket noi duoc SQLite API, tam dung localStorage:', err);
      return false;
    }
  }

  function buildDirtyPayload(seedAllIfUninitialized) {
    const data = {};
    const known = {};
    const sentJson = {};
    const sentIds = {};
    const keys = seedAllIfUninitialized ? SYNCED_KEYS : Array.from(dirtyKeys);

    for (const key of keys) {
      const raw = origGetItem.call(window.localStorage, key);
      if (raw === null) continue;
      try {
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) continue;
        data[key] = parsed;
        sentJson[key] = raw;
        sentIds[key] = extractIds(key, parsed);
        if (Array.isArray(pageKnownIds[key])) {
          known[key] = pageKnownIds[key];
        }
      } catch (_) {}
    }

    return { data, known, sentJson, sentIds };
  }

  function pushDirty(seedIfUninit) {
    if (!serverReachable) return;
    if (isPushing && !seedIfUninit) {
      scheduleSync();
      return;
    }

    const built = buildDirtyPayload(Boolean(seedIfUninit));
    const pushedKeys = Object.keys(built.data);
    if (!pushedKeys.length) return;

    const baseVer = localVersion;
    isPushing = true;

    for (const k of pushedKeys) dirtyKeys.delete(k);

    fetch('/api/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        data: built.data,
        known_ids: built.known,
        base_version: baseVer,
        only_if_uninitialized: Boolean(seedIfUninit)
      }),
      keepalive: true
    })
      .then(async res => {
        const body = await res.json();
        if (!res.ok || !body.ok) {
          throw new Error(body.error || 'Sync failed');
        }
        if (body.skipped) {
          if (typeof body.version === 'number' && body.version > localVersion) {
            showUpdateBanner();
          }
          return;
        }
        for (const k of pushedKeys) {
          if (origGetItem.call(window.localStorage, k) === built.sentJson[k]) {
            lastKnownJson[k] = built.sentJson[k];
          }
          pageKnownIds[k] = built.sentIds[k];
        }
        initialized = true;
        if (typeof body.version === 'number') {
          localVersion = body.version;
        }
        if (body.merged_remote_changes) {
          showUpdateBanner();
        }
      })
      .catch(err => {
        console.warn('[db-sync] Loi dong bo SQLite:', err);
        for (const k of pushedKeys) dirtyKeys.add(k);
      })
      .finally(() => {
        isPushing = false;
        if (dirtyKeys.size > 0) scheduleSync();
      });
  }

  function scheduleSync() {
    if (!serverReachable) return;
    clearTimeout(syncTimer);
    syncTimer = setTimeout(function () {
      syncTimer = null;
      pushDirty(false);
    }, 80);
  }

  function checkRemoteVersion() {
    if (!serverReachable || !initialized || isPushing || dirtyKeys.size > 0 || document.hidden) return;
    fetch('/api/version?ts=' + Date.now(), { cache: 'no-store' })
      .then(res => (res.ok ? res.json() : null))
      .then(info => {
        if (!info || typeof info.version !== 'number') return;
        if (info.version > localVersion) {
          showUpdateBanner();
        }
      })
      .catch(() => {});
  }

  // Tach currentUser & cart theo tung tab (sessionStorage)
  Storage.prototype.getItem = function (key) {
    if (this === window.localStorage && TAB_ISOLATED_KEYS.includes(key)) {
      return origGetItem.call(window.sessionStorage, key);
    }
    return origGetItem.call(this, key);
  };

  Storage.prototype.setItem = function (key, value) {
    if (this === window.localStorage && TAB_ISOLATED_KEYS.includes(key)) {
      origSetItem.call(window.sessionStorage, key, value);
      return;
    }
    const strVal = String(value);
    origSetItem.call(this, key, strVal);
    if (this === window.localStorage && SYNCED_KEYS.includes(key)) {
      if (strVal !== lastKnownJson[key]) {
        dirtyKeys.add(key);
        scheduleSync();
      }
    }
  };

  Storage.prototype.removeItem = function (key) {
    if (this === window.localStorage && TAB_ISOLATED_KEYS.includes(key)) {
      origRemoveItem.call(window.sessionStorage, key);
      return;
    }
    origRemoveItem.call(this, key);
    if (this === window.localStorage && SYNCED_KEYS.includes(key)) {
      dirtyKeys.delete(key);
      delete lastKnownJson[key];
    }
  };

  window.addEventListener('beforeunload', function () {
    if (syncTimer || dirtyKeys.size > 0) {
      clearTimeout(syncTimer);
      syncTimer = null;
      pushDirty(false);
    }
  });

  window.addEventListener('focus', checkRemoteVersion);
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) checkRemoteVersion();
  });
  setInterval(checkRemoteVersion, 2000);

  window.TechMobileDB = {
    syncNow: function () {
      pushDirty(false);
    },
    reloadFromDB: loadFromSqliteSync,
    checkUpdates: checkRemoteVersion,
    getVersion: function () {
      return localVersion;
    },
    getTabUser: function () {
      try {
        return JSON.parse(origGetItem.call(window.sessionStorage, 'currentUser') || 'null');
      } catch (_) {
        return null;
      }
    }
  };

  loadFromSqliteSync();
})();