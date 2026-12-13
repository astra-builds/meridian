import { expect, test } from "vitest";
import { ordersCsv } from "./csv";
import type { Item } from "./world";

test("a name cannot become a formula, and commas and quotes survive", () => {
  const item = { po: "A-1", buyer: "=HYPERLINK(1)", factory: 'Unit "3", Dhaka', order: { style: "Shirt", qty: 10, exFactoryDate: "2027-01-02" }, health: { closed: false, severity: "watch", projected: { likely: null }, slipDays: 0, stages: [], shipped: 0 } } as unknown as Item;
  expect(ordersCsv([item]).split("\r\n")[1]).toBe(`A-1,'=HYPERLINK(1),Shirt,"Unit ""3"", Dhaka",10,2027-01-02,Watch,,0,0`);
});
