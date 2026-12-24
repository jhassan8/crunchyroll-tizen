window.video = {
  id: "video-screen",
  previous: null,
  seriesId: null, // series being played: its audio is remembered
  onClose: null, // called once the player closes (the screen updates)
  episode: null,
  token: null,
  speed: {
    options: [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2],
    active: 1,
    state: false,
  },
  next: {
    shown: false,
    state: false,
    time: 60,
    episode: null,
  },
  option: false,
  options: [
    {
      icon: "fa-solid fa-forward-step",
      label: "next",
      action: "nextEpisode",
      param: true,
    },
    {
      icon: "fa-solid fa-gauge-high playback-speed",
      label: "speed",
      action: "playbackSpeed",
      param: true,
    },
    {
      icon: "fa-solid fa-closed-captioning",
      label: "languages",
      action: "openLanguages",
    },
    {
      icon: "toggle-aspect fa-solid fa-expand",
      label: "aspect",
      action: "toggleAspectRatio",
    },
  ],
  aspects: ["expand", "compress", "crop-simple"],
  aspect: 0,
  subtitleEntries: [],
  subtitle: null,
  subtitleRequest: 0,
  pendingSubtitle: null,
  forceHard: null,
  isDub: false,
  original: null,
  originalLoading: false,
  playData: null,
  cleanUrl: null,
  streamUrl: null,
  audios: [],
  audio: null,
  segments: [], // parts that can be skipped: { kind, start, end }
  skip: null, // the one whose button shows
  skipping: null, // the one just skipped (its old times may still come)
  credits: null,
  streams: [],
  timers: {
    history: {
      object: null,
      duration: 30000,
    },
    next: null,
    osd: {
      object: null,
      duration: 4000,
    },
  },
  settings: {
    open: false,
    selected: false,
  },

  // Playback choices of the settings: autoNext (play the next episode when
  // one ends), quickPause (one OK press pauses, instead of first only showing
  // the controls) and returnHides (Return hides the controls before leaving
  // the player), on by default, and skipIntro, off by default. With a value
  // it is saved.
  playbackPref: function (name, value) {
    var defaults = {
      autoNext: true,
      skipIntro: false,
      quickPause: true,
      returnHides: true,
    };
    var prefs = session.storage.playback || {};
    if (value === undefined) {
      return prefs[name] === undefined ? defaults[name] : prefs[name];
    }
    prefs[name] = !!value;
    session.storage.playback = prefs;
    session.update();
    return prefs[name];
  },

  toggleAspectRatio: function () {
    video.aspect =
      video.aspect < video.aspects.length - 1 ? video.aspect + 1 : 0;
    document.getElementById("videoplayer").className =
      video.aspects[video.aspect];
    $(".toggle-aspect")[0].className = `toggle-aspect fa-solid fa-${
      video.aspects[video.aspect]
    } selected`;
  },

  openLanguages: function () {
    video.hideOSD();
    video.settings.open = true;
    player.pause();
    $("#osd-icon").hide();
    $(".player-settings").hide();
    video.setAudios();
    video.setSubtitles();
    // It opens on the audio column (the subtitles keep their active one).
    $("#subtitles .option.selected").removeClass("selected");
    $(".settings-slide").addClass("open");
    video.scrollLanguages();
  },

  // The top right controls; the focused one shows its name under it.
  getSettings: function () {
    return video.options
      .map((element) => `<i class="${element.icon}" data-label="${video.optionLabel(element)}"></i>`)
      .join("");
  },

  optionLabel: function (option) {
    return translate.go("video.options." + option.label, { speed: video.speed.active });
  },

  // "S1 E5 · Title" under the series name.
  episodeLine: function (item) {
    var parts = [];
    if (item.episode_number) {
      parts.push(
        item.season_number
          ? translate.go("home.meta.season", { season: item.season_number, episode: item.episode_number })
          : translate.go("home.meta.episode", { episode: item.episode_number })
      );
    }
    if (item.episode) {
      parts.push(item.episode);
    }
    return parts.join(" · ");
  },

  init: function (item) {
    var video_element = document.createElement("div");
    video_element.id = video.id;
    // Episodes always play from a series' details.
    var series = home_details.data.this;
    video.seriesId = (series && series.id) || null;

    video.play(item);

    video_element.innerHTML = `
    <div class="content">
      <img id="background" src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=">
      <video id="videoplayer" style="width:100%; height:100%;"></video>
      <div id="subtitle-overlay"></div>
      <div class="osd" id="osd">
        <div class="player-settings">
          <div id="setting-options">
            ${video.getSettings()}
          </div>
        </div>
        <div class="details">
          <div id="title"></div>
          <div id="subtitle"></div>
        </div>
        <div class="progress">
          <div id="time">00:00:00</div>
          <div class="bar">
            <div id="played">
              <div class="preview">
                <img id="preview">
              </div>
            </div>
          </div>
          <div id="total">00:00:00</div>
        </div>
      </div>
      <div id="osd-icon" class="icon-status">
        <div class="icon"></div>
        <div id="osd-icon-data" class="percent"></div>
      </div>
      <div class="next-episode">
        <div class="next-episode-label">${translate.go("video.up_next")}</div>
        <div class="next-episode-image">
          <img id="next-episode-image">
          <div id="next-episode-count"></div>
        </div>
        <div id="next-episode-title"></div>
      </div>

      <div id="skip-intro">
        <i class="fa-solid fa-forward"></i><span></span>
      </div>
      <div id="video-error"></div>

      <div class="settings-slide">
        <div id="languages-content">
          <div class="languages-column">
            <div class="title">${translate.go("video.languages.audios")}</div>
            <ul id="audios"></ul>
          </div>
          <div class="languages-column">
            <div class="title">${translate.go("video.languages.subtitles")}</div>
            <ul id="subtitles"></ul>
          </div>
        </div>
      </div>
    </div>`;
    document.body.appendChild(video_element);
    document.getElementById("title").textContent = item.serie || "";
    document.getElementById("subtitle").textContent = video.episodeLine(item);

    $(`#${home.id}`).hide();
    video.previous = main.state;
    main.state = video.id;
  },

  destroy: function () {
    // Where it was left: saved now (the periodic save may be 30 s behind),
    // and the screen behind updates once it is.
    var episode = video.episode;
    var played = 0;
    try {
      played = Math.floor(player.getPlayed() || 0);
    } catch (error) {}
    var close = video.onClose;
    video.onClose = null;
    seekPreview.reset(null);
    video.hideOSD();
    player.stop();
    clearTimeout(video.timers.osd.object);
    clearInterval(video.timers.next);
    clearInterval(video.timers.history.object);
    main.state = video.previous;
    document.body.removeChild(document.getElementById(video.id));
    $(`#${home.id}`).show();
    video.next.episode = null;
    video.next.status = false;
    video.next.shown = false;
    video.episode = null;
    video.data = null;
    video.streams = [];
    video.speed.state = false;
    video.speed.active = 1;
    video.subtitleRequest++;
    subtitleRenderer.stop();

    // What was watched changes continue watching, the history and the
    // watchlist's next episodes.
    screenCache.invalidate("home", "history", "mylist");
    var done = function () {
      close && close();
    };
    if (episode && played > 0) {
      service.setHistory({
        data: { content_id: episode, playhead: played },
        success: done,
        error: done,
      });
    } else {
      done();
    }
  },

  keyDown: function (event) {
    var osd = true;
    switch (event.keyCode) {
      case tvKey.KEY_STOP:
      case tvKey.IS_KEY_BACK(event.keyCode):
        if (video.settings.open) {
          osd = false;
          video.settings.open = false;
          $(".settings-slide").removeClass("open");
          $("#osd-icon").show();
          video.settings.selected = false;
          $("#setting-options").removeClass("selected");
          $(".player-settings").show();
          player.resume();
        } else {
          var hides = video.playbackPref("returnHides");
          if (video.speed.state) {
            video.hidePlaySpeed();
            video.showOSD();
          } else if (
            video.next.status ||
            (hides && event.keyCode !== tvKey.KEY_STOP && video.isCovered())
          ) {
            video.stopNext();
            if (hides) {
              // Return first clears the picture (the controls, the pause sign
              // and the next episode card) and only then closes the player.
              // Stop closes it even with the controls on the screen.
              osd = false;
              video.hideOSD();
              $("#video-screen").addClass("clean");
            }
          } else {
            video.destroy();
          }
        }
        break;
      case tvKey.KEY_PLAY:
        !video.settings.open && player.resume();
        break;
      case tvKey.KEY_PAUSE:
        !video.settings.open && player.pause();
        break;
      case tvKey.KEY_PLAY_PAUSE:
        !video.settings.open && player.playPause();
        break;
      case tvKey.KEY_ENTER:
      case tvKey.KEY_PANEL_ENTER:
        // Audio and subtitles panel: Enter chooses there, nothing else.
        if (video.settings.open) {
          osd = false;
          var selected = $("#languages-content .option.selected");
          var isAudio = selected.parent().attr("id") === "audios";
          var active = selected.parent().children(".option.active");

          if (selected.length && active[0] !== selected[0]) {
            var options = selected.parent().children(".option");

            options.removeClass("active");
            selected.addClass("active");

            isAudio
              ? video.changeAudio(options.index(selected[0]))
              : video.changeSubtitle(options.index(selected[0]));
          }
          break;
        }
        // A control focused (top right, or the speeds): Enter is for it.
        if (video.option && document.getElementById("osd").style.opacity == 1) {
          var index = $("#setting-options i").index($("#setting-options i.selected"));
          if (video.speed.state) {
            index = 1;
          }
          osd = !video[video.options[index].action](video.options[index].param);
          break;
        }
        // Otherwise: skip the intro or go to the next episode when offered,
        // else play / pause.
        if (video.skip) {
          osd = false;
          video.skipSegment();
        } else if (video.next.status) {
          clearInterval(video.timers.next);
          video.playNext();
        } else if (
          video.playbackPref("quickPause") ||
          document.getElementById("osd").style.opacity == 1
        ) {
          player.playPause();
        }
        break;
      case tvKey.KEY_PREVIOUS:
      case tvKey.KEY_LEFT:
        if (video.settings.open) {
          osd = false;
          video.languageColumn("audios");
        } else if (video.option) {
          if (video.speed.state) {
            osd = false;
            video.setSpeed(-1);
          } else {
            var options = $("#setting-options i");
            var selected = options.index($("#setting-options i.selected"));
            options.removeClass("selected");
            options
              .eq(selected > 0 ? selected - 1 : selected)
              .addClass("selected");
          }
        } else {
          !video.settings.open && player.rewind(video.setPlayingTime);
        }
        break;
      case tvKey.KEY_RIGHT:
      case tvKey.KEY_NEXT:
        if (video.settings.open) {
          osd = false;
          video.languageColumn("subtitles");
        } else if (video.option) {
          if (video.speed.state) {
            osd = false;
            video.setSpeed(1);
          } else {
            var options = $("#setting-options i");
            var selected = options.index($("#setting-options i.selected"));
            options.removeClass("selected");
            options
              .eq(selected < video.options.length - 1 ? selected + 1 : selected)
              .addClass("selected");
          }
        } else {
          !video.settings.open && player.forward(video.setPlayingTime);
        }
        break;
      case tvKey.KEY_UP:
        if (video.settings.open) {
          osd = false;
          video.moveLanguage(-1);
        } else {
          if (
            document.getElementById("osd").style.opacity == 1 &&
            !video.option
          ) {
            $("#setting-options").children().first().addClass("selected");
            video.option = true;
          }
        }
        break;
      case tvKey.KEY_DOWN:
        if (video.settings.open) {
          osd = false;
          video.moveLanguage(1);
        } else if (video.speed.state) {
          video.hidePlaySpeed();
          video.showOSD();
        } else {
          video.option = false;
          $("#setting-options").children().removeClass("selected");
        }
        break;
    }
    !video.settings.open && !video.speed.state && osd && video.showOSD();
    // With the focus on a control, Enter is not "skip intro": it dims.
    $("#video-screen").toggleClass("on-controls", !!video.option || video.settings.open);
  },

  // The episode ended: the next one when the settings say so (announced or
  // looked up now), else the player closes.
  end: function () {
    if (!video.playbackPref("autoNext")) {
      video.destroy();
    } else if (video.next.status && video.next.episode) {
      video.playNext();
    } else {
      video.nextEpisode(true, function () {
        video.destroy();
      });
    }
  },

  play: function (item, noplay, forceSubtitle) {
    video.episode = item.id;
    service.video_v2({
      data: {
        id: item.id,
      },
      success: function (data) {
        video.token = data.token;
        video.hideError();
        seekPreview.reset(data.bifs);
        video.stopNext();
        video.setSkipIntro(item.id);
        video.next.shown = false;
        try {
          video.audio = data.audioLocale;
          // Chosen for an episode or changed here: the series keeps it.
          if (video.audio) {
            session.seriesAudio(video.seriesId, video.audio);
          }
          video.audios = [{ name: video.audio, id: item.id }];
          if (data.versions) {
            // One entry per language: some episodes list two versions with
            // the same audio. Keep the one playing, else the first.
            var seen = {};
            video.audios = [];
            data.versions.forEach(function (element) {
              var version = {
                name: element.audio_locale,
                id: element.guid,
                original: element.original,
              };
              if (seen[version.name] === undefined) {
                seen[version.name] = video.audios.length;
                video.audios.push(version);
              } else if (version.id === item.id) {
                video.audios[seen[version.name]] = version;
              }
            });
          }

          video.isDub = subtitleSources.isDub(
            video.audios,
            item.id,
            video.audio
          );
          video.cleanUrl = data.url;
          video.playData = data;
          video.original = null;
          video.originalLoading = video.isDub;
          video.subtitleEntries = [];
          var request = ++video.subtitleRequest;
          if (video.isDub) {
            // Full subtitles for a dub come from the original version. With
            // a cached copy this answers at once; otherwise the menu fills
            // in when it arrives.
            subtitleSources.loadOriginal(video.audios, item.id, function (groups) {
              if (request !== video.subtitleRequest) {
                return;
              }
              video.original = groups;
              video.originalLoading = false;
              if (video.subtitleEntries.length) {
                video.refreshSubtitles();
              }
            });
          }

          var entries = subtitleSources.entries(data, video.isDub, video.original);
          video.subtitleEntries = entries;
          var wanted = forceSubtitle || subtitleSources.remembered(video.isDub);
          var key =
            forceSubtitle && subtitleSources.find(entries, forceSubtitle)
              ? forceSubtitle
              : subtitleSources.initialKey(entries, video.isDub);
          video.pendingSubtitle =
            wanted && video.originalLoading && !subtitleSources.find(entries, wanted)
              ? wanted
              : null;
          // Waiting for a remembered full-subtitle choice: start on the clean
          // stream so it can be drawn as soon as the file list arrives.
          var entry = video.pendingSubtitle
            ? entries[0]
            : subtitleSources.find(entries, key) || entries[0];
          var source = subtitleSources.resolve(entry, video.forceHard === entry.key);
          video.forceHard = null;
          video.subtitle = entry.key;
          video.streamUrl = source.type === "hard" ? source.url : data.url;
          video.showSubtitleSource(entry, source);

          player.play(
            { token: data.token, id: item.id },
            video.streamUrl,
            item.playhead === item.duration ? 0 : item.playhead,
            noplay
          );
          video.startHistory();
          video.setAudios();
          video.setSubtitles();
        } catch (error) {
          console.log(error);
        }

        setTimeout(() => {
          player.deleteSession({
            data: {
              id: video.episode,
              token: video.token,
            },
          });
        }, 3000);
        video.showOSD();
      },
      error: function (error) {
        video.stopNext();
        video.next.shown = false;
        console.log(error);
        video.showError(error);
      },
    });
  },

  showError: function (error) {
    var element = document.getElementById("video-error");
    if (!element) {
      return;
    }
    var code = String((error && (error.error || error.code)) || "");
    var reason = String((error && error.reason) || "");
    var key = "video.error.generic";
    if (code === "4294" || /too many requests/i.test(reason)) {
      key = "video.error.rate_limit";
    } else if (/TOO_MANY_ACTIVE_STREAMS/i.test(code + " " + reason)) {
      key = "video.error.streams";
    } else if (/subscription|premium/i.test(code + " " + reason)) {
      key = "video.error.premium";
    }
    element.textContent = translate.go(key);
    element.style.display = "block";
  },

  hideError: function () {
    var element = document.getElementById("video-error");
    if (element) {
      element.style.display = "none";
    }
  },

  // The parts of the episode that can be skipped (recap, intro, credits,
  // preview) from its skip events; credits also time the next episode card.
  setSkipIntro: function (id) {
    video.segments = [];
    video.skip = null;
    video.skipping = null;
    $("#skip-intro").hide();
    service.intro({
      data: {
        id,
      },
      success: function (data) {
        data = data || {};
        video.segments = ["recap", "intro", "credits", "preview"]
          .filter(function (kind) {
            return data[kind] && +data[kind].end > +data[kind].start;
          })
          .map(function (kind) {
            return { kind: kind, start: +data[kind].start, end: +data[kind].end };
          });

        if (data.credits && data.credits.end) {
          video.credits = {
            start: data.credits.start,
            end: data.credits.end,
            state: false,
          };
          document.getElementById("next-episode-count").innerText = Math.round(
            video.credits.end - video.credits.start
          );
        } else {
          video.credits = null;
        }
      },
      error: function (error) {
        console.log(error);
      },
    });
  },

  // The skip button shows inside a part (not in its last 2 seconds). The
  // credits only when the next episode does not play by itself (else its
  // card is there). Recap and intro skip themselves when the settings say
  // so, once each: seeking back into one shows the button instead.
  showSkip: function (time) {
    var autoNext = video.playbackPref("autoNext");
    var current = null;
    video.segments.forEach(function (segment) {
      if (
        time > segment.start &&
        time < segment.end - 2 &&
        (segment.kind !== "credits" || !autoNext)
      ) {
        current = segment;
      }
    });
    if (video.skipping) {
      if (current === video.skipping) {
        return; // the jump has not been reported yet
      }
      video.skipping = null;
    }
    if (current === video.skip) {
      return;
    }
    video.skip = current;
    if (!current) {
      $("#skip-intro").hide();
      return;
    }
    if (
      (current.kind === "intro" || current.kind === "recap") &&
      !current.skippedOnce &&
      video.playbackPref("skipIntro")
    ) {
      current.skippedOnce = true;
      video.skipSegment();
      return;
    }
    $("#skip-intro span").text(translate.go("video.skips." + current.kind));
    $("#skip-intro").show();
  },

  // Gone at once, then the jump to the end of the part.
  skipSegment: function () {
    var segment = video.skip;
    video.skip = null;
    video.skipping = segment;
    $("#skip-intro").hide();
    player.forwardTo(segment.end);
  },

  setAudios: function () {
    $("#audios li").remove();
    var audios = "";
    // Match by version id: the stream reports some locales differently
    // (es-LA) from the version list (es-419).
    video.audios.forEach((element, index) => {
      audios += `<li class="option${
        element.id === video.episode ? " active selected" : ""
      }">${session.languages.audios[element.name] || element.name}</li>`;
    });

    document.getElementById("audios").innerHTML = audios;
  },

  changeAudio: function (index) {
    video.play(
      {
        id: video.audios[index].id,
        playhead: player.getPlayed() / 60,
        duration: player.getDuration(),
      },
      true
    );
    video.setSubtitles();
  },

  setSubtitles: function () {
    var list = document.getElementById("subtitles");
    if (!list) {
      return;
    }
    var focused = $("#subtitles li.selected").attr("data-key");
    list.innerHTML = video.subtitleEntries
      .map(
        (entry) =>
          `<li class="option${entry.key === video.subtitle ? " active" : ""}${
            entry.key === focused ? " selected" : ""
          }" data-key="${entry.key}">${subtitleSources.label(entry)}</li>`
      )
      .join("");
  },

  changeSubtitle: function (index) {
    var entry = video.subtitleEntries[index];
    if (!entry) {
      return;
    }
    subtitleSources.remember(video.isDub, entry.key);
    video.selectSubtitle(entry);
  },

  // Drawn subtitles switch at once; a hard sub, or leaving one, needs the
  // matching stream.
  selectSubtitle: function (entry) {
    var source = subtitleSources.resolve(entry);
    var stream = source.type === "hard" ? source.url : video.cleanUrl;
    video.subtitle = entry.key;
    video.pendingSubtitle = null;
    if (stream !== video.streamUrl) {
      video.reloadStream(entry.key);
      return;
    }
    video.showSubtitleSource(entry, source);
    video.setSubtitles();
  },

  showSubtitleSource: function (entry, source) {
    if (source.type !== "app") {
      subtitleRenderer.stop();
      return;
    }
    subtitleRenderer.show(source.url, function () {
      // The file failed: use the hard sub of the same language if any.
      if (entry.hard && video.subtitle === entry.key) {
        video.forceHard = entry.key;
        video.reloadStream(entry.key);
      }
    });
  },

  reloadStream: function (key) {
    video.play(
      {
        id: video.episode,
        playhead: player.getPlayed() / 60,
        duration: player.getDuration(),
      },
      true,
      key
    );
  },

  // The original version's subtitles arrived for a dub.
  refreshSubtitles: function () {
    video.subtitleEntries = subtitleSources.entries(
      video.playData,
      video.isDub,
      video.original
    );
    if (!video.pendingSubtitle) {
      video.setSubtitles();
      return;
    }
    // Apply the remembered choice, or the default if it is not offered.
    var entry =
      subtitleSources.find(video.subtitleEntries, video.pendingSubtitle) ||
      subtitleSources.find(
        video.subtitleEntries,
        subtitleSources.initialKey(video.subtitleEntries, video.isDub)
      );
    video.selectSubtitle(entry || video.subtitleEntries[0]);
  },

  stopNext: function () {
    clearInterval(video.timers.next);
    video.next.status = false;
    video.next.episode = null;
    $(".next-episode").hide();
  },

  playNext: function () {
    var next = video.next.episode;
    video.saveHistory(Math.floor(player.getDuration()));
    video.stopNext();
    video.play(next);
    document.getElementById("title").textContent = next.serie || "";
    document.getElementById("subtitle").textContent = video.episodeLine(next);
  },

  // The next episode (Crunchyroll's up next for the one playing): played
  // now (instant) or announced in a card until this one ends. none: called
  // when there is no next episode.
  nextEpisode: function (instant, none) {
    video.next.shown = true;
    try {
      service.continue({
        data: {
          ids: video.episode,
        },
        success: function (data) {
          try {
            video.next.episode = mapper.continue(data);
          } catch (error) {
            video.next.episode = null;
          }
          if (!video.next.episode || !video.next.episode.id || video.next.episode.id === video.episode) {
            none && none();
            return;
          }

          if (instant) {
            video.playNext();
          } else {
            document
              .getElementById("next-episode-image")
              .setAttribute("src", mapper.image(video.next.episode.background, 480));
            document.getElementById("next-episode-title").textContent = video.episodeLine(
              video.next.episode
            );
            $(".next-episode").show();
            video.next.status = true;
            video.timers.next = setInterval(() => {
              var value =
                document.getElementById("next-episode-count").innerText;
              if (+value === 1) {
                clearInterval(video.timers.next);
              } else {
                document.getElementById("next-episode-count").innerText =
                  value - 1;
              }
            }, 1000);
          }
        },
        error: function (error) {
          console.log(error);
          none && none();
        },
      });
    } catch (error) {
      console.log(error);
      none && none();
    }
  },

  // The speeds in a row under the controls; left and right change it.
  playbackSpeed: function () {
    if (!video.speed.state) {
      video.speed.state = true;
      video.showOSD(true);
      $("#setting-options").hide();
      $(".player-settings").append(
        `<ul id="speed-menu">${video.speed.options
          .map(function (speed) {
            return `<li>${speed}x</li>`;
          })
          .join("")}</ul>`
      );
      video.setSpeed(0);
      return true;
    }
    video.hidePlaySpeed();
    video.showOSD();
    return false;
  },

  hidePlaySpeed: function () {
    $("#speed-menu").remove();
    $("#setting-options").show();
    video.speed.state = false;
  },

  setSpeed: function (increment) {
    var index = video.speed.options.indexOf(video.speed.active);
    var next = Math.max(0, Math.min(video.speed.options.length - 1, index + increment));
    video.speed.active = video.speed.options[next];
    player.speed(video.speed.active);
    $("#speed-menu li").removeClass("active").eq(next).addClass("active");
    $("#setting-options .playback-speed").attr(
      "data-label",
      video.optionLabel(video.options[1])
    );
  },

  // Up and down inside the column with the focus.
  moveLanguage: function (step) {
    var selected = $("#languages-content .option.selected");
    var options = selected.parent().children(".option");
    var next = options.index(selected[0]) + step;
    if (next >= 0 && next < options.length) {
      selected.removeClass("selected");
      options.eq(next).addClass("selected");
      video.scrollLanguages();
    }
  },

  // Left and right: the audio or the subtitle column, on its active option.
  languageColumn: function (id) {
    var list = $("#" + id);
    if (!list.children(".option").length || list.children(".selected").length) {
      return;
    }
    $("#languages-content .option.selected").removeClass("selected");
    var target = list.children(".option.active");
    (target.length ? target : list.children(".option").first()).addClass("selected");
    video.scrollLanguages();
  },

  // Keeps the focused option of the audio and subtitle lists in view.
  scrollLanguages: function () {
    var item = document.querySelector("#languages-content .option.selected");
    if (!item) {
      return;
    }
    var list = item.parentNode;
    var top = item.offsetTop - (list.clientHeight - item.offsetHeight) / 2;
    list.scrollTop = Math.max(0, top);
  },

  showOSD: function (noHide) {
    clearTimeout(video.timers.osd.object);
    var osd = document.getElementById("osd");
    if (!osd) {
      return; // the player closed with this very key
    }
    osd.style.opacity = 1;
    $("#video-screen").removeClass("clean");
    var progress = osd.querySelector(".progress");
    subtitleRenderer.setBottomLimit(
      progress ? progress.getBoundingClientRect().top : null
    );
    if (!noHide) {
      video.timers.osd.object = setTimeout(() => {
        video.hideOSD();
      }, video.timers.osd.duration);
    }
  },

  hideOSD: function () {
    video.option = false;
    $("#video-screen").removeClass("on-controls");
    $("#setting-options").children().removeClass("selected");
    clearTimeout(video.timers.osd.object);
    video.timers.osd.object = null;
    var osd = document.getElementById("osd");
    if (!osd) {
      return;
    }
    osd.style.opacity = 0;
    subtitleRenderer.setBottomLimit(null);
  },

  // The controls are over the picture, or only the pause sign, which stays
  // when they hide by themselves.
  isCovered: function () {
    var button = document.getElementById("osd-icon");
    return (
      document.getElementById("osd").style.opacity == 1 ||
      (button.style.opacity == 1 &&
        button.classList.contains("pause") &&
        !$("#video-screen").hasClass("clean"))
    );
  },

  showBTN: function (state, data) {
    var button = document.getElementById("osd-icon");
    if (button) {
      button.style.opacity = 1;
      button.className = `icon-status ${state}`;
    }
  },

  hideBTN: function () {
    var button = document.getElementById("osd-icon");
    button.style.opacity = 0;
  },

  startHistory: function () {
    clearInterval(video.timers.history.object);
    video.timers.history.object = setInterval(() => {
      video.saveHistory();
    }, video.timers.history.duration);
  },

  saveHistory: function (time) {
    service.setHistory({
      data: {
        content_id: video.episode,
        playhead: time || Math.floor(player.getPlayed()),
      },
      success: function () {},
      error: function (error) {
        console.log(error);
      },
    });
  },

  setPlayingTime: function () {
    if (!document.getElementById(video.id)) {
      return; // a last time update after the player closed
    }
    var time = player.getPlayed() + player.values.forward_rewind;
    time = time < 0 ? 0 : time;
    var totalTime = player.getDuration();
    var timePercent = (100 * time) / totalTime;

    video.showSkip(time);
    // Seeking (left/right add up before it jumps): the thumbnail there.
    if (player.values.forward_rewind) {
      seekPreview.show(time);
    } else {
      seekPreview.hide();
    }

    // The credits started: announce the next episode (if it plays itself).
    if (
      video.credits &&
      !video.next.shown &&
      player.state === player.states.PLAYING &&
      time >= video.credits.start &&
      video.playbackPref("autoNext")
    ) {
      video.nextEpisode();
    }

    var totalSeconds = Math.floor(totalTime % 60);
    var totalMinutes = Math.floor((totalTime % 3600) / 60);
    var totalHours = Math.floor(totalTime / 3600);
    totalHours = totalHours < 10 ? "0" + totalHours : totalHours;
    totalMinutes = totalMinutes < 10 ? "0" + totalMinutes : totalMinutes;
    totalSeconds = totalSeconds < 10 ? "0" + totalSeconds : totalSeconds;

    var timeSeconds = Math.floor(time % 60);
    var timeMinutes = Math.floor((time % 3600) / 60);
    var timeHours = Math.floor(time / 3600);
    timeHours = timeHours < 10 ? "0" + timeHours : timeHours;
    timeMinutes = timeMinutes < 10 ? "0" + timeMinutes : timeMinutes;
    timeSeconds = timeSeconds < 10 ? "0" + timeSeconds : timeSeconds;

    document.getElementById("time").innerText = `${
      timeHours ? timeHours : "00"
    }:${timeMinutes ? timeMinutes : "00"}:${timeSeconds ? timeSeconds : "00"}`;
    document.getElementById("total").innerText = `${
      totalHours ? totalHours : "00"
    }:${totalMinutes ? totalMinutes : "00"}:${
      totalSeconds ? totalSeconds : "00"
    }`;
    document.getElementById("played").style.width = timePercent + "%";
  },
};
