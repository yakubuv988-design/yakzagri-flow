import {
  extractHeadingLevels,
  countH1Elements,
  findHeadingLevelSkips,
  headingLevelsOfElements,
  findMissingHeadingLevels,
} from "@/lib/a11y/headingOutline";

describe("headingOutline utilities", () => {
  describe("extractHeadingLevels", () => {
    it("extracts JSX opening heading tags in source order", () => {
      const source = `
        <main>
          <h1 className="title">Title</h1>
          <h2>Section</h2>
          <h3/>
          <h4>Sub</h4>
          <h5>Detail</h5>
          <h6>Note</h6>
        </main>
      `;
      expect(extractHeadingLevels(source)).toEqual([1, 2, 3, 4, 5, 6]);
    });

    it("ignores closing tags, hr/html tags, and prose mentions", () => {
      const source = `
        <html>
          <hr />
          <p>Mentioning h1 and h2 in prose</p>
          <h1>Only real heading</h1>
        </html>
      `;
      expect(extractHeadingLevels(source)).toEqual([1]);
    });

    it("returns empty array when no headings are present", () => {
      expect(extractHeadingLevels("<div><p>No headings</p></div>")).toEqual([]);
    });
  });

  describe("countH1Elements", () => {
    it("counts multiple h1 tags accurately", () => {
      expect(countH1Elements("<h1>First</h1><h1 id='b'>Second</h1>")).toBe(2);
    });

    it("returns 0 when no h1 tags exist", () => {
      expect(countH1Elements("<h2>Subtitle</h2>")).toBe(0);
    });
  });

  describe("findHeadingLevelSkips", () => {
    it("returns empty array for valid outlines including ascending jumps", () => {
      expect(findHeadingLevelSkips([])).toEqual([]);
      expect(findHeadingLevelSkips([1])).toEqual([]);
      expect(findHeadingLevelSkips([1, 2, 3, 2, 3, 4, 2])).toEqual([]);
    });

    it("detects descending heading level skips", () => {
      expect(findHeadingLevelSkips([1, 3, 2, 5])).toEqual([
        { from: 1, to: 3 },
        { from: 2, to: 5 },
      ]);
    });
  });

  describe("headingLevelsOfElements", () => {
    it("extracts numeric levels from DOM heading elements", () => {
      const root = document.createElement("div");
      root.innerHTML = "<h1>One</h1><h2>Two</h2><h4>Four</h4>";
      const headings = root.querySelectorAll("h1, h2, h3, h4, h5, h6");
      expect(headingLevelsOfElements(headings)).toEqual([1, 2, 4]);
    });
  });

  describe("findMissingHeadingLevels", () => {
    it("returns empty array when levels are empty or lack h1", () => {
      expect(findMissingHeadingLevels([])).toEqual([]);
      expect(findMissingHeadingLevels([2, 4])).toEqual([]);
    });

    it("returns missing intermediate levels when h1 is present", () => {
      expect(findMissingHeadingLevels([1, 3, 5])).toEqual([2, 4]);
      expect(findMissingHeadingLevels([1, 2, 3])).toEqual([]);
    });
  });
});
