export type CatalogBus = {
  key: string;
  name: string;
  wraps: CatalogWrap[];
};

export type CatalogWrap = {
  key: string;
  busKey: string;
  name: string;
};

export const entitlementsCatalog: CatalogBus[] = [
  {
    key: "bus:2001C40LF",
    name: "2001 C40LF",
    wraps: [
      { key: "wrap:2001C40LF:Charlie Card", busKey: "bus:2001C40LF", name: "Charlie Card" },
      {
        key: "wrap:2001C40LF:Classic (No Bike Rack)",
        busKey: "bus:2001C40LF",
        name: "Classic (No Bike Rack)",
      },
      { key: "wrap:2001C40LF:Silver Line", busKey: "bus:2001C40LF", name: "Silver Line" },
    ],
  },
  {
    key: "bus:2008D40LF",
    name: "2008 D40LF",
    wraps: [
      { key: "wrap:2008D40LF:Air Canada", busKey: "bus:2008D40LF", name: "Air Canada" },
      { key: "wrap:2008D40LF:Academy", busKey: "bus:2008D40LF", name: "Academy" },
      { key: "wrap:2008D40LF:NET Careers", busKey: "bus:2008D40LF", name: "NET Careers" },
      { key: "wrap:2008D40LF:Donator", busKey: "bus:2008D40LF", name: "Donator" },
      { key: "wrap:2008D40LF:Red Sox", busKey: "bus:2008D40LF", name: "Red Sox" },
    ],
  },
  {
    key: "bus:2008GILLIG",
    name: "2008 GILLIG",
    wraps: [],
  },
  {
    key: "bus:2020XDE40",
    name: "2020 XDE40",
    wraps: [
      {
        key: "wrap:2020XDE40:Custom Advertisement",
        busKey: "bus:2020XDE40",
        name: "Custom Advertisement",
      },
      { key: "wrap:2020XDE40:Dunkin", busKey: "bus:2020XDE40", name: "Dunkin" },
      {
        key: "wrap:2020XDE40:Fully Wrapped Dunkin",
        busKey: "bus:2020XDE40",
        name: "Fully Wrapped Dunkin",
      },
      { key: "wrap:2020XDE40:Boston Globe", busKey: "bus:2020XDE40", name: "Boston Globe" },
      { key: "wrap:2020XDE40:Golden Bus", busKey: "bus:2020XDE40", name: "Golden Bus" },
      { key: "wrap:2020XDE40:MA250", busKey: "bus:2020XDE40", name: "MA250" },
      { key: "wrap:2020XDE40:NET Wrap", busKey: "bus:2020XDE40", name: "NET Wrap" },
      {
        key: "wrap:2020XDE40:Thanksgiving Wrap",
        busKey: "bus:2020XDE40",
        name: "Thanksgiving Wrap",
      },
      {
        key: "wrap:2020XDE40:Old Dunkin Wrap",
        busKey: "bus:2020XDE40",
        name: "Old Dunkin Wrap",
      },
      { key: "wrap:2020XDE40:Pride", busKey: "bus:2020XDE40", name: "Pride" },
      { key: "wrap:2020XDE40:UMASS", busKey: "bus:2020XDE40", name: "UMASS" },
      {
        key: "wrap:2020XDE40:Visit Worcester",
        busKey: "bus:2020XDE40",
        name: "Visit Worcester",
      },
    ],
  },
  {
    key: "bus:2025XE40",
    name: "2025 XE40",
    wraps: [
      {
        key: "wrap:2025XE40:Left Door Variant",
        busKey: "bus:2025XE40",
        name: "Left Door Variant",
      },
      { key: "wrap:2025XE40:IShowSpeed", busKey: "bus:2025XE40", name: "IShowSpeed" },
    ],
  },
];
