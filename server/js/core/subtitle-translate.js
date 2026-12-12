/*
 * English subtitle overlay for dubbed audio.
 *
 * Crunchyroll only offers hard subs for some audio tracks, so a dub usually
 * has no subtitles. This draws Crunchyroll's official English subtitle file
 * on top of the clean dub stream. It prefers the captions of the current
 * audio and falls back to the English track of the original-language version.
 */
window.subtitleTranslate = {
  id: "CR-EN",
  enabled: false,
  request: 0,
  cues: [],
  lastText: "",

  // A version is a dub when Crunchyroll says it is not the original; older
  // payloads without that flag fall back to "not Japanese".
  isDub: function (versions, episodeId, audio) {
    var current = (versions || []).filter(function (version) {
      return version.id === episodeId;
    })[0];
    if (current && typeof current.original === "boolean") {
      return !current.original;
    }
    return !!audio && String(audio).indexOf("ja") !== 0;
  },

  // Remembered per user: true/false once chosen in the player, otherwise on
  // only when the preferred subtitle language is English and the stream has
  // no hard sub for it.
  isDefault: function (hardSubs) {
    var saved = session.storage.dubOverlay;
    if (saved === true || saved === false) {
      return saved;
    }
    var language = String(session.storage.account.language || "");
    return language.indexOf("en") === 0 && !(hardSubs && hardSubs[language]);
  },

  remember: function (enabled) {
    session.storage.dubOverlay = !!enabled;
    session.update();
  },

  start: function (options) {
    subtitleTranslate.stop();
    subtitleTranslate.enabled = true;
    var request = subtitleTranslate.request;

    subtitleTranslate.resolveUrl(options, function (url) {
      if (!url || request !== subtitleTranslate.request) {
        return;
      }
      fetch(url)
        .then(function (response) {
          if (!response.ok) {
            throw new Error("subtitle http " + response.status);
          }
          return response.text();
        })
        .then(function (body) {
          if (request === subtitleTranslate.request) {
            subtitleTranslate.cues = subtitleTranslate.parse(body);
          }
        })
        .catch(function (error) {
          console.log("subtitle overlay load failed", error);
        });
    });
  },

  stop: function () {
    subtitleTranslate.request++;
    subtitleTranslate.enabled = false;
    subtitleTranslate.cues = [];
    subtitleTranslate.show("");
  },

  resolveUrl: function (options, done) {
    var current = subtitleTranslate.englishUrl(options.playData, [
      "captions",
      "subtitles",
    ]);
    if (current) {
      done(current);
      return;
    }

    var versions = options.versions || [];
    var original =
      versions.filter(function (version) {
        return version.original === true;
      })[0] ||
      versions.filter(function (version) {
        return String(version.name || "").indexOf("ja") === 0;
      })[0];
    if (!original || !original.id || original.id === options.episodeId) {
      done(null);
      return;
    }

    service.video_v2({
      data: { id: original.id },
      success: function (data) {
        // Only the subtitle URL is needed: release the stream session now.
        if (data && data.token) {
          player.deleteSession({ data: { id: original.id, token: data.token } });
        }
        done(subtitleTranslate.englishUrl(data, ["subtitles", "captions"]));
      },
      error: function () {
        done(null);
      },
    });
  },

  englishUrl: function (data, groups) {
    if (!data) {
      return null;
    }
    for (var g = 0; g < groups.length; g++) {
      var group = data[groups[g]];
      if (!group) {
        continue;
      }
      var preferred = group["en-US"] || group["en"];
      if (preferred && preferred.url) {
        return preferred.url;
      }
      var keys = Object.keys(group);
      for (var i = 0; i < keys.length; i++) {
        if (keys[i].indexOf("en") === 0 && group[keys[i]] && group[keys[i]].url) {
          return group[keys[i]].url;
        }
      }
    }
    return null;
  },

  sync: function (time) {
    if (!subtitleTranslate.enabled) {
      return;
    }
    var lines = [];
    var cues = subtitleTranslate.cues;
    for (var i = 0; i < cues.length; i++) {
      if (time >= cues[i].start && time <= cues[i].end) {
        lines.push(cues[i].text);
      }
    }
    subtitleTranslate.show(lines.join("\n"));
  },

  show: function (text) {
    if (text === subtitleTranslate.lastText) {
      return;
    }
    subtitleTranslate.lastText = text;
    var overlay = document.getElementById("subtitle-overlay");
    if (!overlay) {
      return;
    }
    overlay.textContent = text;
    overlay.style.display = text ? "block" : "none";
  },

  parse: function (body) {
    var text = String(body || "").replace(/^\uFEFF/, "").replace(/\r/g, "");
    var cues;
    if (text.indexOf("[Events]") >= 0 || text.indexOf("Dialogue:") >= 0) {
      cues = subtitleTranslate.parseAss(text);
    } else {
      if (text.indexOf("WEBVTT") !== 0) {
        // SRT uses commas for milliseconds.
        text = text.replace(/(\d\d:\d\d:\d\d),(\d\d\d)/g, "$1.$2");
      }
      cues = subtitleTranslate.parseVtt(text);
    }
    return cues.sort(function (a, b) {
      return a.start - b.start;
    });
  },

  parseVtt: function (body) {
    var blocks = body.split(/\n\n+/);
    var cues = [];
    for (var i = 0; i < blocks.length; i++) {
      var lines = blocks[i].split("\n");
      for (var t = 0; t < lines.length; t++) {
        if (lines[t].indexOf("-->") >= 0) {
          break;
        }
      }
      if (t === lines.length) {
        continue;
      }
      var times = lines[t].split("-->");
      var text = subtitleTranslate.cleanText(lines.slice(t + 1).join("\n"));
      if (text) {
        cues.push({
          start: subtitleTranslate.parseTime(times[0]),
          end: subtitleTranslate.parseTime(times[1]),
          text: text,
        });
      }
    }
    return cues;
  },

  parseAss: function (body) {
    var lines = body.split("\n");
    var cues = [];
    for (var i = 0; i < lines.length; i++) {
      if (lines[i].indexOf("Dialogue:") !== 0) {
        continue;
      }
      var parts = lines[i].slice("Dialogue:".length).split(",");
      if (parts.length < 10) {
        continue;
      }
      var raw = parts.slice(9).join(",");
      // Vector drawings (\p1 and up) are shapes, not text.
      if (/\\p[1-9]/.test(raw)) {
        continue;
      }
      var text = subtitleTranslate.cleanText(raw);
      if (text) {
        cues.push({
          start: subtitleTranslate.parseTime(parts[1]),
          end: subtitleTranslate.parseTime(parts[2]),
          text: text,
        });
      }
    }
    return cues;
  },

  parseTime: function (value) {
    var pieces = String(value || "")
      .trim()
      .split(" ")[0]
      .split(":");
    if (pieces.length < 2) {
      return 0;
    }
    var seconds = 0;
    for (var i = 0; i < pieces.length; i++) {
      seconds = seconds * 60 + Number(pieces[i]);
    }
    return seconds;
  },

  cleanText: function (value) {
    return String(value || "")
      .replace(/\{[^}]*\}/g, "")
      .replace(/<[^>]+>/g, "")
      .replace(/\\[Nn]/g, "\n")
      .replace(/\\h/g, " ")
      .replace(/[ \t]+\n/g, "\n")
      .trim();
  },
};
