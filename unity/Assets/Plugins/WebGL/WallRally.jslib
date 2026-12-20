mergeInto(LibraryManager.library, {
  WR_Send: function (jsonPtr) {
    var json = UTF8ToString(jsonPtr);
    if (window.__wrOnMessage) window.__wrOnMessage(JSON.parse(json));
  },
});
