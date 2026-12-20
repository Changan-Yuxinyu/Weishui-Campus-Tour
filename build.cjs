const fs = require("node:fs"),
  z = require("node:zlib"),
  hash = (b) =>
    require("node:crypto").createHash("sha256").update(b).digest("hex");
const { execFileSync } = require("node:child_process");
process.chdir(__dirname);
const out = "public/";
fs.mkdirSync(out);
function write(name, html) {
  fs.writeFileSync(out + name, html);
  fs.writeFileSync(out + name + ".gz", z.gzipSync(html, { level: 9 }));
}
write(
  "index.html",
  `<!doctype html><html lang="zh"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>长安大学 · 渭水校区</title><style>body{background:#102833;color:white;text-align:center;padding-top:35vh}a{color:#ffda97;padding:1em}</style><h1>渭水校区</h1><a href="/lite.html">精简版</a><a href="/share.html">高清版</a><script>
const mobile=/Mobi|iPhone|iPad|Android/i.test(navigator.userAgent)||matchMedia('(pointer:coarse) and (max-width:1100px)').matches;
location.replace((mobile&&!['site','frame','tour','stall','shop','hud'].some(k=>new URLSearchParams(location.search).has(k))?'/lite.html':'/share.html')+location.search+location.hash)
</script></html>`,
);
for (const [ver, file] of [
  ["share", "分享"],
  ["lite", "精简"],
]) {
  const lite = ver === "lite",
    src = fs.readFileSync("自由漫游" + file + "版.html"),
    assets = {},
    page = src
      .toString()
      .replace(
        /<script [^>]*id="(geo\d+|meta|occl|tex-[\w-]+)"[^>]*>([^<]*)<\/script>/g,
        (tag, id, t) => {
          let b;
          // Lite packs 13 bits in each pair of printable characters, skipping '<'.
          if (lite) {
            b = Buffer.alloc(+tag.match(/data-bytes="(\d+)"/)[1]);
            let a = 0,
              n = 0,
              j = 0;
            const v = (i) => t.charCodeAt(i) - 33 - (t.charCodeAt(i) > 60);
            for (let i = 0; i < t.length; i += 2) {
              a |= (v(i) + 91 * v(i + 1)) << n;
              n += 13;
              while (n >= 8) {
                b[j++] = a & 255;
                a >>>= 8;
                n -= 8;
              }
            }
          } else b = Buffer.from(t, "base64");
          const tex = id.startsWith("tex");
          const resize = lite && tex && id !== "tex-crowns";
          if (resize) {
            // The offline lite edition ships 3072, 1536 and 1024 px wide JPEGs.
            const input = out + id + ".jpg";
            fs.writeFileSync(input, b);
            b = execFileSync(
              "cwebp",
              [
                "-quiet",
                "-q",
                "75",
                "-resize",
                id === "tex-day"
                  ? "1536"
                  : id === "tex-gategranite"
                    ? "768"
                    : "512",
                "0",
                input,
                "-o",
                "-",
              ],
              { maxBuffer: 16 * 1024 * 1024 },
            );
            fs.unlinkSync(input);
          }
          const key =
            hash(b) +
            (!tex ? ".bin" : resize || id === "tex-crowns" ? ".webp" : ".jpg");
          fs.writeFileSync(out + key, b);
          assets[id] = key;
          return tag.replace(t, "");
        },
      );
  let p = page
    .replace(
      /const enc=popText\(id\);[^]*?const blob=new Blob/,
      "const bytes=await readAsset(id);const blob=new Blob",
    )
    .replace(
      /function readBlock\(id\)\{[^]*?return \{bytes,raw\};/,
      "async function readBlock(id){const raw=+$(id).dataset.raw,bytes=await readAsset(id);return {bytes,raw};",
    )
    .replaceAll("=readBlock(", "=await readBlock(")
    .replace(
      /'data:image\/jpeg;base64,'\+popText\('tex-'\+name\)/,
      "assetUrls['tex-'+name]",
    )
    .replace(
      "'data:image/webp;base64,'+popText('tex-crowns')",
      "assetUrls['tex-crowns']",
    )
    .replace(
      "const {bytes}=await readBlock('tex-'+name);",
      "const {bytes}=await readBlock('tex-'+name);mime='image/webp';",
    )

    .replace(
      "function popText(id)",
      () => `const assetUrls=${JSON.stringify(assets)};
${fs.readFileSync("loader.js", "utf8")}
function popText(id)`,
    )
    .replace(
      "const data=catalog.data",
      "scheduleGeometry(catalog.items);const data=catalog.data",
    )
    .replace("正在读取离线模型", "正在载入校园模型");
  const target = lite ? "share" : "lite";
  function link(text, id = "") {
    return `<a id="${id}" style="display:inline-block;color:#ffda97;background:#143240;border-radius:24px;font:14px/34px sans-serif;padding:0 12px;pointer-events:auto;text-decoration:none" href="${target}.html">${text}</a>`;
  }
  const label = lite ? "切换高清版" : "切换精简版";
  p = p.replace(
    '<div id="bootHelp"',
    `<div style="margin-top:14px">${link(label, "bootSwitch")}</div><div id="bootHelp"`,
  );
  if (lite) {
    // Make the campus name wrap beside the extra toolbar link in portrait.
    p = p
      .replace(
        "长安大学<i></i>渭水校区",
        "<span>长安大学</span><i></i><span>渭水校区</span>",
      )
      .replace(
        '<button id="reset"',
        link("高清", "versionSwitch") + '<button id="reset"',
      );
  } else {
    const title = '<h2 id="settingsTitle">画面设置</h2>';
    p = p.replace(title, title + link(label, "versionSwitch"));
  }
  for (const marker of [
    'id="versionSwitch"',
    'id="bootSwitch"',
    "scheduleGeometry(catalog.items)",
    "await readAsset(id)",
    lite ? "mime='image/webp'" : "assetUrls['tex-'+name]",
  ]) {
    if (!p.includes(marker)) throw Error(ver + " missing " + marker);
  }
  if (!assets.meta || !assets.geo0 || !assets["tex-day"])
    throw Error("Incomplete manifest");
  write(ver + ".html", p);
  console.log(ver, Object.keys(assets).length);
}
