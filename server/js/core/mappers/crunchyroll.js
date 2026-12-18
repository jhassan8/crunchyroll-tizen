window.mapper = {
  loaded: 0,
  loadedSubcategories: 0,

  home: function (response, callback) {
    var lists = response.data.filter((element) =>
      [
        "recommendations",
        "history",
        "browse",
        "series",
        "because_you_watched",
      ].includes(element.response_type)
    );

    var banner = response.data.find((p) => p.resource_type === "panel");

    home.data.main = {
      banner: {
        id: banner.panel.id,
        title: banner.panel.title,
        description: banner.panel.description,
        background: mapper.preventImageErrorTest(function () {
          return banner.panel.images.poster_wide[0][4].source;
        }, banner.panel.id),
        meta: mapper.meta(banner.panel),
      },
      lists: lists.map((list) => ({
        title: list.title,
        items: [],
      })),
    };

    // A list that fails stays empty: the home still opens with the others.
    mapper.loaded = 0;
    var done = function () {
      mapper.loaded++;
      if (mapper.loaded === lists.length) {
        home.data.main.lists = home.data.main.lists.filter(
          (e) => e.items.length > 0
        );
        callback.success();
      }
    };
    for (var index = 0; index < lists.length; index++) {
      mapper.load(lists[index], index, {
        success: function (test, on) {
          home.data.main.lists[on].items = mapper.mapItems(test.data);
          done();
        },
        error: done,
      });
    }
  },

  /* ---------- home from the web's feed (/f/v1/home) ---------- */

  homeFirstRows: 12, // rows asked for before the home shows; the rest after

  // The hero and the rows the app can show, from the feed's components.
  // The first rows load now; home.data.main.pending keeps the others.
  homeFeed: function (feed, callback) {
    var children = feed.children || [];
    var hero = children.filter(function (child) {
      return child.type === "HeroMediaCard" && child.props && child.props.contentId;
    })[0];
    var rows = children.map(mapper.feedRow).filter(function (row) {
      return row;
    });
    var first = rows.slice(0, mapper.homeFirstRows);
    home.data.main = {
      banner: null,
      lists: [],
      pending: rows.slice(mapper.homeFirstRows),
    };
    var lists = [];
    var waiting = first.length + 1;
    var finish = function () {
      if (--waiting > 0) {
        return;
      }
      home.data.main.lists = lists.filter(function (list) {
        return list && list.items.length;
      });
      if (!home.data.main.lists.length) {
        callback.error && callback.error(new Error("no rows in the home feed"));
        return;
      }
      if (!home.data.main.banner) {
        home.data.main.banner = home.data.main.lists[0].items[0];
      }
      callback.success();
    };
    first.forEach(function (row, index) {
      mapper.feedRowItems(row, function (items) {
        lists[index] = { title: row.title, items: items };
        finish();
      });
    });
    if (hero) {
      mapper.objects([hero.props.contentId], function (items) {
        var banner = items[0] || null;
        // The feed's own texts are translated for the hero, even when the
        // catalog has the series only in English (new series).
        if (banner && hero.props.title) {
          banner.title = hero.props.title;
        }
        if (banner && hero.props.description) {
          banner.description = hero.props.description;
        }
        // Its logo and key art (curation art, paths of the image service):
        // the art leaves the left side dark for the texts.
        if (banner && hero.props.logoImage) {
          banner.logo = mapper.imageResizer + "800" + hero.props.logoImage;
        }
        if (banner && hero.props.wideImage) {
          banner.background = mapper.imageResizer + "1920" + hero.props.wideImage;
        }
        home.data.main.banner = banner;
        finish();
      });
    } else {
      finish();
    }
  },

  // A feed component as a row: { title, kind, link }, or null for those
  // the app does not show (ads, music, news...).
  feedRow: function (child) {
    var props = child.props || {};
    switch (child.type) {
      case "PersonalizedCollection":
        return props.link ? { title: props.title, kind: "personalized", link: props.link } : null;
      case "RecentEpisodesCollection":
        return props.link ? { title: props.title, kind: "link", link: props.link } : null;
      case "HistoryCollection":
        return { title: props.title, kind: "history" };
      case "WatchlistCollection":
        return { title: props.title, kind: "watchlist" };
    }
    return null;
  },

  // The items of a feed row (an empty list when it fails).
  feedRowItems: function (row, done) {
    var fail = function (error) {
      console.log("home row", row.title, error);
      done([]);
    };
    switch (row.kind) {
      case "personalized":
        // Recommendations: series ids, then their objects.
        service.get({
          data: { path: row.link },
          success: function (response) {
            var ids = [];
            ((response && response.recommendations) || []).forEach(function (item) {
              var id = item.seriesId || item.contentItemId;
              if (id && ids.indexOf(id) < 0) {
                ids.push(id);
              }
            });
            mapper.objects(ids.slice(0, 20), done);
          },
          error: fail,
        });
        break;
      case "link":
        service.get({
          data: { path: row.link.replace(/n=\d+/, "n=20") },
          success: function (response) {
            done(mapper.mapItems(response && response.data));
          },
          error: fail,
        });
        break;
      case "history":
        // Continue watching: one card per series, the latest episode.
        service.history({
          success: function (response) {
            var seen = {};
            done(
              mapper
                .mapItems(response && response.data)
                .filter(function (item) {
                  if (seen[item.id]) {
                    return false;
                  }
                  seen[item.id] = true;
                  return true;
                })
                .slice(0, 20)
            );
          },
          error: fail,
        });
        break;
      case "watchlist":
        service.getWatchList({
          success: function (response) {
            done(mapper.mapItems(response && response.data).slice(0, 20));
          },
          error: fail,
        });
        break;
      default:
        done([]);
    }
  },

  // Series, movies or episodes by id, mapped, in the order of the ids.
  objects: function (ids, done) {
    if (!ids.length) {
      done([]);
      return;
    }
    service.get({
      data: { path: "/content/v2/cms/objects/" + ids.join() },
      success: function (response) {
        var byId = {};
        ((response && response.data) || []).forEach(function (object) {
          byId[object.id] = object;
        });
        done(
          mapper.mapItems(
            ids
              .map(function (id) {
                return byId[id];
              })
              .filter(function (object) {
                return object;
              })
          )
        );
      },
      error: function (error) {
        console.log("objects", error);
        done([]);
      },
    });
  },

  // The rows not loaded yet, two at a time and in order, each added to the
  // home as it arrives (add(lists)). Stops when stop() says so.
  homePending: function (add, stop) {
    var pending = home.data.main && home.data.main.pending;
    if (!pending || !pending.length || stop()) {
      return;
    }
    var batch = pending.slice(0, 2);
    var lists = [];
    var waiting = batch.length;
    batch.forEach(function (row, index) {
      mapper.feedRowItems(row, function (items) {
        lists[index] = { title: row.title, items: items };
        if (--waiting > 0) {
          return;
        }
        if (stop()) {
          return;
        }
        pending.splice(0, batch.length);
        var ready = lists.filter(function (list) {
          return list.items.length;
        });
        if (ready.length) {
          home.data.main.lists = home.data.main.lists.concat(ready);
          add(ready);
        }
        mapper.homePending(add, stop);
      });
    });
  },

  load: (item, index, callback) => {
    session.refresh({
      success: function (storage) {
        var url;
        if (item.resource_type === "dynamic_collection") {
          url = item.link;
        } else {
          url = `/content/v2/cms/objects/${item.ids.join()}?locale=${
            storage.account.language
          }`;
        }

        var headers = new Headers();
        headers.append("Authorization", `Bearer ${storage.access_token}`);
        headers.append("Content-Type", "application/x-www-form-urlencoded");

        return fetch(`${service.api.url}${url}`, { headers: headers })
          .then((response) => response.json())
          .then((json) => callback.success(json, index))
          .catch((error) => {
            console.log(error);
            callback.error(error);
          });
      },
      error: function (error) {
        callback.error(error);
      },
    });
  },

  continue: function (response) {
    var item = response.data[0];
    return {
      id: item.panel.id,
      serie: item.panel.episode_metadata.series_title,
      episode: item.panel.title,
      season_number: item.panel.episode_metadata.season_number || 0,
      season_id: item.panel.episode_metadata.season_id,
      audio: item.panel.episode_metadata.audio_locale,
      versions: (item.panel.episode_metadata.versions || []).map(function (version) {
        return { id: version.guid, audio: version.audio_locale };
      }),
      episode_number: item.panel.episode_metadata.episode_number || 0,
      description: item.panel.description,
      background: mapper.preventImageErrorTest(function () {
        return item.panel.images.thumbnail[0][4].source;
      }, item.panel.id),
      watched: !item.never_watched,
      playhead: Math.round(item.playhead / 60),
      duration: Math.round(item.panel.episode_metadata.duration_ms / 60000),
      played:
        (item.playhead * 100) /
        (item.panel.episode_metadata.duration_ms / 1000),
    };
  },

  // One per season. Its episodes come from the original audio version (all
  // the seasons have it, a dub may not), else from the one in the preferred
  // audio that Crunchyroll picked. versions: the season in every audio.
  seasons: function (response) {
    return ((response && (response.data || response.items)) || []).map(function (season) {
      var versions = season.versions || [];
      var original = versions.filter(function (version) {
        return version.original && version.guid;
      })[0];
      return {
        id: original ? original.guid : season.id,
        title: season.title,
        number: season.season_number,
        episodes: season.number_of_episodes || 0,
        versions: [{ id: season.id, audio: season.audio_locale }].concat(
          versions.map(function (version) {
            return { id: version.guid, audio: version.audio_locale };
          })
        ),
      };
    });
  },

  // Episodes of a season. With an audio, each one points to its version in
  // that audio when it has one (to play it, and for its progress); else it
  // stays in the version listed.
  episodes: function (response, callback, audio) {
    // Some seasons list an episode twice (two "original" cuts with the same
    // versions): keep one.
    var seen = {};
    var items = (response.items || []).filter(function (episode) {
      var key = (episode.versions || [])
        .map(function (version) {
          return version.guid;
        })
        .sort()
        .join(",") || episode.id;
      if (seen[key]) {
        return false;
      }
      seen[key] = true;
      return true;
    });
    var episodes = items.map((episode) => ({
      id: mapper.episodeVersion(episode, audio),
      // Every version of it: the progress is kept per audio.
      versionIds: [episode.id].concat(
        (episode.versions || []).map(function (version) {
          return version.guid;
        })
      ),
      title: episode.title,
      episode: episode.title,
      serie: episode.series_title,
      description: episode.description,
      episode_number: episode.episode_number || 0,
      season_number: episode.season_number || 0,
      background: mapper.preventImageErrorTest(function () {
        return episode.images.thumbnail
          ? episode.images.thumbnail[0][1].source
          : "";
      }, episode.id),
      stream: episode.__links__.streams
        ? episode.__links__.streams.href.substr(
            episode.__links__.streams.href.indexOf("/videos/") + 8,
            9
          )
        : undefined,
      duration: Math.round(episode.duration_ms / 60000),
      premium: episode.is_premium_only,
    }));

    // The progress of an episode is the furthest of all its audios: watched
    // in one of them is watched (one request for the whole season).
    mapper.playheads(episodes, function (playheads) {
      episodes = episodes.map((e) => {
        var best = null;
        e.versionIds.forEach(function (id) {
          var element = playheads.get(id);
          if (
            element &&
            (!best ||
              (element.fully_watched && !best.fully_watched) ||
              (element.fully_watched === best.fully_watched && element.playhead > best.playhead))
          ) {
            best = element;
          }
        });
        e.playhead = best
          ? best.fully_watched
            ? e.duration
            : Math.round(best.playhead / 60)
          : 0;
        e.watched = !!(best && best.fully_watched);
        return e;
      });
      callback && callback(episodes);
    });
  },

  episodeVersion: function (episode, audio) {
    var version = (episode.versions || []).filter(function (version) {
      return audio && version.audio_locale === audio && version.guid;
    })[0];
    return version ? version.guid : episode.id;
  },

  // Progress of the episodes (all their versions when known). Without it
  // the episodes still show, as not started.
  playheads: function (episodes, callback) {
    var ids = [];
    episodes.forEach(function (e) {
      (e.versionIds || [e.id]).forEach(function (id) {
        if (id && ids.indexOf(id) < 0) {
          ids.push(id);
        }
      });
    });
    service.playheads({
      data: {
        ids: ids.join(),
      },
      success: function (response) {
        var playheads = new Map(
          ((response && response.data) || []).map((obj) => [obj.content_id, obj])
        );
        callback && callback(playheads);
      },
      error: function (error) {
        console.log(error);
        callback && callback(new Map());
      },
    });
  },

  // Series and movies of a search, mapped like any other item.
  search: function (response) {
    return ((response && response.data) || []).reduce(function (all, group) {
      return group.type === "series" || group.type === "movie_listing"
        ? all.concat(mapper.mapItems(group.items))
        : all;
    }, []);
  },

  // Watch history: episodes mapped like any other item, plus the episode's
  // own id (to remove it) and whether it was watched to the end.
  history: function (response) {
    return ((response && response.data) || [])
      .map(function (element) {
        var item = element.panel ? mapper.mapItem(element) : null;
        if (item) {
          item.contentId = element.panel.id;
          item.watched = !!element.fully_watched;
        }
        return item;
      })
      .filter(function (item) {
        return item;
      });
  },

  // Crunchyroll's resizing service: any width, and WebP where the TV takes
  // it. About ten times lighter than the PNG of the fixed sizes.
  imageResizer:
    "https://imgsrv.crunchyroll.com/cdn-cgi/image/fit=contain,format=auto,quality=85,width=",
  imageOriginals: {}, // resized url -> original url, used if a resize fails

  // Returns the resized url of a Crunchyroll image, at the given width or at
  // the width of the original. Other urls are returned as they are.
  image: function (url, width) {
    var original = mapper.imageOriginals[url] || url;
    var match = /\/imgsrv\/display\/thumbnail\/(\d+)x\d+\/(catalog\/.+)$/.exec(
      original || ""
    );
    if (!match) {
      return url;
    }
    var resized = mapper.imageResizer + (width || match[1]) + "/" + match[2];
    mapper.imageOriginals[resized] = original;
    return resized;
  },

  // If a resized image fails, loads the original instead.
  imageFallback: function () {
    document.addEventListener(
      "error",
      function (event) {
        var img = event.target;
        var original =
          img.tagName === "IMG" && mapper.imageOriginals[img.getAttribute("src")];
        if (original) {
          img.setAttribute("src", original);
        }
      },
      true
    );
  },

  preventImageErrorTest: function (callback, id) {
    try {
      return mapper.image(callback());
    } catch (error) {
      console.log(`error image #${id}`);
      return `https://dummyimage.com/600x400/f48321/fff.png&text=IMAGE+${id}`;
    }
  },

  // The home of a category: one row per subcategory. Calls callback.error
  // when there is nothing to show (no subcategories, or all of them empty).
  listByCategories: function (id, subcategories, callback) {
    if (!subcategories || !subcategories.length) {
      callback.error && callback.error();
      return;
    }
    home.data.main = {
      category: subcategories[0].parent_category,
      banner: {
        id: "",
        title: "",
        description: "",
        background: "",
      },
      lists: subcategories.map((subcategory) => ({
        lazy: true,
        id: subcategory.tenant_category,
        title: subcategory.localization.description,
        items: [],
      })),
    };

    // A list that fails stays empty: the page still opens with the others.
    mapper.loadedSubcategories = 0;
    var done = function () {
      mapper.loadedSubcategories++;
      if (mapper.loadedSubcategories === subcategories.length) {
        home.data.main.lists = home.data.main.lists.filter(
          (e) => e.items.length > 0
        );
        if (!home.data.main.lists.length) {
          callback.error && callback.error();
          return;
        }
        home.data.main.banner = home.data.main.lists[0].items[0];
        callback.success();
      }
    };
    for (var index = 0; index < subcategories.length; index++) {
      mapper.loadCategoryListAsync(
        `${id},${subcategories[index].tenant_category}`,
        0,
        20,
        index,
        {
          success: function (response, listPosition) {
            home.data.main.lists[listPosition].items = mapper.mapItems(
              response.items
            );
            done();
          },
          error: function (error) {
            console.log("fail on load subcategorie list.", error);
            done();
          },
        }
      );
    }
  },

  // An item that cannot be mapped (missing images or metadata) is left out,
  // not the whole list.
  mapItems: function (items) {
    return (items || []).map(mapper.mapItem).filter(function (item) {
      return item;
    });
  },

  // The facts shown with the focused item: year, seasons, rating, season and
  // episode number... Missing ones stay undefined.
  meta: function (item) {
    var series = item.series_metadata || item.movie_listing_metadata;
    var episode = item.episode_metadata;
    var source = series || episode || item.movie_metadata || {};
    var maturity = source.extended_maturity_rating || {};
    return {
      rating: maturity.rating,
      year: series && (series.series_launch_year || series.movie_release_year),
      seasons: series && series.season_count,
      episodes: series && series.episode_count,
      season: episode && (episode.season_display_number || episode.season_number),
      number: episode && (episode.episode || episode.episode_number),
      episodeTitle:
        episode && item.title !== episode.series_title ? item.title : undefined,
      sub: !!source.is_subbed,
      dub: !!source.is_dubbed,
      audio: source.audio_locales || [],
      genres: (source.tenant_categories || []).slice(0, 3),
    };
  },

  mapItem: function (item) {
    try {
      var playhead = item.playhead
        ? Math.round(item.playhead / 60)
        : undefined;
      item = item.panel ? item.panel : item;
      var id = item.id;
      var display = "serie";
      var title = item.title;

      if (item.type === "episode") {
        id = item.episode_metadata.series_id;
        var duration = Math.round(item.episode_metadata.duration_ms / 60000);
        display = "episode";
        title = item.episode_metadata.series_title;
        var background = item.images.thumbnail[0][4].source;
        var poster = undefined;
        var categories = item.episode_metadata.tenant_categories;
      } else if (item.type == "movie") {
        var duration = Math.round(item.movie_metadata.duration_ms / 60000);
        display = "episode";
        var background = item.images.thumbnail[0][4].source;
        var poster = undefined;
        var categories = item.movie_metadata.tenant_categories ? item.movie_metadata.tenant_categories : [];
      } else {
        var background = item.images.poster_wide[0][4].source;
        var poster = item.images.poster_tall[0][2].source;
      }

      return {
        id,
        display,
        duration,
        playhead,
        background: mapper.image(background),
        poster: mapper.image(poster),
        title,
        description: item.description,
        type: item.type,
        categories: categories,
        meta: mapper.meta(item),
      };
    } catch (error) {
      console.log("error on map element.", item && item.id);
      return null;
    }
  },

  loadCategoryListAsync: function (categories, offset, size, index, callback) {
    session.refresh({
      success: function (storage) {
        var headers = new Headers();
        headers.append("Authorization", `Bearer ${storage.access_token}`);
        headers.append("Content-Type", "application/x-www-form-urlencoded");

        return fetch(
          `${service.api.url}/content/v1/browse?categories=${categories}&n=${size}&start=${offset}`,
          { headers: headers }
        )
          .then((response) => response.json())
          .then((json) => callback.success(json, index))
          .catch((error) => {
            callback.error(error);
          });
      },
    });
  },
};
