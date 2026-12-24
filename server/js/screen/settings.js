/*
 * Settings: the options in groups on the left, each with its current value;
 * on the right the values of the focused option (the active one checked),
 * a preview for the subtitle options, or the app information. Right or
 * Enter goes into the values; Enter applies one and comes back; left or
 * back comes back without changes.
 */
window.settings = {
  id: "settings-screen",
  previous: NaN,
  focus: "options", // "options" or "values"
  index: 0, // focused option (rows on the left)
  valueIndex: 0, // focused value (on the right)

  groups: [
    { title: "settings.groups.language", items: ["applicationlang", "audiolang", "subtitlelang"] },
    {
      title: "settings.groups.subtitles",
      items: ["subtitlerender", "subtitlesize", "subtitlebackground"],
    },
    {
      title: "settings.groups.playback",
      items: ["videoquality", "autoplay", "skipintro", "quickpause", "returnhides"],
    },
    { title: "settings.groups.account", items: ["mature"] },
    { title: "settings.groups.app", items: ["about"] },
  ],

  qualities: {
    auto: "Auto",
    240: "240p",
    360: "360p",
    480: "480p",
    720: "720p HD",
    1080: "1080p HD",
  },

  subtitleSettings: {
    subtitlerender: "render",
    subtitlesize: "size",
    subtitlebackground: "background",
  },

  // Yes or no options of the player: name in video.playbackPref and text.
  playbackSettings: {
    autoplay: ["autoNext", "autoplay"],
    skipintro: ["skipIntro", "skip_intro"],
    quickpause: ["quickPause", "quick_pause"],
    returnhides: ["returnHides", "return_hides"],
  },

  /* ---------- the options ---------- */

  // Label, values ({ key: label }), active key, and how to apply one
  // (done(ok) when saved).
  option: function (id) {
    var account = session.storage.account || {};
    var t = function (key) {
      return translate.go("settings." + key);
    };
    switch (id) {
      case "applicationlang":
        var languages = JSON.parse(JSON.stringify(session.languages.subtitles || {}));
        delete languages[""];
        return {
          label: t("menu.application_lang"),
          values: languages,
          active: session.storage.language,
          apply: function (value, done) {
            translate.updateLanguage(value);
            done(true, true);
          },
        };
      case "audiolang":
        return {
          label: t("menu.audio_lang"),
          values: session.languages.audios || {},
          active: account.audio,
          apply: function (value, done) {
            settings.saveProfile({ preferred_content_audio_language: value }, done, function () {
              session.storage.account.audio = value;
            });
          },
        };
      case "subtitlelang":
        return {
          label: t("menu.subtitle_lang"),
          values: session.languages.subtitles || {},
          active: account.language,
          apply: function (value, done) {
            settings.saveProfile({ preferred_content_subtitle_language: value }, done, function () {
              session.storage.account.language = value;
            });
          },
        };
      case "subtitlerender":
      case "subtitlesize":
      case "subtitlebackground":
        var pref = settings.subtitleSettings[id];
        var values = {};
        subtitleRenderer.prefChoices[pref].forEach(function (value) {
          values[value] = t("subtitles." + pref + "_" + value);
        });
        return {
          label: t("menu." + id.replace("subtitle", "subtitle_")),
          values: values,
          active: subtitleRenderer.prefs()[pref],
          preview: pref !== "render",
          apply: function (value, done) {
            subtitleRenderer.setPref(pref, value);
            done(true);
          },
        };
      case "videoquality":
        return {
          label: t("menu.video_quality"),
          values: settings.qualities,
          active: String(session.storage.quality || "auto"),
          apply: function (value, done) {
            session.storage.quality = value;
            session.update();
            done(true);
          },
        };
      case "autoplay":
      case "skipintro":
      case "quickpause":
      case "returnhides":
        var name = settings.playbackSettings[id][0];
        return {
          label: t("menu." + settings.playbackSettings[id][1]),
          values: { on: t("yes"), off: t("no") },
          active: video.playbackPref(name) ? "on" : "off",
          apply: function (value, done) {
            video.playbackPref(name, value === "on");
            done(true);
          },
        };
      case "mature":
        return {
          label: t("menu.mature"),
          values: { M2: t("no"), M3: t("yes") },
          active: account.mature,
          apply: function (value, done) {
            settings.saveProfile({ maturity_rating: value }, done, function () {
              session.storage.account.mature = value;
            });
          },
        };
      case "about":
        return { label: t("menu.about"), about: true };
    }
  },

  // Profile settings live in the Crunchyroll profile.
  saveProfile: function (data, done, saved) {
    service.setProfile({
      data: data,
      success: function () {
        saved();
        session.update();
        done(true);
      },
      error: function (error) {
        console.log(error);
        done(false);
      },
    });
  },

  ids: function () {
    return settings.groups.reduce(function (all, group) {
      return all.concat(group.items);
    }, []);
  },

  /* ---------- screen ---------- */

  init: function () {
    var element = document.createElement("div");
    element.id = settings.id;
    element.className = "shelf-screen";
    document.body.appendChild(element);
    settings.focus = "options";
    settings.render(); // on the option focused last time
  },

  destroy: function () {
    var element = document.getElementById(settings.id);
    if (element) {
      document.body.removeChild(element);
    }
  },

  render: function () {
    var element = document.getElementById(settings.id);
    element.innerHTML = `
      <div class="content">
        <div class="topbar">
          <div class="page-title">${translate.go("menu.settings")}</div>
        </div>
        <div class="settings-body">
          <div class="settings-options"><div class="track">${settings.optionsHtml()}</div></div>
          <div class="settings-values"></div>
        </div>
      </div>`;
    settings.showOptions();
    settings.showValues();
  },

  optionsHtml: function () {
    return settings.groups
      .map(function (group) {
        return (
          `<div class="group">${Shelf.escape(translate.go(group.title))}</div>` +
          group.items
            .map(function (id) {
              return `
                <div class="row" data-id="${id}">
                  <div class="label"></div>
                  <div class="value"></div>
                </div>`;
            })
            .join("")
        );
      })
      .join("");
  },

  rows: function () {
    return document.querySelectorAll("#" + settings.id + " .settings-options .row");
  },

  // Labels, current values and the focus of the rows; the focused row stays
  // in view.
  showOptions: function () {
    var rows = settings.rows();
    for (var i = 0; i < rows.length; i++) {
      var option = settings.option(rows[i].getAttribute("data-id"));
      rows[i].querySelector(".label").textContent = option.label;
      rows[i].querySelector(".value").textContent = option.about
        ? session.storage.version || ""
        : option.values[option.active] || "";
      rows[i].classList.toggle("selected", settings.focus === "options" && i === settings.index);
      rows[i].classList.toggle("current", settings.focus === "values" && i === settings.index);
    }
    settings.keepInView(
      document.querySelector("#" + settings.id + " .settings-options"),
      rows[settings.index]
    );
  },

  // Moves a list's track so an item is in view (a third down when it can).
  keepInView: function (list, item) {
    if (!list || !item) {
      return;
    }
    var track = list.firstElementChild;
    var top = item.getBoundingClientRect().top - track.getBoundingClientRect().top;
    var max = track.offsetHeight - list.offsetHeight;
    top = Math.max(0, Math.min(top - list.offsetHeight / 3, Math.max(0, max)));
    track.style.transform = "translateY(" + -Math.round(top) + "px)";
  },

  /* ---------- the values panel ---------- */

  current: function () {
    return settings.option(settings.ids()[settings.index]);
  },

  showValues: function () {
    var option = settings.current();
    var panel = document.querySelector("#" + settings.id + " .settings-values");
    if (option.about) {
      panel.innerHTML = settings.aboutHtml();
      return;
    }
    var keys = Object.keys(option.values);
    panel.innerHTML = `
      <div class="values-title">${Shelf.escape(option.label)}</div>
      <div class="values-list"><div class="track">${keys
        .map(function (key) {
          return `
            <div class="value${key === String(option.active) ? " active" : ""}">
              <i class="fa-solid fa-check"></i><span>${Shelf.escape(option.values[key])}</span>
            </div>`;
        })
        .join("")}</div></div>
      ${
        option.preview
          ? `<div class="preview"><span>${Shelf.escape(translate.go("settings.preview"))}</span></div>`
          : ""
      }`;
    settings.showValueFocus();
  },

  showValueFocus: function () {
    var option = settings.current();
    var items = document.querySelectorAll("#" + settings.id + " .values-list .value");
    for (var i = 0; i < items.length; i++) {
      items[i].classList.toggle("selected", settings.focus === "values" && i === settings.valueIndex);
    }
    var keys = Object.keys(option.values || {});
    var shown = settings.focus === "values" ? settings.valueIndex : keys.indexOf(String(option.active));
    settings.keepInView(
      document.querySelector("#" + settings.id + " .values-list"),
      items[Math.max(0, shown)]
    );
    // The preview follows the value with the focus.
    var preview = document.querySelector("#" + settings.id + " .preview span");
    if (preview) {
      var prefs = subtitleRenderer.prefs();
      var pref = settings.subtitleSettings[settings.ids()[settings.index]];
      if (settings.focus === "values") {
        prefs[pref] = keys[settings.valueIndex];
      }
      preview.style.fontSize = (4.4 * (subtitleRenderer.sizes[prefs.size] || 1)).toFixed(2) + "vh";
      preview.style.background = subtitleRenderer.backgrounds[prefs.background] || "transparent";
    }
  },

  // The online version only installs a loader that takes the app from the
  // CDN, so it updates by itself; the offline one carries the app inside.
  isOnline: function () {
    return Array.prototype.some.call(document.scripts, function (script) {
      return script.src.indexOf("crunchyroll.min.js") !== -1;
    });
  },

  aboutHtml: function () {
    var t = function (key) {
      return translate.go("settings.about." + key);
    };
    return `
      <div class="values-title">${Shelf.escape(translate.go("settings.menu.about"))}</div>
      <div class="about">
        <div class="about-name">Crunchyroll</div>
        <div class="about-note">${Shelf.escape(t("unofficial"))}</div>
        <div class="about-row"><span>${Shelf.escape(t("version"))}</span>${Shelf.escape(
          changelog.data.version + " (" + t(settings.isOnline() ? "online" : "offline") + ")"
        )}</div>
        <div class="about-row"><span>${Shelf.escape(t("source"))}</span>github.com/jhassan8/crunchyroll-tizen</div>
        <div class="about-row"><span>${Shelf.escape(t("contact"))}</span>github.com/jhassan8/crunchyroll-tizen/issues</div>
      </div>`;
  },

  enterValues: function () {
    var option = settings.current();
    if (option.about) {
      return;
    }
    var keys = Object.keys(option.values);
    settings.focus = "values";
    settings.valueIndex = Math.max(0, keys.indexOf(String(option.active)));
    settings.showOptions();
    settings.showValueFocus();
  },

  leaveValues: function () {
    settings.focus = "options";
    settings.showOptions();
    settings.showValueFocus();
  },

  apply: function () {
    var option = settings.current();
    var value = Object.keys(option.values)[settings.valueIndex];
    loading.start();
    option.apply(value, function (ok, language) {
      loading.end();
      if (!ok) {
        confirmDialog.open({
          message: translate.go("settings.error"),
          yes: translate.go("history.ok"),
        });
        return;
      }
      settings.focus = "options";
      // Other content language or maturity: other lists everywhere.
      var id = settings.ids()[settings.index];
      if (id === "applicationlang" || id === "mature") {
        screenCache.clear();
      }
      if (language) {
        // Every text changes: this screen and the side menu.
        settings.render();
        menu.destroy();
        menu.init(true);
      } else {
        settings.showOptions();
        settings.showValues();
      }
    });
  },

  /* ---------- keys ---------- */

  keyDown: function (event) {
    var key = event.keyCode;
    if (settings.focus === "values") {
      var count = Object.keys(settings.current().values).length;
      if (tvKey.IS_KEY_BACK(key) === key) {
        settings.leaveValues();
        return;
      }
      switch (key) {
        case tvKey.KEY_UP:
          settings.valueIndex = Math.max(0, settings.valueIndex - 1);
          settings.showValueFocus();
          break;
        case tvKey.KEY_DOWN:
          settings.valueIndex = Math.min(count - 1, settings.valueIndex + 1);
          settings.showValueFocus();
          break;
        case tvKey.KEY_LEFT:
          settings.leaveValues();
          break;
        case tvKey.KEY_ENTER:
        case tvKey.KEY_PANEL_ENTER:
          settings.apply();
          break;
      }
      return;
    }
    if (tvKey.IS_KEY_BACK(key) === key) {
      menu.open();
      return;
    }
    var total = settings.ids().length;
    switch (key) {
      case tvKey.KEY_UP:
      case tvKey.KEY_DOWN:
        var next = settings.index + (key === tvKey.KEY_UP ? -1 : 1);
        if (next >= 0 && next < total) {
          settings.index = next;
          settings.showOptions();
          settings.showValues();
        }
        break;
      case tvKey.KEY_LEFT:
        menu.open();
        break;
      case tvKey.KEY_RIGHT:
      case tvKey.KEY_ENTER:
      case tvKey.KEY_PANEL_ENTER:
        settings.enterValues();
        break;
    }
  },
};
