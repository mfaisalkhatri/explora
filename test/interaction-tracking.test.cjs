const assert = require("node:assert/strict");
const vm = require("node:vm");
const test = require("node:test");
const { interactionTrackingSource } = require("../dist/interactionTracking.js");

test("interaction tracking records field labels and actions without field values", () => {
  const listeners = new Map();
  const messages = [];
  class Element {
    tagName = "INPUT";
    id = "";
    value = "sensitive user-entered value";
    labels = [{ textContent: "Email address" }];

    closest() {
      return this;
    }

    getAttribute() {
      return null;
    }

    matches() {
      return false;
    }
  }
  const input = new Element();
  const document = {
    addEventListener(type, handler) {
      listeners.set(type, handler);
    },
    removeEventListener(type) {
      listeners.delete(type);
    },
  };
  const window = {
    __exploraFieldEvents: (message) => messages.push(JSON.parse(message)),
  };

  vm.runInNewContext(interactionTrackingSource("__exploraFieldEvents"), {
    document,
    window,
    Element,
    URL,
    location: { href: "https://example.test/account?token=private#details" },
  });

  listeners.get("input")({
    isTrusted: true,
    type: "input",
    target: input,
  });
  listeners.get("keydown")({
    isTrusted: true,
    type: "keydown",
    key: "Enter",
    target: input,
  });
  listeners.get("click")({
    isTrusted: false,
    type: "click",
    target: input,
  });

  assert.equal(messages.length, 2);
  assert.deepEqual(messages[0], {
    action: "input",
    fieldName: "Email address",
    pageUrl: "https://example.test/account",
  });
  assert.equal(messages[1].action, "key press (Enter)");
  assert.equal(messages[1].fieldName, "Email address");
  assert.equal(JSON.stringify(messages).includes(input.value), false);
  assert.equal(JSON.stringify(messages).includes("private"), false);
});
