/**
 * G1454 Granary Caliper — Safe DOM builder & ARIA accessibility helpers.
 * Zero innerHTML strings; safe against XSS and easy to keyboard-navigate.
 */

export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  if (attrs && typeof attrs === "object") {
    for (const [key, value] of Object.entries(attrs)) {
      if (value === undefined || value === null || value === false) continue;
      if (key === "className") {
        node.className = value;
      } else if (key === "text") {
        node.textContent = String(value);
      } else if (key.startsWith("on") && typeof value === "function") {
        node.addEventListener(key.slice(2).toLowerCase(), value);
      } else if (value === true) {
        node.setAttribute(key, "");
      } else {
        node.setAttribute(key, String(value));
      }
    }
  }

  for (const child of children) {
    if (child === undefined || child === null || child === false) continue;
    if (Array.isArray(child)) {
      for (const nested of child) {
        if (nested !== undefined && nested !== null && nested !== false) {
          node.append(nested instanceof Node ? nested : document.createTextNode(String(nested)));
        }
      }
    } else {
      node.append(child instanceof Node ? child : document.createTextNode(String(child)));
    }
  }
  return node;
}

export function announce(text, announcerEl = document.getElementById("sr-announcer")) {
  if (!announcerEl || !text) return;
  announcerEl.textContent = "";
  // Trigger fresh live-region announcement cleanly
  requestAnimationFrame(() => {
    announcerEl.textContent = String(text);
  });
}

export function focusFirstInteractive(container) {
  if (!container || typeof container.querySelector !== "function") return false;
  const target = container.querySelector(
    'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'
  );
  if (target && typeof target.focus === "function") {
    target.focus();
    return true;
  }
  return false;
}
