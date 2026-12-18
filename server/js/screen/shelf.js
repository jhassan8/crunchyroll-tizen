/*
 * Shelf: rows of cards with a header for the focused item. Used by the home
 * and My List instead of slick:
 *   - rows move with translateY to the measured top of the focused row, so
 *     rows of different heights line up (issue #67);
 *   - a row moves with translateX to the measured left of its focused card;
 *   - the focus ring is drawn inside the focused card, so it always matches
 *     the card size on any TV resolution;
 *   - sizes are in vh/vw (shelf.css), never px.
 * Only transforms animate and each move touches two cards. Card images are
 * kept only near the focus (syncImages), which keeps memory and network low
 * on older TVs.
 *
 *   var shelf = new Shelf(container, lists, { onFocus: function (item) {} });
 *   shelf.focus(0);              // first row; -1 leaves the rows (no focus)
 *   shelf.move(event.keyCode);   // up/down/left/right, see move()
 *
 * The container is an element of the screen; the screen element itself has
 * the class "shelf-screen" (see shelf.css).
 */
window.Shelf = function (container, lists, options) {
  this.options = options || {};
  this.lists = lists.filter(function (list) {
    return list.items && list.items.length;
  });
  this.index = -1; // focused row, -1 for none
  this.rows = []; // { list, element, track, cards, col, from, to }
  this.imagesTimer = null;
  this.focusTimer = null;

  container.innerHTML = `
    <div class="rows">
      <div class="rows-track">${this.lists.map(Shelf.rowHtml).join("")}</div>
      <div class="rows-fade"></div>
    </div>`;
  this.element = container.firstElementChild;
  this.track = this.element.querySelector(".rows-track");
  this.fade = this.element.querySelector(".rows-fade");

  var elements = this.element.querySelectorAll(".row");
  for (var i = 0; i < elements.length; i++) {
    var track = elements[i].querySelector(".row-track");
    this.rows.push({
      list: this.lists[i],
      element: elements[i],
      track: track,
      cards: Array.prototype.slice.call(track.children),
      col: 0,
      from: 0, // range of cards with an image
      to: -1,
    });
    track.firstElementChild.classList.add("current");
  }
  Shelf.watchImages(this.element);
  this.syncImages();
};

Shelf.imageRows = { before: 1, after: 2 }; // rows around the focused one with images
Shelf.imageCards = 3; // cards before the focused one that keep their image
Shelf.episodeWidth = 320; // px of the episode card images (cards are ~306 px)

/* ---------- markup ---------- */

// A list with wide: true shows every item as a wide card (series too, with
// their wide image) instead of posters.
Shelf.rowHtml = function (list) {
  return `
    <div class="row">
      <div class="row-title">${Shelf.escape(list.title)}</div>
      <div class="row-viewport">
        <div class="row-track">
          ${list.items
            .map(function (item) {
              return Shelf.cardHtml(item, list.wide);
            })
            .join("")}
        </div>
      </div>
    </div>`;
};

// Series show their poster, episodes and movies their thumbnail (and so do
// series when wide). The image goes in data-src and loads when the card gets
// near the focus.
Shelf.cardHtml = function (item, wide) {
  var episode = wide || item.display !== "serie";
  var image = episode ? mapper.image(item.background, Shelf.episodeWidth) : item.poster;
  var progress = "";
  if (episode && item.watched) {
    progress = `
      <div class="remaining">${translate.go("home.episodes.watched")}</div>
      <div class="progress"><span style="width:100%"></span></div>`;
  } else if (episode && item.playhead && item.duration) {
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
};

/* ---------- focus and movement ---------- */

Shelf.prototype.row = function () {
  return this.rows[this.index] || null;
};

Shelf.prototype.item = function () {
  var row = this.row();
  return row ? row.list.items[row.col] : null;
};

// Focuses a row by index (-1: none, the rows go back to the top).
Shelf.prototype.focus = function (index) {
  var before = this.row();
  if (before) {
    before.element.classList.remove("focused");
    before.cards[before.col].classList.remove("focus");
  }
  this.index = index;
  this.fade.style.height = "0";

  var row = this.row();
  if (!row) {
    this.track.style.transform = "translateY(0)";
    return;
  }
  row.element.classList.add("focused");
  row.cards[row.col].classList.add("focus");
  var top = row.element.offsetTop;
  // The last row has room below: show half of the row above, fading out,
  // so it is clear there are more rows.
  var peek = this.rows[index - 1];
  if (peek && index === this.rows.length - 1) {
    var half = Math.round(peek.element.offsetHeight / 2);
    top -= half;
    this.fade.style.height = half + "px";
  }
  this.track.style.transform = "translateY(" + -top + "px)";
  this.syncImagesSoon();
  this.focused();
};

Shelf.prototype.focusCard = function (col) {
  var row = this.row();
  if (!row || col < 0 || col >= row.cards.length || col === row.col) {
    return false;
  }
  row.cards[row.col].classList.remove("focus", "current");
  row.col = col;
  row.cards[col].classList.add("focus", "current");
  // Relative to the first card, so the focused card stays where the first
  // one is (its margin included) and lines up with the other rows. Exact
  // positions: cards measure fractions of a pixel (vh) and offsetLeft rounds.
  var left =
    row.cards[col].getBoundingClientRect().left - row.cards[0].getBoundingClientRect().left;
  row.track.style.transform = "translateX(" + -left + "px)";
  this.syncImagesSoon();
  this.focused();
  return true;
};

// Tells the screen which item has the focus once it settles, so moving fast
// through a row does not update the header (and load a background) per card.
Shelf.prototype.focused = function () {
  var self = this;
  clearTimeout(this.focusTimer);
  if (this.options.onFocus) {
    this.focusTimer = setTimeout(function () {
      var item = self.item();
      if (item) {
        self.options.onFocus(item);
      }
    }, 150);
  }
};

// Arrow keys. Returns what happened, so the screen decides the rest:
// "moved", "top" (up on the first row), "start" (left on the first card) or
// "end" (right on the last card).
Shelf.prototype.move = function (keyCode) {
  var row = this.row();
  switch (keyCode) {
    case tvKey.KEY_UP:
      if (this.index <= 0) {
        return "top";
      }
      this.focus(this.index - 1);
      return "moved";
    case tvKey.KEY_DOWN:
      if (this.index < this.rows.length - 1) {
        this.focus(this.index + 1);
      }
      return "moved";
    case tvKey.KEY_LEFT:
      if (!row || row.col === 0) {
        return "start";
      }
      this.focusCard(row.col - 1);
      return "moved";
    case tvKey.KEY_RIGHT:
      return row && this.focusCard(row.col + 1) ? "moved" : "end";
  }
  return "";
};

// Where the shelf is: the focused row and the card of each row.
Shelf.prototype.state = function () {
  return {
    index: this.index,
    cols: this.rows.map(function (row) {
      return row.col;
    }),
  };
};

// Back where it was (state()): each row on its card, then the focused row.
Shelf.prototype.restore = function (state) {
  var self = this;
  if (!state) {
    return;
  }
  (state.cols || []).forEach(function (col, i) {
    var row = self.rows[i];
    if (!row || !(col > 0) || col >= row.cards.length) {
      return;
    }
    row.cards[row.col].classList.remove("current");
    row.col = col;
    row.cards[col].classList.add("current");
    var left = row.cards[col].getBoundingClientRect().left - row.cards[0].getBoundingClientRect().left;
    row.track.style.transform = "translateX(" + -left + "px)";
  });
  if (state.index >= 0 && state.index < this.rows.length) {
    this.focus(state.index);
  }
  this.syncImages();
};

// Adds rows at the end (rows that load after the shelf shows).
Shelf.prototype.append = function (lists) {
  var self = this;
  lists = lists.filter(function (list) {
    return list.items && list.items.length;
  });
  if (!lists.length) {
    return;
  }
  var holder = document.createElement("div");
  holder.innerHTML = lists.map(Shelf.rowHtml).join("");
  var elements = Array.prototype.slice.call(holder.children);
  elements.forEach(function (element, i) {
    self.track.appendChild(element);
    var track = element.querySelector(".row-track");
    self.lists.push(lists[i]);
    self.rows.push({
      list: lists[i],
      element: element,
      track: track,
      cards: Array.prototype.slice.call(track.children),
      col: 0,
      from: 0,
      to: -1,
    });
    track.firstElementChild.classList.add("current");
  });
  this.syncImages();
};

// Adds items at the end of a row (lazy loading of long lists).
Shelf.prototype.add = function (row, items) {
  if (!items.length) {
    return;
  }
  row.list.items = row.list.items.concat(items);
  var holder = document.createElement("div");
  holder.innerHTML = items
    .map(function (item) {
      return Shelf.cardHtml(item, row.list.wide);
    })
    .join("");
  while (holder.firstElementChild) {
    var card = holder.firstElementChild;
    row.track.appendChild(card);
    row.cards.push(card);
  }
  this.syncImages();
};

Shelf.prototype.destroy = function () {
  clearTimeout(this.imagesTimer);
  clearTimeout(this.focusTimer);
};

/* ---------- images ---------- */

// Image requests and decoding compete with the movement on slow TVs: wait
// until the focus settles (the transition takes 0.15 s). Holding a key down
// requests nothing until it is released.
Shelf.prototype.syncImagesSoon = function () {
  var self = this;
  clearTimeout(this.imagesTimer);
  this.imagesTimer = setTimeout(function () {
    self.syncImages();
  }, 180);
};

// Keeps images only in the rows around the focused one, from a few cards
// before the focused card to one screen after it. Cards that leave that area
// drop their image, so memory stays the same however far the user goes (a
// decoded poster takes about 0.35 MB).
Shelf.prototype.syncImages = function () {
  var focused = Math.max(0, this.index);
  for (var index = 0; index < this.rows.length; index++) {
    var row = this.rows[index];
    var near =
      index >= focused - Shelf.imageRows.before && index <= focused + Shelf.imageRows.after;
    var from = near ? Math.max(0, row.col - Shelf.imageCards) : 0;
    var to = near ? Math.min(row.cards.length - 1, row.col + Shelf.perScreen(row)) : -1;
    // Drop the images outside the new range, then load the missing ones.
    for (var i = row.from; i <= row.to; i++) {
      if (i < from || i > to) {
        Shelf.setImage(row.cards[i], false);
      }
    }
    for (var j = from; j <= to; j++) {
      if (j < row.from || j > row.to) {
        Shelf.setImage(row.cards[j], true);
      }
    }
    row.from = from;
    row.to = to;
  }
};

// Cards that fit in one screen width, plus one.
Shelf.perScreen = function (row) {
  if (!row.perScreen) {
    var card = row.cards[0];
    var style = getComputedStyle(card);
    var width = card.offsetWidth + parseFloat(style.marginLeft) + parseFloat(style.marginRight);
    row.perScreen = Math.ceil(window.innerWidth / width) + 1;
  }
  return row.perScreen;
};

Shelf.setImage = function (card, show) {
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
};

// An image is hidden until it has loaded, so a card without it shows only
// its dark background (no grey box with the browser's broken image border).
// One listener for all the cards: load and error do not bubble, but they
// reach a capturing listener.
Shelf.watchImages = function (element) {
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
};

/* ---------- details ---------- */

// Opens the details of an item from a screen other than the home. The
// details screen works on a home-screen element: build one with the item in
// its header while the screen (screenId) hides behind it.
Shelf.openDetails = function (screenId, item) {
  home_details.init(
    item,
    function (item) {
      var element = document.createElement("div");
      element.id = home.id;
      element.className = "shelf-screen";
      element.innerHTML = `
      <div class="content">
        ${Shelf.headerHtml()}
        <div class="logo-fixed">
          <img src="server/img/logo-big.png"/>
        </div>
      </div>`;
      document.getElementById(screenId).style.display = "none";
      document.body.appendChild(element);
      element.querySelector(".details").classList.add("full");
      Shelf.showItem(element.querySelector(".details"), item);
    },
    function () {
      document.getElementById(screenId).style.display = "";
      home.destroy();
    }
  );
};

/* ---------- header: the focused item ---------- */

// The header markup: background, title, facts, description and genres.
// "extra" goes after them (the home banner buttons).
Shelf.headerHtml = function (extra) {
  return `
    <div class="details">
      <div class="background">
        <img>
      </div>
      <div class="info">
        <img class="title-logo">
        <div class="title"></div>
        <div class="meta"></div>
        <div class="description"></div>
        <div class="genres"></div>
        ${extra || ""}
      </div>
    </div>`;
};

// Shows an item in a header. Lengths are limited by CSS (line clamp); a long
// title gets a smaller font by its length, so nothing has to be measured.
Shelf.showItem = function (details, item) {
  details.querySelector(".background img").setAttribute("src", item.background || "");
  var info = details.querySelector(".info");
  var title = info.querySelector(".title");
  title.textContent = item.title || "";
  title.classList.toggle("long", (item.title || "").length > 26);
  Shelf.showLogo(info, item.logo);
  info.querySelector(".meta").innerHTML = Shelf.metaHtml(item);
  info.querySelector(".description").textContent = item.description || "";
  var meta = item.meta || {};
  info.querySelector(".genres").textContent = (meta.genres || []).join(" · ");
};

// The series logo in place of its name (the home's hero has one): the
// name shows until the logo has loaded, and stays if it fails.
Shelf.showLogo = function (info, url) {
  var logo = info.querySelector(".title-logo");
  var title = info.querySelector(".title");
  info.classList.remove("with-logo");
  if (!logo) {
    return;
  }
  logo.onload = null;
  logo.removeAttribute("src");
  if (!url) {
    return;
  }
  logo.onload = function () {
    if (logo.getAttribute("src") === url) {
      info.classList.add("with-logo");
    }
  };
  logo.setAttribute("src", url);
  title.setAttribute("aria-label", title.textContent);
};

// "16+  2019 · 3 seasons · 73 episodes · Sub | Dub" for a series,
// "16+  S2 E5 · Episode title · 17 min left" for an episode.
Shelf.metaHtml = function (item) {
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
  if (item.watched) {
    parts.push(translate.go("home.episodes.watched"));
  } else if (item.duration) {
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
    parts.push(meta.episodes === 1 ? t("episode_one") : t("episodes", { count: meta.episodes }));
  }
  var audio = [meta.sub && t("sub"), meta.dub && t("dub")].filter(Boolean);
  if (audio.length) {
    parts.push(audio.join(" | "));
  }
  var html = parts.map(Shelf.escape).join('<span class="dot"> · </span>');
  if (meta.rating) {
    var rating = /^\d+$/.test(meta.rating) ? meta.rating + "+" : meta.rating;
    html = `<span class="rating">${Shelf.escape(rating)}</span>` + html;
  }
  return html;
};

Shelf.escape = function (text) {
  return String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
};
