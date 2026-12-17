/*
 * Grid: cards in columns (history, later search), the same way as the
 * shelf rows (shelf.js): sizes in vh, the track moves with translateY to the
 * measured top of the focused row, the focus ring is drawn inside the card
 * and images are kept only around the focused row.
 *
 *   var grid = new Grid(container, items, {
 *     columns: 5,                                                  // default 5
 *     posters: false,    // true: series as posters, else wide cards
 *     fill: false,       // true: the columns fill the screen width
 *     caption: function (item) { return "html under the card"; }, // optional
 *     onFocus: function (item) {},                                 // optional
 *   });
 *   grid.move(event.keyCode);  // "moved", "top", "start", "end" or "bottom"
 *
 * With a caption each place of the grid is a tile: the card and its text.
 */
window.Grid = function (container, items, options) {
  this.options = options || {};
  this.items = items.slice();
  this.columns = this.options.columns || 5;
  this.index = 0; // focused item
  this.active = true; // false while the focus is elsewhere (the item stays marked)
  this.from = 0; // range of cards with an image
  this.to = -1;
  this.top = 0; // scroll of the track, px
  this.imagesTimer = null;
  this.focusTimer = null;

  var classes = this.options.fill ? " grid-fill grid-cols-" + this.columns : "";
  container.innerHTML = `
    <div class="grid${classes}">
      ${this.options.title ? `<div class="grid-title">${Shelf.escape(this.options.title)}</div>` : ""}
      <div class="grid-viewport">
        <div class="grid-track">${this.tilesHtml(this.items)}</div>
        <div class="rows-fade"></div>
      </div>
    </div>`;
  this.element = container.firstElementChild;
  this.track = this.element.querySelector(".grid-track");
  this.fade = this.element.querySelector(".rows-fade");
  // Tiles place the grid (card and caption); cards take the focus and images.
  this.tiles = Array.prototype.slice.call(this.track.children);
  this.cards = this.tiles.map(function (tile) {
    return tile.classList.contains("card") ? tile : tile.querySelector(".card");
  });
  Shelf.watchImages(this.element);
  this.focus(0);
  this.syncImages(); // the first screen at once
};

Grid.prototype.tilesHtml = function (items) {
  var caption = this.options.caption;
  var wide = !this.options.posters;
  return items
    .map(function (item) {
      var card = Shelf.cardHtml(item, wide);
      return caption
        ? `<div class="tile">${card}<div class="caption">${caption(item)}</div></div>`
        : card;
    })
    .join("");
};

// Adds items at the end (lists that load more while the user goes down).
Grid.prototype.add = function (items) {
  if (!items.length) {
    return;
  }
  var holder = document.createElement("div");
  holder.innerHTML = this.tilesHtml(items);
  while (holder.firstElementChild) {
    var tile = holder.firstElementChild;
    this.track.appendChild(tile);
    this.tiles.push(tile);
    this.cards.push(tile.classList.contains("card") ? tile : tile.querySelector(".card"));
  }
  this.items = this.items.concat(items);
  this.syncImages();
};

Grid.prototype.item = function () {
  return this.items[this.index] || null;
};

Grid.prototype.card = function () {
  return this.cards[this.index] || null;
};

// Focuses an item: the ring when the grid is active, a mark otherwise.
Grid.prototype.focus = function (index) {
  var before = this.cards[this.index];
  if (before) {
    before.classList.remove("focus", "marked");
    this.tiles[this.index].classList.remove("focused");
  }
  this.index = Math.max(0, Math.min(this.items.length - 1, index));
  var card = this.cards[this.index];
  if (!card) {
    return;
  }
  card.classList.add(this.active ? "focus" : "marked");
  this.tiles[this.index].classList.add("focused");
  this.scroll();
  this.syncImagesSoon();
  this.focused();
};

// The focus goes to the grid (true) or elsewhere (false).
Grid.prototype.activate = function (active) {
  this.active = active;
  var card = this.cards[this.index];
  if (card) {
    card.classList.toggle("focus", active);
    card.classList.toggle("marked", !active);
  }
};

// The focused row goes to the top with half of the row above in view
// (fading out), and the track never scrolls past its end.
Grid.prototype.scroll = function () {
  var row = Math.floor(this.index / this.columns);
  var first = this.tiles[0];
  var rowTile = this.tiles[row * this.columns];
  var top = rowTile.offsetTop - first.offsetTop;
  var half = 0;
  if (row > 0) {
    half = Math.round((rowTile.offsetTop - this.tiles[(row - 1) * this.columns].offsetTop) / 2);
    top -= half;
  }
  var max = this.track.offsetHeight - this.track.parentNode.offsetHeight;
  top = Math.max(0, Math.min(top, Math.max(0, max)));
  this.top = top;
  this.fade.style.height = top > 0 ? half + "px" : "0";
  this.track.style.transform = "translateY(" + -top + "px)";
};

// Arrow keys. Returns "moved" or where the grid ends: "top", "bottom",
// "start" (left on the first column) or "end" (right on the last one).
Grid.prototype.move = function (keyCode) {
  var col = this.index % this.columns;
  switch (keyCode) {
    case tvKey.KEY_UP:
      if (this.index < this.columns) {
        return "top";
      }
      this.focus(this.index - this.columns);
      return "moved";
    case tvKey.KEY_DOWN:
      var row = Math.floor(this.index / this.columns);
      var lastRow = Math.floor((this.items.length - 1) / this.columns);
      if (row >= lastRow) {
        return "bottom";
      }
      // The last row may be shorter: go to its last card.
      this.focus(Math.min(this.index + this.columns, this.items.length - 1));
      return "moved";
    case tvKey.KEY_LEFT:
      if (col === 0) {
        return "start";
      }
      this.focus(this.index - 1);
      return "moved";
    case tvKey.KEY_RIGHT:
      if (col === this.columns - 1 || this.index === this.items.length - 1) {
        return "end";
      }
      this.focus(this.index + 1);
      return "moved";
  }
  return "";
};

// Removes the focused item; the next one takes its place.
Grid.prototype.remove = function () {
  var index = this.index;
  var tile = this.tiles[index];
  tile.parentNode.removeChild(tile);
  this.tiles.splice(index, 1);
  this.cards.splice(index, 1);
  this.items.splice(index, 1);
  // The cards after it moved one place back, and so did the loaded range.
  if (index < this.from) {
    this.from--;
  }
  if (index <= this.to) {
    this.to--;
  }
  this.index = -1;
  if (this.items.length) {
    this.focus(Math.min(index, this.items.length - 1));
  }
};

// Tells the screen which item has the focus once it settles.
Grid.prototype.focused = function () {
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

Grid.prototype.destroy = function () {
  clearTimeout(this.imagesTimer);
  clearTimeout(this.focusTimer);
};

/* ---------- images ---------- */

Grid.prototype.syncImagesSoon = function () {
  var self = this;
  clearTimeout(this.imagesTimer);
  this.imagesTimer = setTimeout(function () {
    self.syncImages();
  }, 180);
};

// Images for the rows in view (from the scroll, not from the focused row:
// at the end the grid stops scrolling and shows more rows above it), plus
// one row above and one below. The cards outside drop theirs (see
// Shelf.prototype.syncImages).
Grid.prototype.syncImages = function () {
  if (!this.tiles.length) {
    return;
  }
  var step =
    this.tiles.length > this.columns
      ? this.tiles[this.columns].offsetTop - this.tiles[0].offsetTop
      : this.tiles[0].offsetHeight;
  var first = Math.floor(this.top / step);
  var rows = Math.ceil(this.track.parentNode.offsetHeight / step);
  var from = Math.max(0, (first - 1) * this.columns);
  var to = Math.min(this.cards.length - 1, (first + rows + 2) * this.columns - 1);
  for (var i = this.from; i <= this.to; i++) {
    if (i < from || i > to) {
      Shelf.setImage(this.cards[i], false);
    }
  }
  for (var j = from; j <= to; j++) {
    if (j < this.from || j > this.to) {
      Shelf.setImage(this.cards[j], true);
    }
  }
  this.from = from;
  this.to = to;
};
