const https = require("node:https");
const dns = require("node:dns").promises;
const ip = require("ipaddr.js");
const { Parser } = require("htmlparser2");
const { sensitive } = require("./privacy");

function target(value) {
  if (
    typeof value !== "string" ||
    value.length > 1800 ||
    sensitive(value) ||
    /[\s\\\x00-\x1f\u202a-\u202e\u2066-\u2069]/.test(value)
  )
    throw Error("Invalid public URL");
  const url = new URL(value);
  if (
    url.protocol !== "https:" ||
    url.port ||
    url.username ||
    url.password ||
    !url.hostname.includes(".") ||
    ip.isValid(url.hostname) ||
    /(^|\.)(localhost|local|internal|lan|home|test|invalid|arpa|onion)\.?$/i.test(
      url.hostname,
    )
  )
    throw Error("Use a public HTTPS hostname on port 443");
  url.hash = "";
  return url;
}
function publicIP(address) {
  return (
    ip.isValid(address) &&
    ip.parse(address).kind() === "ipv4" &&
    ip.parse(address).range() === "unicast"
  );
}
async function resolvePublic(url, signal) {
  signal.throwIfAborted();
  const addresses = await dns.lookup(url.hostname, { family: 4, all: true });
  signal.throwIfAborted();
  if (!addresses.length || !addresses.every(({ address }) => publicIP(address)))
    throw Error("Non-public destination");
  return addresses[0].address;
}
async function download(url, signal, hops = 0) {
  const address = await resolvePublic(url, signal);
  // Pin the checked address while preserving the original Host header and TLS name.
  const response = await new Promise((resolve, reject) => {
    https
      .get(
        url,
        {
          signal,
          agent: false,
          family: 4,
          lookup: (_host, _options, cb) => cb(null, address, 4),
          headers: {
            "user-agent": "Maestro/0.1.9",
            "accept-encoding": "identity",
            accept:
              "text/html, application/rss+xml, application/xml, text/plain, text/markdown",
          },
        },
        resolve,
      )
      .on("error", reject);
  });
  const code = response.statusCode;
  if (code >= 300 && code < 400 && response.headers.location) {
    response.destroy();
    const next = target(new URL(response.headers.location, url).href);
    if (hops >= 3 || next.origin !== url.origin)
      throw Error("Page redirected to a different address or too many times");
    return download(next, signal, hops + 1);
  }
  const type = response.headers["content-type"] || "";
  if (
    code !== 200 ||
    !/^(?:text\/(?:html|plain|markdown|xml)|application\/(?:rss\+xml|xml|xhtml\+xml))(?:;|$)/i.test(
      type,
    )
  ) {
    response.destroy();
    throw Error("Unsupported page or HTTP " + code);
  }
  let size = 0,
    chunks = [];
  for await (const chunk of response) {
    size += chunk.length;
    if (size > 3000000) throw Error("Page too large");
    chunks.push(chunk);
  }
  return { raw: Buffer.concat(chunks).toString("utf8"), type };
}
function clean(str) {
  const text = str.replace(/\s+/g, " ").trim();
  return sensitive(text) ? "[Sensitive text withheld]" : text;
}
function pageText(raw) {
  const chunks = [];
  let skip = 0;
  const ignored = new Set([
    "script",
    "style",
    "template",
    "noscript",
    "svg",
    "nav",
    "footer",
    "form",
    "iframe",
  ]);
  const p = new Parser({
    onopentag(name) {
      if (ignored.has(name)) skip++;
    },
    onclosetag(name) {
      if (ignored.has(name)) skip--;
    },
    ontext(text) {
      if (!skip) chunks.push(text);
    },
  });
  p.end(raw);
  return clean(chunks.join(" "));
}
function searchResults(xml) {
  let field = "",
    item = null;
  const results = [];
  const p = new Parser(
    {
      onopentag(tag) {
        if (tag === "item") item = { link: "", description: "", title: "" };
        field = tag;
      },
      ontext(t) {
        if (item && Object.hasOwn(item, field)) item[field] += t;
      },
      onclosetag(tag) {
        if (tag === "item" && item) {
          try {
            const url = target(item.link.trim()).href;
            if (results.length < 8 && !results.some((r) => r.url === url))
              results.push({
                title: clean(item.title).slice(0, 180),
                url,
                snippet: clean(item.description).slice(0, 480),
              });
          } catch {}
          item = null;
        }
        field = "";
      },
    },
    { xmlMode: true },
  );
  p.end(xml);
  if (!results.length)
    throw Error(
      "Search returned no usable results. Try a different query or open a public URL.",
    );
  return results;
}
async function web(request, signal) {
  const search = request.tool === "web_search";
  const url = search
    ? new URL(
        "https://www.bing.com/search?format=rss&q=" +
          encodeURIComponent(request.query),
      )
    : target(request.url);
  const { raw, type } = await download(
    url,
    AbortSignal.any([signal, AbortSignal.timeout(15000)]),
  );
  if (search) return searchResults(raw);
  const text = /html/i.test(type) ? pageText(raw) : clean(raw);
  if (!text) throw Error("Empty page");
  const offset = request.offset || 0;
  return {
    url: url.href,
    text: text.slice(offset, offset + 12000),
    length: text.length,
    offset,
  };
}
module.exports = {
  resolvePublic,
  target,
  publicIP,
  pageText,
  searchResults,
  web,
};
