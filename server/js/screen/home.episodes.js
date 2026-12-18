/*
 * Episodes of a series, over its details: the seasons on the left and the
 * episodes of the loaded season on the right, in one column (grid.js) with
 * their thumbnail, number, title, time and description. It opens on the
 * episode to watch next (the details' "continue"), in its season.
 */
window.home_episodes = {
  id: "home_episodes-screen",
  previous: NaN,
  data: {
    seasons: [],
    episodes: [],
  },
  grid: null,
  focus: "episodes", // "episodes" or "seasons"
  seasonFocus: 0, // season with the focus in the list
  seasonLoaded: -1, // season whose episodes are shown
  // Audio the episodes play in: the one the series was being watched in,
  // else the one chosen in the settings (else each episode's own).
  audio: null,
  request: 0, // id of the latest episodes request: older answers are ignored

  init: function (item) {
    var element = document.createElement("div");
    element.className = `${home_episodes.id} ${home_episodes.id}_content`;
    element.innerHTML = `
      <div class="seasons">
        <div class="series-title"></div>
        <div class="seasons-list"><div class="seasons-track"></div></div>
      </div>
      <div class="episodes">
        <div class="season-title"></div>
        <div class="episodes-grid"></div>
      </div>`;
    element.querySelector(".series-title").textContent = item.title || "";
    // Inside the screen content, where the card styles apply (shelf.css).
    $(`#${home.id} .content`).append(element);

    home_episodes.data.seasons = [];
    home_episodes.data.episodes = [];
    home_episodes.focus = "episodes";
    home_episodes.seasonFocus = 0;
    home_episodes.seasonLoaded = -1;
    $(`body`).addClass(`${home_episodes.id}`);
    home_episodes.previous = main.state;
    main.state = home_episodes.id;

    loading.start();
    service.seasons({
      data: {
        id: item.id,
      },
      success: function (response) {
        loading.end();
        if (!home_episodes.element()) {
          return;
        }
        home_episodes.data.seasons = mapper.seasons(response);
        home_episodes.renderSeasons();
        home_episodes.open();
      },
      error: function (error) {
        loading.end();
        console.log(error);
      },
    });
  },

  destroy: function () {
    home_episodes.request++;
    if (home_episodes.grid) {
      home_episodes.grid.destroy();
      home_episodes.grid = null;
    }
    $(`body`).removeClass(`${home_episodes.id}`);
    $(`.${home_episodes.id}`).remove();
    main.state = home_episodes.previous;
  },

  element: function (selector) {
    return document.querySelector(
      "." + home_episodes.id + "_content" + (selector ? " " + selector : "")
    );
  },

  // Loads the season of the episode to watch next (in any of its audios),
  // else the first one, on that episode. The episodes play in the audio
  // the series was last played in, else the one of that episode, else the
  // one chosen in the settings.
  open: function () {
    var next = home_episodes.next();
    var index = 0;
    var audio = session.seriesAudio(home_details.data.this.id);
    var nextAudio = null;
    home_episodes.data.seasons.forEach(function (season, i) {
      season.versions.forEach(function (version) {
        if (next && version.id === next.season_id) {
          index = i;
          nextAudio = version.audio;
        }
      });
    });
    home_episodes.audio = audio || nextAudio || session.storage.account.audio || null;
    if (home_episodes.data.seasons.length) {
      home_episodes.load(index, next);
    }
  },

  // Back from the player: the audio may have changed and the progress has;
  // "continue" first, then the episodes again from it.
  afterVideo: function () {
    if (main.state !== home_episodes.id || !home_episodes.element()) {
      return;
    }
    loading.start();
    home_details.loadContinue(function () {
      loading.end();
      if (main.state === home_episodes.id && home_episodes.element()) {
        home_episodes.focus = "episodes";
        home_episodes.open();
      }
    });
  },

  // The episode to watch next, from the details ("continue"), if known.
  next: function () {
    var next = home_details.data.continue;
    return next && next.id ? next : null;
  },

  /* ---------- seasons ---------- */

  renderSeasons: function () {
    home_episodes.element(".seasons-track").innerHTML = home_episodes.data.seasons
      .map(function (season) {
        return `
          <div class="season">
            <div class="name">${Shelf.escape(season.number + ". " + season.title)}</div>
            <div class="sub">${Shelf.escape(home_episodes.seasonInfo(season))}</div>
          </div>`;
      })
      .join("");
  },

  // "12 episodes" (the audio is chosen in the player).
  seasonInfo: function (season) {
    if (!season.episodes) {
      return "";
    }
    return season.episodes === 1
      ? translate.go("home.meta.episode_one")
      : translate.go("home.meta.episodes", { count: season.episodes });
  },

  seasonItems: function () {
    return document.querySelectorAll("." + home_episodes.id + "_content .season");
  },

  // The focused season (in the seasons column) and the loaded one.
  showSeasons: function () {
    var items = home_episodes.seasonItems();
    for (var i = 0; i < items.length; i++) {
      items[i].classList.toggle("active", i === home_episodes.seasonLoaded);
      items[i].classList.toggle(
        "selected",
        home_episodes.focus === "seasons" && i === home_episodes.seasonFocus
      );
    }
    // The focused season stays in view: the track moves to its measured
    // position, a third down the list.
    var item = items[home_episodes.seasonFocus];
    var list = home_episodes.element(".seasons-list");
    var track = home_episodes.element(".seasons-track");
    if (item) {
      // Measured from the track (offsetTop counts from the whole panel).
      var itemTop = item.getBoundingClientRect().top - track.getBoundingClientRect().top;
      var top = itemTop - list.offsetHeight / 3;
      var max = track.offsetHeight - list.offsetHeight;
      top = Math.max(0, Math.min(top, Math.max(0, max)));
      track.style.transform = "translateY(" + -Math.round(top) + "px)";
    }
  },

  /* ---------- episodes ---------- */

  // Loads a season; the focus goes to this episode, if given.
  load: function (index, episode) {
    var season = home_episodes.data.seasons[index];
    home_episodes.seasonLoaded = index;
    home_episodes.seasonFocus = index;
    var info = home_episodes.seasonInfo(season);
    home_episodes.element(".season-title").textContent =
      season.number + ". " + season.title + (info ? " · " + info : "");
    home_episodes.showSeasons();
    if (home_episodes.grid) {
      home_episodes.grid.destroy();
      home_episodes.grid = null;
    }
    home_episodes.element(".episodes-grid").innerHTML = "";

    var request = ++home_episodes.request;
    loading.start();
    service.episodes({
      data: {
        id: season.id,
      },
      success: function (response) {
        mapper.episodes(response, function (episodes) {
          loading.end();
          if (request !== home_episodes.request || !home_episodes.element()) {
            return;
          }
          home_episodes.data.episodes = episodes;
          home_episodes.renderEpisodes(episode);
        }, home_episodes.audio);
      },
      error: function (error) {
        loading.end();
        console.log(error);
      },
    });
  },

  // The focus goes to the given episode: by its id, or by its number when it
  // is from another audio (a dub watched) than the version shown.
  renderEpisodes: function (episode) {
    var episodes = home_episodes.data.episodes;
    if (!episodes.length) {
      return;
    }
    home_episodes.grid = new Grid(home_episodes.element(".episodes-grid"), episodes, {
      columns: 1,
      caption: home_episodes.caption,
    });
    var index = -1;
    episodes.forEach(function (other, i) {
      if (episode && other.id === episode.id) {
        index = i;
      }
    });
    episodes.forEach(function (other, i) {
      if (index < 0 && episode && other.episode_number === episode.episode_number) {
        index = i;
      }
    });
    index = Math.max(0, index);
    home_episodes.grid.focus(index);
    home_episodes.grid.activate(home_episodes.focus === "episodes");
  },

  // "5 · Title" (and a crown when premium only), the time and the
  // description, next to the thumbnail.
  caption: function (episode) {
    var time;
    if (episode.watched) {
      time = translate.go("home.episodes.watched");
    } else if (episode.playhead && episode.duration) {
      time = translate.go("home.meta.left", {
        minutes: Math.max(1, episode.duration - episode.playhead),
      });
    } else {
      time = translate.go("home.meta.minutes", { minutes: episode.duration });
    }
    return `
      <div class="name">${episode.premium ? '<i class="fa-solid fa-crown"></i>' : ""}${Shelf.escape(
        episode.episode_number + ". " + (episode.title || "")
      )}</div>
      <div class="sub">${Shelf.escape(time)}</div>
      <div class="description">${Shelf.escape(episode.description || "")}</div>`;
  },

  /* ---------- keys ---------- */

  focusOn: function (part) {
    home_episodes.focus = part;
    if (home_episodes.grid) {
      home_episodes.grid.activate(part === "episodes");
    }
    if (part === "seasons") {
      home_episodes.seasonFocus = Math.max(0, home_episodes.seasonLoaded);
    }
    home_episodes.showSeasons();
  },

  keyDown: function (event) {
    var key = event.keyCode;
    if (tvKey.IS_KEY_BACK(key) === key) {
      home_episodes.destroy();
      return;
    }
    if (home_episodes.focus === "seasons") {
      home_episodes.seasonsKey(key);
      return;
    }
    var grid = home_episodes.grid;
    if (!grid) {
      if (key === tvKey.KEY_LEFT && home_episodes.data.seasons.length) {
        home_episodes.focusOn("seasons");
      }
      return;
    }
    switch (key) {
      case tvKey.KEY_UP:
      case tvKey.KEY_DOWN:
        grid.move(key);
        break;
      case tvKey.KEY_LEFT:
        home_episodes.focusOn("seasons");
        break;
      case tvKey.KEY_ENTER:
      case tvKey.KEY_PANEL_ENTER:
        video.onClose = home_episodes.afterVideo;
        video.init(grid.item());
        break;
    }
  },

  seasonsKey: function (key) {
    var count = home_episodes.data.seasons.length;
    switch (key) {
      case tvKey.KEY_UP:
        home_episodes.seasonFocus = Math.max(0, home_episodes.seasonFocus - 1);
        home_episodes.showSeasons();
        break;
      case tvKey.KEY_DOWN:
        home_episodes.seasonFocus = Math.min(count - 1, home_episodes.seasonFocus + 1);
        home_episodes.showSeasons();
        break;
      case tvKey.KEY_RIGHT:
        if (home_episodes.grid) {
          home_episodes.focusOn("episodes");
        }
        break;
      case tvKey.KEY_ENTER:
      case tvKey.KEY_PANEL_ENTER:
        // The episodes of another season; the focus goes to them.
        if (home_episodes.seasonFocus !== home_episodes.seasonLoaded) {
          home_episodes.focus = "episodes";
          home_episodes.load(home_episodes.seasonFocus);
        } else {
          home_episodes.focusOn("episodes");
        }
        break;
    }
  },
};
