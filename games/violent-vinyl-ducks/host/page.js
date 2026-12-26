/** The elements the game puts over the pool, and what it keeps in this browser. */
const PREFIX = "violent-vinyl-ducks:";

const report = (promise) => promise?.catch((error) => console.error(error));

/** An address whose options are replaced by those in `query`. */
function share(query, base) {
  const url = new URL(base);
  for (const [name, value] of new URLSearchParams(query)) {
    url.searchParams.set(name, value);
  }
  return url;
}

for (const name of ["fullscreenchange", "webkitfullscreenchange"]) {
  document.addEventListener(name, () => {
    const full = document.fullscreenElement ?? document.webkitFullscreenElement;
    document.documentElement.classList.toggle("full", Boolean(full));
  });
}

export function pageImports(memory) {
  const find = (at, length) => {
    const id = memory.text(at, length);
    const element = document.getElementById(id);
    if (!element) {
      throw new Error(`The page has no element called ${id}`);
    }
    return element;
  };
  return {
    host_page_make(parent, parentLength, tag, tagLength, id, idLength) {
      const element = document.createElement(memory.text(tag, tagLength));
      element.id = memory.text(id, idLength);
      if (element.tagName === "BUTTON") {
        element.type = "button";
      }
      find(parent, parentLength).append(element);
    },
    host_page_remove(id, idLength) {
      find(id, idLength).remove();
    },
    host_page_text(id, idLength, text, textLength) {
      find(id, idLength).textContent = memory.text(text, textLength);
    },
    host_page_attribute(id, idLength, name, nameLength, value, valueLength) {
      find(id, idLength).setAttribute(
        memory.text(name, nameLength),
        memory.text(value, valueLength),
      );
    },
    host_page_class(id, idLength, name, nameLength, on) {
      find(id, idLength).classList.toggle(memory.text(name, nameLength), on === 1);
    },
    host_page_address(query, length) {
      history.replaceState(null, "", share(memory.text(query, length), location.href));
    },
    /** Hands the visitor an address that replays this match: the share sheet on a phone, else a copy. */
    host_page_share(query, queryLength, title, titleLength) {
      const url = share(memory.text(query, queryLength), location.origin + location.pathname).href;
      const text = memory.text(title, titleLength);
      const copy = () => report(navigator.clipboard?.writeText(url));
      if (navigator.share && matchMedia("(pointer: coarse)").matches) {
        report(navigator.share({ title: document.title, text, url }).catch(copy));
      } else {
        copy();
      }
    },
    /** Fills the screen, or stops filling it. The page marks itself, so the button can show which. */
    host_page_fullscreen() {
      const root = document.documentElement;
      if (document.fullscreenElement ?? document.webkitFullscreenElement) {
        report(
          document.exitFullscreen ? document.exitFullscreen() : document.webkitExitFullscreen?.(),
        );
      } else {
        report(
          root.requestFullscreen ? root.requestFullscreen() : root.webkitRequestFullscreen?.(),
        );
      }
    },
    /** Moves the keyboard to an element, for when a panel opens or closes. */
    host_page_focus(id, idLength) {
      document.getElementById(memory.text(id, idLength))?.focus({ preventScroll: true });
    },
    host_store_save(key, keyLength, text, textLength) {
      try {
        localStorage.setItem(PREFIX + memory.text(key, keyLength), memory.text(text, textLength));
      } catch (error) {
        // A full or forbidden store must not stop the ducks.
        console.error(error);
      }
    },
    host_store_load(key, keyLength, out, outLength) {
      let text = null;
      try {
        text = localStorage.getItem(PREFIX + memory.text(key, keyLength));
      } catch (error) {
        console.error(error);
      }
      if (text === null) {
        return -1;
      }
      const bytes = new TextEncoder().encode(text);
      memory.bytes(out, outLength).set(bytes.subarray(0, outLength));
      return bytes.length;
    },
  };
}
