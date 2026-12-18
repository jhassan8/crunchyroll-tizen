/*
 * Home: a banner and rows of cards (Shelf, see shelf.js). The banner has the
 * focus when shelf.index is -1; the header shows the banner or the focused
 * card.
 */
window.home = {
  id: "home-screen",
  data: {
    main: NaN,
  },
  shelf: null,
  fromCategory: {
    index: NaN,
    state: false,
  },

  init: function () {
    var element = document.createElement("div");
    element.id = home.id;
    element.className = "shelf-screen";
    var banner = home.data.main.banner;

    element.innerHTML = `
    <div class="content">
      ${
        home.fromCategory.state
          ? `<div class="browse-back"><span></span><p>${Shelf.escape(home.fromCategory.title)}</p></div>`
          : ""
      }
      ${Shelf.headerHtml(`
        <div class="buttons">
          <a class="selected" data-action="details">
            <i class="fa-solid fa-play"></i><span>${translate.go("home.banner.play")}</span>
          </a>
          <a data-action="watchlist">
            <i class="fa-regular fa-bookmark"></i><span>${translate.go("home.banner.watchlist")}</span>
          </a>
        </div>`)}
      <div class="shelf"></div>
      <div class="logo-fixed">
        <img src="server/img/logo-big.png"/>
      </div>
    </div>`;
    document.body.appendChild(element);

    home.details().classList.add("full");
    Shelf.showItem(home.details(), banner);
    home.shelf = new Shelf(element.querySelector(".shelf"), home.data.main.lists, {
      onFocus: function (item) {
        Shelf.showItem(home.details(), item);
      },
    });
    home.loadBanner(banner);
    home.loadPending();

    main.state = home.id;
    changelog.init();
  },

  destroy: function () {
    if (home.shelf) {
      // The home itself (not a category): kept where it is for coming back.
      if (!home.fromCategory.state) {
        screenCache.saveState("home", home.shelf.state());
      }
      home.shelf.destroy();
      home.shelf = null;
    }
    var element = document.getElementById(home.id);
    if (element) {
      document.body.removeChild(element);
    }
  },

  details: function () {
    return document.querySelector("#" + home.id + " .details");
  },

  // The banner while no row has the focus, the focused card otherwise.
  item: function () {
    return (home.shelf && home.shelf.item()) || home.data.main.banner;
  },

  // Back where it was: on a row (its card in the header) or on the banner.
  restore: function (state) {
    if (!state || !home.shelf) {
      return;
    }
    home.shelf.restore(state);
    if (home.shelf.index >= 0) {
      home.details().classList.remove("full");
      Shelf.showItem(home.details(), home.item());
    }
  },

  // Back on the banner: full height and the banner in the header.
  showBanner: function () {
    home.shelf.focus(-1);
    home.details().classList.add("full");
    Shelf.showItem(home.details(), home.data.main.banner);
  },

  /* ---------- keys ---------- */

  leave: function () {
    if (!home.fromCategory.state) {
      menu.open();
    } else {
      var index = home.fromCategory.index;
      home.destroy();
      home.fromCategory.state = false;
      browse.init(index);
    }
  },

  keyDown: function (event) {
    var shelf = home.shelf;
    var onBanner = shelf.index < 0;
    switch (event.keyCode) {
      case tvKey.IS_KEY_BACK(event.keyCode):
        home.leave();
        break;
      case tvKey.KEY_DOWN:
        if (onBanner) {
          home.details().classList.remove("full");
          shelf.focus(0);
        } else {
          shelf.move(event.keyCode);
        }
        break;
      case tvKey.KEY_UP:
        if (!onBanner && shelf.move(event.keyCode) === "top") {
          home.showBanner();
        }
        break;
      case tvKey.KEY_LEFT:
        if (onBanner) {
          home.moveButton(-1);
        } else if (shelf.move(event.keyCode) === "start") {
          home.leave();
        }
        break;
      case tvKey.KEY_RIGHT:
        if (onBanner) {
          home.moveButton(1);
        } else {
          shelf.move(event.keyCode);
          home.loadMore(shelf.row());
        }
        break;
      case tvKey.KEY_ENTER:
      case tvKey.KEY_PANEL_ENTER:
        if (onBanner) {
          home.bannerAction();
        } else {
          home_details.init(home.item());
        }
        break;
    }
  },

  /* ---------- banner buttons ---------- */

  // Two buttons: play opens the details (where the user chooses the
  // episode, as always) and the watchlist one adds or removes the banner
  // title from the watchlist without leaving the home.
  banner: {
    inWatchList: false,
  },

  // Asks for the watchlist status of the banner title. Until it answers the
  // button offers to add it.
  loadBanner: function (item) {
    home.banner.inWatchList = false;
    service.inWatchList({
      data: item.id,
      success: function (response) {
        if (document.getElementById(home.id) && home.data.main.banner === item) {
          home.setWatchList(response.data.length > 0);
        }
      },
      error: function (error) {
        console.log(error);
      },
    });
  },

  bannerButton: function (action) {
    return document.querySelector(
      "#" + home.id + ' .details .buttons a[data-action="' + action + '"]'
    );
  },

  // A filled bookmark and "In Watchlist": the title is in the watchlist.
  setWatchList: function (status) {
    home.banner.inWatchList = status;
    var button = home.bannerButton("watchlist");
    button.querySelector("i").className = status
      ? "fa-solid fa-bookmark"
      : "fa-regular fa-bookmark";
    button.querySelector("span").textContent = translate.go(
      "home.banner." + (status ? "watchlisted" : "watchlist")
    );
  },

  bannerAction: function () {
    var banner = home.data.main.banner;
    var selected = document.querySelector("#" + home.id + " .details .buttons a.selected");
    switch (selected && selected.getAttribute("data-action")) {
      case "watchlist":
        loading.start();
        mylist.toggleStatus(banner.id, !home.banner.inWatchList, {
          success: function () {
            home.setWatchList(!home.banner.inWatchList);
            loading.end();
          },
          error: function (error) {
            console.log(error);
            loading.end();
          },
        });
        break;
      default:
        home_details.init(banner);
    }
  },

  moveButton: function (step) {
    var buttons = $("#" + home.id + " .details .buttons a");
    var current = buttons.index($("#" + home.id + " .details .buttons a.selected"));
    if (step < 0 && current === 0) {
      home.leave();
      return;
    }
    var next = Math.max(0, Math.min(buttons.length - 1, current + step));
    buttons.removeClass("selected");
    buttons.eq(next).addClass("selected");
  },

  // Category pages load more items as the focus nears the end of a row.
  loadMore: function (row) {
    var list = row.list;
    if (
      !home.fromCategory.state ||
      !list.lazy ||
      list.items.length <= 15 ||
      row.col < list.items.length - 10
    ) {
      return;
    }
    list.lazy = false;
    loading.start();
    mapper.loadCategoryListAsync(
      `${home.data.main.category},${list.id}`,
      list.items.length,
      20,
      home.shelf.rows.indexOf(row),
      {
        success: function (response) {
          list.lazy = response.items.length === 20;
          if (home.shelf) {
            home.shelf.add(row, mapper.mapItems(response.items));
          }
          loading.end();
        },
        error: function (error) {
          console.log(error);
          loading.end();
        },
      }
    );
  },

  // Rows of the feed still to load: added at the end as they arrive, while
  // this home (the same data) is on screen.
  loadPending: function () {
    var data = home.data.main;
    if (home.fromCategory.state || !data || !data.pending) {
      return;
    }
    mapper.homePending(
      function (lists) {
        home.shelf.append(lists);
      },
      function () {
        return !home.shelf || home.fromCategory.state || home.data.main !== data;
      }
    );
  },

  // The home from the menu: at once and where it was when its data is
  // still fresh (screenCache), else asked again.
  restart: function () {
    home.fromCategory.state = false;
    home.fromCategory.index = NaN;
    var cached = screenCache.get("home");
    if (cached) {
      home.data.main = cached;
      home.init();
      home.restore(screenCache.state("home"));
      return;
    }
    loading.start();
    home.data.main = null;
    var show = function () {
      screenCache.set("home", home.data.main);
      home.init();
      loading.end();
    };
    // The web's feed (up to date); the old one if it fails.
    service.homeFeed({
      success: function (feed) {
        mapper.homeFeed(feed, {
          success: show,
          error: function (error) {
            console.log("home feed", error);
            home.legacyFeed(show);
          },
        });
      },
      error: function (error) {
        console.log("home feed", error);
        home.legacyFeed(show);
      },
    });
  },

  // The old home feed (/content/v2/discover/.../home_feed): rows Crunchyroll
  // no longer updates, kept only for when the web's feed fails.
  legacyFeed: function (show) {
    service.home({
      success: function (response) {
        mapper.home(response, { success: show });
      },
      error: function (error) {
        loading.end();
        console.log(error);
      },
    });
  },
};
