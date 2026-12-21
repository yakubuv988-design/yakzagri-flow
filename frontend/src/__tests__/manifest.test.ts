import fs from "node:fs";
import path from "node:path";

describe("public/manifest.json", () => {
  const publicDir = path.resolve(__dirname, "../../public");
  const manifestPath = path.join(publicDir, "manifest.json");
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf-8"));

  it("declares a name and start_url", () => {
    expect(manifest.name).toBeTruthy();
    expect(manifest.start_url).toBeTruthy();
  });

  it("references only icon files that exist under public/", () => {
    const iconSrcs: string[] = [];

    for (const icon of manifest.icons ?? []) {
      if (icon?.src) iconSrcs.push(icon.src);
    }

    for (const shortcut of manifest.shortcuts ?? []) {
      for (const icon of shortcut?.icons ?? []) {
        if (icon?.src) iconSrcs.push(icon.src);
      }
    }

    expect(iconSrcs.length).toBeGreaterThan(0);

    for (const src of iconSrcs) {
      const filePath = path.join(publicDir, src.replace(/^\//, ""));
      expect(fs.existsSync(filePath)).toBe(true);
    }
  });
});
