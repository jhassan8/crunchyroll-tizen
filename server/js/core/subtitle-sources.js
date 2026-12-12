/*
 * Builds the player's subtitle menu: one entry per language and kind, each
 * with the sources Crunchyroll offers for it.
 *
 * kinds:
 *   full   complete subtitles. Original audio: hard sub and/or file.
 *          Dubs: the original version's file, drawn by the app.
 *   signs  a dub's own track in a language (signs and notes only).
 *   cc     closed captions of the current audio.
 *
 * With the default preference a hard sub wins when both exist, so the
 * picture is the same as before for anyone already using hard subs.
 */
window.subtitleSources = {
  originals: {},

  isDub: function (versions, episodeId, audio) {
    var current = (versions || []).filter(function (version) {
      return version.id === episodeId;
    })[0];
    if (current && typeof current.original === "boolean") {
      return !current.original;
    }
    return !!audio && String(audio).indexOf("ja") !== 0;
  },

  // original: subtitle groups of the original version, for dubs (may be null
  // until loaded).
  entries: function (data, isDub, original) {
    data = data || {};
    var hard = data.hardSubs || {};
    var files = data.subtitles || {};
    var captions = data.captions || {};
    var list = [{ key: "off", kind: "off", lang: null, hard: null, app: null }];
    var url = function (group, lang) {
      return group[lang] && group[lang].url ? group[lang].url : null;
    };
    var languages = function (groups) {
      var seen = [];
      groups.forEach(function (group) {
        Object.keys(group || {}).forEach(function (lang) {
          if (lang && seen.indexOf(lang) < 0) {
            seen.push(lang);
          }
        });
      });
      return seen;
    };

    if (isDub) {
      var originalFiles = (original && original.subtitles) || {};
      languages([originalFiles]).forEach(function (lang) {
        list.push({ key: lang, kind: "full", lang: lang, hard: null, app: url(originalFiles, lang) });
      });
      languages([hard, files]).forEach(function (lang) {
        list.push({
          key: lang + ":signs",
          kind: "signs",
          lang: lang,
          hard: url(hard, lang),
          app: url(files, lang),
        });
      });
    } else {
      languages([hard, files]).forEach(function (lang) {
        list.push({ key: lang, kind: "full", lang: lang, hard: url(hard, lang), app: url(files, lang) });
      });
    }
    languages([captions]).forEach(function (lang) {
      list.push({ key: lang + ":cc", kind: "cc", lang: lang, hard: null, app: url(captions, lang) });
    });

    // Grouped by language: Off, then the user's subtitle language, then the
    // audio language, then the rest in Crunchyroll's order. Within a
    // language the usual choice comes first (signs on dubs, full otherwise).
    var account = (session.storage && session.storage.account) || {};
    var kinds = isDub ? { signs: 0, full: 1, cc: 2 } : { full: 0, signs: 1, cc: 2 };
    var order = [];
    list.forEach(function (entry) {
      if (entry.lang && order.indexOf(entry.lang) < 0) {
        order.push(entry.lang);
      }
    });
    var languageRank = function (lang) {
      if (lang === account.language) return 0;
      if (lang === account.audio) return 1;
      return 2 + order.indexOf(lang);
    };
    var rank = function (entry) {
      if (entry.kind === "off") return -1;
      return languageRank(entry.lang) * 10 + kinds[entry.kind];
    };
    return list.slice().sort(function (a, b) {
      return rank(a) - rank(b);
    });
  },

  find: function (entries, key) {
    return (
      entries.filter(function (entry) {
        return entry.key === key;
      })[0] || null
    );
  },

  // The choice made in the player, kept apart for original audio and dubs.
  remembered: function (isDub) {
    var storage = session.storage;
    var choice = storage.subtitleChoice || {};
    if (isDub && choice.dub === undefined && storage.dubOverlay !== undefined) {
      // v1.1.7 stored only "English overlay on dubs" as a boolean.
      choice.dub = storage.dubOverlay === true ? "en-US" : undefined;
    }
    return isDub ? choice.dub : choice.original;
  },

  remember: function (isDub, key) {
    var storage = session.storage;
    var choice = storage.subtitleChoice || {};
    choice[isDub ? "dub" : "original"] = key;
    storage.subtitleChoice = choice;
    delete storage.dubOverlay;
    session.update();
  },

  // Remembered choice if present, otherwise the profile's subtitle language
  // (then its audio language): full subtitles on original audio, the dub's
  // own track on dubs. Same defaults the player had before.
  initialKey: function (entries, isDub) {
    var remembered = subtitleSources.remembered(isDub);
    if (remembered && subtitleSources.find(entries, remembered)) {
      return remembered;
    }
    var account = session.storage.account || {};
    var suffix = isDub ? ":signs" : "";
    var languages = [account.language, account.audio];
    for (var i = 0; i < languages.length; i++) {
      var entry = languages[i] && subtitleSources.find(entries, languages[i] + suffix);
      if (entry && (entry.hard || entry.app)) {
        return entry.key;
      }
    }
    return "off";
  },

  // { type: "off" | "hard" | "app", url }
  resolve: function (entry, forceHard) {
    if (!entry || entry.kind === "off") {
      return { type: "off", url: null };
    }
    var preferApp = subtitleRenderer.prefs().render === "app";
    if (entry.hard && (forceHard || !preferApp || !entry.app)) {
      return { type: "hard", url: entry.hard };
    }
    if (entry.app) {
      return { type: "app", url: entry.app };
    }
    return { type: "off", url: null };
  },

  label: function (entry) {
    if (entry.kind === "off") {
      return translate.go("video.languages.off");
    }
    var name =
      (session.languages.subtitles && session.languages.subtitles[entry.lang]) || entry.lang;
    if (entry.kind === "signs") {
      return translate.go("video.languages.signs", { language: name });
    }
    if (entry.kind === "cc") {
      return translate.go("video.languages.cc", { language: name });
    }
    return name;
  },

  // Subtitle groups of the original version of a dub. The play session it
  // opens is released at once; results are cached per version.
  loadOriginal: function (versions, episodeId, done) {
    var original =
      (versions || []).filter(function (version) {
        return version.original === true;
      })[0] ||
      (versions || []).filter(function (version) {
        return String(version.name || "").indexOf("ja") === 0;
      })[0];
    if (!original || !original.id || original.id === episodeId) {
      done(null);
      return;
    }
    if (subtitleSources.originals[original.id]) {
      done(subtitleSources.originals[original.id]);
      return;
    }
    service.video_v2({
      data: { id: original.id },
      success: function (data) {
        if (data && data.token) {
          player.deleteSession({ data: { id: original.id, token: data.token } });
        }
        var groups = {
          subtitles: (data && data.subtitles) || {},
          captions: (data && data.captions) || {},
        };
        subtitleSources.originals[original.id] = groups;
        done(groups);
      },
      error: function () {
        done(null);
      },
    });
  },
};
