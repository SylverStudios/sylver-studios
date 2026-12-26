/** The elements the game puts over the pool, and what it keeps in this browser. */
const PREFIX = "violent-vinyl-ducks:";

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
      const url = new URL(location.href);
      for (const [name, value] of new URLSearchParams(memory.text(query, length))) {
        url.searchParams.set(name, value);
      }
      history.replaceState(null, "", url);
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
