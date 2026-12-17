/*
 * Sign-in requests to Crunchyroll.
 *
 * Two ways in:
 *   - Device activation: the TV shows a code (and a QR to it), the user
 *     confirms it on crunchyroll.com/activate from a phone or computer, and
 *     the TV polls until a token arrives (HTTP 204 while waiting).
 *   - Email and password.
 *
 * Failed requests report an error type: "unauthorized", "rate_limit",
 * "bad_request", "server", "network" or "unknown".
 */
window.auth = {
  activateUrl: "https://www.crunchyroll.com/activate",
  // Crunchyroll suggests 500 ms; asking less often avoids rate limits.
  pollEvery: 5000,
  deviceKey: "device",

  // A persistent random id, so the TV shows up as one device in the account.
  device: function () {
    var stored = null;
    try {
      stored = JSON.parse(localStorage.getItem(auth.deviceKey) || "null");
    } catch (error) {
      stored = null;
    }
    if (!stored || !stored.id) {
      stored = { id: auth.uuid() };
      try {
        localStorage.setItem(auth.deviceKey, JSON.stringify(stored));
      } catch (error) {}
    }
    var name = auth.deviceName();
    return { id: stored.id, name: name, type: name };
  },

  deviceName: function () {
    if (typeof electronUtilsRender !== "undefined") return "Linux";
    if (typeof tizen !== "undefined") return "Samsung TV";
    if (window.PalmSystem || window.webOS) return "LG TV";
    return "Smart TV";
  },

  uuid: function () {
    var bytes = [];
    var i;
    if (window.crypto && window.crypto.getRandomValues && typeof Uint8Array !== "undefined") {
      var random = new Uint8Array(16);
      window.crypto.getRandomValues(random);
      for (i = 0; i < 16; i++) bytes.push(random[i]);
    } else {
      for (i = 0; i < 16; i++) bytes.push(Math.floor(Math.random() * 256));
    }
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    var hex = bytes.map(function (byte) {
      return (byte < 16 ? "0" : "") + byte.toString(16);
    });
    return [
      hex.slice(0, 4).join(""),
      hex.slice(4, 6).join(""),
      hex.slice(6, 8).join(""),
      hex.slice(8, 10).join(""),
      hex.slice(10, 16).join(""),
    ].join("-");
  },

  // { code, deviceCode, url, expiresAt, interval }
  requestCode: function (callback) {
    auth.post("/auth/v1/device/code", "form", { grant_type: "client_id" }, {
      success: function (json) {
        if (!json || !json.device_code || !json.user_code) {
          return callback.error({ type: "unknown" });
        }
        callback.success({
          code: String(json.user_code),
          deviceCode: json.device_code,
          url:
            auth.activateUrl +
            "?code=" +
            encodeURIComponent(json.user_code) +
            "&device_name=" +
            encodeURIComponent(auth.device().name),
          expiresAt: Date.now() + (Number(json.expires_in) || 300) * 1000,
          interval: Math.max(auth.pollEvery, Number(json.interval) || 0),
        });
      },
      error: callback.error,
    });
  },

  // callback.pending() while the code is not confirmed yet.
  pollCode: function (deviceCode, callback) {
    var device = auth.device();
    auth.post(
      "/auth/v1/device/token",
      "json",
      {
        device_id: device.id,
        device_name: device.name,
        device_type: device.type,
        device_code: deviceCode,
      },
      {
        success: function (json, status) {
          if (status === 204 || !json) {
            return callback.pending();
          }
          if (json.access_token) {
            return callback.success(json);
          }
          callback.error({ type: "unknown" });
        },
        error: callback.error,
      }
    );
  },

  passwordLogin: function (username, password, callback) {
    var device = auth.device();
    auth.post(
      "/auth/v1/token",
      "form",
      {
        username: username,
        password: password,
        grant_type: "password",
        scope: "offline_access",
        device_id: device.id,
        device_name: device.name,
        device_type: device.type,
      },
      {
        success: function (json) {
          if (json && json.access_token) {
            return callback.success(json);
          }
          callback.error({ type: "unknown" });
        },
        error: callback.error,
      }
    );
  },

  post: function (path, format, data, callback) {
    var headers = new Headers();
    headers.append("Authorization", service.api.auth);
    headers.append(
      "Content-Type",
      format === "json" ? "application/json" : "application/x-www-form-urlencoded"
    );
    fetch(service.api.url + path, {
      method: "POST",
      headers: headers,
      body: format === "json" ? JSON.stringify(data) : service.format(data),
    })
      .then(function (response) {
        return response.text().then(function (text) {
          var json = null;
          try {
            json = text ? JSON.parse(text) : null;
          } catch (error) {
            json = null;
          }
          if (response.ok) {
            callback.success(json, response.status);
          } else {
            callback.error({
              type: auth.errorType(response.status, json),
              status: response.status,
            });
          }
        });
      })
      .catch(function () {
        callback.error({ type: "network" });
      });
  },

  errorType: function (status, json) {
    var code = String((json && (json.code || json.error)) || "");
    if (status === 429 || code === "4294" || /too.many/i.test(code)) return "rate_limit";
    if (status === 401 || status === 403 || code === "invalid_grant") return "unauthorized";
    if (status >= 400 && status < 500) return "bad_request";
    if (status >= 500) return "server";
    return "unknown";
  },
};
