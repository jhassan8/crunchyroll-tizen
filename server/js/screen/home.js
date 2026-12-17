/*
 * Home: a banner (position 0) and rows of cards (positions 1..n).
 *
 * Rows are a small shelf of our own instead of slick:
 *   - rows move with translateY to the measured top of the focused row, so
 *     rows of different heights line up (issue #67);
 *   - a row moves with translateX to the measured left of its focused card;
 *   - the focus ring is the focused card's own outline, so it always matches
 *     the card size on any TV resolution;
 *   - sizes are in vh/vw, never px, so every resolution keeps proportions.
 * Only transforms animate and each move touches two cards. Card images are
 * kept only near the focus (see syncImages), which keeps memory and network
 * low on older TVs.
 */
window.home = {
  id: "home-screen",
  data: {
    main: NaN,
  },
  position: 0,
  rows: [], // { list, element, track, cards: [element], col }
  fromCategory: {
    index: NaN,
    state: false,
  },
  detailsTimer: null,
  imagesTimer: null,
  imageRows: { before: 1, after: 2 }, // rows around the focused one with images
  imageCards: 3, // cards before the focused one that keep their image
  episodeWidth: 320, // px of the episode card images (cards are ~306 px)

  init: function () {
    var element = document.createElement("div");
    element.id = home.id;
    var banner = home.data.main.banner;

    element.innerHTML = `
    <div class="content">
      ${
        home.fromCategory.state
          ? `<div class="browse-back"><span></span><p>${home.fromCategory.title}</p></div>`
          : ""
      }
      <div class="details full">
        <div class="background">
          <img src="${banner.background}">
        </div>
        <div class="info">
          <div class="title"></div>
          <div class="meta"></div>
          <div class="description"></div>
          <div class="genres"></div>
          <div class="buttons">
            <a class="selected" data-action="details">
              <i class="fa-solid fa-play"></i><span>${translate.go("home.banner.play")}</span>
            </a>
            <a data-action="watchlist">
              <i class="fa-regular fa-bookmark"></i><span>${translate.go("home.banner.watchlist")}</span>
            </a>
          </div>
        </div>
      </div>
      <div class="rows">
        <div class="rows-track">${home.rowsHtml()}</div>
        <div class="rows-fade"></div>
      </div>
      <div class="logo-fixed">
        <img src="server/img/logo-big.png"/>
      </div>
    </div>`;
    document.body.appendChild(element);

    home.collectRows();
    home.position = 0;
    home.renderInfo(banner);
    home.watchImages(element);
    home.syncImages();
    home.loadBanner(banner);

    main.state = home.id;
    changelog.init();
  },

  destroy: function () {
    clearTimeout(home.detailsTimer);
    clearTimeout(home.imagesTimer);
    home.position = 0;
    home.rows = [];
    var element = document.getElementById(home.id);
    if (element) {
      document.body.removeChild(element);
    }
  },

  /* ---------- markup ---------- */

  rowsHtml: function () {
    return home.data.main.lists
      .filter(function (list) {
        return list.items && list.items.length;
      })
      .map(function (list) {
        return `
        <div class="row">
          <div class="row-title">${list.title}</div>
          <div class="row-viewport">
            <div class="row-track ${list.items[0].display}">
              ${list.items.map(home.cardHtml).join("")}
            </div>
          </div>
        </div>`;
      })
      .join("");
  },

  // The image goes in data-src and loads when the card gets near the focus.
  cardHtml: function (item) {
    var episode = item.display !== "serie";
    var image = episode
      ? mapper.image(item.background, home.episodeWidth)
      : item.poster;
    var progress = "";
    if (episode && item.playhead && item.duration) {
      var percent = Math.min(100, (item.playhead * 100) / item.duration);
      progress = `
        <div class="remaining">${Math.max(0, item.duration - item.playhead)}m</div>
        <div class="progress"><span style="width:${percent}%"></span></div>`;
    }
    return `
      <div class="card ${episode ? "episode" : "serie"}">
        <img data-src="${image}" alt="">
        ${progress}
      </div>`;
  },

  collectRows: function () {
    var lists = home.data.main.lists.filter(function (list) {
      return list.items && list.items.length;
    });
    var elements = document.querySelectorAll("#" + home.id + " .row");
    home.rows = [];
    for (var i = 0; i < elements.length; i++) {
      var track = elements[i].querySelector(".row-track");
      home.rows.push({
        list: lists[i],
        element: elements[i],
        track: track,
        cards: Array.prototype.slice.call(track.children),
        col: 0,
        from: 0, // range of cards with an image
        to: -1,
      });
      track.firstElementChild.classList.add("current");
    }
  },

  /* ---------- focus and movement ---------- */

  row: function () {
    return home.position > 0 ? home.rows[home.position - 1] : null;
  },

  item: function () {
    var row = home.row();
    return row ? row.list.items[row.col] : home.data.main.banner;
  },

  // Moves between the banner (0) and the rows (1..n).
  focusRow: function (position) {
    var before = home.row();
    if (before) {
      before.element.classList.remove("focused");
      before.cards[before.col].classList.remove("focus");
    }
    var peek = home.rows[home.rows.length - 2];
    var fade = document.querySelector("#" + home.id + " .rows-fade");
    fade.style.height = "0";
    home.position = position;

    var details = document.querySelector("#" + home.id + " .details");
    details.classList.toggle("full", position === 0);

    var track = document.querySelector("#" + home.id + " .rows-track");
    var row = home.row();
    if (row) {
      row.element.classList.add("focused");
      row.cards[row.col].classList.add("focus");
      var top = row.element.offsetTop;
      // The last row has room below: show half of the row above, fading
      // out, so it is clear there are more rows.
      if (peek && position === home.rows.length) {
        var half = Math.round(peek.element.offsetHeight / 2);
        top -= half;
        fade.style.height = half + "px";
      }
      track.style.transform = "translateY(" + -top + "px)";
      home.syncImagesSoon();
    } else {
      track.style.transform = "translateY(0)";
    }
    home.showDetails(position === 0);
  },

  focusCard: function (col) {
    var row = home.row();
    if (!row || col < 0 || col >= row.cards.length || col === row.col) {
      return;
    }
    row.cards[row.col].classList.remove("focus", "current");
    row.col = col;
    row.cards[col].classList.add("focus", "current");
    row.track.style.transform = "translateX(" + -row.cards[col].offsetLeft + "px)";
    home.syncImagesSoon();
    home.showDetails(false);
  },

  // Image requests and decoding compete with the movement on slow TVs: wait
  // until the focus settles (the transition takes 0.15 s). Holding a key
  // down requests nothing until it is released.
  syncImagesSoon: function () {
    clearTimeout(home.imagesTimer);
    home.imagesTimer = setTimeout(home.syncImages, 180);
  },

  // Keeps images only in the rows around the focused one, from a few cards
  // before the focused card to one screen after it. Cards that leave that
  // area drop their image, so memory stays the same however far the user
  // goes (a decoded poster takes about 0.35 MB).
  syncImages: function () {
    var focused = Math.max(0, home.position - 1);
    for (var index = 0; index < home.rows.length; index++) {
      var row = home.rows[index];
      var near =
        index >= focused - home.imageRows.before &&
        index <= focused + home.imageRows.after;
      var from = near ? Math.max(0, row.col - home.imageCards) : 0;
      var to = near ? Math.min(row.cards.length - 1, row.col + home.perScreen(row)) : -1;
      // Drop the images outside the new range, then load the missing ones.
      for (var i = row.from; i <= row.to; i++) {
        if (i < from || i > to) {
          home.setImage(row.cards[i], false);
        }
      }
      for (var j = from; j <= to; j++) {
        if (j < row.from || j > row.to) {
          home.setImage(row.cards[j], true);
        }
      }
      row.from = from;
      row.to = to;
    }
  },

  // Cards that fit in one screen width, plus one.
  perScreen: function (row) {
    if (!row.perScreen) {
      var card = row.cards[0];
      var style = getComputedStyle(card);
      var width =
        card.offsetWidth + parseFloat(style.marginLeft) + parseFloat(style.marginRight);
      row.perScreen = Math.ceil(window.innerWidth / width) + 1;
    }
    return row.perScreen;
  },

  setImage: function (card, show) {
    var img = card && card.firstElementChild;
    if (!img) {
      return;
    }
    if (show) {
      img.setAttribute("src", img.getAttribute("data-src"));
    } else {
      img.removeAttribute("src");
      img.className = "";
    }
  },

  // An image is hidden until it has loaded, so a card without it shows only
  // its dark background (no grey box with the browser's broken image border).
  // One listener for all the cards: load and error do not bubble, but they
  // reach a capturing listener.
  watchImages: function (element) {
    element.addEventListener(
      "load",
      function (event) {
        var img = event.target;
        if (img.tagName === "IMG" && img.getAttribute("data-src")) {
          img.className = "loaded";
        }
      },
      true
    );
  },

  // Updates the banner area with the focused item. While moving fast through
  // a row the update waits until the focus settles, so it does not load every
  // background on the way.
  showDetails: function (now) {
    clearTimeout(home.detailsTimer);
    var apply = function () {
      var item = home.item();
      if (!item || !document.getElementById(home.id)) {
        return;
      }
      $("#" + home.id + " .details .background img").attr("src", item.background);
      home.renderInfo(item);
    };
    if (now) {
      apply();
    } else {
      home.detailsTimer = setTimeout(apply, 150);
    }
  },

  // Title, facts, description and genres of an item. Lengths are limited by
  // CSS (line clamp); a long title gets a smaller font by its length, so
  // nothing has to be measured.
  renderInfo: function (item) {
    var info = document.querySelector("#" + home.id + " .details .info");
    var title = info.querySelector(".title");
    title.textContent = item.title || "";
    title.classList.toggle("long", (item.title || "").length > 26);
    info.querySelector(".meta").innerHTML = home.metaHtml(item);
    info.querySelector(".description").textContent = item.description || "";
    var meta = item.meta || {};
    info.querySelector(".genres").textContent = (meta.genres || []).join(" · ");
  },

  // "16+  2019 · 3 seasons · 73 episodes · Sub | Dub" for a series,
  // "16+  S2 E5 · Episode title · 17 min left" for an episode.
  metaHtml: function (item) {
    var meta = item.meta || {};
    var t = function (key, params) {
      return translate.go("home.meta." + key, params);
    };
    var parts = [];
    if (meta.number) {
      parts.push(
        meta.season
          ? t("season", { season: meta.season, episode: meta.number })
          : t("episode", { episode: meta.number })
      );
    }
    if (meta.episodeTitle) {
      parts.push(meta.episodeTitle);
    }
    if (item.duration) {
      parts.push(
        item.playhead
          ? t("left", { minutes: Math.max(1, item.duration - item.playhead) })
          : t("minutes", { minutes: item.duration })
      );
    }
    if (meta.year) {
      parts.push(meta.year);
    }
    if (meta.seasons) {
      parts.push(meta.seasons === 1 ? t("season_one") : t("seasons", { count: meta.seasons }));
    }
    if (meta.episodes) {
      parts.push(
        meta.episodes === 1 ? t("episode_one") : t("episodes", { count: meta.episodes })
      );
    }
    var audio = [meta.sub && t("sub"), meta.dub && t("dub")].filter(Boolean);
    if (audio.length) {
      parts.push(audio.join(" | "));
    }
    var html = parts.map(home.escape).join('<span class="dot"> · </span>');
    if (meta.rating) {
      var rating = /^\d+$/.test(meta.rating) ? meta.rating + "+" : meta.rating;
      html = `<span class="rating">${home.escape(rating)}</span>` + html;
    }
    return html;
  },

  escape: function (text) {
    return String(text)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  },

  /* ---------- keys ---------- */

  leave: function () {
    if (!home.fromCategory.state) {
      menu.open();
    } else {
      home.destroy();
      browse.init(home.fromCategory.index);
    }
  },

  keyDown: function (event) {
    var row = home.row();
    switch (event.keyCode) {
      case tvKey.IS_KEY_BACK(event.keyCode):
        home.leave();
        break;
      case tvKey.KEY_UP:
        if (home.position > 0) {
          home.focusRow(home.position - 1);
        }
        break;
      case tvKey.KEY_DOWN:
        if (home.position < home.rows.length) {
          home.focusRow(home.position + 1);
        }
        break;
      case tvKey.KEY_LEFT:
        if (row) {
          if (row.col === 0) {
            home.leave();
          } else {
            home.focusCard(row.col - 1);
          }
        } else {
          home.moveButton(-1);
        }
        break;
      case tvKey.KEY_RIGHT:
        if (row) {
          home.focusCard(row.col + 1);
          home.loadMore(row);
        } else {
          home.moveButton(1);
        }
        break;
      case tvKey.KEY_ENTER:
      case tvKey.KEY_PANEL_ENTER:
        if (row) {
          home_details.init(home.item());
        } else {
          home.bannerAction();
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
      home.position - 1,
      {
        success: function (response) {
          list.lazy = response.items.length === 20;
          home.addToList(row, mapper.mapItems(response.items));
          loading.end();
        },
        error: function (error) {
          console.log(error);
          loading.end();
        },
      }
    );
  },

  addToList: function (row, items) {
    if (!items.length) {
      return;
    }
    row.list.items = row.list.items.concat(items);
    var holder = document.createElement("div");
    holder.innerHTML = items.map(home.cardHtml).join("");
    while (holder.firstElementChild) {
      var card = holder.firstElementChild;
      row.track.appendChild(card);
      row.cards.push(card);
    }
    home.syncImages();
  },

  restart: function () {
    home.fromCategory.state = false;
    home.fromCategory.index = NaN;
    loading.start();
    home.data.main = null;
    service.home({
      success: function (response) {
        mapper.home(response, {
          success: function () {
            home.init();
            loading.end();
          },
        });
      },
      error: function (error) {
        loading.end();
        console.log(error);
      },
    });
  },
};
