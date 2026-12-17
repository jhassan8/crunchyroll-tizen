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

  seasons: function (response) {
    return response.items.map((season) => ({
      id: season.id,
      title: season.title,
      number: season.season_number,
    }));
  },

  episodes: function (response, callback) {
    var episodes = response.items.map((episode) => ({
      id: episode.id,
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

    mapper.playheads(episodes, function (playheads) {
      episodes = episodes.map((e) => {
        var element = playheads.get(e.id);
        e.playhead = element
          ? element.fully_watched
            ? e.duration
            : Math.round(element.playhead / 60)
          : 0;
        return e;
      });
      callback && callback(episodes);
    });
  },

  playheads: function (episodes, callback) {
    service.playheads({
      data: {
        ids: episodes.map((e) => e.id).join(),
      },
      success: function (response) {
        var playheads = new Map(
          response.data.map((obj) => [obj.content_id, obj])
        );
        callback && callback(playheads);
      },
      error: function (error) {
        console.log(error);
      },
    });
  },

  search: function (response) {
    return response.data.reduce(
      (acum, elem) =>
        elem.type === "series" || elem.type === "movie_listing"
          ? [
              ...acum,
              ...elem.items.map((item) => ({
                display: "serie",
                type: item.type,
                id: item.id,
                title: item.title,
                description: item.description,
                background: mapper.preventImageErrorTest(function () {
                  return item.images.poster_wide[0][5].source;
                }, item.id),
                poster: mapper.preventImageErrorTest(function () {
                  return item.images.poster_tall[0][2].source;
                }),
              })),
            ]
          : acum,
      []
    );
  },

  history: function (response) {
    return response.data
      .filter((element) => element.panel)
      .map((element) => ({
        id: element.panel.episode_metadata.series_id,
        playhead: element.playhead ? Math.round(element.playhead / 60) : 0,
        duration: Math.round(
          (element.panel
            ? element.panel.episode_metadata.duration_ms
            : element.episode_metadata.duration_ms) / 60000
        ),
        title: element.panel
          ? element.panel.episode_metadata.series_title
          : element.title,
        description: element.panel.title,
        background: mapper.preventImageErrorTest(function () {
          return element.panel
            ? element.panel.images.thumbnail[0][4].source
            : element.images.thumbnail[0][4].source;
        }, element.panel.episode_metadata.series_id),
      }));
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

  listByCategories: function (id, subcategories, callback) {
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
        home.data.main.banner = home.data.main.lists.length
          ? home.data.main.lists[0].items[0]
          : home.data.main.banner;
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
