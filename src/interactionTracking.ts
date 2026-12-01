const MAX_INTERACTION_FIELD_LENGTH = 160;

export function interactionTrackingSource(bindingName: string): string {
  const binding = JSON.stringify(bindingName);
  return `(() => {
    const bindingName = ${binding};
    const send = window[bindingName];
    if (typeof send !== "function") return;
    if (typeof window.__exploraInteractionCleanup === "function") {
      window.__exploraInteractionCleanup();
    }

    const listeners = [];
    const lastSent = new WeakMap();
    const fieldSelector = 'input, textarea, select, button, a, [role], [contenteditable="true"], [tabindex]';
    const describeField = (target) => {
      const element = target instanceof Element ? target : null;
      const field = element?.closest(fieldSelector) || element;
      if (!field) return "unknown field";
      const label = field.labels
        ? Array.from(field.labels).map((item) => item.textContent?.trim()).filter(Boolean).join(" ")
        : "";
      const name = label ||
        field.getAttribute("aria-label") ||
        field.getAttribute("name") ||
        field.id ||
        field.getAttribute("placeholder") ||
        field.getAttribute("title") ||
        ((field.matches("button, a, [role=button]")) ? field.textContent?.trim() : "") ||
        field.tagName.toLowerCase();
      return String(name).replace(/\\s+/g, " ").slice(0, ${MAX_INTERACTION_FIELD_LENGTH});
    };
    const handler = (event) => {
      if (!event.isTrusted) return;
      const target = event.target instanceof Element ? event.target : null;
      if (!target) return;
      const fieldName = describeField(target);
      const action = event.type === "keydown"
        ? (event.key.length === 1 ? "key press (character)" : "key press (" + event.key + ")")
        : event.type === "pointerdown" ? "mouse press" : event.type;
      const signature = event.type + ":" + fieldName;
      const now = Date.now();
      const previous = lastSent.get(target);
      if (previous && previous.signature === signature && now - previous.timestamp < 250) return;
      lastSent.set(target, { signature, timestamp: now });
      const pageUrl = new URL(location.href);
      pageUrl.search = "";
      pageUrl.hash = "";
      send(JSON.stringify({ action, fieldName, pageUrl: pageUrl.href }));
    };
    for (const type of ["click", "pointerdown", "keydown", "input", "change"]) {
      document.addEventListener(type, handler, true);
      listeners.push(type);
    }
    window.__exploraInteractionCleanup = () => {
      for (const type of listeners) document.removeEventListener(type, handler, true);
      delete window.__exploraInteractionCleanup;
    };
  })();`;
}
