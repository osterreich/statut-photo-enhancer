const paths = {
  plus: "M12 4v16M4 12h16",
  slide: "M7 7l-5 5 5 5m10-10 5 5-5 5M3 12h18",
  right: "M3 12h18m-7-7 7 7-7 7",
  back: "M20 12H3m7-7-7 7 7 7",
  close: "M5 5l14 14m0-14L5 19",
  download: "M12 2v13m-5-5 5 5 5-5M3 15v6h18v-6",
  menu: "M2 5h20M2 12h20M2 19h20",
  check: "M4 12l5 5L20 6",
  expand: "M13 4h7v7m0-7-7 7M11 20H4v-7m0 7 7-7",
  photos: "M4 5l14-4 3 6M4 8h16q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V10q0-2 2-2ZM3 20l5-6 4 4 3-3 6 6M16 12h.2",
  shield: "M12 2 3 6v5q0 7 9 11 9-4 9-11V6L12 2ZM8 12l3 3 5-6",
  next: "M8 4l8 8-8 8",
  prev: "M16 4l-8 8 8 8",
};

export function Icon({ name }: { name: keyof typeof paths }) {
  return (
    <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d={paths[name]} />
    </svg>
  );
}
