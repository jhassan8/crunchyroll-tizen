/*
 * Draws subtitle files (ASS, WebVTT and SRT) over the video.
 *
 * ASS support covers what Crunchyroll files use: styles, alignment, margins,
 * \pos, \move, \fad, colors, alpha, font, size, scale, bold, italic, border
 * and shadow. \t animations are shown in their final state, and vector
 * drawings are skipped. Borders are text-shadows, which old TV browsers draw
 * correctly (text-stroke paints over the letters there).
 */
window.subtitleRenderer = {
  prefsKey: "subtitlePrefs",
  prefDefaults: { render: "hard", size: "M", background: "none" },
  prefChoices: {
    render: ["hard", "app"],
    size: ["S", "M", "L"],
    background: ["none", "semi", "solid"],
  },
  sizes: { S: 0.8, M: 1, L: 1.25 },
  backgrounds: { semi: "rgba(0,0,0,0.6)", solid: "rgb(0,0,0)" },

  track: null,
  request: 0,
  frame: null,
  activeKey: "",
  nodes: [],
  rect: null,
  layoutAt: 0,
  bottomLimit: null,

  prefs: function () {
    var stored = {};
    try {
      stored = JSON.parse(localStorage.getItem(subtitleRenderer.prefsKey) || "{}") || {};
    } catch (error) {
      stored = {};
    }
    var prefs = {};
    Object.keys(subtitleRenderer.prefDefaults).forEach(function (key) {
      prefs[key] =
        subtitleRenderer.prefChoices[key].indexOf(stored[key]) >= 0
          ? stored[key]
          : subtitleRenderer.prefDefaults[key];
    });
    return prefs;
  },

  setPref: function (key, value) {
    if (subtitleRenderer.prefChoices[key].indexOf(value) < 0) {
      return;
    }
    var prefs = subtitleRenderer.prefs();
    prefs[key] = value;
    try {
      localStorage.setItem(subtitleRenderer.prefsKey, JSON.stringify(prefs));
    } catch (error) {}
    subtitleRenderer.activeKey = "";
  },

  // Loads and shows a file. onError runs if it cannot be loaded or parsed.
  show: function (url, onError) {
    subtitleRenderer.stop();
    var request = subtitleRenderer.request;
    fetch(url)
      .then(function (response) {
        if (!response.ok) {
          throw new Error("subtitle http " + response.status);
        }
        return response.text();
      })
      .then(function (body) {
        if (request !== subtitleRenderer.request) {
          return;
        }
        var track = subtitleRenderer.parse(body);
        if (!track.events.length) {
          throw new Error("subtitle file has no events");
        }
        subtitleRenderer.track = track;
        subtitleRenderer.startLoop();
      })
      .catch(function (error) {
        console.log("subtitle load failed", error);
        if (request === subtitleRenderer.request && onError) {
          onError(error);
        }
      });
  },

  stop: function () {
    subtitleRenderer.request++;
    subtitleRenderer.track = null;
    subtitleRenderer.stopLoop();
    subtitleRenderer.clear();
  },

  isActive: function () {
    return !!subtitleRenderer.track;
  },

  /* ---------- parsing ---------- */

  parse: function (body) {
    var text = String(body || "").replace(/^\uFEFF/, "").replace(/\r/g, "");
    var track;
    if (/^\[Script Info\]/m.test(text) || /^Dialogue:/m.test(text)) {
      track = subtitleRenderer.parseAss(text);
    } else {
      if (text.indexOf("WEBVTT") !== 0) {
        text = text.replace(/(\d\d:\d\d:\d\d),(\d\d\d)/g, "$1.$2");
      }
      track = subtitleRenderer.parseVtt(text);
    }
    track.events.sort(function (a, b) {
      return a.start - b.start || a.layer - b.layer;
    });
    return track;
  },

  parseAss: function (text) {
    var resX = 0;
    var resY = 0;
    var scaledBorder = true;
    var styles = {};
    var styleFormat = null;
    var eventFormat = null;
    var section = "";
    var rawEvents = [];
    var lines = text.split("\n");

    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].trim();
      if (!line || line.charAt(0) === ";") {
        continue;
      }
      var header = line.match(/^\[(.+)\]$/);
      if (header) {
        section = header[1].toLowerCase();
        continue;
      }
      var colon = line.indexOf(":");
      if (colon < 0) {
        continue;
      }
      var key = line.slice(0, colon).trim().toLowerCase();
      var value = line.slice(colon + 1).trim();

      if (section === "script info") {
        if (key === "playresx") resX = Number(value) || 0;
        if (key === "playresy") resY = Number(value) || 0;
        if (key === "scaledborderandshadow") scaledBorder = value.toLowerCase() !== "no";
      } else if (section.indexOf("styles") >= 0) {
        if (key === "format") {
          styleFormat = subtitleRenderer.formatFields(value);
        } else if (key === "style") {
          var style = subtitleRenderer.readStyle(
            subtitleRenderer.fields(value, styleFormat, false)
          );
          styles[style.name] = style;
        }
      } else if (section === "events") {
        if (key === "format") {
          eventFormat = subtitleRenderer.formatFields(value);
        } else if (key === "dialogue") {
          rawEvents.push(subtitleRenderer.fields(value, eventFormat, true));
        }
      }
    }

    // Same defaults as libass when the script omits its resolution.
    if (!resX && !resY) {
      resX = 384;
      resY = 288;
    } else if (!resY) {
      resY = resX === 1280 ? 1024 : (resX * 3) / 4;
    } else if (!resX) {
      resX = resY === 1024 ? 1280 : (resY * 4) / 3;
    }

    var fallback = subtitleRenderer.readStyle({ name: "Default" });
    var events = [];
    for (var e = 0; e < rawEvents.length; e++) {
      var event = subtitleRenderer.buildEvent(rawEvents[e], styles, fallback);
      if (event) {
        events.push(event);
      }
    }
    return { resX: resX, resY: resY, scaledBorder: scaledBorder, events: events };
  },

  formatFields: function (value) {
    return value.split(",").map(function (name) {
      return name.trim().toLowerCase();
    });
  },

  // Splits a Style/Dialogue line by its Format. The last Dialogue field
  // (Text) keeps its commas.
  fields: function (value, format, lastKeepsCommas) {
    format =
      format ||
      (lastKeepsCommas
        ? ["layer", "start", "end", "style", "name", "marginl", "marginr", "marginv", "effect", "text"]
        : ["name", "fontname", "fontsize", "primarycolour", "secondarycolour", "outlinecolour", "backcolour", "bold", "italic", "underline", "strikeout", "scalex", "scaley", "spacing", "angle", "borderstyle", "outline", "shadow", "alignment", "marginl", "marginr", "marginv", "encoding"]);
    var parts = value.split(",");
    var result = {};
    for (var i = 0; i < format.length; i++) {
      if (lastKeepsCommas && i === format.length - 1) {
        result[format[i]] = parts.slice(i).join(",");
      } else {
        result[format[i]] = parts[i] === undefined ? undefined : parts[i].trim();
      }
    }
    return result;
  },

  readStyle: function (raw) {
    var flag = function (value) {
      return value === "-1" || Number(value) > 0;
    };
    var number = function (value, fallback) {
      var parsed = parseFloat(value);
      return isNaN(parsed) ? fallback : parsed;
    };
    return {
      name: raw.name || "Default",
      font: raw.fontname || "Arial",
      size: number(raw.fontsize, 20),
      primary: subtitleRenderer.color(raw.primarycolour, "&H00FFFFFF"),
      outline: subtitleRenderer.color(raw.outlinecolour, "&H00000000"),
      back: subtitleRenderer.color(raw.backcolour, "&H00000000"),
      bold: flag(raw.bold),
      italic: flag(raw.italic),
      underline: flag(raw.underline),
      strike: flag(raw.strikeout),
      scaleX: number(raw.scalex, 100),
      scaleY: number(raw.scaley, 100),
      spacing: number(raw.spacing, 0),
      borderStyle: number(raw.borderstyle, 1),
      bord: number(raw.outline, 2),
      shad: number(raw.shadow, 0),
      alignment: number(raw.alignment, 2) || 2,
      marginL: number(raw.marginl, 10),
      marginR: number(raw.marginr, 10),
      marginV: number(raw.marginv, 10),
    };
  },

  // ASS colors are &HAABBGGRR, where alpha 00 is opaque.
  color: function (value, fallback) {
    var hex = String(value || fallback).replace(/&H/i, "").replace(/&/g, "").trim();
    if (!/^[0-9a-f]+$/i.test(hex)) {
      hex = String(fallback).replace(/&H/i, "");
    }
    while (hex.length < 8) {
      hex = "0" + hex;
    }
    hex = hex.slice(-8);
    return {
      r: parseInt(hex.slice(6, 8), 16),
      g: parseInt(hex.slice(4, 6), 16),
      b: parseInt(hex.slice(2, 4), 16),
      a: 1 - parseInt(hex.slice(0, 2), 16) / 255,
    };
  },

  colorTag: function (arg, current) {
    var hex = String(arg || "").replace(/&H/i, "").replace(/&/g, "").trim();
    if (!/^[0-9a-f]+$/i.test(hex)) {
      return current;
    }
    var parsed = subtitleRenderer.color("&H00" + ("000000" + hex).slice(-6), "&H00FFFFFF");
    parsed.a = current.a;
    return parsed;
  },

  alphaTag: function (arg) {
    var hex = String(arg || "").replace(/&H/i, "").replace(/&/g, "").trim();
    var value = parseInt(hex, 16);
    return isNaN(value) ? null : 1 - Math.min(255, value) / 255;
  },

  parseTime: function (value) {
    var pieces = String(value || "").trim().split(" ")[0].split(":");
    if (pieces.length < 2) {
      return 0;
    }
    var seconds = 0;
    for (var i = 0; i < pieces.length; i++) {
      seconds = seconds * 60 + (parseFloat(pieces[i]) || 0);
    }
    return seconds;
  },

  buildEvent: function (raw, styles, fallback) {
    var text = raw.text || "";
    var base = styles[raw.style] || styles[String(raw.style || "").replace(/^\*/, "")] || styles.Default || fallback;
    var event = {
      start: subtitleRenderer.parseTime(raw.start),
      end: subtitleRenderer.parseTime(raw.end),
      layer: Number(raw.layer) || 0,
      alignment: base.alignment,
      marginL: Number(raw.marginl) || base.marginL,
      marginR: Number(raw.marginr) || base.marginR,
      marginV: Number(raw.marginv) || base.marginV,
      pos: null,
      move: null,
      fade: null,
      dialogue: true,
      segments: [],
    };
    if (event.end <= event.start) {
      return null;
    }

    var state = subtitleRenderer.segmentState(base);
    var drawing = false;
    var re = /\{([^}]*)\}|([^{]+)/g;
    var match;
    while ((match = re.exec(text))) {
      if (match[1] !== undefined) {
        var result = subtitleRenderer.applyTags(match[1], event, state, styles, base);
        state = result.state;
        drawing = result.drawing === null ? drawing : result.drawing;
      } else if (!drawing) {
        var piece = match[2]
          .replace(/\\N/g, "\n")
          .replace(/\\n/g, "\n")
          .replace(/\\h/g, "\u00A0");
        if (piece) {
          var segment = subtitleRenderer.copyState(state);
          segment.text = piece;
          event.segments.push(segment);
        }
      }
    }

    var visible = event.segments.some(function (segment) {
      return segment.text.replace(/\s/g, "") !== "";
    });
    if (!visible) {
      return null;
    }
    // Trailing line breaks only pad positioned signs; drop them. Breaks in
    // the middle stay: some signs use them to move a line down.
    while (/^\s*$/.test(event.segments[event.segments.length - 1].text)) {
      event.segments.pop();
    }
    var last = event.segments[event.segments.length - 1];
    last.text = last.text.replace(/\s+$/, "");

    event.dialogue = !event.pos && !event.move && event.alignment <= 3;
    return event;
  },

  segmentState: function (style) {
    return {
      font: style.font,
      size: style.size,
      primary: subtitleRenderer.copyColor(style.primary),
      outline: subtitleRenderer.copyColor(style.outline),
      back: subtitleRenderer.copyColor(style.back),
      bold: style.bold,
      italic: style.italic,
      underline: style.underline,
      strike: style.strike,
      scaleX: style.scaleX,
      scaleY: style.scaleY,
      spacing: style.spacing,
      borderStyle: style.borderStyle,
      bord: style.bord,
      shad: style.shad,
    };
  },

  copyColor: function (color) {
    return { r: color.r, g: color.g, b: color.b, a: color.a };
  },

  copyState: function (state) {
    var copy = {};
    Object.keys(state).forEach(function (key) {
      var value = state[key];
      copy[key] = value && typeof value === "object" ? subtitleRenderer.copyColor(value) : value;
    });
    return copy;
  },

  // Applies one {...} override block. Tags inside \t(...) are applied as
  // their end state. Returns the drawing mode change (\p), if any.
  // Tag names, longest first so \fscx is not read as \fs or \fnArial as \fn+.
  tagNames:
    "fscx|fscy|fsp|fs|fn|fade|fad|pos|move|an|alpha|[1-4]a|[1-4]c|c|a|" +
    "xbord|ybord|bord|xshad|yshad|shad|blur|be|b|iclip|i|u|s|r|pbo|p|" +
    "frx|fry|frz|fr|fax|fay|clip|org|kf|ko|k|q",

  applyTags: function (block, event, state, styles, base) {
    var drawing = null;
    var tags = [];
    var names = subtitleRenderer.tagNames;
    var tagRe = new RegExp("\\\\(" + names + ")(\\([^)]*\\)|[^\\\\]*)", "gi");
    var re = new RegExp(
      "\\\\t\\(((?:[^()]|\\([^)]*\\))*)\\)|\\\\(" + names + ")(\\([^)]*\\)|[^\\\\]*)",
      "gi"
    );
    var m;
    while ((m = re.exec(block))) {
      if (m[1] !== undefined) {
        // \t(...): keep only the end state of color, alpha, border, shadow.
        var inner;
        tagRe.lastIndex = 0;
        while ((inner = tagRe.exec(m[1]))) {
          if (/^([1-4]?c|[1-4]a|alpha|bord|shad)$/i.test(inner[1])) {
            tags.push([inner[1], inner[2]]);
          }
        }
      } else {
        tags.push([m[2], m[3]]);
      }
    }

    for (var i = 0; i < tags.length; i++) {
      var name = tags[i][0];
      var arg = String(tags[i][1] || "").trim();
      var lower = name.toLowerCase();
      var args = arg.replace(/^\(|\)$/g, "").split(",").map(function (value) {
        return parseFloat(value);
      });

      // Order matters: longer names first so \fscx is not read as \fs.
      if (lower === "fscx") state.scaleX = isNaN(args[0]) ? base.scaleX : args[0];
      else if (lower === "fscy") state.scaleY = isNaN(args[0]) ? base.scaleY : args[0];
      else if (lower === "fsp") state.spacing = isNaN(args[0]) ? base.spacing : args[0];
      else if (lower === "fs") {
        if (!isNaN(args[0]) && args[0] > 0 && !/^[+-]/.test(arg)) state.size = args[0];
      } else if (lower === "fn") state.font = arg || base.font;
      else if (lower === "pos" && args.length >= 2 && !event.pos && !event.move) {
        event.pos = { x: args[0], y: args[1] };
      } else if (lower === "move" && args.length >= 4 && !event.pos && !event.move) {
        event.move = {
          x1: args[0], y1: args[1], x2: args[2], y2: args[3],
          t1: isNaN(args[4]) ? 0 : args[4], t2: isNaN(args[5]) ? 0 : args[5],
        };
      } else if (lower === "fad" && args.length >= 2) {
        event.fade = { in: args[0] || 0, out: args[1] || 0 };
      } else if (lower === "an" && args[0] >= 1 && args[0] <= 9) {
        event.alignment = args[0];
      } else if (lower === "a" && args[0] > 0) {
        var legacy = args[0];
        var row = legacy & 4 ? 6 : legacy & 8 ? 3 : 0;
        event.alignment = (legacy & 3) + row || 2;
      } else if (lower === "b") state.bold = arg === "" ? base.bold : args[0] === 1 || args[0] >= 500;
      else if (lower === "i") state.italic = arg === "" ? base.italic : args[0] === 1;
      else if (lower === "u") state.underline = arg === "" ? base.underline : args[0] === 1;
      else if (lower === "s") state.strike = arg === "" ? base.strike : args[0] === 1;
      else if (lower === "bord") state.bord = isNaN(args[0]) ? base.bord : Math.max(0, args[0]);
      else if (lower === "shad") state.shad = isNaN(args[0]) ? base.shad : Math.max(0, args[0]);
      else if (lower === "c" || lower === "1c") state.primary = subtitleRenderer.colorTag(arg, state.primary);
      else if (lower === "3c") state.outline = subtitleRenderer.colorTag(arg, state.outline);
      else if (lower === "4c") state.back = subtitleRenderer.colorTag(arg, state.back);
      else if (lower === "alpha" || lower === "1a" || lower === "3a" || lower === "4a") {
        var alpha = subtitleRenderer.alphaTag(arg);
        if (alpha !== null) {
          if (lower === "alpha" || lower === "1a") state.primary.a = alpha;
          if (lower === "alpha" || lower === "3a") state.outline.a = alpha;
          if (lower === "alpha" || lower === "4a") state.back.a = alpha;
        }
      } else if (lower === "r") {
        var reset = arg && styles[arg] ? styles[arg] : base;
        state = subtitleRenderer.segmentState(reset);
      } else if (lower === "p") {
        drawing = args[0] > 0;
      }
    }
    return { state: state, drawing: drawing };
  },

  parseVtt: function (text) {
    var blocks = text.split(/\n\n+/);
    var events = [];
    var base = subtitleRenderer.readStyle({
      name: "Default",
      fontname: "Arial",
      fontsize: "22",
      bold: "-1",
      outline: "2",
      shadow: "1",
      alignment: "2",
      marginl: "30",
      marginr: "30",
      marginv: "18",
    });
    for (var i = 0; i < blocks.length; i++) {
      var lines = blocks[i].split("\n");
      var t = -1;
      for (var l = 0; l < lines.length; l++) {
        if (lines[l].indexOf("-->") >= 0) {
          t = l;
          break;
        }
      }
      if (t < 0) {
        continue;
      }
      var timing = lines[t].split("-->");
      var settings = timing[1].trim().split(/\s+/).slice(1).join(" ");
      var body = lines.slice(t + 1).join("\n").trim();
      if (!body) {
        continue;
      }
      var top = /line:(0|[0-9](\.\d+)?%|[1-2]\d(\.\d+)?%)(\s|,|$)/.test(settings);
      var event = {
        start: subtitleRenderer.parseTime(timing[0]),
        end: subtitleRenderer.parseTime(timing[1]),
        layer: 0,
        alignment: top ? 8 : 2,
        marginL: base.marginL,
        marginR: base.marginR,
        marginV: base.marginV,
        pos: null,
        move: null,
        fade: null,
        dialogue: true,
        segments: subtitleRenderer.vttSegments(body, base),
      };
      if (event.end > event.start && event.segments.length) {
        events.push(event);
      }
    }
    return { resX: 640, resY: 360, scaledBorder: true, events: events };
  },

  vttSegments: function (body, base) {
    var state = subtitleRenderer.segmentState(base);
    state.bold = false;
    var segments = [];
    var re = /<(\/?)([a-z]+)[^>]*>|([^<]+)/gi;
    var m;
    while ((m = re.exec(body))) {
      if (m[3] !== undefined) {
        var segment = subtitleRenderer.copyState(state);
        segment.text = m[3]
          .replace(/&amp;/g, "&")
          .replace(/&lt;/g, "<")
          .replace(/&gt;/g, ">")
          .replace(/&nbsp;/g, "\u00A0");
        segments.push(segment);
      } else {
        var on = m[1] !== "/";
        var tag = m[2].toLowerCase();
        if (tag === "i") state.italic = on;
        if (tag === "b") state.bold = on;
        if (tag === "u") state.underline = on;
      }
    }
    return segments;
  },

  /* ---------- rendering ---------- */

  startLoop: function () {
    subtitleRenderer.stopLoop();
    subtitleRenderer.activeKey = "";
    subtitleRenderer.layoutAt = 0;
    var raf =
      window.requestAnimationFrame ||
      function (callback) {
        return setTimeout(callback, 50);
      };
    var tick = function () {
      subtitleRenderer.render();
      subtitleRenderer.frame = raf(tick);
    };
    subtitleRenderer.frame = raf(tick);
  },

  stopLoop: function () {
    if (subtitleRenderer.frame !== null) {
      (window.cancelAnimationFrame || clearTimeout)(subtitleRenderer.frame);
      subtitleRenderer.frame = null;
    }
  },

  root: function () {
    return document.getElementById("subtitle-overlay");
  },

  clear: function () {
    subtitleRenderer.activeKey = "";
    subtitleRenderer.nodes = [];
    var root = subtitleRenderer.root();
    if (root) {
      root.innerHTML = "";
    }
  },

  render: function () {
    var track = subtitleRenderer.track;
    var root = subtitleRenderer.root();
    var videoEl = document.getElementById("videoplayer");
    if (!track || !root || !videoEl) {
      return;
    }
    var time = videoEl.currentTime;
    var active = [];
    var key = "";
    var animated = false;
    for (var i = 0; i < track.events.length; i++) {
      var event = track.events[i];
      if (event.start > time) {
        break;
      }
      if (time < event.end) {
        active.push(event);
        key += i + ",";
        animated = animated || !!(event.move || event.fade);
      }
    }

    var now = Date.now();
    if (now - subtitleRenderer.layoutAt > 1000) {
      subtitleRenderer.layoutAt = now;
      var rect = subtitleRenderer.videoRect(videoEl);
      var layoutKey = [rect.left, rect.top, rect.width, rect.height].join(",");
      if (!subtitleRenderer.rect || layoutKey !== subtitleRenderer.rect.key) {
        rect.key = layoutKey;
        subtitleRenderer.rect = rect;
        subtitleRenderer.activeKey = "";
      }
    }

    if (key !== subtitleRenderer.activeKey) {
      subtitleRenderer.activeKey = key;
      subtitleRenderer.draw(root, active, track);
    }
    if (animated) {
      subtitleRenderer.animate(time, track);
    }
  },

  // The part of the <video> element that shows the picture, which depends on
  // the aspect mode (contain, fill or cover).
  videoRect: function (videoEl) {
    var box = { left: 0, top: 0, width: videoEl.clientWidth, height: videoEl.clientHeight };
    var vw = videoEl.videoWidth || 16;
    var vh = videoEl.videoHeight || 9;
    var fit = window.getComputedStyle ? window.getComputedStyle(videoEl).objectFit : "";
    if (fit === "fill" || !box.width || !box.height) {
      return box;
    }
    var scale =
      fit === "cover"
        ? Math.max(box.width / vw, box.height / vh)
        : Math.min(box.width / vw, box.height / vh);
    var width = vw * scale;
    var height = vh * scale;
    return {
      left: (box.width - width) / 2,
      top: (box.height - height) / 2,
      width: width,
      height: height,
    };
  },

  draw: function (root, active, track) {
    var rect = subtitleRenderer.rect || subtitleRenderer.videoRect(document.getElementById("videoplayer"));
    var prefs = subtitleRenderer.prefs();
    var sx = rect.width / track.resX;
    var sy = rect.height / track.resY;
    var anchors = {};
    root.innerHTML = "";
    subtitleRenderer.nodes = [];

    var box = document.createElement("div");
    box.className = "subtitle-box";
    box.style.left = rect.left + "px";
    box.style.top = rect.top + "px";
    box.style.width = rect.width + "px";
    box.style.height = rect.height + "px";
    root.appendChild(box);

    var ordered = active.slice().sort(function (a, b) {
      return a.layer - b.layer;
    });
    for (var i = 0; i < ordered.length; i++) {
      var event = ordered[i];
      var node = subtitleRenderer.eventNode(event, track, sx, sy, prefs);
      node.style.zIndex = String(10 + event.layer);
      if (event.pos || event.move) {
        node.style.position = "absolute";
        subtitleRenderer.place(node, event, event.pos || { x: event.move.x1, y: event.move.y1 }, sx, sy);
        box.appendChild(node);
      } else {
        var anchor = anchors[event.alignment];
        if (!anchor) {
          anchor = subtitleRenderer.anchorNode(event, sx, sy);
          anchors[event.alignment] = anchor;
          box.appendChild(anchor);
        }
        anchor.appendChild(node);
      }
      subtitleRenderer.nodes.push({ node: node, event: event, sx: sx, sy: sy });
    }
    subtitleRenderer.applyLift();
  },

  // Keeps bottom dialogue above a screen line (the player's progress bar
  // while it is shown). null puts it back in place. Positioned signs stay.
  setBottomLimit: function (y) {
    subtitleRenderer.bottomLimit = typeof y === "number" ? y : null;
    subtitleRenderer.applyLift();
  },

  applyLift: function () {
    var root = subtitleRenderer.root();
    if (!root) {
      return;
    }
    var limit = subtitleRenderer.bottomLimit;
    var anchors = root.querySelectorAll(".subtitle-anchor.bottom");
    for (var i = 0; i < anchors.length; i++) {
      var anchor = anchors[i];
      var shift = 0;
      if (limit !== null) {
        var box = anchor.parentNode.getBoundingClientRect();
        var bottom = box.top + box.height - (parseFloat(anchor.style.bottom) || 0);
        shift = Math.max(0, Math.ceil(bottom - limit + 10));
      }
      anchor.style.transform = shift ? "translateY(-" + shift + "px)" : "";
    }
  },

  // A column holding the unpositioned events of one alignment, inside the
  // margins of the first event that uses it.
  anchorNode: function (event, sx, sy) {
    var anchor = document.createElement("div");
    anchor.className = "subtitle-anchor";
    var horizontal = (event.alignment - 1) % 3;
    var vertical = event.alignment <= 3 ? "bottom" : event.alignment >= 7 ? "top" : "middle";
    anchor.className += " " + vertical;
    anchor.style.left = event.marginL * sx + "px";
    anchor.style.right = event.marginR * sx + "px";
    anchor.style.alignItems = ["flex-start", "center", "flex-end"][horizontal];
    anchor.style.textAlign = ["left", "center", "right"][horizontal];
    if (vertical === "bottom") {
      anchor.style.bottom = event.marginV * sy + "px";
    } else if (vertical === "top") {
      anchor.style.top = event.marginV * sy + "px";
    } else {
      anchor.style.top = "50%";
      anchor.style.transform = "translateY(-50%)";
    }
    return anchor;
  },

  place: function (node, event, point, sx, sy) {
    var horizontal = (event.alignment - 1) % 3;
    var vertical = event.alignment <= 3 ? 1 : event.alignment >= 7 ? 0 : 0.5;
    node.style.left = point.x * sx + "px";
    node.style.top = point.y * sy + "px";
    node.style.textAlign = ["left", "center", "right"][horizontal];
    node.style.transform =
      "translate(" + [0, -50, -100][horizontal] + "%," + -vertical * 100 + "%)";
  },

  eventNode: function (event, track, sx, sy, prefs) {
    var node = document.createElement("div");
    node.className = "subtitle-event";
    var dialogue = event.dialogue;
    var sizeFactor = dialogue ? subtitleRenderer.sizes[prefs.size] || 1 : 1;
    var background = dialogue ? subtitleRenderer.backgrounds[prefs.background] : null;
    var borderScale = track.scaledBorder ? sy : 1;
    for (var i = 0; i < event.segments.length; i++) {
      node.appendChild(
        subtitleRenderer.segmentNode(event.segments[i], sy, borderScale, sizeFactor, background)
      );
    }
    return node;
  },

  segmentNode: function (segment, sy, borderScale, sizeFactor, background) {
    var span = document.createElement("span");
    span.textContent = segment.text;
    var style = span.style;
    var fontSize = segment.size * sy * 0.85 * sizeFactor;
    style.fontFamily = '"' + segment.font + '", "Trebuchet MS", Arial, sans-serif';
    style.fontSize = fontSize.toFixed(1) + "px";
    style.fontWeight = segment.bold ? "700" : "400";
    style.fontStyle = segment.italic ? "italic" : "normal";
    style.color = subtitleRenderer.css(segment.primary);
    var decorations = [];
    if (segment.underline) decorations.push("underline");
    if (segment.strike) decorations.push("line-through");
    if (decorations.length) style.textDecoration = decorations.join(" ");
    if (segment.spacing) style.letterSpacing = (segment.spacing * sy).toFixed(1) + "px";
    if (segment.scaleX !== 100 || segment.scaleY !== 100) {
      style.display = "inline-block";
      style.transform = "scale(" + segment.scaleX / 100 + "," + segment.scaleY / 100 + ")";
    }

    if (background) {
      style.backgroundColor = background;
      style.padding = "0 " + (fontSize * 0.25).toFixed(1) + "px";
      style.webkitBoxDecorationBreak = "clone";
      style.boxDecorationBreak = "clone";
      return span;
    }

    var outline = segment.bord * borderScale * sizeFactor;
    var shadow = segment.shad * borderScale * sizeFactor;
    if (segment.borderStyle === 3) {
      style.backgroundColor = subtitleRenderer.css(segment.outline);
      style.padding = "0 " + Math.max(outline, 2).toFixed(1) + "px";
      style.webkitBoxDecorationBreak = "clone";
      style.boxDecorationBreak = "clone";
      return span;
    }
    var shadows = [];
    if (outline > 0 && segment.outline.a > 0) {
      var color = subtitleRenderer.css(segment.outline);
      var o = outline.toFixed(1);
      var d = (outline * 0.7).toFixed(1);
      shadows.push(
        o + "px 0 0 " + color, "-" + o + "px 0 0 " + color,
        "0 " + o + "px 0 " + color, "0 -" + o + "px 0 " + color,
        d + "px " + d + "px 0 " + color, "-" + d + "px " + d + "px 0 " + color,
        d + "px -" + d + "px 0 " + color, "-" + d + "px -" + d + "px 0 " + color
      );
    }
    if (shadow > 0 && segment.back.a > 0) {
      var s = shadow.toFixed(1);
      shadows.push(s + "px " + s + "px 0 " + subtitleRenderer.css(segment.back));
    }
    if (shadows.length) {
      style.textShadow = shadows.join(",");
    }
    return span;
  },

  css: function (color) {
    return "rgba(" + color.r + "," + color.g + "," + color.b + "," + color.a.toFixed(3) + ")";
  },

  animate: function (time, track) {
    var nodes = subtitleRenderer.nodes;
    for (var i = 0; i < nodes.length; i++) {
      var item = nodes[i];
      var event = item.event;
      var ms = (time - event.start) * 1000;
      if (event.move) {
        var move = event.move;
        var t1 = move.t1;
        var t2 = move.t2 > move.t1 ? move.t2 : (event.end - event.start) * 1000;
        var k = ms <= t1 ? 0 : ms >= t2 ? 1 : (ms - t1) / (t2 - t1);
        subtitleRenderer.place(
          item.node,
          event,
          { x: move.x1 + (move.x2 - move.x1) * k, y: move.y1 + (move.y2 - move.y1) * k },
          item.sx,
          item.sy
        );
      }
      if (event.fade) {
        var left = (event.end - time) * 1000;
        var opacity = 1;
        if (event.fade.in > 0 && ms < event.fade.in) opacity = ms / event.fade.in;
        if (event.fade.out > 0 && left < event.fade.out) opacity = Math.min(opacity, left / event.fade.out);
        item.node.style.opacity = Math.max(0, Math.min(1, opacity)).toFixed(3);
      }
    }
  },
};
