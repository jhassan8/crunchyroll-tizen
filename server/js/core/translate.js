window.translate = {
  lang: "en",

  init: function () {
    if (session.storage.language && session.storage.language.includes("-")) {
      translate.updateLanguage(session.storage.language);
    } else {
      translate.updateLanguage("en-US");
    }
  },

  refresh: function () {
    var elements = document.querySelectorAll("[translate]");
    elements.forEach(
      (element) => (element.innerText = translate.go(element.innerText))
    );
  },

  go: function (key, params) {
    var text = translate.lookup(languages[translate.lang], key);
    if (typeof text !== "string") {
      text = translate.lookup(languages["en"], key);
    }
    if (typeof text !== "string") {
      console.log("no translate for " + key);
      return key;
    }
    return params ? translate.withParams(text, params) : text;
  },

  lookup: function (language, key) {
    try {
      return key.split(".").reduce((obj, i) => obj[i], language);
    } catch (error) {
      return undefined;
    }
  },

  withParams: function (message, params) {
    return Object.keys(params).reduce(
      (param, key) =>
        param.replace(new RegExp(`{\s*${key}\s*}`, "g"), params[key]),
      message
    );
  },

  updateLanguage: function (lang) {
    translate.lang = lang.split("-")[0];
    session.storage.language = lang;
    session.update();
  },
};
