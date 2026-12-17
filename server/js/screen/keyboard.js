/*
 * On-screen keyboard for the remote.
 *
 * keyboard.init(input, done) types into an <input>; done() runs on OK.
 * Layouts are data: every row is 10 units wide and each key says what it
 * does, so keys can be added or moved without touching the navigation.
 * Moving the focus only updates the two keys involved.
 *
 * Shortcuts: red = delete, green = done, remote digits type numbers, and a
 * physical keyboard types directly (Enter confirms after typing on it).
 */
window.keyboard = {
  id: "keyboard-screen",
  previous: null,
  input: null,
  send: null,
  change: null,
  layout: "letters",
  shift: 0, // 0 off, 1 next letter, 2 locked
  row: 0,
  col: 0,
  rows: [],
  typing: false,

  layouts: (function () {
    var digits = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"];
    var email = ["@", ".", "-", "_", { text: ".com", width: 2 }, { text: "@gmail.com", width: 2 }, { text: "@hotmail.com", width: 2 }];
    var backspace = { action: "backspace", width: 2 };
    var space = { action: "space", width: 4 };
    var done = { action: "done", width: 2 };
    var toLetters = { action: "layer", to: "letters", label: "abc", width: 2 };
    var toSymbols = { action: "layer", to: "symbols", label: "#+=", width: 2 };
    var toAccents = { action: "layer", to: "accents", label: "àé", width: 2 };
    var shift = { action: "shift" };
    return {
      letters: [
        digits,
        ["q", "w", "e", "r", "t", "y", "u", "i", "o", "p"],
        ["a", "s", "d", "f", "g", "h", "j", "k", "l", "ñ"],
        [shift, "z", "x", "c", "v", "b", "n", "m", backspace],
        email,
        [toSymbols, toAccents, space, done],
      ],
      accents: [
        digits,
        ["á", "é", "í", "ó", "ú", "à", "è", "ì", "ò", "ù"],
        ["â", "ê", "î", "ô", "û", "ä", "ë", "ï", "ö", "ü"],
        [shift, "ç", "ñ", "ã", "õ", "ß", "ø", "å", backspace],
        email,
        [toLetters, toSymbols, space, done],
      ],
      symbols: [
        digits,
        ["!", '"', "#", "$", "%", "&", "/", "(", ")", "="],
        ["?", "¿", "¡", "'", "*", "+", "[", "]", "{", "}"],
        ["<", ">", "|", "\\", "^", "~", "`", ":", backspace],
        [";", ",", "€", "£", "°", "§", { text: "...", width: 2 }, { text: "www.", width: 2 }],
        [toLetters, toAccents, space, done],
      ],
    };
  })(),

  // send: called on "done"; change (optional): called on every edit.
  init: function (input, send, change) {
    keyboard.input = input;
    keyboard.send = send || null;
    keyboard.change = change || null;
    keyboard.layout = "letters";
    keyboard.shift = 0;
    keyboard.row = 1;
    keyboard.col = 0;
    keyboard.typing = false;

    var element = document.createElement("div");
    element.id = keyboard.id;
    element.innerHTML = `
      <div class="keyboard-preview"><span class="text"></span><span class="caret"></span></div>
      <div class="keyboard-keys"></div>
      <div class="keyboard-legend">
        <span><i class="dot red"></i>${translate.go("keyboard.delete")}</span>
        <span><i class="dot green"></i>${translate.go("keyboard.done")}</span>
      </div>`;
    document.body.appendChild(element);

    keyboard.render();
    keyboard.preview();
    keyboard.remoteKeys(true);
    keyboard.previous = main.state;
    main.state = keyboard.id;
  },

  // Tizen only delivers the color and digit keys to apps that register them.
  remoteKeys: function (enable) {
    if (typeof tizen === "undefined" || !tizen.tvinputdevice) {
      return;
    }
    var names = ["ColorF0Red", "ColorF1Green", "0", "1", "2", "3", "4", "5", "6", "7", "8", "9"];
    names.forEach(function (name) {
      try {
        if (enable) {
          tizen.tvinputdevice.registerKey(name);
        } else {
          tizen.tvinputdevice.unregisterKey(name);
        }
      } catch (error) {}
    });
  },

  destroy: function () {
    var element = document.getElementById(keyboard.id);
    if (element) {
      document.body.removeChild(element);
    }
    main.state = keyboard.previous;
    keyboard.remoteKeys(false);
    keyboard.send = null;
    keyboard.change = null;
    keyboard.rows = [];
  },

  /* ---------- rendering ---------- */

  // Builds the keys of the current layout and remembers each key's span in
  // units, so up/down can find the key right above or below.
  render: function () {
    var container = document.querySelector("#" + keyboard.id + " .keyboard-keys");
    var rows = [];
    var html = "";
    keyboard.layouts[keyboard.layout].forEach(function (row, r) {
      var start = 0;
      var keys = [];
      html += '<div class="row">';
      row.forEach(function (definition, c) {
        var key = typeof definition === "string" ? { text: definition } : definition;
        var width = key.width || 1;
        keys.push({ key: key, start: start, end: start + width, element: null });
        start += width;
        html +=
          '<div class="key ' + keyboard.keyClass(key) + '" style="flex:' + width + '"' +
          ' data-row="' + r + '" data-col="' + c + '">' + keyboard.label(key) + "</div>";
      });
      html += "</div>";
      rows.push(keys);
    });
    container.innerHTML = html;

    var elements = container.querySelectorAll(".key");
    for (var i = 0; i < elements.length; i++) {
      var r = Number(elements[i].getAttribute("data-row"));
      var c = Number(elements[i].getAttribute("data-col"));
      rows[r][c].element = elements[i];
    }
    keyboard.rows = rows;
    keyboard.row = Math.min(keyboard.row, rows.length - 1);
    keyboard.col = Math.min(keyboard.col, rows[keyboard.row].length - 1);
    keyboard.current().element.classList.add("selected");
  },

  keyClass: function (key) {
    if (!key.action) return key.text.length > 1 ? "text" : "char";
    if (key.action === "shift") return "action shift" + (keyboard.shift ? " active" : "") + (keyboard.shift === 2 ? " locked" : "");
    return "action " + key.action;
  },

  label: function (key) {
    switch (key.action) {
      case "shift":
        return '<i class="fa-solid fa-arrow-up"></i>';
      case "backspace":
        return '<i class="fa-solid fa-delete-left"></i>';
      case "space":
        return '<i class="fa-solid fa-minus"></i>';
      case "done":
        return translate.go("keyboard.done");
      case "layer":
        return key.label;
      default:
        return keyboard.escape(keyboard.cased(key.text));
    }
  },

  cased: function (text) {
    return keyboard.shift && text.length === 1 ? text.toUpperCase() : text;
  },

  escape: function (text) {
    return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  },

  // Shift changes only the single-character labels, not the whole keyboard.
  refreshCase: function () {
    keyboard.rows.forEach(function (keys) {
      keys.forEach(function (item) {
        if (item.key.action === "shift") {
          item.element.className = "key " + keyboard.keyClass(item.key) + (keyboard.isCurrent(item) ? " selected" : "");
        } else if (!item.key.action && item.key.text.length === 1) {
          item.element.textContent = keyboard.cased(item.key.text);
        }
      });
    });
  },

  preview: function () {
    var element = document.querySelector("#" + keyboard.id + " .keyboard-preview .text");
    if (!element || !keyboard.input) {
      return;
    }
    var value = keyboard.input.value;
    element.textContent =
      keyboard.input.type === "password" ? new Array(value.length + 1).join("•") : value;
  },

  /* ---------- focus ---------- */

  current: function () {
    return keyboard.rows[keyboard.row][keyboard.col];
  },

  isCurrent: function (item) {
    return item === keyboard.current();
  },

  focus: function (row, col) {
    var before = keyboard.current();
    keyboard.row = row;
    keyboard.col = col;
    var after = keyboard.current();
    if (before !== after) {
      before.element.classList.remove("selected");
      after.element.classList.add("selected");
    }
  },

  // The key in another row under the centre of the focused key.
  columnBelow: function (row) {
    var item = keyboard.current();
    var centre = (item.start + item.end) / 2;
    var keys = keyboard.rows[row];
    for (var i = 0; i < keys.length; i++) {
      if (centre >= keys[i].start && centre < keys[i].end) {
        return i;
      }
    }
    return keys.length - 1;
  },

  /* ---------- keys ---------- */

  keyDown: function (event) {
    var code = event.keyCode;
    var rows = keyboard.rows;
    switch (code) {
      case tvKey.IS_KEY_BACK(code):
        keyboard.destroy();
        return;
      case tvKey.KEY_UP:
        keyboard.typing = false;
        if (keyboard.row > 0) keyboard.focus(keyboard.row - 1, keyboard.columnBelow(keyboard.row - 1));
        return;
      case tvKey.KEY_DOWN:
        keyboard.typing = false;
        if (keyboard.row < rows.length - 1) keyboard.focus(keyboard.row + 1, keyboard.columnBelow(keyboard.row + 1));
        return;
      case tvKey.KEY_LEFT:
        keyboard.typing = false;
        var left = keyboard.col > 0 ? keyboard.col - 1 : rows[keyboard.row].length - 1;
        keyboard.focus(keyboard.row, left);
        return;
      case tvKey.KEY_RIGHT:
        keyboard.typing = false;
        var right = keyboard.col < rows[keyboard.row].length - 1 ? keyboard.col + 1 : 0;
        keyboard.focus(keyboard.row, right);
        return;
      case tvKey.KEY_ENTER:
      case tvKey.KEY_PANEL_ENTER:
        if (keyboard.typing) {
          keyboard.done();
        } else {
          keyboard.press(keyboard.current().key);
        }
        return;
      case tvKey.KEY_RED:
      case 8: // Backspace on a physical keyboard
        keyboard.backspace();
        return;
      case tvKey.KEY_GREEN:
        keyboard.done();
        return;
    }
    var typed = keyboard.typedCharacter(event);
    if (typed) {
      // Letters only come from a physical keyboard; digits also come from
      // the remote, where OK must keep pressing the focused key.
      if (!/[0-9]/.test(typed)) {
        keyboard.typing = true;
      }
      keyboard.write(typed);
    }
  },

  // A character from a physical keyboard or the remote's digit keys.
  typedCharacter: function (event) {
    if (event.key && event.key.length === 1) {
      return event.key;
    }
    var code = event.keyCode;
    if (code >= 48 && code <= 57) {
      return String(code - 48);
    }
    if (code >= 65 && code <= 90) {
      var letter = String.fromCharCode(code + 32);
      return event.shiftKey ? letter.toUpperCase() : letter;
    }
    if (code === 32) {
      return " ";
    }
    return null;
  },

  press: function (key) {
    switch (key.action) {
      case "shift":
        keyboard.shift = keyboard.shift === 1 ? 2 : keyboard.shift === 2 ? 0 : 1;
        keyboard.refreshCase();
        return;
      case "backspace":
        keyboard.backspace();
        return;
      case "space":
        keyboard.write(" ");
        return;
      case "done":
        keyboard.done();
        return;
      case "layer":
        keyboard.layout = key.to;
        keyboard.render();
        return;
      default:
        keyboard.write(keyboard.cased(key.text));
        if (keyboard.shift === 1) {
          keyboard.shift = 0;
          keyboard.refreshCase();
        }
    }
  },

  write: function (text) {
    keyboard.input.value += text;
    keyboard.edited();
  },

  backspace: function () {
    keyboard.input.value = keyboard.input.value.slice(0, -1);
    keyboard.edited();
  },

  edited: function () {
    keyboard.preview();
    if (keyboard.change) {
      keyboard.change(keyboard.input.value);
    }
  },

  done: function () {
    var send = keyboard.send;
    keyboard.destroy();
    if (send) {
      send();
    }
  },
};
