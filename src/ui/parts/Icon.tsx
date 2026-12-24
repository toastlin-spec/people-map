const PATHS = {
  map: <><circle cx="12" cy="12" r="3" /><circle cx="5" cy="5" r="2" /><circle cx="19" cy="6" r="2" /><circle cx="12" cy="21" r="2" /><path d="M6.5 6.5l3.2 3.2M17.3 7.3l-3 2.7M12 15v4" /></>,
  user: <><circle cx="12" cy="8" r="4" /><path d="M4.5 20.5a7.5 7.5 0 0115 0" /></>,
  search: <><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></>,
  mic: <><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0014 0M12 18v3" /></>,
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  task: <path d="M4 6l1.5 1.5L8 5M4 13l1.5 1.5L8 12M12 6.5h8M12 13.5h8M12 20h8M5 20h1.5" />,
  gear: <><path d="M4 7h9M17 7h3M4 17h3M11 17h9" /><circle cx="15" cy="7" r="2" /><circle cx="9" cy="17" r="2" /></>,
  sync: <path d="M20 11a8 8 0 00-14.5-4L4 9M4 4v5h5M4 13a8 8 0 0014.5 4L20 15M20 20v-5h-5" />,
  back: <path d="M15 5l-7 7 7 7" />,
  next: <path d="M9 5l7 7-7 7" />,
  x: <path d="M6 6l12 12M18 6L6 18" />,
  cam: <><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></>,
  pic: <><rect x="4" y="5" width="16" height="14" rx="1.5" /><path d="M4 16l4.5-4.5 4 4 2.5-2.5 5 5" /></>,
  cal: <><rect x="4" y="5" width="16" height="15" rx="1.5" /><path d="M4 10h16M8 3v4M16 3v4" /></>,
  clock: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7v5l3.5 2" /></>,
  phone: <path d="M5 4h4l1.5 5-2 1.5a12 12 0 005 5l1.5-2 5 1.5v4a1 1 0 01-1 1A16 16 0 014 5a1 1 0 011-1z" />,
  mail: <><rect x="3.5" y="5.5" width="17" height="13" rx="1.5" /><path d="M4 7l8 6 8-6" /></>,
  pen: <path d="M4 20l1-4L16 5l3 3L8 19z" />,
  plus: <path d="M12 5v14M5 12h14" />,
  trash: <path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13M10.5 11v5M13.5 11v5" />,
  again: <path d="M4 11V9a3 3 0 013-3h12M16 3l3 3-3 3M20 13v2a3 3 0 01-3 3H5M8 21l-3-3 3-3" />,
  send: <path d="M4 12l16-8-5 16-4-6z" />,
  copy: <><rect x="8" y="8" width="12" height="12" rx="1.5" /><path d="M16 8V4H4v12h4" /></>,
  kb: <><rect x="3" y="6" width="18" height="12" rx="1.5" /><path d="M7 10h.01M11 10h.01M15 10h.01M8 14h8" /></>,
};
export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 24, width = 2 }: { name: IconName; size?: number; width?: number }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={width} strokeLinecap="round" strokeLinejoin="round">
      {PATHS[name]}
    </svg>
  );
}
