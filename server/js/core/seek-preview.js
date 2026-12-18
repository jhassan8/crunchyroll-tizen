/*
 * Thumbnails while seeking. Crunchyroll gives each video a BIF file (the
 * format of Roku's trick play): a header, an index of (time, offset) and the
 * JPEG frames one after the other. Only the index (a few KB) and the frame
 * needed are asked for, with byte ranges, so the whole file (MBs) is never
 * held in the TV's memory. A server that ignores ranges sends the whole file
 * once: then the frames are cut from it.
 */
window.seekPreview = {
  url: null,
  index: null, // [{ ms, offset }] plus the end of the last frame
  whole: null, // the whole file, when ranges are not honored
  loading: false,
  frames: {}, // frame number -> object URL
  order: [], // frame numbers, oldest first (at most `keep`)
  keep: 12,
  shown: -1,
  wanted: 0, // time (seconds) whose frame should show
  busy: false, // a frame is being asked for
  request: 0,

  // A new video (url) or none (null): forget the previous one.
  reset: function (url) {
    seekPreview.request++;
    seekPreview.busy = false;
    Object.keys(seekPreview.frames).forEach(function (key) {
      URL.revokeObjectURL(seekPreview.frames[key]);
    });
    seekPreview.url = (url && url.length && typeof url !== "string" ? url[0] : url) || null;
    seekPreview.index = null;
    seekPreview.whole = null;
    seekPreview.loading = false;
    seekPreview.frames = {};
    seekPreview.order = [];
    seekPreview.shown = -1;
    seekPreview.hide();
  },

  // The frame at this time (seconds), following the seek as it goes: a
  // frame already here shows at once; otherwise one is asked for at a time,
  // always the latest position.
  show: function (time) {
    if (!seekPreview.url) {
      return;
    }
    var box = document.querySelector("#video-screen .osd .preview");
    if (box) {
      box.classList.add("on");
    }
    seekPreview.wanted = time;
    seekPreview.withIndex(seekPreview.update);
  },

  update: function () {
    if (!seekPreview.index) {
      return;
    }
    var number = seekPreview.frameAt(seekPreview.wanted);
    if (seekPreview.frames[number]) {
      seekPreview.shown = number;
      seekPreview.draw(seekPreview.frames[number]);
    } else if (!seekPreview.busy) {
      seekPreview.frame(number);
    }
  },

  hide: function () {
    var box = document.querySelector("#video-screen .osd .preview");
    if (box) {
      box.classList.remove("on");
    }
  },

  // Header: "\x89BIF\r\n\x1a\n", version, frame count, ms per time unit;
  // the index starts at byte 64 with count + 1 entries of 8 bytes.
  withIndex: function (done) {
    if (seekPreview.index) {
      done();
      return;
    }
    if (seekPreview.loading) {
      return;
    }
    seekPreview.loading = true;
    var request = seekPreview.request;
    seekPreview
      .fetch(0, 65535)
      .then(function (result) {
        if (request !== seekPreview.request) {
          return;
        }
        var data = new DataView(result.buffer);
        if (data.byteLength < 64 || data.getUint8(1) !== 0x42 || data.getUint8(2) !== 0x49) {
          throw new Error("not a BIF file");
        }
        var count = data.getUint32(12, true);
        var unit = data.getUint32(16, true) || 1000;
        if (64 + (count + 1) * 8 > data.byteLength) {
          throw new Error("BIF index longer than the first range");
        }
        var index = [];
        for (var i = 0; i <= count; i++) {
          index.push({
            ms: data.getUint32(64 + i * 8, true) * unit,
            offset: data.getUint32(64 + i * 8 + 4, true),
          });
        }
        seekPreview.index = index;
        seekPreview.whole = result.whole ? result.buffer : null;
        seekPreview.loading = false;
        done();
      })
      .catch(function (error) {
        console.log("seek preview", error);
        seekPreview.url = null; // no thumbnails for this video
        seekPreview.loading = false;
      });
  },

  // Bytes start..end of the file; { buffer, whole } (whole: the server sent
  // the whole file).
  fetch: function (start, end) {
    return fetch(seekPreview.url, {
      headers: { Range: "bytes=" + start + "-" + end },
    }).then(function (response) {
      if (!response.ok) {
        throw new Error("HTTP " + response.status);
      }
      return response.arrayBuffer().then(function (buffer) {
        return { buffer: buffer, whole: response.status === 200 };
      });
    });
  },

  // The last frame that starts at or before the time.
  frameAt: function (time) {
    var index = seekPreview.index;
    var ms = time * 1000;
    var low = 0;
    var high = index.length - 2;
    while (low < high) {
      var middle = Math.ceil((low + high) / 2);
      if (index[middle].ms <= ms) {
        low = middle;
      } else {
        high = middle - 1;
      }
    }
    return Math.max(0, low);
  },

  // Asks for a frame; when it arrives, shows the frame wanted by then.
  frame: function (number) {
    seekPreview.busy = true;
    var request = seekPreview.request;
    var start = seekPreview.index[number].offset;
    var end = seekPreview.index[number + 1].offset - 1;
    var bytes = seekPreview.whole
      ? Promise.resolve(seekPreview.whole.slice(start, end + 1))
      : seekPreview.fetch(start, end).then(function (result) {
          return result.whole ? result.buffer.slice(start, end + 1) : result.buffer;
        });
    bytes
      .then(function (buffer) {
        if (request !== seekPreview.request) {
          return;
        }
        var url = URL.createObjectURL(new Blob([buffer], { type: "image/jpeg" }));
        seekPreview.frames[number] = url;
        seekPreview.order.push(number);
        if (seekPreview.order.length > seekPreview.keep) {
          var old = seekPreview.order.shift();
          URL.revokeObjectURL(seekPreview.frames[old]);
          delete seekPreview.frames[old];
        }
        seekPreview.busy = false;
        seekPreview.update();
      })
      .catch(function (error) {
        console.log("seek preview frame", error);
        if (request === seekPreview.request) {
          seekPreview.busy = false;
        }
      });
  },

  draw: function (url) {
    var img = document.getElementById("preview");
    if (img) {
      img.setAttribute("src", url);
    }
  },
};
