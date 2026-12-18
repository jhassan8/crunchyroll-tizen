/*
 * Details of a series or movie, over a home-screen element (the home itself,
 * or one built by the screen that opens it: Shelf.openDetails). The header
 * shows the item; under it a line of buttons (play or continue, watchlist,
 * episodes) and, at the bottom, a row of related titles. A related title
 * opens its own details; back returns to the previous ones.
 */
window.home_details = {
  id: "home_details-screen",
  previous: NaN,
  data: {
    this: NaN,
    continue: NaN,
  },
  callbacks: {
    init: NaN,
    destroy: NaN,
  },
  inWatchList: false,
  focus: "buttons", // "buttons" or "related"
  button: 0, // button with the focus
  related: null, // Shelf of the related row
  stack: [], // details opened before (related titles), for back
  request: 0, // id of the latest item shown: older answers are ignored

  init: function (item, init, destroy) {
    home_details.callbacks.init = init;
    home_details.callbacks.destroy = destroy;
    home_details.callbacks.init && home_details.callbacks.init(item);
    home_details.stack = [];
    $(`#${home.id} .details`).addClass("full");
    $(`body`).addClass(`${home_details.id}`);
    home_details.previous = main.state;
    main.state = home_details.id;
    home_details.show(item);
  },

  // Shows an item: header, buttons and related row.
  show: function (item) {
    var request = ++home_details.request;
    home_details.clear();
    home_details.data.this = item;
    home_details.data.continue = NaN;
    home_details.inWatchList = false;
    home_details.focus = "buttons";
    home_details.button = 0;

    var details = document.querySelector(`#${home.id} .details`);
    Shelf.showItem(details, item);

    var buttons = document.createElement("div");
    buttons.className = `${home_details.id} ${home_details.id}_buttons`;
    buttons.innerHTML = `
      <a data-action="play">
        <span></span>
        <i class="fa-solid fa-play"></i>
        <p>${translate.go("home.details.play", { season: 1, episode: 1 })}</p>
      </a>
      <a data-action="watchlist" id="watchlist-status">
        <i class="fa-regular fa-bookmark"></i>
        <p>${translate.go("home.details.add")}</p>
      </a>
      ${
        item.type === "movie"
          ? ""
          : `<a data-action="episodes">
              <i class="fa-solid fa-list"></i>
              <p>${translate.go("home.details.episodes")}</p>
            </a>`
      }`;
    details.querySelector(".info").appendChild(buttons);
    home_details.selectButton(0);

    service.inWatchList({
      data: item.id,
      success: function (response) {
        if (request === home_details.request) {
          home_details.setWatchList(response.data.length > 0);
        }
      },
      error: function (error) {
        console.log(error);
      },
    });

    if (item.type === "movie") {
      home_details.setPlay(item.playhead > 0, 0, 0, (item.playhead * 100) / item.duration);
    } else {
      loading.start();
      home_details.loadContinue(function () {
        loading.end();
      });
    }
    home_details.loadRelated(item, request);
  },

  // The episode to watch next ("continue") of the series shown, and the play
  // button with it. done: called when it answers (with it or not).
  loadContinue: function (done) {
    var item = home_details.data.this;
    var request = home_details.request;
    service.continue({
      data: {
        ids: item.id,
      },
      success: function (response) {
        if (request === home_details.request) {
          try {
            home_details.data.continue = mapper.continue(response);
            var next = home_details.data.continue;
            home_details.setPlay(next.played > 0, next.season_number, next.episode_number, next.played);
          } catch (error) {
            // nothing to continue: play opens the episodes
          }
        }
        done && done();
      },
      error: function (error) {
        console.log(error);
        done && done();
      },
    });
  },

  // "Continue" in the audio the series was last played in, when that
  // episode has it (the next episode may still be in the previous one).
  continueItem: function () {
    var next = home_details.data.continue;
    var audio = session.seriesAudio(home_details.data.this.id);
    var version = (next.versions || []).filter(function (version) {
      return audio && version.audio === audio && version.id !== next.id;
    })[0];
    if (!version) {
      return next;
    }
    var item = {};
    Object.keys(next).forEach(function (key) {
      item[key] = next[key];
    });
    item.id = version.id;
    item.audio = version.audio;
    return item;
  },

  // Back from the player: "continue" (and its progress) is new.
  afterVideo: function () {
    if (main.state === home_details.id) {
      home_details.loadContinue();
    }
  },

  // Removes what show() adds.
  clear: function () {
    if (home_details.related) {
      home_details.related.destroy();
      home_details.related = null;
    }
    // The buttons only: the body has the screen class too.
    $(`.${home_details.id}_buttons`).remove();
    $(`#${home.id} .details-related`).remove();
  },

  destroy: function () {
    home_details.request++;
    home_details.clear();
    home_details.stack = [];
    $(`body`).removeClass(`${home_details.id}`);
    $(`#${home.id} .details.full`).removeClass("full");
    home_details.data.continue = NaN;
    home_details.data.this = NaN;
    home_details.inWatchList = false;

    main.state = home_details.previous;
    // Back on the home: its header shows the banner or the focused card again.
    if (main.state === home.id && home.shelf) {
      if (home.shelf.index < 0) {
        $(`#${home.id} .details`).addClass("full");
      }
      Shelf.showItem(home.details(), home.item());
    }
    home_details.callbacks.destroy && home_details.callbacks.destroy();
  },

  /* ---------- buttons ---------- */

  buttons: function () {
    return $(`.${home_details.id}.${home_details.id}_buttons a`);
  },

  selectButton: function (index) {
    var buttons = home_details.buttons();
    home_details.button = Math.max(0, Math.min(buttons.length - 1, index));
    buttons.removeClass("selected");
    if (home_details.focus === "buttons") {
      buttons.eq(home_details.button).addClass("selected");
    }
  },

  // "Continue: S1 E5" with the button filled as far as it was watched, or
  // "Play: S1 E1".
  setPlay: function (played, season, episode, percent) {
    var button = home_details.buttons().eq(0);
    button.toggleClass("played", !!played);
    button
      .find("p")
      .text(
        translate.go(`home.details.${played ? "continue" : "play"}`, {
          season: season,
          episode: episode,
        })
      );
    button.find("span").css("width", (played ? Math.min(100, percent) : 0) + "%");
  },

  setWatchList: function (status) {
    home_details.inWatchList = status;
    document.getElementById("watchlist-status").innerHTML = status
      ? `<i class="fa-solid fa-bookmark"></i><p>${translate.go("home.details.remove")}</p>`
      : `<i class="fa-regular fa-bookmark"></i><p>${translate.go("home.details.add")}</p>`;
  },

  press: function () {
    var item = home_details.data.this;
    switch (home_details.buttons().eq(home_details.button).attr("data-action")) {
      case "play":
        if (item.type === "movie") {
          video.init(item);
        } else if (home_details.data.continue && home_details.data.continue.id) {
          video.onClose = home_details.afterVideo;
          video.init(home_details.continueItem());
        } else {
          // Nothing to resume (still loading or not offered): the episodes.
          home_episodes.init(item);
        }
        break;
      case "watchlist":
        loading.start();
        mylist.toggleStatus(item.id, !home_details.inWatchList, {
          success: function () {
            home_details.setWatchList(!home_details.inWatchList);
            loading.end();
          },
          error: function (error) {
            console.log(error);
            loading.end();
          },
        });
        break;
      case "episodes":
        home_episodes.init(item);
        break;
    }
  },

  /* ---------- related row ---------- */

  loadRelated: function (item, request) {
    service.related({
      data: { id: item.id },
      success: function (response) {
        var items = mapper.mapItems(response && response.data);
        if (request !== home_details.request || !items.length) {
          return;
        }
        var container = document.createElement("div");
        container.className = "details-related";
        document.querySelector(`#${home.id} .content`).appendChild(container);
        home_details.related = new Shelf(container, [
          { title: translate.go("home.details.related"), items: items },
        ]);
      },
      error: function (error) {
        console.log(error);
      },
    });
  },

  focusRelated: function (on) {
    if (on && !home_details.related) {
      return;
    }
    home_details.focus = on ? "related" : "buttons";
    home_details.related.focus(on ? 0 : -1);
    home_details.selectButton(home_details.button);
  },

  // A related title opens its details here; back returns to these.
  openRelated: function (item) {
    home_details.stack.push(home_details.data.this);
    home_details.show(item);
  },

  /* ---------- keys ---------- */

  keyDown: function (event) {
    var key = event.keyCode;
    if (tvKey.IS_KEY_BACK(key) === key) {
      if (home_details.stack.length) {
        home_details.show(home_details.stack.pop());
      } else {
        home_details.destroy();
      }
      return;
    }
    if (home_details.focus === "related") {
      var related = home_details.related;
      switch (key) {
        case tvKey.KEY_UP:
          home_details.focusRelated(false); // back on the last button used
          break;
        case tvKey.KEY_LEFT:
        case tvKey.KEY_RIGHT:
          related.move(key);
          break;
        case tvKey.KEY_ENTER:
        case tvKey.KEY_PANEL_ENTER:
          home_details.openRelated(related.item());
          break;
      }
      return;
    }
    switch (key) {
      case tvKey.KEY_UP:
        home_details.selectButton(home_details.button - 1);
        break;
      case tvKey.KEY_DOWN:
        // Below the last button: the related row.
        if (home_details.button < home_details.buttons().length - 1) {
          home_details.selectButton(home_details.button + 1);
        } else {
          home_details.focusRelated(true);
        }
        break;
      case tvKey.KEY_ENTER:
      case tvKey.KEY_PANEL_ENTER:
        home_details.press();
        break;
    }
  },
};
