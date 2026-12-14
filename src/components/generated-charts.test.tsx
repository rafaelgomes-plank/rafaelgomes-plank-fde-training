import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import {
  BarChart,
  chartScale,
  LineChart,
  PieChart,
} from "@/components/generated-charts";

const data = [
  { label: "Finance", value: 3 },
  { label: "Support", value: 5 },
];

describe("chartScale", () => {
  it.each([
    [
      [48, 36],
      [0, 20, 40, 60],
    ],
    [[1], [0, 1]],
    [
      [0, 0],
      [0, 1],
    ],
    [
      [-5, 10],
      [-5, 0, 5, 10],
    ],
    [[0.3], [0, 0.1, 0.2, 0.3]],
  ])("picks round ticks for %j", (values, ticks) => {
    expect(chartScale(values).ticks).toEqual(ticks);
  });
});

describe("charts", () => {
  it.each([
    ["BarChart", BarChart],
    ["LineChart", LineChart],
    ["PieChart", PieChart],
  ])("%s shows its title, labels and values", (_name, Chart) => {
    const markup = renderToStaticMarkup(<Chart title="By team" data={data} />);
    for (const text of ["By team", "Finance", "Support", ">3<", ">5<"]) {
      expect(markup).toContain(text);
    }
  });

  it.each([BarChart, LineChart, PieChart])(
    "says when there is no data, or that it's on its way",
    (Chart) => {
      const missing = { title: null, data: undefined as never };
      expect(renderToStaticMarkup(<Chart {...missing} />)).toContain(
        "No data to show.",
      );
      expect(renderToStaticMarkup(<Chart {...missing} loading />)).toContain(
        "Preparing chart…",
      );
    },
  );

  it("draws one slice per category, and a circle for a single one", () => {
    const two = renderToStaticMarkup(<PieChart title={null} data={data} />);
    expect(two.match(/<path/g)).toHaveLength(2);
    const one = [data[0], { label: "Done", value: 0 }];
    expect(
      renderToStaticMarkup(<PieChart title={null} data={one} />),
    ).toContain("<circle");
  });

  it('groups the smallest slices as "Other" when there are over 5', () => {
    const many = [6, 1, 5, 4, 2, 3].map((value) => ({
      label: `Team ${value}`,
      value,
    }));
    const markup = renderToStaticMarkup(<PieChart title={null} data={many} />);
    expect(markup.match(/<path/g)).toHaveLength(5);
    expect(markup).toContain("Other: 3");
    expect(markup).not.toContain("Team 1");
  });
});
