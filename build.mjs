// Build script: wraps index.html into a single-file Cloudflare Worker (worker.js)
// that serves the SPA. Run with:  node build.mjs
import { readFileSync, writeFileSync } from "node:fs";

const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");

// Safety: the HTML is embedded in a JS template literal, so it must not contain
// backticks or ${ ... } sequences, otherwise the generated worker.js breaks.
if (html.includes("`")) {
  console.error("ERROR: index.html contains a backtick (`) which would break worker.js. Remove it.");
  process.exit(1);
}
if (html.includes("${")) {
  console.error("ERROR: index.html contains a '${' sequence which would break worker.js. Remove it.");
  process.exit(1);
}

const worker = `const HTML = \`${html}\`;

export default {
  async fetch(request, env, ctx) {
    return new Response(HTML, {
      headers: {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "no-cache"
      }
    });
  }
};
`;

writeFileSync(new URL("./worker.js", import.meta.url), worker);
console.log(`worker.js written (${worker.length} bytes)`);
