/*
 * Sign-in screen, split in two:
 *   left   device activation: a QR and a code to confirm on
 *          crunchyroll.com/activate; the TV signs in by itself.
 *   right  email and password, typed with the on-screen keyboard.
 *
 * Only the right side takes focus: email, password, show password, sign in.
 */
window.login = {
  id: "login-screen",
  selected: 0,
  active: false,
  code: null,
  timers: { poll: null, renew: null, countdown: null },

  fields: { email: 0, password: 1, show: 2, submit: 3 },

  init: function () {
    var element = document.createElement("div");
    element.id = login.id;
    element.innerHTML = `
  <div class="content">
    <div class="panel code-panel">
      <div class="title">${translate.go("login.code.title")}</div>
      <div class="qr">
        <canvas id="login-qr"></canvas>
        <div class="qr-status" id="login-qr-status"></div>
      </div>
      <ol class="steps">
        <li>${translate.go("login.code.step_scan")}
          <span class="url">crunchyroll.com/activate</span></li>
        <li>${translate.go("login.code.step_code")}
          <span class="code" id="login-code"></span></li>
        <li>${translate.go("login.code.step_wait")}</li>
      </ol>
      <div class="expires" id="login-expires"></div>
    </div>

    <div class="divider"><span>${translate.go("login.or")}</span></div>

    <div class="panel form-panel">
      <div class="logo"><img src="server/img/logo-big.png" alt=""></div>
      <div class="title">${translate.go("login.form.title")}</div>
      <div class="input ${login.id}-option">
        <input type="text" tabindex="-1" id="login-email"
          placeholder="${translate.go("login.username")}">
      </div>
      <div class="input ${login.id}-option">
        <input type="password" tabindex="-1" id="login-password"
          placeholder="${translate.go("login.password")}">
      </div>
      <div class="toggle ${login.id}-option" id="login-show">
        <span class="box"></span>${translate.go("login.form.show_password")}
      </div>
      <a class="button ${login.id}-option">${translate.go("login.enter")}</a>
      <div class="error" id="login-error-message"></div>
    </div>
  </div>`;
    document.body.appendChild(element);

    login.active = true;
    login.selected = login.fields.email;
    login.move(login.selected);
    main.state = login.id;
    login.startCode();
  },

  destroy: function () {
    login.active = false;
    login.stopCode();
    var element = document.getElementById(login.id);
    if (element) {
      document.body.removeChild(element);
    }
  },

  keyDown: function (event) {
    switch (event.keyCode) {
      case tvKey.IS_KEY_BACK(event.keyCode):
        exit.init();
        break;
      case tvKey.KEY_UP:
        login.move(Math.max(0, login.selected - 1));
        break;
      case tvKey.KEY_DOWN:
        login.move(Math.min(login.fields.submit, login.selected + 1));
        break;
      case tvKey.KEY_ENTER:
      case tvKey.KEY_PANEL_ENTER:
        login.action(login.selected);
        break;
    }
  },

  move: function (selected) {
    login.selected = selected;
    var options = document.getElementsByClassName(login.id + "-option");
    for (var i = 0; i < options.length; i++) {
      options[i].classList.toggle("focus", i === selected);
    }
  },

  action: function (selected) {
    var fields = login.fields;
    if (selected === fields.email) {
      keyboard.init(document.getElementById("login-email"));
    } else if (selected === fields.password) {
      keyboard.init(document.getElementById("login-password"));
    } else if (selected === fields.show) {
      var password = document.getElementById("login-password");
      var visible = password.type === "password";
      password.type = visible ? "text" : "password";
      document.getElementById("login-show").classList.toggle("checked", visible);
    } else if (selected === fields.submit) {
      login.submit();
    }
  },

  submit: function () {
    var email = document.getElementById("login-email").value.trim();
    var password = document.getElementById("login-password").value;
    if (!/\S+@\S+\.\S+/.test(email) || !password) {
      login.error("login.error.invalid");
      return;
    }
    login.error(null);
    loading.init();
    session.start(email, password, {
      success: function () {
        login.finish();
      },
      error: function (error) {
        loading.destroy();
        login.error(
          error && error.type === "unauthorized"
            ? "login.error.credentials"
            : login.errorKey(error)
        );
      },
    });
  },

  // Signed in by either method: hand over to the normal start-up.
  finish: function () {
    if (document.getElementById(keyboard.id)) {
      keyboard.destroy();
    }
    if (!document.getElementById(loading.id)) {
      loading.init();
    }
    login.destroy();
    main.events.login();
  },

  error: function (key) {
    var element = document.getElementById("login-error-message");
    if (element) {
      element.textContent = key ? translate.go(key) : "";
    }
  },

  errorKey: function (error) {
    var type = error && error.type;
    if (type === "rate_limit") return "login.error.rate_limit";
    if (type === "network") return "login.error.network";
    return "login.error.unknown";
  },

  /* ---------- device activation (left side) ---------- */

  startCode: function () {
    login.stopCode();
    login.status("login.code.loading");
    auth.requestCode({
      success: function (code) {
        if (!login.active) {
          return;
        }
        login.code = code;
        login.status(null);
        document.getElementById("login-code").textContent = code.code;
        login.drawQr(code.url);
        login.countdown();
        login.timers.countdown = setInterval(login.countdown, 1000);
        login.timers.renew = setTimeout(login.startCode, code.expiresAt - Date.now());
        login.timers.poll = setTimeout(login.poll, code.interval);
      },
      error: function (error) {
        if (!login.active) {
          return;
        }
        login.clearQr();
        login.status("login.code.error");
        var wait = error && error.type === "rate_limit" ? 60000 : 15000;
        login.timers.renew = setTimeout(login.startCode, wait);
      },
    });
  },

  stopCode: function () {
    clearTimeout(login.timers.poll);
    clearTimeout(login.timers.renew);
    clearInterval(login.timers.countdown);
    login.timers = { poll: null, renew: null, countdown: null };
    login.code = null;
  },

  poll: function () {
    var code = login.code;
    if (!login.active || !code) {
      return;
    }
    auth.pollCode(code.deviceCode, {
      pending: function () {
        if (login.active && login.code === code) {
          login.timers.poll = setTimeout(login.poll, code.interval);
        }
      },
      success: function (token) {
        if (!login.active || login.code !== code) {
          return;
        }
        login.stopCode();
        session.saveToken(token);
        login.finish();
      },
      error: function (error) {
        if (!login.active || login.code !== code) {
          return;
        }
        if (error && (error.type === "rate_limit" || error.type === "network")) {
          // Keep the code; try again later.
          login.timers.poll = setTimeout(login.poll, code.interval * 3);
        } else {
          // Expired or rejected: get a new code.
          login.startCode();
        }
      },
    });
  },

  countdown: function () {
    var element = document.getElementById("login-expires");
    if (!element || !login.code) {
      return;
    }
    var seconds = Math.max(0, Math.round((login.code.expiresAt - Date.now()) / 1000));
    var time = Math.floor(seconds / 60) + ":" + ("0" + (seconds % 60)).slice(-2);
    element.textContent = translate.go("login.code.renews", { time: time });
  },

  status: function (key) {
    var element = document.getElementById("login-qr-status");
    if (element) {
      element.textContent = key ? translate.go(key) : "";
      element.style.display = key ? "flex" : "none";
    }
    if (key) {
      var code = document.getElementById("login-code");
      var expires = document.getElementById("login-expires");
      if (code) code.textContent = "······";
      if (expires) expires.textContent = "";
    }
  },

  drawQr: function (url) {
    var canvas = document.getElementById("login-qr");
    if (!canvas || typeof qrcode === "undefined") {
      return;
    }
    var qr = qrcode(0, "M");
    qr.addData(url);
    qr.make();
    var count = qr.getModuleCount();
    var quiet = 4;
    var cell = Math.max(1, Math.floor(canvas.clientWidth / (count + quiet * 2)) || 6);
    var size = cell * (count + quiet * 2);
    canvas.width = size;
    canvas.height = size;
    var context = canvas.getContext("2d");
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, size, size);
    context.fillStyle = "#000000";
    for (var row = 0; row < count; row++) {
      for (var col = 0; col < count; col++) {
        if (qr.isDark(row, col)) {
          context.fillRect((col + quiet) * cell, (row + quiet) * cell, cell, cell);
        }
      }
    }
  },

  clearQr: function () {
    var canvas = document.getElementById("login-qr");
    if (canvas && canvas.getContext) {
      canvas.getContext("2d").clearRect(0, 0, canvas.width, canvas.height);
    }
  },
};
