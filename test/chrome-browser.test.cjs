const assert = require("node:assert/strict");
const test = require("node:test");
const { routeFromUrl } = require("../dist/chromeBrowser.js");

test("Chrome capture routes omit query strings and preserve local URLs", () => {
  assert.equal(
    routeFromUrl("https://example.test/items?access_token=secret#details"),
    "https://example.test/items",
  );
  assert.equal(
    routeFromUrl("http://localhost:3000/orders?debug=true"),
    "http://localhost:3000/orders",
  );
  assert.equal(routeFromUrl("file:///tmp/test.html"), "file:///tmp/test.html");
});
